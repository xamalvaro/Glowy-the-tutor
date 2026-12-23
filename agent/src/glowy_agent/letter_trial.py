"""The guardian's test of the letter checker, before she ever meets it (ADR 0009).

Glowy asks for one lone sound after another. For each, the checker says which of two letters it
heard, and the end screen adds up how often it was right. No model, no lesson, nothing saved.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Final

from glowy_agent import messages
from glowy_agent.letters import load_model
from glowy_agent.sounds import Heard

log = logging.getLogger("glowy.letter_trial")

WORDS: Final = {
    "s": "sun",
    "sh": "ship",
    "z": "zoo",
    "f": "fan",
    "v": "van",
    "t": "top",
    "d": "dog",
    "k": "kite",
    "g": "goat",
    "b": "bat",
}
# The pairs children mix up most, first. Nine pairs from both sides take about four minutes.
TESTED: Final = ("s/sh", "b/d", "t/k", "f/v", "d/g", "s/z", "b/g", "t/d", "k/g")
WAIT_S: Final = 12.0  # then move on: it didn't hear anything
READ_S: Final = 1.5  # what he heard stays up this long, before the next question clears it
LIGHTSTICKS: Final = 10  # as many as the crowd on screen can hold

Say = Callable[[str], Awaitable[None]]


def questions() -> list[tuple[str, str]]:
    """(sound to make, sound it could be mixed up with): every pair from one side, then the other,
    so the same sounds aren't asked for back to back."""
    model = load_model()
    pairs = [(a, b) for a, b in (pair.split("/") for pair in TESTED) if model.can_compare(a, b)]
    return pairs + [(b, a) for a, b in pairs]


@dataclass
class LetterTrial:
    publisher: messages.Publisher
    say: Say
    wait_for_sound: Callable[[str, str], None]
    wait_s: float = WAIT_S
    read_s: float = READ_S
    right: int = 0
    unsure: int = 0
    leaned_right: int = 0  # of the unsure ones
    silent: int = 0
    mixed_up: list[str] = field(default_factory=list)
    _heard: asyncio.Queue[Heard | None] = field(default_factory=asyncio.Queue)  # None: a pause
    _playing: asyncio.Event = field(default_factory=asyncio.Event)
    _pauses: int = 0

    def __post_init__(self) -> None:
        self._playing.set()

    def set_paused(self, on: bool) -> None:
        """Hold the test where it is. On resume the question that was cut off is asked again."""
        if on:
            self._pauses += 1
            self._playing.clear()
            self._heard.put_nowait(None)  # stop waiting for a sound: the microphone is off
        else:
            self._playing.set()

    def on_heard(self, heard: Heard) -> None:
        self._heard.put_nowait(heard)

    async def run(self) -> None:
        await self._say_intro()
        asked = questions()
        for number, (letter, other) in enumerate(asked, 1):
            heard = await self._ask(letter, other)
            if heard is None:
                self.silent += 1
                await self.publisher.send({"type": "heard", "text": "nothing"})
            else:
                await self.publisher.send(self._mark(heard))
            lit = number * LIGHTSTICKS // len(asked)
            await self.publisher.send(messages.progress(lit, LIGHTSTICKS))
            await asyncio.sleep(self.read_s)
        await self._until_playing()  # the end screen waits for her too
        log.info("letter trial: %s", self.win())

    async def _until_playing(self) -> None:
        while not self._playing.is_set():  # it can be paused again before this wakes up
            await self._playing.wait()

    async def _say_intro(self) -> None:
        pauses = -1
        while pauses != self._pauses:  # cut off by a pause: say it again
            await self._until_playing()
            pauses = self._pauses
            await self.say(
                "Let's test my ears. I'll ask for one sound at a time. Make just the sound, not "
                "the word."
            )

    async def _ask(self, letter: str, other: str) -> Heard | None:
        """Ask for one sound, again after each pause. None when no sound came."""
        word = WORDS[letter]
        while True:
            await self._until_playing()
            while not self._heard.empty():
                self._heard.get_nowait()  # one that came in too late for the last question
            text = f"{letter}\u2002as in {word}"
            await self.publisher.send(messages.card({"kind": "sentence", "text": text}))
            self.wait_for_sound(letter, other)
            await self.say(f"Make the first sound in {word}.")
            try:
                heard = await asyncio.wait_for(self._heard.get(), self.wait_s)
            except TimeoutError:
                return None
            if heard is not None:
                return heard

    def _mark(self, heard: Heard) -> messages.Message:
        # Only measurements: no audio and no words. Without them a poor result can't be explained.
        log.info(
            "asked %s or %s: %s, %.2f for %s, sounds: %s",
            *(heard.asked, heard.other, heard.verdict, heard.chance, heard.asked),
            "; ".join(heard.kinds),
        )
        if heard.verdict == "asked":
            self.right += 1
            text = heard.asked
        elif heard.verdict == "other":
            self.mixed_up.append(f"{heard.asked} as {heard.other}")
            text = heard.other
        else:
            self.unsure += 1
            self.leaned_right += heard.chance > 0.5
            likely = heard.asked if heard.chance > 0.5 else heard.other
            text = f"not sure, maybe {likely}"
        return {"type": "heard", "text": text}

    async def finish_saving(self) -> None:
        """Nothing is saved."""

    def win(self) -> str:
        """The line on the end screen."""
        total = self.right + len(self.mixed_up) + self.unsure + self.silent
        if not total:
            return "No sounds tested yet."
        parts = [f"Right on {self.right} of {total} sounds"]
        if self.mixed_up:
            parts.append(f"wrong on {len(self.mixed_up)} ({', '.join(self.mixed_up)})")
        if self.unsure:
            parts.append(f"not sure on {self.unsure} ({self.leaned_right} leaned the right way)")
        if self.silent:
            parts.append(f"heard nothing on {self.silent}")
        return ", ".join(parts) + "."
