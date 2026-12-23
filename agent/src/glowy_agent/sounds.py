"""Hearing a letter sound ("sss", "t") that isn't a word (ADR 0008).

Speech-to-text only writes words, so a lone sound came back as nothing and Glowy kept waiting.
While Glowy is waiting for a sound, `SoundEars` measures her microphone too. If the transcriber
stays silent about what she said, it puts a short note in her turn: how long the sound was and
whether her voice was in it. It never claims to know which letter it was. Audio is measured in
memory, a hundredth of a second at a time, and never kept or sent anywhere.
"""

import asyncio
from collections import deque
from collections.abc import AsyncIterable, AsyncIterator, Callable
from dataclasses import dataclass
from typing import Final, Literal

import numpy as np
from livekit import rtc
from livekit.agents import LanguageCode, stt, utils
from numpy.typing import NDArray

from glowy_agent.letters import Sound, Verdict, load_model

NOTE_START: Final = "(She made a sound, not a word:"

STEP_S: Final = 0.01
WINDOW_S: Final = 0.03
LOUDER_DB: Final = 10.0  # this far above the room's own noise counts as a sound
# Browsers mute the background, but let it through for about 0.3 s after each sound. That tail is
# far quieter than the sound itself, and would turn a "t" into something long.
TAIL_DB: Final = 25.0
QUIETEST_DB: Final = -58.0  # nothing below this counts, however quiet the room is
FLOOR_STEPS: Final = 300  # the room's noise is judged over the last 3 s
MIN_SOUND_S: Final = 0.03  # a "t" is tiny; anything shorter is a click
JOIN_S: Final = 0.08  # a dip this short is still the same sound
LONG_S: Final = 0.25
DONE_S: Final = 1.2  # this much quiet after a sound means she has finished
MAX_SOUNDS: Final = 6
# A breath or a bump of the desk is far quieter than the sound she makes on purpose.
FAINT_DB: Final = 15.0
# His own voice can still be ringing out of her speakers when her turn starts.
ECHO_S: Final = 0.4
# A voice is mostly low and a hiss mostly high. Voiced when the low side is this much louder.
# Measured on 2,400 letter sounds cut from recorded words: right for about 93 in 100.
VOICED_DB: Final = 6.0
TUNED_AT_HZ: Final = 16000

Kind = Literal["long airy", "short airy", "long voiced", "short voiced"]
_LIKE: Final[dict[Kind, str]] = {
    "long airy": "long and airy with no voice in it, like s, f, sh, th or h",
    "short airy": "a short puff with no voice in it, like t, p, k or ch",
    "long voiced": "long with her voice in it, like m, n, l, r, v, z or a vowel",
    "short voiced": "short with her voice in it, like b, d, g, j or a quick vowel",
}


def is_note(text: str) -> bool:
    return text.startswith(NOTE_START)


@dataclass(frozen=True)
class Heard:
    """A sound she made. `verdict` is only there when Glowy named two letters to compare."""

    kinds: tuple[Kind, ...]
    asked: str = ""
    other: str = ""
    verdict: Verdict | None = None
    chance: float = 0.5  # that it was the letter asked for
    word: str = ""  # what the transcriber made of it, like "duh"


# Glowy mixes these up himself on a lone sound, so he goes easy and lets a whole word decide. The
# words differ only in the first sound, and both are words, so what she says shows which she read.
HARD_TO_TELL: Final[dict[frozenset[str], str]] = {
    frozenset(("b", "d")): "big and dig, or bad and dad",
    frozenset(("t", "k")): "tap and cap, or tan and can",
    frozenset(("d", "g")): "dot and got, or date and gate",
    frozenset(("b", "g")): "bet and get, or bold and gold",
}
_WORD_NEXT: Final = (
    "{asked} and {other} are hard to tell apart on their own, so warmly accept it. Next, put a "
    "word that starts with {asked} on the screen and have her read it: use a pair like {words}, where "
    "the other sound makes a different word."
)
_LETTER: Final[dict[Verdict, str]] = {
    "asked": "It matches the {asked} you asked for.",
    "other": "It sounds more like {other} than {asked}. Don't say it was wrong: make the {asked} "
    "sound in a word, and let her try once more.",
    "unsure": "Which letter it was isn't clear, so accept it if the kind of sound fits.",
}


