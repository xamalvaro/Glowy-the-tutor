"""The three tutor tools. They validate inputs and never raise into the conversation: a failed
Sheet call is retried once by `SheetClient`, then reported to the model in a calm sentence."""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Final, Literal

from glowy_agent import messages
from glowy_agent.engagement import EngagementTracker
from glowy_agent.privacy import clean_free_text
from glowy_agent.prompt import format_plan
from glowy_agent.sheet import SheetClient

log = logging.getLogger("glowy.tools")

Mood = Literal["easy", "ok", "frustrated"]
Severity = Literal["urgent", "check_in"]
CardKind = Literal["word", "sentence", "numberLine", "groups"]

ENCORE_AT: Final = 0.9
MAX_TEXT: Final = 400
MAX_ATTEMPTS: Final = 200
HINT_TYPES: Final = (
    "sound_it_out",
    "chunk",
    "picture",
    "number_line",
    "make_ten",
    "skip_count",
    "count_on",
    "other",
    "none",
)
# Sent back with every urgent flag, so the numbers are fresh when Glowy answers her.
URGENT_HELP: Final = (
    "If you haven't said them yet, your reply must include all of these: call or text 988; "
    "text HOME to 741741; call 911 if she's in danger right now; and, if someone is hurting or "
    "threatening her, Childhelp at 1-800-422-4453."
)
FALLBACK_FLAG: Final = "Glowy raised a safety worry during the lesson. Please check in with her."


@dataclass(frozen=True)
class Attempt:
    """One item she answered, as `logSession` wants it. `skill_id` is empty when the plan had
    no focus skill; `to_body` then uses the session's skill."""

    skill_id: str
    item: str
    correct: bool
    first_try: bool
    hints: int
    hint_type: str
    strategy: str
    latency_sec: float | None

    def to_body(self, default_skill_id: str) -> dict[str, Any]:
        return {
            "skillId": self.skill_id or default_skill_id,
            "item": self.item,
            "correct": self.correct,
            "firstTry": self.first_try,
            "hints": self.hints,
            "hintType": self.hint_type,
            "strategy": self.strategy,
            "latencySec": self.latency_sec,
        }


