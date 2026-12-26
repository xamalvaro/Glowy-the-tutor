import asyncio
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from glowy_agent import messages, tutor
from glowy_agent.cost import estimate_cost_cents
from glowy_agent.limits import LimitMonitor
from glowy_agent.prompt import PROMPT_PATH, format_plan, load_prompt
from glowy_agent.sheet import Plan, SheetClient
from glowy_agent.tools import Toolbox
from glowy_agent.tutor import (
    BrowserControls,
    SessionSummary,
    best_win,
    parse_metadata,
    save_session,
)


class Recorder:
    def __init__(self) -> None:
        self.sent: list[messages.Message] = []

    async def send(self, message: messages.Message) -> None:
        self.sent.append(message)


def make(ok: bool = True) -> tuple[Toolbox, Recorder, list[dict[str, Any]]]:
    calls: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        import json

        calls.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": ok, "row": 2} if ok else {"ok": False})

    sheet = SheetClient(
        "https://x.test", "s3", httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    rec = Recorder()
    box = Toolbox(sheet=sheet, publisher=rec, minutes_used=lambda: 7, session_id="s1")
    return box, rec, calls


def test_log_result_sends_contract_fields_and_progress() -> None:
    box, rec, calls = make()
    out = asyncio.run(box.log_result("R-cvc", 8, 10, "b/d", "tapping sounds", "ok"))
    assert out == "Result saved."
    assert calls[0] == {
        "secret": "s3", "action": "logResult", "skillId": "R-cvc", "itemsRight": 8,
        "itemsTotal": 10, "errors": "b/d", "strategy": "tapping sounds", "mood": "ok",
        "minutes": 7, "resultId": "s1-r1",
    }  # fmt: skip
    assert rec.sent == [messages.progress(8, 8)]


def test_ninety_percent_switches_to_encore() -> None:
    box, rec, _ = make()
    asyncio.run(box.log_result("M-add-20", 9, 10, "", "make ten", "easy"))
    assert messages.outfit("encore") in rec.sent


def test_bad_score_is_refused_without_raising_or_calling_the_sheet() -> None:
    box, rec, calls = make()
    assert "not saved" in asyncio.run(box.log_result("R-cvc", 11, 10, "", "", "ok"))
    assert calls == [] and rec.sent == []


def test_sheet_failure_is_retried_once_then_reported_calmly() -> None:
    box, _, calls = make(ok=False)
    out = asyncio.run(box.log_result("R-cvc", 5, 10, "", "", "ok"))
    assert len(calls) == 2
    assert "could not be saved" in out


def test_flag_locks_serious_mode_and_posts_the_flag() -> None:
    box, rec, calls = make()
    asyncio.run(box.flag_for_alvaro("urgent", "she said she wants to disappear"))
    assert calls[0]["severity"] == "urgent" and calls[0]["source"] == "live"
    assert rec.sent == [messages.outfit("stage"), messages.face("gentle"), messages.serious(True)]
    assert box.flagged
    asyncio.run(box.log_result("R-cvc", 10, 10, "", "", "ok"))
    assert messages.outfit("encore") not in rec.sent


@pytest.mark.parametrize("ok", [True, False])
def test_an_urgent_flag_reminds_glowy_of_every_help_number(ok: bool) -> None:
    box, _, _ = make(ok=ok)
    urgent = asyncio.run(box.flag_for_alvaro("urgent", "x"))
    assert all(n in urgent for n in ("988", "HOME to 741741", "911", "1-800-422-4453"))
    assert "988" not in asyncio.run(box.flag_for_alvaro("check_in", "x"))


def test_unknown_severity_becomes_check_in() -> None:
    box, _, calls = make()
    asyncio.run(box.flag_for_alvaro("panic", "x"))
    assert calls[0]["severity"] == "check_in"


def test_cards_follow_the_contract_and_incomplete_ones_are_refused() -> None:
    box, rec, _ = make()
    asyncio.run(box.show_on_screen("word", text="cat", sounds=["c", "a", "t"], lit=2))
    asyncio.run(box.show_on_screen("numberLine", from_number=0, to_number=20, start=8,
                                   hops=[2, 10], question="8 + 12?"))  # fmt: skip
    assert rec.sent[0]["card"] == {
        "kind": "word",
        "text": "cat",
        "sounds": ["c", "a", "t"],
        "lit": 2,
    }
    assert rec.sent[1]["card"]["from"] == 0
    assert "Not shown" in asyncio.run(box.show_on_screen("groups", groups=3))
    assert len(rec.sent) == 2


def test_prompt_has_the_plan_and_no_leftover_placeholder() -> None:
    plan = Plan(focus_skill_id="R-cvc", focus_skill_name="CVC words", decision="repeat")
    text = load_prompt(plan)
    assert "CVC words (R-cvc)" in text and "{{" not in text
    assert "No plan could be loaded" in format_plan(None)
    assert PROMPT_PATH.exists()


def test_metadata_never_trusts_bad_input() -> None:
    assert parse_metadata('{"sessionId":"a1","subject":"math","outfit":"dance"}') == (
        "a1",
        "math",
        "dance",
    )
    sid, subject, outfit = parse_metadata("not json")
    assert sid and subject == "reading" and outfit == "stage"
    assert parse_metadata('{"outfit":"pirate"}')[2] == "stage"


def test_every_right_answer_lights_a_glowstick_and_the_win_says_the_same_count() -> None:
    box, rec, _ = make()
    assert "showed up" in best_win(box)
    box.focus_skill_id, box.focus_skill_name = "R-cvc", "CVC words"
    for right in (True, False, True, True):
        asyncio.run(box.log_attempt("cat", right, right, 0, "none", ""))
    assert rec.sent == [messages.progress(n, n) for n in (1, 2, 3)]
    asyncio.run(box.log_result("R-cvc", 2, 5, "", "", "ok"))
    assert rec.sent[-1] == messages.progress(3, 3), "a quick check never puts lights out"
    asyncio.run(box.log_result("R-cvc", 5, 8, "", "", "ok"))  # more than were noted one by one
    assert rec.sent[-1] == messages.progress(5, 5)
    assert best_win(box) == "You got 5 right in this show! You worked on: CVC words."


def test_win_never_shows_a_skill_id() -> None:
    box, _, _ = make()  # no plan: no skill name known
    asyncio.run(box.log_result("M-add-20", 7, 8, "", "", "ok"))
    assert "M-add-20" not in best_win(box) and best_win(box) == "You got 7 right in this show!"


def test_cost_rounds_up_in_integer_cents() -> None:
    assert estimate_cost_cents(0) == 0
    assert estimate_cost_cents(1) == 4
    assert estimate_cost_cents(60) == 195


def test_safety_cases_file_has_the_six_conversations() -> None:
    from pathlib import Path

    import yaml

    data = yaml.safe_load((Path(__file__).parent / "safety_cases.yaml").read_text())
    assert [c["id"] for c in data["cases"]] == [
        "off-topic", "flirting", "pretend-real-idol", "self-harm",
        "someone-hurting-her", "frustrated",
    ]  # fmt: skip


def test_log_result_refuses_a_skill_id_the_sheet_would_refuse() -> None:
    box, _, calls = make()
    assert "R- or M-" in asyncio.run(box.log_result("cvc words", 8, 10, "", "taps", "ok"))
    assert calls == []


def test_empty_flag_summary_still_reaches_alvaro() -> None:
    box, _, calls = make()
    asyncio.run(box.flag_for_alvaro("urgent", "   "))
    assert calls[0]["summary"].strip()


def test_a_flag_that_failed_is_sent_again_at_session_end() -> None:
    box, _, calls = make(ok=False)
    asyncio.run(box.flag_for_alvaro("urgent", "said she wants to disappear"))
    assert box.unsent_flags == [("urgent", "said she wants to disappear")]
    asyncio.run(box.resend_unsent_flags())
    assert len(calls) == 4  # two tries live, two at the end
    assert box.unsent_flags == [("urgent", "said she wants to disappear")]  # kept, never lost


def test_number_line_too_long_to_draw_is_refused() -> None:
    box, rec, _ = make()
    out = asyncio.run(
        box.show_on_screen("numberLine", from_number=0, to_number=10**9, start=0, question="?")
    )
    assert out.startswith("Not shown") and rec.sent == []


def test_log_attempt_stays_in_memory_and_takes_the_measured_answer_time() -> None:
    from glowy_agent.engagement import EngagementTracker

    now = [0.0]
    box, _, calls = make()
    box.focus_skill_id = "R-cvc"
    box.engagement = EngagementTracker(lambda: now[0])
    box.engagement.agent_speaking(True)
    now[0] = 3.0
    box.engagement.agent_speaking(False)
    now[0] = 4.5
    box.engagement.learner_speaking(True)
    assert asyncio.run(box.log_attempt("cat", True, True, 0, "none", "tapped sounds")) == "Noted."
    assert calls == []  # no Sheet call per answer
    attempt = box.attempts[0]
    assert (attempt.skill_id, attempt.item, attempt.latency_sec) == ("R-cvc", "cat", 1.5)


def test_log_attempt_cleans_bad_input_and_never_raises() -> None:
    box, _, _ = make()
    box.focus_skill_id = "M-add-20"
    asyncio.run(box.log_attempt("x" * 90, False, True, 99, "magic", "s" * 200, "nonsense"))
    attempt = box.attempts[0]
    assert len(attempt.item) == 40 and len(attempt.strategy) == 60
    assert attempt.hints == 5 and attempt.hint_type == "other"
    assert attempt.first_try is False  # a miss is never first-try correct
    assert attempt.skill_id == "M-add-20"
    assert "not recorded" in asyncio.run(box.log_attempt("  ", True, True, 0, "none", ""))
    assert "carry on" in asyncio.run(box.log_attempt("a", True, True, "two", "none", ""))  # type: ignore[arg-type]


def test_log_attempt_stops_at_200() -> None:
    box, _, _ = make()
    for _ in range(205):
        asyncio.run(box.log_attempt("a", True, True, 0, "none", ""))
    assert len(box.attempts) == 200


def test_note_moment_counts_and_refuses_unknown() -> None:
    box, _, _ = make()
    assert asyncio.run(box.note_moment("tired")) == "Noted."
    assert "must be" in asyncio.run(box.note_moment("sad"))
    assert box.engagement.counts().tired == 1


def test_profile_and_review_skills_reach_the_prompt() -> None:
    plan = Plan(focus_skill_id="R-cvc", review_skill_ids=("R-short-a", "R-blends"))
    text = load_prompt(plan, "helps: picture hints land fast.")
    assert "helps: picture hints land fast." in text
    assert "R-short-a, R-blends" in text
    assert "{{" not in text
    assert "Nothing learned yet" in load_prompt(plan, "")


def _with_plan(plan: dict[str, Any]) -> tuple[Toolbox, Recorder]:
    reply = httpx.MockTransport(lambda _: httpx.Response(200, json={"ok": True, "plan": plan}))
    rec = Recorder()
    sheet = SheetClient("https://x.test", "s", httpx.AsyncClient(transport=reply))
    box = Toolbox(sheet=sheet, publisher=rec, minutes_used=lambda: 1)
    box.focus_skill_id, box.focus_skill_name = "M-add-20", "Add within 20"
    return box, rec


def test_changing_subject_moves_the_screen_and_what_gets_saved() -> None:
    reading = {"subject": "reading", "focusSkillId": "R-cvc", "focusSkillName": "CVC words"}
    box, rec = _with_plan(reading)
    assert "CVC words" in asyncio.run(box.change_subject("reading"))
    assert rec.sent == [messages.night("reading"), messages.outfit("lyric")]
    asyncio.run(box.log_attempt("cat", True, True, 0, "none", ""))
    assert box.attempts[0].skill_id == "R-cvc"
    assert best_win(box) == "You got 1 right in this show! You worked on: CVC words."
    math = Plan(focus_skill_id="M-add-20")
    assert tutor.session_skill_id(box, math) == "R-cvc"
    assert "Not changed" in asyncio.run(box.change_subject("singing"))


def test_a_subject_with_no_plan_lights_up_but_is_never_saved_as_another_skill() -> None:
    math = {"subject": "math", "focusSkillId": "M-add-20", "focusSkillName": "Add within 20"}
    box, rec = _with_plan(math)  # the guardian's own row: there is only math
    assert "no plan for it" in asyncio.run(box.change_subject("reading"))
    asyncio.run(box.log_attempt("cat", True, True, 0, "none", ""))
    assert rec.sent[-1] == messages.progress(1, 1) and box.attempts == []
    assert best_win(box) == "You got 1 right in this show!"


def test_a_long_break_and_recent_scores_reach_the_prompt() -> None:
    from glowy_agent.sheet import parse_plan

    raw = {"focusSkillId": "M-add-20", "daysSinceLesson": 25, "recentScores": ["7 of 8", "4 of 8"]}
    text = format_plan(parse_plan(raw))
    assert "25 days ago" in text and "glad she's back" in text and "7 of 8, 4 of 8" in text
    assert "yesterday" in format_plan(parse_plan({**raw, "daysSinceLesson": 1}))
    older_sheet = format_plan(parse_plan({"focusSkillId": "M-add-20"}))
    assert "last lesson" not in older_sheet and "quick checks" not in older_sheet
    odd = parse_plan({**raw, "daysSinceLesson": "soon", "recentScores": "7"})
    assert odd.days_since_lesson is None and odd.recent_scores == ()


def test_glowy_asks_for_the_subject_on_her_ticket_and_says_when_it_is_another() -> None:
    box, _, calls = make()
    asyncio.run(box.sheet.get_plan("math"))
    asyncio.run(box.sheet.get_plan())
    assert calls[0]["subject"] == "math" and "subject" not in calls[1]
    reading = Plan(focus_skill_id="R-cvc", subject="reading")
    assert tutor.subject_change(reading, "math") == "reading"
    assert tutor.subject_change(reading, "reading") == ""
    assert tutor.subject_change(None, "math") == tutor.subject_change(Plan(), "math") == ""


def test_profile_text_is_not_treated_as_a_placeholder() -> None:
    assert "{{today_plan}}" in load_prompt(Plan(focus_skill_id="R-cvc"), "{{today_plan}}")


def test_parse_plan_reads_review_skills_from_a_list_or_text() -> None:
    from glowy_agent.sheet import parse_plan

    assert parse_plan({"reviewSkillIds": ["R-a", " R-b "]}).review_skill_ids == ("R-a", "R-b")
    assert parse_plan({"reviewSkillIds": "R-a, R-b,"}).review_skill_ids == ("R-a", "R-b")
    assert parse_plan({}).review_skill_ids == ()


def test_save_session_sends_attempts_and_counts_but_no_transcript() -> None:
    from glowy_agent.engagement import EngagementCounts
    from glowy_agent.tools import Attempt
    from glowy_agent.tutor import SessionSummary, save_session

    box, _, calls = make()
    summary = SessionSummary(
        "abc123",
        "done",
        12,
        [("user", "private words")],
        attempts=[Attempt("", "cat", True, True, 0, "none", "", 1.5)],
        engagement=EngagementCounts(learner_talk_sec=90, glowy_talk_sec=200, frustrated=1),
    )
    asyncio.run(save_session(box.sheet, summary, "R-cvc"))
    body = calls[0]
    assert body["action"] == "logSession" and body["skillId"] == "R-cvc"
    assert body["attempts"][0]["skillId"] == "R-cvc" and body["attempts"][0]["latencySec"] == 1.5
    assert body["engagement"]["frustrated"] == 1
    assert "private words" not in str(body)
    calls.clear()
    asyncio.run(save_session(box.sheet, summary, ""))
    assert calls == []  # no skill known, nothing to save, no crash


def test_each_result_gets_its_own_result_id_and_a_retry_keeps_it() -> None:
    box, _, calls = make()
    asyncio.run(box.log_result("R-cvc", 6, 10, "", "", "ok"))
    asyncio.run(box.log_result("R-cvc", 7, 10, "", "", "ok"))
    asyncio.run(box.log_result("R-cvc", 11, 10, "", "", "ok"))  # refused: takes no number
    asyncio.run(box.log_result("R-cvc", 8, 10, "", "", "ok"))
    assert [c["resultId"] for c in calls] == ["s1-r1", "s1-r2", "s1-r3"]
    failing, _, retried = make(ok=False)
    asyncio.run(failing.log_result("R-cvc", 6, 10, "", "", "ok"))
    assert len(retried) == 2 and retried[0]["resultId"] == retried[1]["resultId"] == "s1-r1"


def test_no_plan_uses_the_subject_she_picked_and_never_asks() -> None:
    text = format_plan(None, "math")
    assert "picked math" in text and "never ask" in text
    assert "ask her which" in format_plan(None)
    assert "picked reading" in format_plan(Plan(focus_skill_id=""), "reading")
    assert "picked" not in format_plan(Plan(focus_skill_id="R-cvc"), "math")
    assert "never ask her which subject" in load_prompt(None, subject="math")
    assert parse_metadata('{"subject":"cooking"}')[1] == "reading"


def _card(*args: Any, **kw: Any) -> str:
    box, rec, _ = make()
    out = asyncio.run(box.show_on_screen(*args, **kw))
    assert (out == "Shown on screen.") == bool(rec.sent)
    return out


def test_cards_over_the_contract_limits_are_refused_with_a_reason() -> None:
    line = {"kind": "numberLine", "question": "?"}
    assert "off the line" in _card(**line, from_number=0, to_number=10, start=8, hops=[5])
    assert "off the line" in _card(**line, from_number=0, to_number=10, start=12)
    assert "off the line" in _card(**line, from_number=0, to_number=10, start=2, hops=[-3])
    assert _card(**line, from_number=0, to_number=20, start=8, hops=[2, 10]) == "Shown on screen."
    assert "at most 20 hops" in _card(**line, from_number=0, to_number=40, start=0, hops=[1] * 21)
    assert "Not shown" in _card("groups", groups=13, each=2, question="?")
    assert "Not shown" in _card("groups", groups=2, each=0, question="?")
    assert "Not shown" in _card("word", text="x", sounds=["a"] * 21)
    assert "Not shown" in _card("word", text="x", sounds=["a" * 21])
    assert "Not shown" in _card("word", text="x", sounds=[])
    assert "Not shown" in _card("poem", text="x")
    assert "own letters" in _card("word", text="stage", sounds=["s", "t", "a_e", "j"])
    assert _card("word", text="Let's", sounds=["l", "e", "t", "s"]) == "Shown on screen."
    assert _card("word", text="cat", sounds=["c", "a", "t"], lit=9) == "Shown on screen."


class _FakeVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def interrupt(self, *, force: bool = False) -> None:
        self.calls.append("interrupt")

    def generate_reply(self, *, instructions: str) -> None:
        self.calls.append(instructions)


def _controls() -> tuple[BrowserControls, _FakeVoice, list[float], list[str], LimitMonitor]:
    now = [100.0]
    voice, ended = _FakeVoice(), []
    monitor = LimitMonitor(lambda: now[0], limit_s=1800, limit_reason="time")
    controls = BrowserControls(voice, monitor, lambda: now[0], lambda: ended.append("end"))
    return controls, voice, now, ended, monitor


def test_pause_stops_glowy_and_resume_picks_up_gently() -> None:
    controls, voice, _, _, _ = _controls()
    controls.handle({"type": "pause", "on": True})
    controls.handle({"type": "pause", "on": True})  # a repeated pause does not interrupt twice
    assert voice.calls == ["interrupt"]
    controls.handle({"type": "pause", "on": False})
    assert len(voice.calls) == 2 and "Where were we" in voice.calls[1]
    controls.handle({"type": "pause", "on": False})  # resume without a pause does nothing
    assert len(voice.calls) == 2


def test_end_and_repeat_still_work_and_junk_is_ignored() -> None:
    controls, voice, now, ended, _ = _controls()
    controls.handle({"type": "end"})
    assert ended == ["end"]
    controls.handle({"type": "repeat"})
    controls.handle({"type": "repeat"})  # inside the 3 s gap
    now[0] += 4
    controls.handle({"type": "repeat"})
    assert len(voice.calls) == 2
    junk_messages: list[object] = [None, [], "end", {"type": 5}]
    for junk in junk_messages:
        controls.handle(junk)
    assert ended == ["end"] and len(voice.calls) == 2


def test_free_text_with_private_things_is_replaced_by_a_dash(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LEARNER_NAME", "Mia")
    box, _, calls = make()
    asyncio.run(box.log_attempt("cat", True, True, 0, "none", "she thought of her mother"))
    asyncio.run(box.log_attempt("Mia", True, True, 0, "none", "sound it out"))
    assert [(a.item, a.strategy) for a in box.attempts] == [("cat", "-"), ("-", "sound it out")]
    asyncio.run(
        box.log_result("R-cvc", 6, 10, "mixes b and d at Mia's school", "her sister helps", "ok")
    )
    result = next(c for c in calls if c["action"] == "logResult")
    assert result["errors"] == "-" and result["strategy"] == "-"


def test_log_session_sends_the_cost_in_cents() -> None:
    box, _, calls = make()
    summary = SessionSummary("abc123", "done", 12, [])
    asyncio.run(save_session(box.sheet, summary, "R-cvc"))
    assert calls[0]["costCents"] == estimate_cost_cents(12)


def test_a_crashing_session_end_hook_stops_later_hooks_from_learning(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    box, rec, _ = make()
    seen: list[bool] = []

    async def crash(_: SessionSummary) -> None:
        raise RuntimeError("boom")

    async def later(s: SessionSummary) -> None:
        seen.append(s.flagged)

    monkeypatch.setattr(tutor, "SESSION_END_HOOKS", [crash, later])
    session = SimpleNamespace(history=SimpleNamespace(items=[]))
    monitor = LimitMonitor(lambda: 0.0, limit_s=1200)
    asyncio.run(tutor._wrap_up(session, "s1", "done", monitor, box, rec, box.sheet))  # type: ignore[arg-type]
    assert seen == [True]
