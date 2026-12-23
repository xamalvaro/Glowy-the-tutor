"""The letter checker and the guardian's trial of it (ADR 0009)."""

import asyncio
from collections.abc import Callable

import numpy as np
import pytest
from livekit.agents import AgentSession, stt

from glowy_agent import letters, tutor
from glowy_agent.letter_trial import WORDS, LetterTrial, questions
from glowy_agent.letters import Answer, LetterModel, PairModel, Sound, Verdict, load_model
from glowy_agent.sounds import HARD_TO_TELL, Heard, SoundEars, describe, is_note
from glowy_agent.tools import Toolbox
from glowy_agent.tutor import GlowyAgent
from test_placement import Recorder, ScriptedLLM, make_sheet
from test_sounds import SSS, Kind, frames, heard_by, hiss, hum, room, words


def hiss_at(low: float, high: float, rate: int = 24000, seconds: float = 0.6) -> letters.Floats:
    """Noise between two pitches: "s" sits high, "sh" lower."""
    noise = np.fft.rfft(np.random.default_rng(3).normal(0, 1, round(rate * seconds)))
    pitch = np.fft.rfftfreq(round(rate * seconds), 1 / rate)
    noise[(pitch < low) | (pitch > high)] *= 0.02
    sound = np.fft.irfft(noise)
    return np.asarray(sound / np.abs(sound).max() * 0.2, np.float32)


def airy(audio: letters.Floats, loudest: float = -20) -> Sound:
    return Sound(audio, 0.0, loudest)


@pytest.mark.parametrize("rate", [16000, 24000, 48000])
def test_the_shipped_model_knows_s_from_sh(rate: int) -> None:
    model = load_model()
    s, sh = airy(hiss_at(4500, 7800, rate)), airy(hiss_at(1800, 5000, rate))
    assert model.compare([s], rate, "s", "sh").verdict == "asked"
    assert model.compare([s, s, s], rate, "s", "sh").verdict == "asked"
    assert model.compare([s], rate, "sh", "s").verdict == "other"
    assert model.compare([sh], rate, "sh", "s").verdict == "asked"


def test_a_sound_with_the_wrong_voice_is_never_called_a_letter() -> None:
    humming = Sound(np.asarray(hum(0.6), np.float32), 1.0, -20)
    model = load_model()
    assert model.compare([humming], 24000, "s", "sh").verdict == "unsure"
    s = airy(hiss_at(4500, 7800))
    assert model.compare([humming, s], 24000, "s", "sh").verdict == "asked"


@pytest.mark.parametrize("extra", ["breath before", "echo of Glowy", "said twice"])
def test_other_noises_in_her_turn_do_not_hide_her_sound(extra: str) -> None:
    """Alvaro's first test: 19 of 20 came back "not sure", because any second noise did that."""
    s = hiss_at(4500, 7800, seconds=0.7)
    before = {
        "breath before": [hiss(0.4, loud=0.002), room(0.3)],
        "echo of Glowy": [hum(0.3), room(0.6)],
        "said twice": [s, room(0.3)],
    }[extra]
    quiet = room(1) if extra != "echo of Glowy" else room(0.02)
    seen: list[Heard] = []
    ears = SoundEars(lambda: True, seen.append)
    ears.wait_for_sound("s", "sh")
    heard_by(ears, frames(quiet, *before, s, room(2)), {})
    assert [h.verdict for h in seen] == ["asked"]


def test_only_pairs_it_is_good_at_can_be_compared() -> None:
    model = load_model()
    assert model.can_compare("s", "sh") and model.can_compare("sh", "s")
    assert not model.can_compare("f", "th")  # too alike, even for people
    assert not model.can_compare("sh", "h")  # wrong in both real tests, and nobody mixes them up
    assert not model.can_compare("s", "s") and not model.can_compare("", "")


def test_it_says_nothing_when_it_is_not_sure(monkeypatch: pytest.MonkeyPatch) -> None:
    zero, one = np.zeros(1, np.float32), np.ones(1, np.float32)
    pair = PairModel("s", "sh", 0.9, zero, one, np.ones((1, 1), np.float32), zero, one, 0.0)
    model = LetterModel({frozenset(("s", "sh")): pair})
    for shape, verdict in ((1.0, "unsure"), (5.0, "asked")):  # 73% sure, 99% sure
        monkeypatch.setattr(letters, "measure", lambda *_, x=shape: np.array([x], np.float32))
        answer = model.compare([airy(one)], 24000, "sh", "s")
        assert answer.verdict == verdict and answer.chance > 0.7


def test_asking_her_to_try_again_needs_more_proof(monkeypatch: pytest.MonkeyPatch) -> None:
    zero, one = np.zeros(1, np.float32), np.ones(1, np.float32)
    pair = PairModel("s", "sh", 0.8, zero, one, np.ones((1, 1), np.float32), zero, one, 0.0)
    model = LetterModel({frozenset(("s", "sh")): pair})
    monkeypatch.setattr(letters, "measure", lambda *_: np.array([2.2], np.float32))  # 90% sh
    assert model.compare([airy(one)], 24000, "sh", "s").verdict == "asked"
    assert model.compare([airy(one)], 24000, "s", "sh").verdict == "unsure"


