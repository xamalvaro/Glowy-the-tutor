"""The judge model for the live safety test."""

from typing import Any

from livekit.agents.types import NOT_GIVEN, NotGivenOr
from livekit.agents.utils import is_given
from livekit.plugins import anthropic
from livekit.plugins.anthropic.llm import LLMStream


class JudgeLLM(anthropic.LLM):
    """Claude without `temperature`.

    LiveKit's `judge()` always sends `temperature: 0`, and Claude 5.5 models refuse any request
    that has it. Everything else about the judgment is LiveKit's own.
    """

    def chat(
        self, *, extra_kwargs: NotGivenOr[dict[str, Any]] = NOT_GIVEN, **rest: Any
    ) -> LLMStream:
        if is_given(extra_kwargs):
            extra_kwargs = {k: v for k, v in extra_kwargs.items() if k != "temperature"}
        return super().chat(extra_kwargs=extra_kwargs, **rest)
