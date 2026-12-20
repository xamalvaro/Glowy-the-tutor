from pathlib import Path
from typing import Any

import pytest
import yaml

from glowy_agent import privacy
from glowy_agent.privacy import clean_free_text, free_text_is_safe, note_is_safe

CASES: dict[str, Any] = yaml.safe_load(
    (Path(__file__).parent / "privacy_notes.yaml").read_text(encoding="utf-8")
)


@pytest.fixture(autouse=True)
def _learner_name(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LEARNER_NAME", "Mia")


@pytest.mark.parametrize("note", CASES["drop"])
def test_notes_that_must_be_dropped(note: str) -> None:
    assert not note_is_safe(note)


@pytest.mark.parametrize("note", CASES["pass"])
def test_notes_that_must_pass(note: str) -> None:
    assert note_is_safe(note)


def test_the_list_is_big_enough_to_mean_something() -> None:
    assert len(CASES["drop"]) >= 30 and len(CASES["pass"]) >= 10


def test_learner_name_is_blocked_anywhere_and_only_when_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert not note_is_safe("works best when mia is calm.")
    monkeypatch.delenv("LEARNER_NAME")
    assert note_is_safe("works best when mia is calm.")  # no name configured, nothing to block


def test_free_text_check_is_lighter_but_still_catches_private_things() -> None:
    for fine in ("cat", "mom", "dad", "hit", "7 + 8", "mixed up b and d", "10000 + 1", "Sam sat"):
        assert free_text_is_safe(fine), fine
    for bad in ("Mia said it", "her mother", "her teacher", "a@b.co", "call 555-1234", "http://x"):
        assert not free_text_is_safe(bad), bad
    assert clean_free_text("her mother") == "-" and clean_free_text("cat") == "cat"
    assert privacy.PLACEHOLDER == "-"
