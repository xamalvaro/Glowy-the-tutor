import asyncio
from collections.abc import AsyncIterable, AsyncIterator
from typing import Any

import numpy as np
import pytest
from livekit import rtc
from livekit.agents import AgentSession, LanguageCode, llm, stt
from livekit.agents.types import APIConnectOptions
from livekit.agents.voice import io
from numpy.typing import NDArray

from glowy_agent import messages
from glowy_agent.sounds import SoundEars, SoundMeter, is_note
from glowy_agent.tools import Toolbox
from glowy_agent.tutor import GlowyAgent
from test_placement import Recorder, ScriptedLLM, make_sheet

RATE = 24000  # what a LiveKit room gives the agent
Audio = NDArray[Any]
Kind = stt.SpeechEventType


def room(seconds: float, noise: float = 0.0008) -> Audio:
    return np.random.default_rng(1).normal(0, noise, round(RATE * seconds))


def hiss(seconds: float, loud: float = 0.03) -> Audio:
    """Like "sss" or the puff of a "t": noise with the low part taken away."""
    return np.diff(np.random.default_rng(2).normal(0, loud, round(RATE * seconds) + 1))


def hum(seconds: float) -> Audio:
    """Like "mmm": a 200 Hz voice with a few overtones."""
    t = np.arange(round(RATE * seconds)) / RATE
    waves = [0.05 / k * np.sin(2 * np.pi * 200 * k * t) for k in (1, 2, 3)]
    return np.sum(waves, axis=0)


def frames(*parts: Audio) -> list[rtc.AudioFrame]:
    sound = np.concatenate(parts)
    sound = sound + room(len(sound) / RATE)
    pcm = (sound * 32767).clip(-32768, 32767).astype(np.int16)
    size = RATE // 50
    return [
        rtc.AudioFrame(pcm[i : i + size].tobytes(), RATE, 1, size)
        for i in range(0, len(pcm) - size + 1, size)
    ]


@pytest.mark.parametrize(
    ("sounds", "kinds"),
    [
        ([hiss(0.8)], ["long airy"]),
        ([hiss(0.07)], ["short airy"]),
        ([hum(0.8)], ["long voiced"]),
        ([hum(0.12)], ["short voiced"]),
        ([hiss(0.6), room(0.4), hum(0.5), room(0.4), hiss(0.06)], None),  # s, u, t
        ([room(1.0)], []),
        ([hiss(0.01)], []),  # a click
        (
            [hiss(0.08, loud=0.2), hiss(0.3, loud=0.004)],
            ["short airy"],
        ),  # background let in after a "t"
    ],
)
def test_each_kind_of_sound_is_told_apart(sounds: list[Audio], kinds: list[str] | None) -> None:
    meter = SoundMeter()
    for frame in frames(room(1), *sounds, room(1.5)):
        meter.push(frame)
    assert meter.kinds == (["long airy", "long voiced", "short airy"] if kinds is None else kinds)
    assert meter.finished == bool(meter.kinds)


def test_a_steady_noisy_room_is_not_a_sound() -> None:
    meter = SoundMeter()
    for frame in frames(room(5, noise=0.02)):
        meter.push(frame)
    assert meter.kinds == []


def words(kind: Kind, text: str = "") -> stt.SpeechEvent:
    said = [stt.SpeechData(language=LanguageCode("en"), text=text)] if text else []
    return stt.SpeechEvent(kind, alternatives=said)


def heard_by(
    ears: SoundEars, audio: list[rtc.AudioFrame], transcriber: dict[int, stt.SpeechEvent]
) -> list[tuple[Kind, str]]:
    """Run the ears over audio, with a transcriber that says its lines at given frames."""

    async def mic() -> AsyncIterator[rtc.AudioFrame]:
        for frame in audio:
            yield frame

    async def transcribe(sound: AsyncIterable[rtc.AudioFrame]) -> AsyncIterator[stt.SpeechEvent]:
        at = 0
        async for _ in sound:
            if at in transcriber:
                yield transcriber[at]
            at += 1

    async def go() -> list[tuple[Kind, str]]:
        return [
            (e.type, e.alternatives[0].text if e.alternatives else "")
            async for e in ears.listen(mic(), transcribe)
            if isinstance(e, stt.SpeechEvent)
        ]

    return asyncio.run(go())


SSS = frames(room(1), hiss(0.8), room(2))  # 190 frames of 20 ms