def describe(heard: Heard) -> str:
    """What the tutor reads as her turn."""
    note = f"{NOTE_START} {'; then '.join(_LIKE[kind] for kind in heard.kinds)}."
    if heard.word:
        note += f' It was written down as "{heard.word}".'
    if heard.verdict:
        words = HARD_TO_TELL.get(frozenset((heard.asked, heard.other)))
        line = _WORD_NEXT if words and heard.verdict != "asked" else _LETTER[heard.verdict]
        note += " " + line.format(asked=heard.asked, other=heard.other, words=words)
    return note + ")"


def _decibels(samples: NDArray[np.float32]) -> float:
    return float(10 * np.log10(np.mean(samples**2) + 1e-10))


class SoundMeter:
    """Finds separate sounds in the audio it is given. Time is counted in audio, not on a clock."""

    def __init__(self) -> None:
        self._rate = 0
        self._waiting: NDArray[np.float32] = np.zeros(0, np.float32)
        # Two measures of loudness, each with its own floor: "mmm" is all low, "sss" all high.
        self._floors: tuple[deque[float], deque[float]] = (
            deque(maxlen=FLOOR_STEPS),
            deque(maxlen=FLOOR_STEPS),
        )
        self.reset()

    def reset(self) -> None:
        """Forget the sounds so far, but not how noisy the room is."""
        self.kinds: list[Kind] = []
        self.quiet_s = 0.0
        self.sounds: list[Sound] = []  # with the audio, until the next reset
        self._steps: list[tuple[float, float]] = []  # loudness, and low minus high
        self._newest: list[NDArray[np.float32]] = []

    @property
    def rate(self) -> int:
        return self._rate

    @property
    def finished(self) -> bool:
        return bool(self.kinds) and self.quiet_s >= DONE_S

    def push(self, frame: rtc.AudioFrame) -> None:
        if frame.sample_rate != self._rate:
            self._rate = frame.sample_rate
            self._waiting = np.zeros(0, np.float32)
        samples = np.frombuffer(frame.data, np.int16).astype(np.float32) / 32768
        if frame.num_channels > 1:
            samples = samples.reshape(-1, frame.num_channels).mean(axis=1)
        audio = np.concatenate([self._waiting, samples])
        step, size = int(self._rate * STEP_S), int(self._rate * WINDOW_S)
        at = 0
        while at + size <= len(audio):
            self._measure(audio[at : at + size], step)
            at += step
        self._waiting = audio[at:]

    def _measure(self, window: NDArray[np.float32], step: int) -> None:
        newest = window[-step - 1 :]
        low = _decibels(newest - window.mean())
        # The change from sample to sample drops rumble. Scaled so any sample rate reads the same.
        high = _decibels(np.diff(newest) * (self._rate / TUNED_AT_HZ))
        louder = [self._is_louder(*pair) for pair in zip((low, high), self._floors, strict=True)]
        if any(louder):
            if not self._steps:
                self._newest = [window[:-step]]  # the moment before, so a "t" keeps its start
            self._steps.append((max(low, high), low - high))
            self._newest.append(window[-step:])
            self.quiet_s = 0.0
            return
        self.quiet_s += STEP_S
        if self._steps and self.quiet_s >= JOIN_S:
            self._close()

    def _is_louder(self, level: float, floor: deque[float]) -> bool:
        room = sorted(floor)[len(floor) // 5] if floor else level
        floor.append(level)
        return level > max(room + LOUDER_DB, QUIETEST_DB)

    def _close(self) -> None:
        steps, self._steps = self._steps, []
        newest, self._newest = self._newest, []
        peak = max(level for level, _ in steps)
        tilts = [tilt for level, tilt in steps if level >= peak - TAIL_DB]
        length = len(tilts) * STEP_S
        if length < MIN_SOUND_S or len(self.kinds) >= MAX_SOUNDS:
            return
        share = float(np.mean(np.array(tilts) >= VOICED_DB))
        self.sounds.append(Sound(np.concatenate(newest), share, peak))
        voiced = share >= 0.5
        if length >= LONG_S:
            self.kinds.append("long voiced" if voiced else "long airy")
        else:
            self.kinds.append("short voiced" if voiced else "short airy")


class SoundEars:
    """Sits beside the transcriber. Words always win: a note is only added when there are none."""

    def __init__(
        self, her_turn: Callable[[], bool], on_heard: Callable[[Heard], None] = lambda _: None
    ) -> None:
        self._her_turn = her_turn
        self._on_heard = on_heard
        self._meter = SoundMeter()
        self._waiting_for_sound = False
        self._in_turn = False  # the transcriber has heard speech start, and not yet end
        self._letters = ("", "")
        self._turn_s = 0.0

    def wait_for_sound(self, asked: str = "", other: str = "") -> None:
        """Name two letters to also hear which of them it was. Only pairs the model is good at."""
        self._letters = (asked, other)
        self._meter.reset()
        self._waiting_for_sound = True

    async def listen(
        self,
        audio: AsyncIterable[rtc.AudioFrame],
        transcribe: Callable[[AsyncIterable[rtc.AudioFrame]], AsyncIterable[stt.SpeechEvent | str]],
    ) -> AsyncIterator[stt.SpeechEvent | str]:
        """The transcriber's events, plus a turn of our own for a sound it didn't write down."""
        events = utils.aio.Chan[stt.SpeechEvent | str]()

        async def measured() -> AsyncIterator[rtc.AudioFrame]:
            async for frame in audio:
                note = self._hear(frame)
                if note is not None:
                    events.send_nowait(stt.SpeechEvent(stt.SpeechEventType.START_OF_SPEECH))
                    events.send_nowait(note)
                    events.send_nowait(stt.SpeechEvent(stt.SpeechEventType.END_OF_SPEECH))
                yield frame

        async def pump() -> None:
            try:
                async for event in transcribe(measured()):
                    note = self._words(event)
                    if note is not None:
                        events.send_nowait(note)
                    events.send_nowait(event)
            finally:
                events.close()

        pumping = asyncio.create_task(pump())
        try:
            async for event in events:
                yield event
            await pumping  # a transcriber that failed must still fail loudly
        finally:
            await utils.aio.cancel_and_wait(pumping)

    def _hear(self, frame: rtc.AudioFrame) -> stt.SpeechEvent | None:
        if not self._her_turn():
            self._meter.reset()  # his own voice from her speakers is not her answer
            self._turn_s = 0.0
            return None
        self._turn_s += frame.samples_per_channel / frame.sample_rate
        if self._turn_s <= ECHO_S:
            return None
        # Measured on every turn of hers, so the room's own noise is known before the first sound.
        self._meter.push(frame)
        if not self._waiting_for_sound:
            self._meter.reset()
            return None
        if self._in_turn or not self._meter.finished:
            return None
        return self._take_note()

    def _words(self, event: stt.SpeechEvent | str) -> stt.SpeechEvent | None:
        """Follow the transcriber. Returns a note when it ends a turn without any words."""
        if isinstance(event, str):
            return None
        if event.type == stt.SpeechEventType.START_OF_SPEECH:
            self._in_turn = True
        elif event.type == stt.SpeechEventType.FINAL_TRANSCRIPT:
            words = event.alternatives[0].text.split() if event.alternatives else []
            one = len(words) == 1 and len(self._meter.kinds) == 1
            if self._waiting_for_sound and one and all(self._letters):
                # "duh" for d: one stray word may well be the sound, so check the letter too.
                event.alternatives[0].text = self._take_text(words[0].strip(".,!?"))
            elif words:
                self._waiting_for_sound = False
        elif event.type == stt.SpeechEventType.END_OF_SPEECH:
            self._in_turn = False
            if self._waiting_for_sound and self._meter.kinds:
                return self._take_note()
        return None

    def _take_text(self, word: str = "") -> str:
        meter, (asked, other) = self._meter, self._letters
        verdict: Verdict | None = None
        chance = 0.5
        if asked and other:
            loudest = max(sound.loudest for sound in meter.sounds)
            clear = [s for s in meter.sounds if s.loudest >= loudest - FAINT_DB]
            answer = load_model().compare(clear, meter.rate, asked, other)
            verdict, chance = answer.verdict, answer.chance
        heard = Heard(tuple(meter.kinds), asked, other, verdict, chance, word)
        self._waiting_for_sound = False
        meter.reset()
        self._on_heard(heard)
        return describe(heard)

    def _take_note(self) -> stt.SpeechEvent:
        text = self._take_text()
        return stt.SpeechEvent(
            stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language=LanguageCode("en"), text=text, confidence=1.0)],
        )
