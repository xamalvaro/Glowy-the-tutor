"""Trains Glowy's letter checker and writes src/glowy_agent/letters.npz.

    curl -O https://storage.googleapis.com/download.tensorflow.org/data/speech_commands_v0.02.tar.gz
    mkdir words && tar xzf speech_commands_v0.02.tar.gz -C words
    uv run --with scikit-learn python training/train_letters.py words

The sounds are cut from Google's Speech Commands (one-second words from thousands of people,
CC BY 4.0). Of every five speakers, three teach the networks, one sets how sure each must be, and
one is only used for the final numbers. Each sound goes through the same SoundMeter a lesson uses,
half of them after the browser's own noise suppression.
"""

import sys
import wave
import zlib
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from pathlib import Path

import numpy as np
from livekit import rtc
from sklearn.neural_network import MLPClassifier

from glowy_agent.letters import MODEL_PATH, RATE, Floats, PairModel, measure
from glowy_agent.sounds import SoundMeter

START = {
    "s": ("six", "seven", "stop"),
    "t": ("two",),
    "k": ("cat",),
    "f": ("four", "five", "follow", "forward"),
    "th": ("three",),
    "sh": ("sheila",),
    "h": ("happy", "house"),
    "z": ("zero",),
    "v": ("visual",),
    "m": ("marvin",),
    "n": ("no", "nine"),
    "l": ("left", "learn"),
    "r": ("right",),
    "y": ("yes",),
    "w": ("wow", "one"),
    "b": ("bed", "bird", "backward"),
    "d": ("dog", "down"),
    "g": ("go",),
}
MIDDLE = {"a": ("cat",), "e": ("bed",), "i": ("six",), "o": ("dog", "on"), "u": ("up",)}
AIRY = {"s", "t", "k", "f", "th", "sh", "h"}
STOPS = {"t", "k", "b", "d", "g"}
PER_LETTER = 4500
# What a teacher would call close, plus neighbours that children mix up. Not sh/h: it passed on
# recordings, but a real "hhh" was taken for sh in both of the guardian's tests.
CLOSE = (
    "s/sh s/z s/th s/f f/th f/v b/d t/k d/g b/g t/d k/g m/n l/r w/r l/w y/l v/z "
    "a/e e/i i/u a/u a/o o/u b/v n/l m/l t/s d/n b/m"
).split()
MIN_RIGHT = 0.98  # of the answers it gives, on the worse letter of the two
MIN_ANSWERS = 0.4  # of the sounds it hears, or the pair isn't worth having


def read(path: Path) -> Floats:
    with wave.open(str(path)) as file:
        pcm = np.frombuffer(file.readframes(file.getnframes()), np.int16)
    return pcm.astype(np.float32) / 32768


def cut(letter: str, x: Floats, rng: np.random.Generator) -> tuple[Floats, Floats] | None:
    """The letter's part of a recorded word, and the rest of the word after it."""
    hop, size = 80, 320
    count = (len(x) - size) // hop
    if count < 90:
        return None
    frames = np.stack([x[i * hop : i * hop + size] for i in range(count)]) * np.hanning(size)
    power = np.abs(np.fft.rfft(frames, 512)) ** 2
    hz = np.fft.rfftfreq(512, 1 / RATE)
    low = 10 * np.log10(power[:, (hz > 80) & (hz < 900)].sum(1) + 1e-7)
    every = 10 * np.log10(power[:, hz > 150].sum(1) + 1e-7)
    room = np.percentile(every, 10)
    if every.max() - room < 25:
        return None
    voiced = np.flatnonzero(low > low.max() - 15)
    first = int(voiced[0])
    if letter in MIDDLE:
        gaps = np.flatnonzero(np.diff(voiced) > 3)
        last = int(voiced[gaps[0]]) if len(gaps) else int(voiced[-1])
        a, b = first + (last - first) * 0.3, first + (last - first) * 0.75
        return (x[int(a) * hop : int(b) * hop], x[:0]) if b - a >= 10 else None
    if letter in AIRY:
        start = first
        while start > 0 and every[start - 1] > room + 6:
            start -= 1
        # Many people say "tuh" for t, so keep some of the vowel now and then.
        vowel = int(rng.uniform(0, 2400)) if letter in STOPS and rng.random() < 0.4 else 40
        a, b = start * hop, first * hop + vowel
        return (x[a:b], x[b:]) if 480 <= first * hop - a <= 5600 else None
    length = int(rng.uniform(1100, 4000)) if letter in STOPS else 1120
    a = max(0, first * hop - 160)
    return x[a : a + length], x[a + length :]


