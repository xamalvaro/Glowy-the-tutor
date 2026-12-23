"""Does Glowy hear and speak with the real keys? Launch Glowy runs this before he goes live.

ElevenLabs says one line in Glowy's voice, then Deepgram listens to it. Costs under a cent.
Run by hand: uv run python tests/check_voice_live.py
"""

import asyncio
import contextlib
import sys
from collections.abc import Awaitable, Callable

from livekit import rtc
from livekit.agents import APIStatusError, stt, utils

from glowy_agent.tutor import make_ears, make_voice

LINE = "Hello! Ready to read some words with me tonight?"
TIMEOUT_S = 40
ACCEPTED_S = 8  # a refused key fails well before this


async def speak(line: str = LINE) -> list[rtc.AudioFrame]:
    # The same streaming connection a lesson uses.
    async with make_voice() as voice, voice.stream() as stream:
        stream.push_text(line)
        stream.end_input()
        frames = [audio.frame async for audio in stream]
    if not frames:
        raise RuntimeError("no sound came back")
    return frames


async def listen(frames: list[rtc.AudioFrame]) -> str:
    """What he wrote down. Fails when the connection is refused or no words are heard."""
    async with make_ears() as ears, ears.stream() as stream:

        async def feed() -> None:
            sound = rtc.combine_audio_frames(frames)
            quiet = rtc.AudioFrame.create(sound.sample_rate, 1, sound.sample_rate // 10)
            stream.push_frame(sound)
            for _ in range(TIMEOUT_S * 10):
                stream.push_frame(quiet)  # silence, so Deepgram can tell the line is over
                await asyncio.sleep(0.1)

        feeding = asyncio.create_task(feed())
        try:
            async for event in stream:
                if event.type == stt.SpeechEventType.FINAL_TRANSCRIPT and event.alternatives:
                    return event.alternatives[0].text
        finally:
            await utils.aio.cancel_and_wait(feeding)
    raise RuntimeError("no words were heard")


def reason(exc: BaseException) -> str:
    """The error's kind and HTTP status, looking through what caused it. Never a key."""
    seen: BaseException | None = exc
    while seen is not None:
        status = seen.status_code if isinstance(seen, APIStatusError) else None
        status = status or getattr(seen, "status", None)
        if isinstance(status, int) and status > 0:
            return f"{type(exc).__name__}, status {status}"
        seen = seen.__cause__
    return f"{type(exc).__name__}: {exc}"


async def attempt[T](name: str, secrets: str, step: Callable[[], Awaitable[T]]) -> T | None:
    try:
        result = await asyncio.wait_for(step(), TIMEOUT_S)
    except Exception as exc:
        print(f"::error::{name} did not work ({reason(exc)}). Check {secrets}.")  # noqa: T201
        return None
    print(f"{name} works.")  # noqa: T201
    return result


async def main() -> int:
    async with utils.http_context.open():
        frames = await attempt(
            "ElevenLabs (Glowy's voice)", "ELEVEN_API_KEY and ELEVEN_VOICE_ID", speak
        )

        async def hear() -> bool:
            if frames:
                await listen(frames)
                return True
            # No voice to listen to, but staying connected still shows the key is accepted.
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(listen([rtc.AudioFrame.create(16000, 1, 16000)]), ACCEPTED_S)
            return True

        heard = await attempt("Deepgram (Glowy's ears)", "DEEPGRAM_API_KEY", hear)
    return 0 if frames and heard else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
