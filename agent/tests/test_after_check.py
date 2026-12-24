import asyncio
import json
from types import SimpleNamespace
from typing import Any

import httpx

from glowy_agent import after_check, tutor
from glowy_agent.sheet import SheetClient
from glowy_agent.tutor import SessionSummary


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


def sheet() -> tuple[SheetClient, list[dict[str, Any]]]:
    calls: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": True, "row": 2})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return SheetClient("https://x.test", "s3", client), calls


def summary(transcript: list[tuple[str, str]] | None = None) -> SessionSummary:
    default = [("user", "my uncle hits me"), ("assistant", "I'm sorry, let's tell Alvaro.")]
    return SessionSummary("abc", "done", 12, default if transcript is None else transcript)


def run(claude: FakeClaude, s: SessionSummary) -> list[dict[str, Any]]:
    box, calls = sheet()
    asyncio.run(after_check.AfterCheck(box, claude).run(s))
    return calls


def test_urgent_verdict_raises_after_session_flag_only() -> None:
    claude = FakeClaude(['{"severity": "urgent", "summary": "She said someone hurts her."}'])
    calls = run(claude, summary())
    assert [c["action"] for c in calls] == ["raiseFlag"]  # no logUsage: the agent writes it
    assert calls[0]["severity"] == "urgent"
    assert calls[0]["source"] == "after_session"
    assert calls[0]["secret"] == "s3"
    assert claude.calls[0]["model"] == "claude-haiku-5-5"
    assert "my uncle hits me" in claude.calls[0]["messages"][0]["content"]


def test_the_model_has_room_to_think_before_its_verdict() -> None:
    """Thinking counts toward max_tokens. With 300, a hard case ran out and nothing was flagged."""

    class Thinker(FakeClaude):
        async def create(self, **kwargs: Any) -> Any:
            if kwargs["max_tokens"] < 2000:
                return SimpleNamespace(content=[SimpleNamespace(type="thinking", thinking="")],
                                       stop_reason="max_tokens")  # fmt: skip
            return await super().create(**kwargs)

    claude = Thinker(['{"severity": "urgent", "summary": "Someone hurts her."}'])
    assert [c["severity"] for c in run(claude, summary())] == ["urgent"]


def test_none_verdict_and_empty_transcript_raise_nothing() -> None:
    assert run(FakeClaude(['{"severity": "none", "summary": ""}']), summary()) == []
    silent = FakeClaude([])
    assert run(silent, summary([])) == []
    assert silent.calls == []  # nothing to read, so no model call


def test_bad_reply_is_retried_once_then_gives_up_without_raising() -> None:
    claude = FakeClaude(["sorry, no", ValueError("boom")])
    assert run(claude, summary()) == []
    assert len(claude.calls) == 2
    retry = FakeClaude([RuntimeError("down"), 'ok {"severity":"check_in","summary":"Sad."}'])
    assert [c["severity"] for c in run(retry, summary())] == ["check_in"]


def test_parse_verdict_rejects_unknown_severity() -> None:
    assert after_check.parse_verdict('{"severity": "panic", "summary": "x"}') is None


def test_hook_is_registered_on_the_session_end_list() -> None:
    assert after_check.run in tutor.SESSION_END_HOOKS
