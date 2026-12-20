import asyncio
import json
from types import SimpleNamespace
from typing import Any

import httpx

from glowy_agent import after_check, profile_update, tutor
from glowy_agent.engagement import EngagementCounts
from glowy_agent.sheet import SheetClient
from glowy_agent.tools import Attempt
from glowy_agent.tutor import SessionSummary

NOTES = [
    {"id": "n1", "section": "helps", "text": "Picture hints work.", "strength": 2, "locked": False},
    {"id": "n2", "section": "avoid", "text": "Long lists tire her.", "strength": 3, "locked": True},
]


class FakeClaude:
    def __init__(self, replies: list[str | Exception]) -> None:
        self.replies = replies
        self.calls: list[dict[str, Any]] = []
        self.messages = self

    async def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return SimpleNamespace(content=[SimpleNamespace(type="text", text=reply)])


def make_sheet() -> tuple[SheetClient, list[dict[str, Any]]]:
    calls: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append(body)
        if body["action"] == "getProfile":
            return httpx.Response(200, json={"ok": True, "notes": NOTES, "rendered": ""})
        return httpx.Response(200, json={"ok": True, "applied": 1, "skipped": []})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return SheetClient("https://x.test", "s3", client), calls


def attempt(correct: bool = True, hint_type: str = "picture") -> Attempt:
    return Attempt("R-cvc", "cat", correct, correct, 1, hint_type, "", 3.0)


def summary(attempts: int = 4, flagged: bool = False) -> SessionSummary:
    return SessionSummary(
        "abc",
        "done",
        12,
        [("user", "yeah"), ("assistant", "Great job!")],
        attempts=[attempt() for _ in range(attempts)],
        engagement=EngagementCounts(learner_talk_sec=60, glowy_talk_sec=120),
        flagged=flagged,
    )


def run(claude: FakeClaude, s: SessionSummary) -> list[dict[str, Any]]:
    sheet, calls = make_sheet()
    asyncio.run(profile_update.ProfileUpdater(sheet, claude).run(s))
    return calls


def reply(*ops: dict[str, str]) -> str:
    return json.dumps({"ops": list(ops)})


def test_normal_session_sends_valid_ops_with_the_notes_and_numbers() -> None:
    good = {"op": "add", "section": "helps", "text": "Picture hints work well for her."}
    claude = FakeClaude([reply(good, {"op": "strengthen", "id": "n1"})])
    calls = run(claude, summary())
    assert [c["action"] for c in calls] == ["getProfile", "updateProfile"]
    assert calls[1]["sessionId"] == "abc"
    assert calls[1]["ops"] == [good, {"op": "strengthen", "id": "n1"}]
    asked = claude.calls[0]
    assert asked["model"] == "claude-sonnet-5-5"
    content = asked["messages"][0]["content"]
    assert "n1 [helps]" in content and "picture: 4 tries, 4 right after" in content


def test_flagged_or_short_session_makes_no_call_at_all() -> None:
    for s in (summary(flagged=True), summary(attempts=2)):
        claude = FakeClaude([reply()])
        assert run(claude, s) == []
        assert claude.calls == []


def test_banned_notes_locked_ids_and_unknown_ids_are_filtered_out() -> None:
    bad = [
        {"op": "add", "section": "helps", "text": "Her mom reads with her at night."},
        {"op": "add", "section": "talk", "text": "She said 'I do not want to do this now'."},
        {"op": "add", "section": "helps", "text": "Call 555 12345 for help."},
        {"op": "add", "section": "helps", "text": "Email her at a@b.co."},
        {"op": "add", "section": "feelings", "text": "Likes music."},
        {"op": "add", "section": "helps", "text": "x" * 141},
        {"op": "remove", "id": "n2"},  # locked
        {"op": "remove", "id": "zzz"},  # unknown
    ]
    ok = {"op": "add", "section": "watch", "text": "Mixes up b and d."}
    calls = run(FakeClaude([reply(*bad, ok)]), summary())
    assert calls[1]["ops"] == [ok]
    only_bad = run(FakeClaude([reply(*bad)]), summary())
    assert [c["action"] for c in only_bad] == ["getProfile"]  # nothing safe left, no write


def test_bad_json_is_retried_once_then_skipped_without_raising() -> None:
    claude = FakeClaude(["sorry", ValueError("boom")])
    calls = run(claude, summary())
    assert len(claude.calls) == 2
    assert [c["action"] for c in calls] == ["getProfile"]
    ok = {"op": "weaken", "id": "n1"}
    retry = FakeClaude([RuntimeError("down"), reply(ok)])
    assert run(retry, summary())[1]["ops"] == [ok]


def test_at_most_ten_ops_are_sent() -> None:
    ops = [
        {"op": "add", "section": "helps", "text": f"Idea {chr(97 + i)} works."} for i in range(12)
    ]
    assert len(run(FakeClaude([reply(*ops)]), summary())[1]["ops"]) == 10


def test_after_check_flag_stops_the_updater() -> None:
    class Flagger:
        messages: Any

        def __init__(self) -> None:
            self.messages = self

        async def create(self, **_: Any) -> Any:
            text = '{"severity": "check_in", "summary": "Worried."}'
            return SimpleNamespace(content=[SimpleNamespace(type="text", text=text)])

    sheet, _ = make_sheet()
    s = summary()
    asyncio.run(after_check.AfterCheck(sheet, Flagger()).run(s))
    claude = FakeClaude([reply()])
    assert run(claude, s) == []
    assert claude.calls == []


def test_updater_skips_the_session_when_the_profile_cannot_be_read() -> None:
    calls: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": False, "error": "busy"})

    sheet = SheetClient(
        "https://x.test", "s3", httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    claude = FakeClaude([reply({"op": "add", "section": "helps", "text": "Picture hints work."})])
    asyncio.run(profile_update.ProfileUpdater(sheet, claude).run(summary()))
    assert claude.calls == [] and all(c["action"] == "getProfile" for c in calls)


def test_hook_is_registered_after_the_after_check() -> None:
    hooks = tutor.SESSION_END_HOOKS
    assert hooks.index(profile_update.run) > hooks.index(after_check.run)
