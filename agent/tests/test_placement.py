"""The sound check, from the outside: where she ends up, what is saved, and what she never hears."""

import asyncio
import json
import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from livekit.agents import AgentSession, llm
from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS

from glowy_agent import messages
from glowy_agent.placement import PARTS, TOP_SKILL, PlacementRun, Question
from glowy_agent.prompt import PROMPT_PATH, load_placement_prompt
from glowy_agent.sheet import Placement, SheetClient, parse_placement
from glowy_agent.tools import Toolbox, build_card
from glowy_agent.tutor import GlowyAgent, PlacementAgent, open_placement, parse_mode

LIB = Path(__file__).resolve().parents[2] / "apps-script" / "lib.js"
NODE = shutil.which("node")


class Recorder:
    def __init__(self) -> None:
        self.sent: list[messages.Message] = []

    async def send(self, message: messages.Message) -> None:
        self.sent.append(message)


def make_sheet(fail: int = 0, reply: dict[str, Any] | None = None) -> tuple[SheetClient, list[Any]]:
    """A Sheet that refuses the first `fail` requests, then keeps every body it accepts."""
    saved: list[Any] = []
    left = [fail]

    def handler(request: httpx.Request) -> httpx.Response:
        if left[0] > 0:
            left[0] -= 1
            return httpx.Response(200, json={"ok": False})
        saved.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": True, **(reply or {})})

    http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return SheetClient("https://x.test", "s", http), saved


QUESTIONS = {
    q.say: (part.skill_id, q) for ps in PARTS.values() for part in ps for q in part.questions
}


async def play(run: PlacementRun, knows: Callable[[str], bool], limit: int = 200) -> list[str]:
    """Answer every question: right when she knows the skill, "don't know" when not."""
    heard = [await run.show_question()]
    number = 1
    while not run.done and number <= limit:
        skill, question = next(v for say, v in QUESTIONS.items() if f'"{say}"' in heard[-1])
        heard.append(await run.save_answer(number, question.answer if knows(skill) else None))
        number += 1
    await run.finish_saving()
    return heard


def starts(saved: list[Any]) -> list[str]:
    return [b["startSkillId"] for b in saved if "startSkillId" in b]


def test_she_starts_on_the_first_skill_she_misses_in_each_subject() -> None:
    sheet, saved = make_sheet()
    over: list[bool] = []
    known = {"R-sounds", "R-cvc", "M-count-20"}

    async def go() -> PlacementRun:
        run = PlacementRun(Placement(), Recorder(), "s1", sheet, lambda: over.append(True))
        await play(run, known.__contains__)
        return run

    run = asyncio.run(go())
    assert starts(saved) == ["R-blends", "M-add-10"]
    assert [b["skillId"] for b in saved] == [
        "R-sounds", "R-cvc", "R-blends", "M-count-20", "M-add-10",
    ]  # fmt: skip
    assert saved[2]["missed"] == "chip, stamp"
    assert run.answered == 4 + 4 + 2 + 4 + 2
    assert over == [True]


def test_knowing_everything_starts_at_the_top_and_still_fits_in_one_show() -> None:
    sheet, saved = make_sheet()

    async def go() -> int:
        run = PlacementRun(Placement(), Recorder(), "s1", sheet)
        await play(run, lambda _: True)
        return run.answered

    answered = asyncio.run(go())
    assert starts(saved) == [TOP_SKILL["reading"], TOP_SKILL["math"]]
    assert answered <= 60  # 18 minutes before the warning, at about 18 seconds each


def test_one_slip_in_a_part_is_forgiven() -> None:
    sheet, saved = make_sheet()

    async def go() -> None:
        run = PlacementRun(Placement(), Recorder(), "s1", sheet)
        await run.show_question()
        await run.save_answer(1, 99)
        for number, q in enumerate(PARTS["reading"][0].questions[1:], 2):
            await run.save_answer(number, q.answer)
        await run.finish_saving()

    asyncio.run(go())
    assert (saved[0]["right"], saved[0]["asked"]) == (4, 5)
    assert "startSkillId" not in saved[0]