def test_a_sound_the_transcriber_ignores_becomes_one_turn() -> None:
    ears = SoundEars(lambda: True)
    ears.wait_for_sound()
    events = heard_by(ears, [*SSS, *SSS], {})
    assert [kind for kind, _ in events] == [
        Kind.START_OF_SPEECH,
        Kind.FINAL_TRANSCRIPT,
        Kind.END_OF_SPEECH,
    ]
    assert is_note(events[1][1]) and "long and airy" in events[1][1]


def test_noises_are_ignored_unless_glowy_asked_for_a_sound_and_it_is_her_turn() -> None:
    assert heard_by(SoundEars(lambda: True), SSS, {}) == []
    talking = SoundEars(lambda: False)
    talking.wait_for_sound()
    assert heard_by(talking, SSS, {}) == []


def test_real_words_win_over_a_note() -> None:
    ears = SoundEars(lambda: True)
    ears.wait_for_sound()
    said = {
        60: words(Kind.START_OF_SPEECH),
        120: words(Kind.FINAL_TRANSCRIPT, "sun"),
        121: words(Kind.END_OF_SPEECH),
    }
    assert [text for _, text in heard_by(ears, SSS, said) if text] == ["sun"]


def test_a_turn_the_transcriber_ends_without_words_gets_the_note_before_its_end() -> None:
    ears = SoundEars(lambda: True)
    ears.wait_for_sound()
    said = {60: words(Kind.START_OF_SPEECH), 170: words(Kind.END_OF_SPEECH)}
    events = heard_by(ears, SSS, said)
    assert [kind for kind, _ in events] == [
        Kind.START_OF_SPEECH,
        Kind.FINAL_TRANSCRIPT,
        Kind.END_OF_SPEECH,
    ]
    assert is_note(events[1][1])


def test_a_broken_transcriber_still_fails_loudly() -> None:
    async def broken(sound: AsyncIterable[rtc.AudioFrame]) -> AsyncIterator[stt.SpeechEvent]:
        async for _ in sound:
            raise ConnectionError("refused")
        yield words(Kind.END_OF_SPEECH)

    async def mic() -> AsyncIterator[rtc.AudioFrame]:
        for frame in SSS:
            yield frame

    async def go() -> None:
        async for _ in SoundEars(lambda: True).listen(mic(), broken):
            pass

    with pytest.raises(ConnectionError):
        asyncio.run(go())


def test_her_screen_never_shows_the_note() -> None:
    ears = SoundEars(lambda: True)
    ears.wait_for_sound()
    note = heard_by(ears, SSS, {})[1][1]
    assert messages.heard(note) == {"type": "heard", "text": "a sound"}


class _DeafStream(stt.RecognizeStream):
    async def _run(self) -> None:
        async for _ in self._input_ch:
            pass


class _DeafSTT(stt.STT[str]):
    """Like Deepgram with a lone "sss": it listens and writes nothing."""

    def __init__(self) -> None:
        super().__init__(capabilities=stt.STTCapabilities(streaming=True, interim_results=True))

    async def _recognize_impl(self, *args: object, **kwargs: object) -> stt.SpeechEvent:
        raise NotImplementedError

    def stream(self, **kwargs: object) -> stt.RecognizeStream:
        return _DeafStream(stt=self, conn_options=APIConnectOptions())


class _Mic(io.AudioInput):
    def __init__(self) -> None:
        super().__init__(label="test mic")
        self.queue: asyncio.Queue[rtc.AudioFrame] = asyncio.Queue()

    async def __anext__(self) -> rtc.AudioFrame:
        return await self.queue.get()


def test_in_a_real_agent_session_glowy_answers_a_lone_sound() -> None:
    model = ScriptedLLM(
        [("listen_for_sound", {}), "[listening] What sound does it make?", "[proud] Nice sound!"]
    )

    async def go() -> list[tuple[str, str]]:
        sheet, _ = make_sheet()
        box = Toolbox(sheet=sheet, publisher=Recorder(), minutes_used=lambda: 1)
        mic = _Mic()
        async with AgentSession[None](
            stt=_DeafSTT(), llm=model, vad=None, turn_detection="stt"
        ) as session:
            session.input.audio = mic
            await session.start(GlowyAgent("Teach.", box, Recorder()))
            await session.run(user_input="ready")
            for frame in SSS:
                mic.queue.put_nowait(frame)

            def said() -> list[tuple[str, str]]:
                items = session.history.items
                return [
                    (i.role, i.text_content or "") for i in items if isinstance(i, llm.ChatMessage)
                ]

            async with asyncio.timeout(10):
                while len(said()) < 4:
                    await asyncio.sleep(0.05)
            return said()

    talk = asyncio.run(go())
    assert talk[2][0] == "user" and is_note(talk[2][1])
    assert talk[3] == ("assistant", "Nice sound!")
