"""The "sound check": the placement Glowy runs by voice on her first visit.

Code owns everything that decides where she starts: the questions, the order, the scoring and
when to stop. The model only talks, and passes on the number she said. Every answer is a number
(for reading, the number next to the word), because speech recognition often mishears single
words like ship and chip, but not "two".
"""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Final

from glowy_agent import messages
from glowy_agent.sheet import Placement, SheetClient

log = logging.getLogger("glowy.placement")

PASS_AT: Final = 4  # right answers that pass a part of five questions
STOP_AT: Final = 2  # misses that end it: she starts on that skill
STICKS: Final = 10  # lightsticks in the crowd
ANSWERS_PER_STICK: Final = 3


@dataclass(frozen=True)
class Question:
    say: str
    answer: int
    card: messages.Message
    label: str  # what the guardian sees if she misses it


@dataclass(frozen=True)
class Part:
    """Five questions on one skill. The skill ids are the ladder in apps-script/lib.js."""

    skill_id: str
    questions: tuple[Question, ...]


def _pick(say: str, options: str, answer: int) -> Question:
    """Three choices on screen, numbered. `options` is "ship chip chop"."""
    words = options.split()
    lines = "\n".join(f"{i}\u2002{word}" for i, word in enumerate(words, 1))
    return Question(say, answer, {"kind": "sentence", "text": lines}, words[answer - 1])


def _sum(screen: str, say: str, answer: int) -> Question:
    return Question(say, answer, {"kind": "sentence", "text": screen}, screen)


def _groups(groups: int, each: int, say: str) -> Question:
    card = {"kind": "groups", "groups": groups, "each": each, "question": "How many in all?"}
    return Question(say, groups * each, card, f"{groups} groups of {each}")


READING: Final[tuple[Part, ...]] = (
    Part(
        "R-sounds",
        (
            _pick("Which letter does the word sun start with?", "t s m", 2),
            _pick("Which letter does the word map start with?", "m n p", 1),
            _pick("Which letter does the word dog start with?", "b g d", 3),
            _pick("Which letter is in the middle of the word pig?", "e i a", 2),
            _pick("Which letter does the word bus end with?", "s z b", 1),
        ),
    ),
    Part(
        "R-cvc",
        (
            _pick("Which one says pig? Like the animal.", "peg big pig", 3),
            _pick("Which one says hot? Like hot sauce.", "hot hat hit", 1),
            _pick("Which one says bed? Like where you sleep.", "bad bed dab", 2),
            _pick("This one is a made-up word. Which one says zot?", "zat zit zot", 3),
            _pick("Another made-up word. Which one says mub?", "mub mud bum", 1),
        ),
    ),
    Part(
        "R-blends",
        (
            _pick("Which one says chip? Like a potato chip.", "ship chip chop", 2),
            _pick("Which one says stamp? Like a stamp on a letter.", "stamp stomp tamp", 1),
            _pick("Which one says thick? Like a thick book.", "tick trick thick", 3),
            _pick("Which one says frost? Like ice on a window.", "forts frost fast", 2),
            _pick("Which one says shop? Like where you buy things.", "chop stop shop", 3),
        ),
    ),
    Part(
        "R-silent-e",
        (
            _pick("Which one says cape? Like a superhero cape.", "cap cape cup", 2),
            _pick("Which one says ride? Like a bus ride.", "rid red ride", 3),
            _pick("Which one says hope? Like I hope so.", "hope hop hoop", 1),
            _pick("Which one says cube? Like an ice cube.", "cub cab cube", 3),
            _pick("Which one says plate? Like a dinner plate.", "plat plate pleat", 2),
        ),
    ),
    Part(
        "R-vowel-teams",
        (
            _pick("Which one says boat? Like a boat on the water.", "boat boot bout", 1),
            _pick("Which one says rain? Like rain from the sky.", "ran ruin rain", 3),
            _pick("Which one says seat? Like a seat at a show.", "set seat sweat", 2),
            _pick("Which one says light? Like a stage light.", "late lit light", 3),
            _pick("Which one says cloud? Like a cloud in the sky.", "cloud could clod", 1),
        ),
    ),
    Part(
        "R-r-vowels",
        (
            _pick("Which one says bird? Like a bird that sings.", "bride bird bard", 2),
            _pick("Which one says fork? Like a fork and a spoon.", "fork frock firk", 1),
            _pick("Which one says star? Like a pop star.", "stir store star", 3),
            _pick("Which one says hurt? Like a hurt knee.", "hut hurt heart", 2),
            _pick("Which one says first? Like first place.", "frist fast first", 3),
        ),
    ),
    Part(
        "R-long-words",
        (
            _pick("Which one says rocket? Like a rocket ship.", "racket rocket rocked", 2),
            _pick("Which one says helpful? Like a helpful friend.", "helpful helped hopeful", 1),
            _pick("Which one says unlock? Like unlock a door.", "uncork unlucky unlock", 3),
            _pick("Which one says jumping? Like jumping up high.", "jumped jumping bumping", 2),
            _pick("Which one says concert? Like a K-pop concert.", "correct contest concert", 3),
        ),
    ),
)

