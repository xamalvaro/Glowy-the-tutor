"""Which of two letter sounds was it? (ADR 0009)

Glowy knows the sound he asked for, so this only ever compares it with one other sound, and only
answers when it is sure. Each pair has its own small network, trained by
`training/train_letters.py`, that runs inside the agent: no service, no download, and the audio is
dropped as soon as it is measured.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Final, Literal

import numpy as np
from numpy.typing import NDArray

Floats = NDArray[np.float32]
Verdict = Literal["asked", "other", "unsure"]

MODEL_PATH: Final = Path(__file__).with_name("letters.npz")
RATE: Final = 16000
FRAME: Final = 400  # 25 ms
HOP: Final = 160  # 10 ms
BANDS: Final = 26
FFT: Final = 512
PARTS: Final = ((0, 3), (3, 6), (6, 11))  # the start of a "b" or a "t" is what tells it apart
NEAR_PEAK: Final = 3.5  # in natural log units, about 15 dB: the body of the sound
# "It was the other letter" makes her try again, so it needs more proof than "it matched".
SURE_OF_OTHER: Final = 0.95
STOPS: Final = frozenset({"t", "k", "b", "d", "g"})
NO_VOICE: Final = frozenset({"s", "sh", "th", "f", "h", "t", "k"})  # th as in thumb


@cache
def _bands() -> Floats:
    """Triangles spaced the way ears hear pitch (mel), 100 to 7600 Hz."""
    low, high = (2595 * np.log10(1 + hz / 700) for hz in (100, 7600))
    edges = 700 * (10 ** (np.linspace(low, high, BANDS + 2) / 2595) - 1)
    hz = np.fft.rfftfreq(FFT, 1 / RATE)
    up = (hz - edges[:-2, None]) / (edges[1:-1] - edges[:-2])[:, None]
    down = (edges[2:, None] - hz) / (edges[2:] - edges[1:-1])[:, None]
    return np.asarray(np.maximum(0, np.minimum(up, down)), np.float32)


def _at_rate(audio: Floats, rate: int) -> Floats:
    if rate == RATE:
        return audio
    size = round(len(audio) * RATE / rate)
    spectrum = np.fft.rfft(audio)
    keep = size // 2 + 1
    spectrum = np.pad(spectrum[:keep], (0, max(0, keep - len(spectrum))))
    return (np.fft.irfft(spectrum, size) * (size / len(audio))).astype(np.float32)


def measure(audio: Floats, rate: int) -> Floats:
    """The shape of one sound as numbers. Loudness and length are left out on purpose."""
    audio = _at_rate(audio, rate)
    audio = np.pad(audio, (0, max(0, FRAME + HOP * PARTS[-1][1] - len(audio))))
    count = 1 + (len(audio) - FRAME) // HOP
    frames = np.stack([audio[i * HOP : i * HOP + FRAME] for i in range(count)])
    power = np.abs(np.fft.rfft(frames * np.hanning(FRAME), FFT)) ** 2 @ _bands().T
    loud = power.sum(1)
    body = np.log(loud + 1e-9) > np.log(loud.max() + 1e-9) - NEAR_PEAK
    # A floor far under the peak, so the room's noise doesn't count as part of the sound.
    log = np.log(power + loud.max() * 1e-5 + 1e-9)
    steady = log[body].mean(0)
    level = steady.mean()
    waves = frames - frames.mean(1, keepdims=True)
    spectrum = np.abs(np.fft.rfft(waves, 1024)) ** 2
    lags = np.fft.irfft(spectrum)[:, RATE // 400 : RATE // 75].max(1)
    voicing = lags / ((waves**2).sum(1) + 1e-9)
    starts = [log[a:b].mean(0) - level for a, b in PARTS]
    voiced = [voicing[body].mean(), *(voicing[a:b].mean() for a, b in PARTS)]
    return np.concatenate([steady - level, *starts, voiced]).astype(np.float32)


@dataclass(frozen=True)
class Sound:
    audio: Floats
    voiced: float  # the share of it with her voice in it
    loudest: float  # in decibels


@dataclass(frozen=True)
class Answer:
    verdict: Verdict
    chance: float  # that it was the letter Glowy asked for


@dataclass(frozen=True)
class PairModel:
    """Tells `first` from `second`. `sure` was set on people the network didn't learn from."""

    first: str
    second: str
    sure: float
    middle: Floats
    spread: Floats
    weights: Floats
    bias: Floats
    out: Floats
    out_bias: float

    def odds_second(self, shape: Floats) -> float:
        """Above zero for the second letter, below for the first."""
        hidden = np.maximum(0, (shape - self.middle) / self.spread @ self.weights + self.bias)
        return float(hidden @ self.out + self.out_bias)


@dataclass(frozen=True)
class LetterModel:
    pairs: dict[frozenset[str], PairModel]

    def can_compare(self, asked: str, other: str) -> bool:
        return frozenset((asked, other)) in self.pairs

    def compare(self, sounds: Sequence[Sound], rate: int, asked: str, other: str) -> Answer:
        """One answer for everything she did in her turn. People repeat a sound ("s, s, s") and
        breathe or bump the desk, so noises that can't be either letter are left out first."""
        fitting = [s for s in sounds if _could_be(asked, s) or _could_be(other, s)]
        if not fitting:
            return Answer("unsure", 0.5)
        pair = self.pairs[frozenset((asked, other))]
        odds = [pair.odds_second(measure(s.audio, rate)) for s in fitting]
        mean = np.average(
            odds, weights=[len(s.audio) for s in fitting]
        )  # a click counts for little
        second = float(1 / (1 + np.exp(-mean)))
        chance = second if asked == pair.second else 1 - second
        picked = asked if chance > 0.5 else other
        # A cough or a hum is neither letter, but a network of two would still choose one.
        needed = pair.sure if picked == asked else max(pair.sure, SURE_OF_OTHER)
        if max(chance, 1 - chance) < needed or not any(_could_be(picked, s) for s in fitting):
            return Answer("unsure", chance)
        return Answer("asked" if picked == asked else "other", chance)


def _could_be(letter: str, sound: Sound) -> bool:
    """By her voice alone. "tuh" for t is fine, and so is a little vowel after "sss"."""
    if letter in STOPS:
        return True
    return sound.voiced < 0.8 if letter in NO_VOICE else sound.voiced > 0.2


@cache
def load_model() -> LetterModel:
    with np.load(MODEL_PATH, allow_pickle=False) as saved:
        models = [
            PairModel(
                first=str(name).split("/")[0],
                second=str(name).split("/")[1],
                sure=float(saved["sure"][i]),
                middle=saved["middle"][i],
                spread=saved["spread"][i],
                weights=saved["weights"][i],
                bias=saved["bias"][i],
                out=saved["out"][i],
                out_bias=float(saved["out_bias"][i]),
            )
            for i, name in enumerate(saved["pairs"])
        ]
    return LetterModel({frozenset((m.first, m.second)): m for m in models})