def test_the_next_visit_carries_on_where_she_stopped() -> None:
    reply = {
        "reading": {"checked": ["R-sounds", "R-cvc"], "startSkillId": "R-cvc"},
        "math": {"checked": ["M-count-20"], "startSkillId": None},
    }
    sheet, _ = make_sheet(reply=reply)
    screen = Recorder()

    async def go() -> PlacementRun:
        run = await open_placement("sound_check", sheet, screen, "s2")
        assert run is not None
        await run.show_question()
        return run

    run = asyncio.run(go())
    assert run.resuming and run.subject == "math"
    assert screen.sent[-1] == messages.card(PARTS["math"][1].questions[0].card)


def test_a_finished_check_means_a_normal_lesson_and_so_does_any_other_mode() -> None:
    done = {
        "reading": {"checked": ["R-cvc"], "startSkillId": "R-cvc"},
        "math": {"checked": ["M-add-10"], "startSkillId": "M-add-10"},
    }
    sheet, _ = make_sheet(reply=done)
    assert asyncio.run(open_placement("sound_check", sheet, Recorder(), "s")) is None
    assert asyncio.run(open_placement("lesson", sheet, Recorder(), "s")) is None
    assert [parse_mode(m) for m in ('{"mode":"sound_check"}', '{"mode":"x"}', "", "[]", "{")] == [
        "sound_check", "lesson", "lesson", "lesson", "lesson",
    ]  # fmt: skip


def test_the_guardians_trial_run_saves_nothing() -> None:
    sheet, saved = make_sheet()

    async def go() -> None:
        run = await open_placement("sound_check_trial", sheet, Recorder(), "s")
        assert run is not None
        await play(run, lambda _: True)

    asyncio.run(go())
    assert saved == []


def test_nothing_glowy_is_told_gives_away_whether_she_was_right() -> None:
    async def replies(answer_right: bool) -> list[str]:
        run = PlacementRun(Placement(), Recorder(), "s", None)
        await run.show_question()
        first = PARTS["reading"][0].questions[0]
        return [await run.save_answer(1, first.answer if answer_right else None)]

    assert asyncio.run(replies(True)) == asyncio.run(replies(False))


def test_the_same_answer_saved_twice_counts_once() -> None:
    async def go() -> tuple[int, str]:
        run = PlacementRun(Placement(), Recorder(), "s", None)
        await run.save_answer(1, 2)
        return run.answered, await run.save_answer(1, 2)

    answered, reply = asyncio.run(go())
    assert answered == 1
    assert "already saved" in reply and "Question 2" in reply


def test_a_sheet_hiccup_loses_no_part_and_keeps_their_order() -> None:
    # Every call tries twice, so three refusals also cost the first part one whole round.
    sheet, saved = make_sheet(fail=3)

    async def go() -> None:
        run = PlacementRun(Placement(), Recorder(), "s1", sheet)
        await play(run, lambda skill: skill in {"R-sounds", "M-count-20"})

    asyncio.run(go())
    assert [b["skillId"] for b in saved] == ["R-sounds", "R-cvc", "M-count-20", "M-add-10"]