MATH: Final[tuple[Part, ...]] = (
    Part(
        "M-count-20",
        (
            _sum("13, ?", "What number comes right after thirteen?", 14),
            _sum("?, 16", "What number comes right before sixteen?", 15),
            _sum("12 or 17", "Which number is bigger, twelve or seventeen?", 17),
            _sum("8, 9, 10, ?", "Eight, nine, ten. What comes next?", 11),
            _sum("19, ?", "What number comes right after nineteen?", 20),
        ),
    ),
    Part(
        "M-add-10",
        (
            _sum("4 + 3", "What is four plus three?", 7),
            _sum("6 + 2", "What is six plus two?", 8),
            _sum("9 \u2212 4", "What is nine take away four?", 5),
            _sum("7 + ? = 10", "Seven and what makes ten?", 3),
            _sum("10 \u2212 6", "What is ten take away six?", 4),
        ),
    ),
    Part(
        "M-add-20",
        (
            _sum("8 + 5", "What is eight plus five?", 13),
            _sum("9 + 7", "What is nine plus seven?", 16),
            _sum("14 \u2212 6", "What is fourteen take away six?", 8),
            _sum("7 + 8", "What is seven plus eight?", 15),
            _sum("12 \u2212 7", "What is twelve take away seven?", 5),
        ),
    ),
    Part(
        "M-place-value",
        (
            _sum("3 tens and 5 ones", "Three tens and five ones. What number is that?", 35),
            _sum("46 + 10", "What is ten more than forty-six?", 56),
            _sum("34 or 43", "Which number is bigger, thirty-four or forty-three?", 43),
            _sum("82 \u2212 10", "What is ten less than eighty-two?", 72),
            _sum("70", "How many tens are in seventy?", 7),
        ),
    ),
    Part(
        "M-add-100",
        (
            _sum("23 + 14", "What is twenty-three plus fourteen?", 37),
            _sum("57 \u2212 23", "What is fifty-seven take away twenty-three?", 34),
            _sum("38 + 25", "What is thirty-eight plus twenty-five?", 63),
            _sum(
                "$50 \u2212 $32",
                "You have fifty dollars and a hoodie costs thirty-two. How much is left?",
                18,
            ),
            _sum("62 \u2212 28", "What is sixty-two take away twenty-eight?", 34),
        ),
    ),
    Part(
        "M-groups",
        (
            _groups(3, 4, "Three groups, with four in each. How many in all?"),
            _groups(2, 5, "Two groups, with five in each. How many in all?"),
            _groups(5, 3, "Five groups, with three in each. How many in all?"),
            _groups(2, 6, "Two groups, with six in each. How many in all?"),
            _groups(4, 5, "Four packs, with five photocards in each. How many in all?"),
        ),
    ),
    Part(
        "M-times",
        (
            _sum("3 \u00d7 7", "What is three times seven?", 21),
            _sum("9 \u00d7 2", "What is nine times two?", 18),
            _sum("4 \u00d7 6", "What is four times six?", 24),
            _sum("4 \u00d7 8", "What is four times eight?", 32),
            _sum("7 \u00d7 6", "What is seven times six?", 42),
        ),
    ),
)

# Where she starts if she passes every part.
TOP_SKILL: Final = {"reading": "R-fluency", "math": "M-big-numbers"}
PARTS: Final = {"reading": READING, "math": MATH}
SUBJECTS: Final = ("reading", "math")