@dataclass
class Toolbox:
    sheet: SheetClient
    publisher: messages.Publisher
    minutes_used: Callable[[], int]
    last_scored_skill: str = ""
    flagged: bool = False
    unsent_flags: list[tuple[str, str]] = field(default_factory=list)  # (severity, summary)
    focus_skill_id: str = ""
    focus_skill_name: str = ""
    off_plan: bool = False  # she chose a subject with no plan: lights, but nothing to save
    session_id: str = ""  # makes each logResult's resultId, so a retried call can't count twice
    attempts: list[Attempt] = field(default_factory=list)
    right: int = 0  # right answers this session: one Glowstick each
    engagement: EngagementTracker = field(default_factory=lambda: EngagementTracker(time.monotonic))
    _result_count: int = 0

    async def log_attempt(
        self,
        item: str,
        correct: bool,
        first_try: bool,
        hints: int,
        hint_type: str,
        strategy: str,
        skill_id: str = "",
    ) -> str:
        """Keep one attempt in memory. Never calls the Sheet and never raises."""
        try:
            item = clean_free_text(item.strip())[:40]
            if not item:
                return "Attempt not recorded: item was empty."
            if len(self.attempts) >= MAX_ATTEMPTS:
                return "Attempt not recorded: that is plenty for one session."
            skill = skill_id.strip()[:40]
            if not skill.startswith(("R-", "M-")):
                skill = self.focus_skill_id
            if self.off_plan and not skill:
                if correct:
                    await self._light(self.right + 1)
                return "Noted."
            self.attempts.append(
                Attempt(
                    skill_id=skill,
                    item=item,
                    correct=bool(correct),
                    first_try=bool(correct) and bool(first_try),
                    hints=max(0, min(int(hints), 5)),
                    hint_type=hint_type if hint_type in HINT_TYPES else "other",
                    strategy=clean_free_text(strategy.strip())[:60],
                    latency_sec=self.engagement.take_answer_time(),
                )
            )
            if correct:
                await self._light(self.right + 1)
            return "Noted."
        except Exception as exc:  # measuring must never interrupt the talk
            log.warning("attempt not recorded: %s", type(exc).__name__)
            return "Not noted; carry on with the lesson."

    async def _light(self, right: int) -> None:
        """Light her Glowsticks: one per right answer, and never fewer than before."""
        self.right = max(self.right, right)
        await self.publisher.send(messages.progress(self.right, self.right))

    async def change_subject(self, subject: str) -> str:
        """She asked for the other subject: the screen follows, and so does what gets saved."""
        if subject not in messages.OUTFIT_FOR:
            return "Not changed: subject must be reading or math."
        await self.publisher.send(messages.night(subject))
        if not self.flagged:
            await self.publisher.send(messages.outfit(messages.OUTFIT_FOR[subject]))
        plan = await self.sheet.get_plan(subject)
        planned = plan is not None and plan.subject == subject and bool(plan.focus_skill_id)
        self.off_plan = not planned
        self.focus_skill_id = plan.focus_skill_id if plan and planned else ""
        self.focus_skill_name = plan.focus_skill_name if plan and planned else ""
        if planned:
            return f"Her screen says {subject} now. Her plan for it:\n{format_plan(plan)}"
        return (
            f"Her screen says {subject} now. There is no plan for it tonight, so keep to things "
            "she likely knows. Still call log_attempt, but don't call log_result."
        )

    async def note_moment(self, kind: str) -> str:
        """Count a moment (off_topic, frustrated, tired, breakthrough). Never raises."""
        if not self.engagement.note_moment(kind):
            return "Not noted: kind must be off_topic, frustrated, tired or breakthrough."
        return "Noted."

    async def log_result(
        self,
        skill_id: str,
        items_right: int,
        items_total: int,
        errors: str,
        strategy: str,
        mood: str,
        wcpm: int | None = None,
    ) -> str:
        if items_total < 1 or not 0 <= items_right <= items_total:
            return "Result not saved: items_right must be between 0 and items_total."
        if mood not in ("easy", "ok", "frustrated"):
            return "Result not saved: mood must be easy, ok or frustrated."
        skill_id = skill_id.strip()[:40]
        if not skill_id.startswith(("R-", "M-")):
            return "Result not saved: skill_id must be today's skill id, starting R- or M-."
        fields: dict[str, object] = {
            "skillId": skill_id,
            "itemsRight": items_right,
            "itemsTotal": items_total,
            "errors": clean_free_text(errors.strip())[:MAX_TEXT],
            "strategy": clean_free_text(strategy.strip())[:MAX_TEXT] or "-",
            "mood": mood,
            "minutes": self.minutes_used(),
        }
        if wcpm is not None and wcpm >= 0:
            fields["wcpm"] = wcpm
        if self.session_id:
            self._result_count += 1
            fields["resultId"] = f"{self.session_id}-r{self._result_count}"
        self.last_scored_skill = skill_id
        await self._light(items_right)  # in case some of these were never noted one by one
        if items_right / items_total >= ENCORE_AT and not self.flagged:
            await self.publisher.send(messages.outfit("encore"))
        saved = await self.sheet.call("logResult", **fields)
        if saved is None:
            log.warning("result not saved to the Sheet")
            return "The score is on screen but could not be saved. Carry on with the lesson."
        return "Result saved."

    async def flag_for_alvaro(self, severity: str, summary: str) -> str:
        if severity not in ("urgent", "check_in"):
            severity = "check_in"
        self.flagged = True
        await self.publisher.send(messages.outfit("stage"))
        await self.publisher.send(messages.face("gentle"))
        await self.publisher.send(messages.serious(True))
        note = summary.strip()[:MAX_TEXT] or FALLBACK_FLAG
        if not await self._raise(severity, note):
            self.unsent_flags.append((severity, note))
            told = "Alvaro could not be told yet; it will be sent again when the session ends."
        else:
            told = "Alvaro has been told."
        return f"{told} {URGENT_HELP}" if severity == "urgent" else told

    async def _raise(self, severity: str, note: str) -> bool:
        saved = await self.sheet.call("raiseFlag", severity=severity, summary=note, source="live")
        if saved is None:
            log.error("flag not saved to the Sheet (severity=%s)", severity)
        return saved is not None

    async def resend_unsent_flags(self) -> None:
        """At session end, try each live flag that failed once more. Never raises."""
        pending, self.unsent_flags = self.unsent_flags, []
        for severity, note in pending:
            if not await self._raise(severity, note):
                self.unsent_flags.append((severity, note))

    async def show_on_screen(
        self,
        kind: str,
        text: str = "",
        sounds: list[str] | None = None,
        lit: int = 0,
        from_number: int | None = None,
        to_number: int | None = None,
        start: int | None = None,
        hops: list[int] | None = None,
        question: str = "",
        groups: int | None = None,
        each: int | None = None,
        working: bool = True,
    ) -> str:
        try:
            body = build_card(
                kind,
                text,
                sounds,
                lit,
                from_number,
                to_number,
                start,
                hops,
                question,
                groups,
                each,
                working,
            )
        except CardRefused as refusal:
            return f"Not shown, {refusal}. Fix the card and show it again, or carry on without it."
        await self.publisher.send(messages.card(body))
        return "Shown on screen."


