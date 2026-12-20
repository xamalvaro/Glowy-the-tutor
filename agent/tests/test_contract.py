"""The bodies the agent sends must pass the Apps Script's own validation (apps-script/lib.js).

Mock tests on each side passed while `logResult.errors` was text here and an integer there;
this runs the real validator in Node so that can't happen again.
"""

import asyncio
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import httpx
import pytest

from glowy_agent import messages
from glowy_agent.sheet import SheetClient
from glowy_agent.tools import Toolbox
from glowy_agent.tutor import SessionSummary, save_session

LIB = Path(__file__).resolve().parents[2] / "apps-script" / "lib.js"
NODE = shutil.which("node")


class _Quiet:
    async def send(self, message: messages.Message) -> None:
        return None


def _bodies() -> list[dict[str, Any]]:
    sent: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": True, "row": 2})

    sheet = SheetClient(
        "https://x.test", "s", httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    box = Toolbox(sheet=sheet, publisher=_Quiet(), minutes_used=lambda: 4, session_id="s1")

    async def go() -> None:
        await box.log_result("R-cvc", 7, 10, "", "", "frustrated")
        await box.log_result("M-add-20", 9, 10, "mixed up 6 and 9", "make ten", "easy", wcpm=None)
        await box.log_result("R-cvc", 10, 10, "none", "tapping", "ok", wcpm=48)
        await box.flag_for_alvaro("urgent", "")
        await box.flag_for_alvaro("check_in", "stressed about a test")
        await sheet.log_usage("6f1c22ab-1234-4cde-9f00-0a1b2c3d4e5f", 12, 39)

    asyncio.run(go())
    return sent


@pytest.mark.skipif(NODE is None or not LIB.exists(), reason="needs node and apps-script/lib.js")
def test_every_body_the_agent_sends_passes_the_sheet_validator() -> None:
    script = (
        f"const lib = require({json.dumps(str(LIB))});"
        "const bodies = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "console.log(JSON.stringify(bodies.map((b) => lib.validateRequest(b).error || 'ok')));"
    )
    out = subprocess.run(
        [str(NODE), "-e", script],
        input=json.dumps(_bodies()),
        capture_output=True,
        text=True,
        check=True,
    )
    assert json.loads(out.stdout) == ["ok"] * 6


def _session_body() -> dict[str, Any]:
    sent: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": True, "row": 2})

    sheet = SheetClient(
        "https://x.test", "s", httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    box = Toolbox(sheet=sheet, publisher=_Quiet(), minutes_used=lambda: 4, session_id="s1")
    box.focus_skill_id = "R-cvc"

    async def go() -> None:
        await box.log_attempt("cat", True, True, 0, "none", "tapped sounds")
        await box.log_attempt("dog", True, False, 2, "sound_it_out", "")
        await box.log_attempt("bed", False, False, 3, "picture", "mixed b and d")
        await box.note_moment("breakthrough")
        summary = SessionSummary(
            "6f1c22ab-1234-4cde-9f00-0a1b2c3d4e5f",
            "done",
            12,
            attempts=box.attempts,
            engagement=box.engagement.counts(),
        )
        await save_session(sheet, summary, "R-cvc")
        await sheet.get_profile()

    asyncio.run(go())
    return sent[0]


def _validator_knows(action: str) -> bool:
    if NODE is None or not LIB.exists():
        return False
    script = (
        f"const lib = require({json.dumps(str(LIB))});"
        f"console.log(lib.validateRequest({{action: {json.dumps(action)}}}).error);"
    )
    out = subprocess.run([str(NODE), "-e", script], capture_output=True, text=True, check=True)
    return out.stdout.strip() != "unknown action"


@pytest.mark.skipif(not _validator_knows("logSession"), reason="waiting for ticket 9's logSession")
def test_the_real_log_session_body_passes_the_sheet_validator() -> None:
    body = _session_body()
    script = (
        f"const lib = require({json.dumps(str(LIB))});"
        "const body = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "console.log(JSON.stringify(lib.validateRequest(body)));"
    )
    out = subprocess.run(
        [str(NODE), "-e", script],
        input=json.dumps(body),
        capture_output=True,
        text=True,
        check=True,
    )
    assert json.loads(out.stdout)["ok"] is True
