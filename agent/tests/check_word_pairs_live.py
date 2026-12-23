"""How well does Glowy hear words that differ only in the first sound, like "big" and "dig"?

Glowy goes easy on lone sounds like b and d, and checks the whole word instead (ADR 0009). That
only works if speech-to-text writes the word she really said. ElevenLabs says each word, Deepgram
writes it down, and this prints the result. It is a report: it never stops a launch.
Run by hand: uv run python tests/check_word_pairs_live.py
"""

import asyncio

from livekit.agents import utils

from check_voice_live import listen, reason, speak

PAIRS = (
    *(("big", "dig"), ("bad", "dad"), ("tap", "cap"), ("tan", "can")),
    *(("dot", "got"), ("date", "gate"), ("bet", "get"), ("bold", "gold")),
)
AT_ONCE = 3
WAIT_S = 20


async def heard(word: str, turn: asyncio.Semaphore) -> str:
    async with turn:
        try:
            text = await asyncio.wait_for(listen(await speak(f"{word}.")), WAIT_S)
        except Exception as exc:
            return f"nothing ({reason(exc)})"
    return text.strip(" .,!?").lower()


async def main() -> None:
    turn = asyncio.Semaphore(AT_ONCE)
    async with utils.http_context.open():
        words = [word for pair in PAIRS for word in pair]
        answers = await asyncio.gather(*(heard(word, turn) for word in words))
    partner = {a: b for pair in PAIRS for a, b in (pair, pair[::-1])}
    right = swapped = 0
    for word, answer in zip(words, answers, strict=True):
        right += answer == word.lower()
        swapped += answer == partner[word].lower()
        print(f"{word}: heard {answer}")  # noqa: T201
    print(f"Word pairs: {right} of {len(words)} right, {swapped} heard as the other word.")  # noqa: T201


if __name__ == "__main__":
    asyncio.run(main())