class CardRefused(ValueError):
    """The card breaks a limit in docs/contracts.md; the message is the reason for the model."""


MAX_SOUNDS: Final = 20
MAX_SOUND_CHARS: Final = 20
MAX_GROUP: Final = 12
MAX_HOPS: Final = 20
MAX_LINE_SPAN: Final = 200
MAX_LINE_NUMBER: Final = 1000


def _letters(text: str) -> str:
    return "".join(c for c in text.casefold() if c.isalnum())


def build_card(
    kind: str,
    text: str,
    sounds: list[str] | None,
    lit: int,
    from_number: int | None,
    to_number: int | None,
    start: int | None,
    hops: list[int] | None,
    question: str,
    groups: int | None,
    each: int | None,
    working: bool = True,
) -> messages.Message:
    """The `card` payload from docs/contracts.md. Raises `CardRefused` (with the reason) when a
    field is missing or breaks a card limit, so the browser never gets a card it would drop."""
    text = text.strip()[:MAX_TEXT]
    question = question.strip()[:MAX_TEXT]
    if kind == "word":
        if not text:
            raise CardRefused("a word card needs its text")
        parts = [s.strip() for s in (sounds or []) if s.strip()]
        if not 1 <= len(parts) <= MAX_SOUNDS:
            raise CardRefused(f"a word card needs 1 to {MAX_SOUNDS} sounds, not {len(parts)}")
        if any(len(part) > MAX_SOUND_CHARS for part in parts):
            raise CardRefused(f"each sound can be at most {MAX_SOUND_CHARS} characters")
        if _letters("".join(parts)) != _letters(text):
            raise CardRefused(
                "the sounds must be the word's own letters in order, like st, a, ge for stage"
            )
        return {"kind": "word", "text": text, "sounds": parts, "lit": max(0, min(lit, len(parts)))}
    if kind == "sentence":
        if not text:
            raise CardRefused("a sentence card needs its text")
        return {"kind": "sentence", "text": text}
    if kind == "numberLine":
        return _number_line(from_number, to_number, start, hops or [], question, working)
    if kind == "groups":
        if groups is None or each is None or not question:
            raise CardRefused("a groups card needs groups, each and a question")
        if not (1 <= groups <= MAX_GROUP and 1 <= each <= MAX_GROUP):
            raise CardRefused(f"groups and each must each be 1 to {MAX_GROUP}")
        return {"kind": "groups", "groups": groups, "each": each, "question": question}
    raise CardRefused(f"{kind!r} is not a card kind (word, sentence, numberLine or groups)")


def _number_line(
    from_number: int | None,
    to_number: int | None,
    start: int | None,
    hops: list[int],
    question: str,
    working: bool = True,
) -> messages.Message:
    if from_number is None or to_number is None or start is None or not question:
        raise CardRefused("a numberLine card needs from, to, start and a question")
    numbers = [from_number, to_number, start, *hops]
    if any(abs(n) > MAX_LINE_NUMBER for n in numbers):
        raise CardRefused(f"numbers must stay within {MAX_LINE_NUMBER} either way")
    if not 0 < to_number - from_number <= MAX_LINE_SPAN:
        raise CardRefused(f"the line must run 1 to {MAX_LINE_SPAN} from start to end")
    if len(hops) > MAX_HOPS:
        raise CardRefused(f"at most {MAX_HOPS} hops")
    position = start
    if not from_number <= position <= to_number:
        raise CardRefused(f"start {start} is off the line {from_number} to {to_number}")
    for hop in hops:
        position += hop
        if not from_number <= position <= to_number:
            raise CardRefused(
                f"a hop lands on {position}, off the line {from_number} to {to_number}"
            )
    return {
        "kind": "numberLine",
        "from": from_number,
        "to": to_number,
        "start": start,
        "hops": list(hops),
        "working": working,
        "question": question,
    }
