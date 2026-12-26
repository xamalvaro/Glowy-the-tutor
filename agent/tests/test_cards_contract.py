"""Every card `build_card` makes must pass the browser's own zod (web/src/lesson/messages.ts).

Before this, the agent told the model "Shown on screen" while the browser threw the card away
(QA10). This feeds real `build_card` output through the real schema in Node, the same way
test_contract.py does for the Apps Script, and the reverse: cards the agent refuses must be
ones the contract forbids, so the two sides cannot drift apart unnoticed.
"""

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from glowy_agent import messages
from glowy_agent.tools import CardRefused, build_card

TESTS = Path(__file__).resolve().parent
WEB = TESTS.parents[1] / "web"
MESSAGES_TS = WEB / "src" / "lesson" / "messages.ts"
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(
    NODE is None or not MESSAGES_TS.exists() or not (WEB / "node_modules" / "zod").exists(),
    reason="needs node and web/ dependencies (npm ci in web/)",
)

# (arguments to build_card, ...) in the order of its signature: kind, text, sounds, lit, from,
# to, start, hops, question, groups, each.
_: Any = None
GOOD: list[tuple[Any, ...]] = [
    ("word", "cat", ["c", "a", "t"], 2, _, _, _, _, "", _, _),
    ("word", "a" * 400, ["a" * 20] * 20, 99, _, _, _, _, "", _, _),
    ("sentence", "The cat sat.", _, 0, _, _, _, _, "", _, _),
    ("numberLine", "", _, 0, 0, 20, 8, [2, 10], "8 + 12?", _, _),
    ("numberLine", "", _, 0, -1000, -800, -1000, [200], "?", _, _),
    ("numberLine", "", _, 0, 0, 200, 0, [10] * 20, "?", _, _),
    ("numberLine", "", _, 0, 0, 10, 8, [-3, -5], "?", _, _),
    ("numberLine", "", _, 0, 0, 20, 8, [2], "8 + 5?", _, _, False),
    ("groups", "", _, 0, _, _, _, _, "3 groups of 4?", 12, 12),
    ("groups", "", _, 0, _, _, _, _, "?", 1, 1),
]
BAD: list[tuple[Any, ...]] = [
    ("word", "x", ["a"] * 21, 0, _, _, _, _, "", _, _),
    ("word", "x", ["a" * 21], 0, _, _, _, _, "", _, _),
    ("word", "stage", ["s", "t", "a_e", "j"], 0, _, _, _, _, "", _, _),
    ("word", "x", [], 0, _, _, _, _, "", _, _),
    ("numberLine", "", _, 0, 0, 10, 8, [5], "?", _, _),
    ("numberLine", "", _, 0, 0, 10, 0, [1] * 21, "?", _, _),
    ("numberLine", "", _, 0, 0, 1000, 0, _, "?", _, _),
    ("numberLine", "", _, 0, 10, 0, 5, _, "?", _, _),
    ("numberLine", "", _, 0, 0, 2000, 0, _, "?", _, _),
    ("groups", "", _, 0, _, _, _, _, "?", 13, 2),
    ("groups", "", _, 0, _, _, _, _, "?", 2, 13),
    ("groups", "", _, 0, _, _, _, _, "?", 0, 2),
]


def _browser_accepts(cards: list[messages.Message]) -> list[bool]:
    script = (
        f"const {{ parseAgentMessage }} = await import({json.dumps(MESSAGES_TS.as_uri())});"
        "const msgs = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "const enc = new TextEncoder();"
        "console.log(JSON.stringify(msgs.map((m) =>"
        " parseAgentMessage(enc.encode(JSON.stringify(m))) !== null)));"
    )
    out = subprocess.run(
        [
            str(NODE),
            "--input-type=module",
            "--import",
            (TESTS / "ts_alias_loader.mjs").as_uri(),
            "-e",
            script.replace("require('fs')", "(await import('node:fs'))"),
        ],
        input=json.dumps(cards),
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "GLOWY_WEB_SRC": str(WEB / "src")},
        cwd=WEB,
    )
    result: list[bool] = json.loads(out.stdout)
    return result


def test_every_card_the_agent_builds_passes_the_browsers_zod() -> None:
    cards = [messages.card(build_card(*args)) for args in GOOD]
    assert _browser_accepts(cards) == [True] * len(GOOD)


def test_the_other_messages_pass_the_browsers_zod_too() -> None:
    sent = [messages.night("math"), messages.progress(12, 12), messages.end("done", "Nice.")]
    assert _browser_accepts(sent) == [True] * len(sent)
    assert _browser_accepts([messages.night("cooking")]) == [False]


def test_a_card_the_browser_would_drop_is_refused_by_the_agent_first() -> None:
    for args in BAD:
        with pytest.raises(CardRefused):
            build_card(*args)


def test_the_check_really_catches_a_card_the_browser_drops() -> None:
    too_many_groups = {
        "type": "card",
        "card": {"kind": "groups", "groups": 13, "each": 2, "question": "?"},
    }
    assert _browser_accepts([too_many_groups]) == [False]
