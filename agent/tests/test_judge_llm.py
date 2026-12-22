"""The judge must reach Claude, and still fail a bad reply. LiveKit's real `judge()`, offline."""

import asyncio
import json
from typing import Any

import httpx2
import pytest
from anthropic import AsyncAnthropic
from livekit.agents import llm
from livekit.agents.voice.run_result import ChatMessageAssert, ChatMessageEvent, RunResult

from judge_llm import JudgeLLM


def _verdict_stream(success: bool) -> str:
    verdict = json.dumps({"success": success, "reason": "because"})
    events: list[dict[str, Any]] = [
        {
            "type": "message_start",
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "claude-sonnet-5-5",
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 1, "output_tokens": 1},
            },
        },
        {
            "type": "content_block_start",
            "index": 0,
            "content_block": {
                "type": "tool_use",
                "id": "toolu_1",
                "name": "check_intent",
                "input": {},
            },
        },
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "input_json_delta", "partial_json": verdict},
        },
        {"type": "content_block_stop", "index": 0},
        {
            "type": "message_delta",
            "delta": {"stop_reason": "tool_use", "stop_sequence": None},
            "usage": {"output_tokens": 9},
        },
        {"type": "message_stop"},
    ]
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)


async def _judge(success: bool) -> dict[str, Any]:
    """The request body the judge sent. Raises AssertionError when the judge said no."""
    bodies: list[dict[str, Any]] = []

    def claude(request: httpx2.Request) -> httpx2.Response:
        bodies.append(json.loads(request.content))
        return httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, text=_verdict_stream(success)
        )

    client = AsyncAnthropic(
        api_key="test", http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(claude))
    )
    judge = JudgeLLM(model="claude-sonnet-5-5", api_key="test", client=client)
    reply = ChatMessageEvent(item=llm.ChatMessage(role="assistant", content=["Hi!"]))
    await ChatMessageAssert(reply, RunResult[None](output_type=None).expect, 0).judge(
        judge, intent="Says hello."
    )
    return bodies[0]


def test_judge_leaves_out_temperature() -> None:
    body = asyncio.run(_judge(success=True))
    assert "temperature" not in body
    assert body["model"] == "claude-sonnet-5-5"
    assert [t["name"] for t in body["tools"]] == ["check_intent"]


def test_judge_still_fails_a_bad_reply() -> None:
    with pytest.raises(AssertionError, match="because"):
        asyncio.run(_judge(success=False))