def hold(x: Floats, seconds: float) -> Floats:
    """Make "s" into "sss": repeat it, lining up the waves so a voice stays a voice."""
    piece = x[len(x) // 6 : len(x) * 5 // 6]
    blend = len(piece) // 3
    out, fade = piece.copy(), np.linspace(0, 1, blend, dtype=np.float32)
    while len(out) < seconds * RATE:
        tail = out[-blend:]
        # How well each spot in the piece carries on from the end of what we have.
        match = np.correlate(piece[:-blend], tail, "valid")
        energy = np.cumsum(np.append(0, piece[:-blend] ** 2))
        k = int(np.argmax(match / np.sqrt(energy[blend:] - energy[:-blend] + 1e-9)))
        out = np.concatenate(
            [out[:-blend], tail * (1 - fade) + piece[k : k + blend] * fade, piece[k + blend :]]
        )
    return out[: int(seconds * RATE)]


def shape(job: tuple[str, Path]) -> tuple[str, int, Floats] | None:
    letter, path = job
    rng = np.random.default_rng(zlib.crc32(f"{letter}{path.name}".encode()))
    parts = cut(letter, read(path), rng)
    if parts is None or len(parts[0]) < 480:
        return None
    x, after = parts
    if letter not in STOPS:
        # Many people say "suh" for s, so let a bit of the word's own vowel follow now and then.
        vowel = after[: int(rng.uniform(0.06, 0.2) * RATE)] if rng.random() < 0.35 else after[:0]
        x = np.concatenate([hold(x, rng.uniform(0.3, 1.0)), vowel])
    start = np.linspace(0, 1, int(rng.uniform(0.002, 0.004 if letter in STOPS else 0.08) * RATE))
    x = x.copy()
    x[: len(start)] *= start
    x[-160:] *= np.linspace(1, 0, 160)
    x *= 10 ** rng.uniform(-1.6, -0.3) / (np.abs(x).max() + 1e-6)
    x = np.concatenate([np.zeros(RATE // 2), x, np.zeros(RATE // 5)])
    x = x + rng.normal(0, 10 ** rng.uniform(-3.8, -2.7), len(x))
    lean = rng.uniform(-0.25, 0.25)  # every microphone leans a little bright or dark
    x = np.append(x[0], x[1:] + lean * x[:-1])
    pcm = (x * 32767).clip(-32768, 32767).astype(np.int16)
    clean = rtc.AudioProcessingModule(noise_suppression=True, high_pass_filter=True)
    meter, suppress = SoundMeter(), rng.random() < 0.5
    for i in range(0, len(pcm) - 159, 160):
        frame = rtc.AudioFrame(pcm[i : i + 160].tobytes(), RATE, 1, 160)
        if suppress:
            clean.process_stream(frame)
        meter.push(frame)
    if not meter.sounds:
        return None
    group = zlib.crc32(path.name.split("_")[0].encode()) % 5
    return letter, group, measure(max((s.audio for s in meter.sounds), key=len), RATE)


def scores(picked: Floats, truth: Floats, sure: float) -> tuple[float, float]:
    """(share right when sure, share answered), each for the worse letter of the pair."""
    answered = np.maximum(picked, 1 - picked) >= sure
    right = (picked > 0.5) == truth
    each = (truth, ~truth)
    if any(not (answered & e).any() for e in each):
        return 0.0, 0.0
    return min(right[answered & e].mean() for e in each), min(answered[e].mean() for e in each)


def main() -> None:
    words = Path(sys.argv[1])
    jobs = []
    for letter, sources in {**START, **MIDDLE}.items():
        paths = [p for word in sources for p in (words / word).glob("*.wav")]
        paths.sort(key=lambda p: zlib.crc32(f"{p.parent.name}{p.name}".encode()))
        jobs += [(letter, p) for p in paths[:PER_LETTER]]
    with ProcessPoolExecutor() as pool:
        made = [m for m in pool.map(shape, jobs, chunksize=100) if m is not None]
    names = np.array([m[0] for m in made])
    group = np.array([m[1] for m in made])
    shapes = np.stack([m[2] for m in made])
    print(f"{len(made)} sounds")
    kept: list[PairModel] = []
    for pair in CLOSE:
        first, second = pair.split("/")
        mine = (names == first) | (names == second)
        learn, tune, final = mine & (group > 1), mine & (group == 1), mine & (group == 0)
        middle, spread = shapes[learn].mean(0), shapes[learn].std(0) + 1e-3
        net = MLPClassifier((48,), alpha=2, early_stopping=True, max_iter=80, random_state=0)
        net.fit((shapes[learn] - middle) / spread, names[learn] == second)
        (weights, out), (bias, out_bias) = net.coefs_, net.intercepts_
        numbers = [np.asarray(n, np.float32) for n in (middle, spread, weights, bias, out[:, 0])]
        model = PairModel(first, second, 0.5, *numbers, float(out_bias[0]))
        picked = {
            id(rows): 1 / (1 + np.exp(-np.array([model.odds_second(s) for s in shapes[rows]])))
            for rows in (tune, final)
        }
        steps = np.arange(0.5, 0.995, 0.005)
        enough = [
            t for t in steps if scores(picked[id(tune)], names[tune] == second, t)[0] >= MIN_RIGHT
        ]
        sure = float(enough[0]) if enough else 1.0
        _, answers = scores(picked[id(tune)], names[tune] == second, sure)
        keep = answers >= MIN_ANSWERS
        kept += [replace(model, sure=sure)] if keep else []
        forced = ((picked[id(final)] > 0.5) == (names[final] == second)).mean()
        right, answered = scores(picked[id(final)], names[final] == second, sure)
        print(
            f"{pair:5} always answering {forced:.0%} | when sure (above {sure:.2f}) right "
            f"{right:.1%}, answers {answered:.0%} {'KEPT' if keep else ''}"
        )
    np.savez_compressed(
        MODEL_PATH,
        pairs=np.array([f"{m.first}/{m.second}" for m in kept]),
        **{
            name: np.array([getattr(m, name) for m in kept], np.float32)
            for name in ("sure", "middle", "spread", "weights", "bias", "out", "out_bias")
        },
    )


if __name__ == "__main__":
    main()