@pytest.mark.parametrize(
    ("verdict", "says"),
    [
        ("asked", "matches the s"),
        ("other", "more like sh than s. Don't say it was wrong"),
        ("unsure", "isn't clear"),
    ],
)
def test_the_note_carries_the_verdict(
    monkeypatch: pytest.MonkeyPatch, verdict: Verdict, says: str
) -> None:
    monkeypatch.setattr(letters.LetterModel, "compare", lambda *_: Answer(verdict, 0.5))
    seen: list[Heard] = []
    ears = SoundEars(lambda: True, seen.append)
    ears.wait_for_sound("s", "sh")
    note = heard_by(ears, SSS, {})[1][1]
    assert is_note(note) and says in note
    assert [(h.asked, h.other, h.verdict) for h in seen] == [("s", "sh", verdict)]


def test_a_hard_pair_is_accepted_and_a_whole_word_decides() -> None:
    for verdict in ("other", "unsure"):
        note = describe(Heard(("short voiced",), "b", "d", verdict))
        assert "warmly accept it" in note and "big and dig" in note
        assert "sounds more like" not in note
    assert "matches the b" in describe(Heard(("short voiced",), "b", "d", "asked"))
    # A clear pair still gets one more try.
    assert "try once more" in describe(Heard(("long airy",), "s", "sh", "other"))


def test_every_hard_pair_is_one_the_checker_compares() -> None:
    assert load_model().pairs.keys() >= HARD_TO_TELL.keys()


def test_one_stray_word_is_checked_too_but_a_sentence_is_left_alone() -> None:
    def said(text: str) -> dict[int, stt.SpeechEvent]:
        return {
            60: words(Kind.START_OF_SPEECH),
            120: words(Kind.FINAL_TRANSCRIPT, text),
            121: words(Kind.END_OF_SPEECH),
        }

    ears = SoundEars(lambda: True)
    ears.wait_for_sound("s", "sh")
    texts = [text for _, text in heard_by(ears, SSS, said("Yes.")) if text]
    assert len(texts) == 1 and is_note(texts[0]) and 'written down as "Yes"' in texts[0]

    ears.wait_for_sound("s", "sh")
    texts = [text for _, text in heard_by(ears, SSS, said("I feel sad")) if text]
    assert texts == ["I feel sad"]


@pytest.mark.parametrize(("on", "expected"), [(True, ("s", "sh")), (False, ("", ""))])
def test_lessons_compare_letters_only_when_it_is_switched_on(
    monkeypatch: pytest.MonkeyPatch, on: bool, expected: tuple[str, str]
) -> None:
    asked: list[tuple[str, str]] = []
    monkeypatch.setattr(SoundEars, "wait_for_sound", lambda self, a="", b="": asked.append((a, b)))
    model = ScriptedLLM(
        [
            ("listen_for_sound", {"sound": "S", "close_to": "sh"}),
            ("listen_for_sound", {"sound": "f", "close_to": "th"}),
            "Go.",
        ]
    )

    async def go() -> None:
        sheet, _ = make_sheet()
        box = Toolbox(sheet=sheet, publisher=Recorder(), minutes_used=lambda: 1)
        agent = GlowyAgent("Teach.", box, Recorder())
        agent.check_letters = on
        async with AgentSession[None](llm=model) as session:
            await session.start(agent)
            await session.run(user_input="ready")

    asyncio.run(go())
    assert asked == [expected, ("", "")]


def run_trial(answer: Callable[[str, str], Heard | None]) -> tuple[LetterTrial, Recorder]:
    recorder = Recorder()

    async def go() -> LetterTrial:
        async def say(text: str) -> None:
            pass

        def wait_for_sound(asked: str, other: str) -> None:
            heard = answer(asked, other)
            if heard:
                trial.on_heard(heard)

        trial = LetterTrial(recorder, say, wait_for_sound, wait_s=0.01, read_s=0)
        await trial.run()
        return trial

    return asyncio.run(go()), recorder


def test_the_trial_asks_each_pair_from_both_sides_and_adds_up() -> None:
    asked = questions()
    assert ("s", "sh") in asked and ("sh", "s") in asked
    assert all(letter in WORDS for letter, _ in asked)

    verdicts: list[Verdict | None] = ["other", "unsure", None]

    def answer(letter: str, other: str) -> Heard | None:
        verdict = verdicts.pop(0) if verdicts else "asked"
        return Heard(("long airy",), letter, other, verdict) if verdict else None

    trial, recorder = run_trial(answer)
    first = f"{asked[0][0]} as {asked[0][1]}"
    assert trial.win() == (
        f"Right on {len(asked) - 3} of {len(asked)} sounds, wrong on 1 ({first}), "
        "not sure on 1 (0 leaned the right way), heard nothing on 1."
    )
    shown = [m["text"] for m in recorder.sent if m["type"] == "heard"]
    assert len(shown) == len(asked) and shown[0] == asked[0][1] and shown[2] == "nothing"


def test_the_trial_is_its_own_mode() -> None:
    assert tutor.parse_mode('{"mode": "letter_trial"}') == "letter_trial"
    assert tutor.parse_mode('{"mode": "letters"}') == "lesson"