def test_when_the_sheet_cannot_save_her_answers_the_guardian_is_told_them() -> None:
    """An old copy of the Sheet's code knows flags but not the sound check."""
    flags: list[Any] = []

    def old_sheet(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if body["action"] != "raiseFlag":
            return httpx.Response(200, json={"ok": False, "error": "unknown action"})
        flags.append(body)
        return httpx.Response(200, json={"ok": True, "row": 2})

    http = httpx.AsyncClient(transport=httpx.MockTransport(old_sheet))

    async def go() -> None:
        run = await open_placement(
            "sound_check", SheetClient("https://x.test", "s", http), Recorder(), "s1"
        )
        assert run is not None
        await play(run, lambda skill: skill in {"R-sounds", "M-count-20"})

    asyncio.run(go())
    [flag] = flags
    assert flag["severity"] == "check_in"
    assert "R-cvc 0 of 2 (start at R-cvc)" in flag["summary"]
    assert "M-add-10 0 of 2 (start at M-add-10)" in flag["summary"]
    assert len(flag["summary"]) <= 1000


def test_a_trial_says_on_the_end_screen_that_nothing_was_saved() -> None:
    assert "nothing was saved" in PlacementRun(Placement(), Recorder(), "s", None).win()
    assert "Nothing goes on her records" in load_placement_prompt(trial=True)
    assert "TRIAL" not in load_placement_prompt()


def test_every_question_is_fair() -> None:
    for subject, parts in PARTS.items():
        for part in parts:
            assert len(part.questions) == 5
            for q in part.questions:
                _check(subject, q)


def _check(subject: str, q: Question) -> None:
    if q.card["kind"] == "groups":  # inside the limits the browser enforces
        build_card("groups", "", None, 0, None, None, None, None,
                   q.card["question"], q.card["groups"], q.card["each"])  # fmt: skip
        assert q.answer == q.card["groups"] * q.card["each"]
        return
    if subject == "reading":
        options = [line.split("\u2002")[1] for line in q.card["text"].split("\n")]
        assert len(set(options)) == 3
        assert options[q.answer - 1] == q.label
        spoken = q.say.lower()
        if "which one says" in spoken:
            assert f"says {q.label.lower()}?" in spoken, q
        return
    text = q.card["text"].replace("\u2212", "-").replace("\u00d7", "*").replace("$", "")
    if "=" not in text and "?" not in text and any(op in text for op in "+-*"):
        assert eval(text) == q.answer, q


@pytest.mark.skipif(NODE is None or not LIB.exists(), reason="needs node and apps-script/lib.js")
def test_the_sheet_knows_the_same_ladder_and_accepts_every_body() -> None:
    sheet, saved = make_sheet()

    async def go() -> None:
        await play(PlacementRun(Placement(), Recorder(), "s1", sheet), lambda _: True)
        await play(PlacementRun(Placement(), Recorder(), "s1", sheet), lambda _: False)
        await sheet.get_placement()

    asyncio.run(go())
    script = (
        f"const lib = require({json.dumps(str(LIB))});"
        "const bodies = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "const ids = (s) => lib.LADDER[s].map((x) => x[0]);"
        "console.log(JSON.stringify({ reading: ids('reading'), math: ids('math'),"
        " errors: bodies.map((b) => lib.validateRequest(b).error).filter(Boolean) }));"
    )
    out = subprocess.run(
        [str(NODE), "-e", script],
        input=json.dumps(saved),
        capture_output=True,
        text=True,
        check=True,
    )
    known = json.loads(out.stdout)
    assert known.pop("errors") == []
    assert known == {s: [p.skill_id for p in ps] + [TOP_SKILL[s]] for s, ps in PARTS.items()}


def test_the_prompt_carries_the_tutors_safety_rules_word_for_word() -> None:
    prompt = load_placement_prompt()
    tutor = PROMPT_PATH.read_text(encoding="utf-8")
    assert "{{" not in prompt
    assert tutor[tutor.index("\nSAFETY") :].strip() in prompt
    assert tutor[tutor.index("\nBOUNDARIES") : tutor.index("\nSAFETY")].strip() in prompt


def test_an_odd_reply_from_the_sheet_means_nothing_is_checked_yet() -> None:
    placement = parse_placement({"ok": True, "reading": "?", "math": {"checked": None}})
    assert not any(placement.checked.values()) and placement.start == {}


class ScriptedLLM(llm.LLM[Any]):
    """Stands in for Claude: each turn makes the next call in `calls`, or says a line."""

    def __init__(self, turns: list[tuple[str, dict[str, Any]] | str]) -> None:
        super().__init__()
        self.turns = turns

    def chat(self, *, chat_ctx: llm.ChatContext, tools: Any = None, **_: Any) -> llm.LLMStream:
        return _Scripted(self, chat_ctx=chat_ctx, tools=tools or [],
                         conn_options=DEFAULT_API_CONNECT_OPTIONS)  # fmt: skip


class _Scripted(llm.LLMStream):
    async def _run(self) -> None:
        assert isinstance(self._llm, ScriptedLLM)
        turn = self._llm.turns.pop(0) if self._llm.turns else "[happy] EXTRA TURN"
        if isinstance(turn, str):
            delta = llm.ChoiceDelta(role="assistant", content=turn)
        else:
            call = llm.FunctionToolCall(
                name=turn[0], arguments=json.dumps(turn[1]), call_id=f"c{len(self._llm.turns)}"
            )
            delta = llm.ChoiceDelta(role="assistant", tool_calls=[call])
        self._event_ch.send_nowait(llm.ChatChunk(id="x", delta=delta))


def test_after_the_last_answer_he_says_nothing_more_until_the_goodbye() -> None:
    model = ScriptedLLM([("save_answer", {"question_number": 2})])

    async def go() -> list[str]:
        sheet, _ = make_sheet()
        almost = Placement({"math": frozenset({"M-count-20"})}, {"reading": "R-cvc"})
        run = PlacementRun(almost, Recorder(), "s", None)
        await run.save_answer(1, None)
        box = Toolbox(sheet=sheet, publisher=Recorder(), minutes_used=lambda: 1)
        async with AgentSession[None](llm=model) as session:
            await session.start(PlacementAgent(load_placement_prompt(), box, Recorder(), run))
            await session.run(user_input="I don't know")
            assert run.done
            return [i.text_content or "" for i in session.history.items if i.type == "message"]

    assert asyncio.run(go()) == ["I don't know"]


def test_in_a_real_agent_session_the_tools_work_and_stopping_leaves_room_for_the_goodbye() -> None:
    screen = Recorder()
    over: list[bool] = []
    model = ScriptedLLM(
        [
            ("show_question", {}),
            "[happy] Which letter does the word sun start with?",
            ("save_answer", {"question_number": 1, "answer": 2}),
            "[listening] Got it. Next one.",
            ("stop_sound_check", {}),
        ]
    )

    async def go() -> list[str]:
        sheet, _ = make_sheet()
        run = PlacementRun(Placement(), screen, "s", sheet, lambda: over.append(True))
        box = Toolbox(sheet=sheet, publisher=screen, minutes_used=lambda: 1)
        async with AgentSession[None](llm=model) as session:
            await session.start(PlacementAgent(load_placement_prompt(), box, screen, run))
            await session.run(user_input="hi")
            await session.run(user_input="two")
            await session.run(user_input="can we stop")
            return [i.text_content or "" for i in session.history.items if i.type == "message"]

    said = asyncio.run(go())
    cards = [m["card"] for m in screen.sent if m["type"] == "card"]
    assert cards == [q.card for q in PARTS["reading"][0].questions[:2]]
    assert messages.face("listening") in screen.sent
    assert over == [True]
    assert not any("EXTRA TURN" in line for line in said), "he spoke over his own goodbye"


def test_in_a_lesson_bye_closes_the_show_and_a_finished_number_line_drops_its_plus_sign() -> None:
    screen = Recorder()
    over: list[bool] = []
    line = {"kind": "numberLine", "from_number": 0, "to_number": 10, "start": 4, "hops": [3]}
    model = ScriptedLLM(
        [
            ("show_on_screen", {**line, "question": "4 + 3", "working": False}),
            "[proud] Seven!",
            ("end_show", {}),
            "[gentle] I'm staying right here.",
        ]
    )

    async def go() -> list[str]:
        sheet, _ = make_sheet()
        box = Toolbox(sheet=sheet, publisher=screen, minutes_used=lambda: 1)
        agent = GlowyAgent("You are Glowy.", box, screen)
        agent.on_over = lambda: over.append(True)
        async with AgentSession[None](llm=model) as session:
            await session.start(agent)
            await session.run(user_input="seven")
            await session.run(user_input="bye")
            said = [i.text_content or "" for i in session.history.items if i.type == "message"]
            box.flagged = True  # after a safety worry he never closes the show himself
            assert "stays open" in str(await agent.end_show(None))  # type: ignore[arg-type]
            return said

    said = asyncio.run(go())
    assert [m["card"]["working"] for m in screen.sent if m["type"] == "card"] == [False]
    assert over == [True]
    assert not any("staying" in line for line in said), "he spoke over his own goodbye"