@dataclass
class PlacementRun:
    """One sitting. `done` is true once both subjects are settled, now or on an earlier visit."""

    placement: Placement
    publisher: messages.Publisher
    session_id: str
    sheet: SheetClient | None  # None in a trial run by the guardian: nothing is saved
    on_over: Callable[[], None] = lambda: None
    answered: int = 0
    done: bool = False
    _subject: str = ""
    _part: Part | None = None
    _at: int = 0
    _number: int = 1  # counts questions over the whole sitting, so a repeated call is spotted
    _missed: list[str] = field(default_factory=list)
    _unsaved: list[dict[str, Any]] = field(default_factory=list)
    _saving: asyncio.Task[None] | None = None

    def __post_init__(self) -> None:
        self._next_part()

    def _next_part(self) -> None:
        self._part, self._at, self._missed = None, 0, []
        for subject in SUBJECTS:
            if self.placement.start.get(subject):
                continue
            checked = self.placement.checked.get(subject, frozenset())
            for part in PARTS[subject]:
                if part.skill_id not in checked:
                    self._subject, self._part = subject, part
                    return
        self.done = True

    @property
    def subject(self) -> str:
        return self._subject

    @property
    def resuming(self) -> bool:
        """She did some of it on an earlier visit."""
        return any(self.placement.checked.values())

    async def show_question(self) -> str:
        """Put the current question on her screen, and tell the model what to ask."""
        if self._part is None:
            return "There are no more questions."
        question = self._part.questions[self._at]
        await self.publisher.send(messages.card(question.card))
        how = (
            " Then: Say one, two or three."
            if self._subject == "reading" and self.answered < 3
            else ""
        )
        if self._part.skill_id == "R-sounds":
            choices = str(question.card["text"]).replace("\n", ", ")
            how += (
                f" Her choices: {choices}. If she names a letter instead of its number, that's "
                "an answer too: check it with 'Number two?', so she only has to say yes."
            )
        ask = f'Ask it in these words: "{question.say}"'
        return f"Question {self._number} is on her screen. {ask}{how}"

    async def save_answer(self, number: int, answer: int | None) -> str:
        """Score one answer. Returns what to do next, never whether she was right."""
        if self._part is None:
            return "There are no more questions."
        if number != self._number:
            return f"That answer was already saved. {await self.show_question()}"
        part, subject = self._part, self._subject
        question = part.questions[self._at]
        if answer != question.answer:
            self._missed.append(question.label)
        self._at += 1
        self._number += 1
        self.answered += 1
        # Lightsticks light for answering, not for being right: this isn't something she can fail.
        lit = min(STICKS, -(-self.answered // ANSWERS_PER_STICK))
        await self.publisher.send(messages.progress(lit, STICKS))

        failed = len(self._missed) >= STOP_AT
        if failed or self._at - len(self._missed) >= PASS_AT:
            self._close_part(part, subject, failed)
            if self.done:
                self.on_over()
                return "That was the last question."
            if self._subject != subject:
                return (
                    "The reading half is finished. Say so in one short line, and that a few "
                    f"number questions are next. {await self.show_question()}"
                )
        return f"Saved. {await self.show_question()}"

    def _close_part(self, part: Part, subject: str, failed: bool) -> None:
        start = part.skill_id if failed else None
        if start is None and part is PARTS[subject][-1]:
            start = TOP_SKILL[subject]
        body = {
            "sessionId": self.session_id,
            "skillId": part.skill_id,
            "right": self._at - len(self._missed),
            "asked": self._at,
            "missed": ", ".join(self._missed),
            **({} if start is None else {"startSkillId": start}),
        }
        self.placement = self.placement.with_part(subject, part.skill_id, start)
        self._next_part()
        if self.sheet is not None:
            # In the background: the Sheet can take seconds, and she shouldn't wait for it.
            self._unsaved.append(body)
            if self._saving is None or self._saving.done():
                self._saving = asyncio.create_task(self._save(self.sheet))

    async def _save(self, sheet: SheetClient) -> None:
        """Send finished parts in order. Stops at the first failure, so none is skipped."""
        while self._unsaved:
            if await sheet.call("logPlacement", **self._unsaved[0]) is None:
                log.warning("sound check part not saved yet (%d waiting)", len(self._unsaved))
                return
            self._unsaved.pop(0)

    async def finish_saving(self) -> None:
        """At session end: wait for the saves, and try anything that failed once more."""
        if self._saving is not None:
            await self._saving
        if self._unsaved and self.sheet is not None:
            await self._save(self.sheet)
        if self._unsaved and self.sheet is not None:
            log.error("sound check: %d finished parts were not saved", len(self._unsaved))
            # A flag is the one other way to reach the guardian, so her work isn't lost.
            await self.sheet.call(
                "raiseFlag", severity="check_in", summary=self._unsaved_report(), source="live"
            )

    def _unsaved_report(self) -> str:
        parts = "; ".join(
            f"{b['skillId']} {b['right']} of {b['asked']}"
            + (f" (start at {b['startSkillId']})" if "startSkillId" in b else "")
            for b in self._unsaved
        )
        return f"Not a safety worry. Her sound check couldn't be saved. Her answers: {parts}."

    def win(self) -> str:
        """The line on the end screen."""
        if self.sheet is None:
            return "That was a trial run, so nothing was saved to her lessons."
        if self.done:
            return "Sound check done! Now Glowy knows just where to start."
        if self.answered:
            return "Good start! We'll pick up the sound check right here next time."
        return "No rush. The sound check will be here next time."

    def greeting(self) -> str:
        if self.resuming:
            return (
                "Welcome her back warmly. In one short sentence say you'll finish the sound check "
                "from last time. Then ask if she's ready."
            )
        return (
            "This is the first time she meets you. Say hi, that you're Glowy, and that you're an "
            "AI character Alvaro made for her. Then say that before a show there's always a sound "
            "check: a few quick questions so you know where to start, and nothing to get wrong. "
            "Then ask her to say hi, so you know you can hear her."
        )

    def goodbye(self) -> str:
        if self.done:
            return (
                "The sound check is finished. Thank her, name one true thing about how she did it "
                "(like taking her time or sticking with it), and say her first real show is ready "
                "whenever she is. Two short sentences. No scores, and don't say what was right or "
                "wrong."
            )
        return (
            "Say a short, kind goodbye. Tell her you'll pick up the sound check from here next "
            "time. No scores."
        )
