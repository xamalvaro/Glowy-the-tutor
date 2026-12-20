"""Answer time and talk time, measured from the session's speaking-state events.

A plain state machine over an injected clock (like `limits.py`), so tests drive it with a fake
clock. Only durations are kept, never audio or words.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Final, Literal

Moment = Literal["off_topic", "frustrated", "tired", "breakthrough"]
MOMENTS: Final[tuple[str, ...]] = ("off_topic", "frustrated", "tired", "breakthrough")
MAX_LATENCY_S: Final = 120.0


@dataclass
class EngagementCounts:
    """The `engagement` object of `logSession` (docs/contracts.md, Wave 5)."""

    learner_talk_sec: int = 0
    glowy_talk_sec: int = 0
    off_topic: int = 0
    frustrated: int = 0
    tired: int = 0
    breakthroughs: int = 0

    def to_body(self) -> dict[str, int]:
        return {
            "learnerTalkSec": self.learner_talk_sec,
            "glowyTalkSec": self.glowy_talk_sec,
            "offTopic": self.off_topic,
            "frustrated": self.frustrated,
            "tired": self.tired,
            "breakthroughs": self.breakthroughs,
        }


class EngagementTracker:
    def __init__(self, clock: Callable[[], float]) -> None:
        self._clock = clock
        self._agent_since: float | None = None
        self._learner_since: float | None = None
        self._agent_ended_at: float | None = None
        self._agent_talk = 0.0
        self._learner_talk = 0.0
        self._latency: float | None = None
        self._moments = dict.fromkeys(MOMENTS, 0)

    def agent_speaking(self, speaking: bool) -> None:
        """Glowy's voice started or stopped. Repeated calls with the same value are ignored."""
        now = self._clock()
        if speaking and self._agent_since is None:
            self._agent_since = now
            self._agent_ended_at = None
        elif not speaking and self._agent_since is not None:
            self._agent_talk += now - self._agent_since
            self._agent_since = None
            self._agent_ended_at = now

    def learner_speaking(self, speaking: bool) -> None:
        """Her voice started or stopped. The first start after Glowy stops sets the answer time;
        speaking over Glowy sets none."""
        now = self._clock()
        if speaking and self._learner_since is None:
            self._learner_since = now
            if self._agent_ended_at is not None:
                self._latency = now - self._agent_ended_at
                self._agent_ended_at = None
        elif not speaking and self._learner_since is not None:
            self._learner_talk += now - self._learner_since
            self._learner_since = None

    def take_answer_time(self) -> float | None:
        """Her latest answer time in seconds (one decimal, at most 120), once; then None."""
        latency, self._latency = self._latency, None
        if latency is None:
            return None
        return round(min(max(latency, 0.0), MAX_LATENCY_S), 1)

    def note_moment(self, kind: str) -> bool:
        if kind not in self._moments:
            return False
        self._moments[kind] += 1
        return True

    def counts(self) -> EngagementCounts:
        """Totals so far, counting a speech still going on."""
        now = self._clock()
        agent = self._agent_talk + (now - self._agent_since if self._agent_since is not None else 0)
        learner = self._learner_talk + (
            now - self._learner_since if self._learner_since is not None else 0
        )
        return EngagementCounts(
            learner_talk_sec=round(learner),
            glowy_talk_sec=round(agent),
            off_topic=self._moments["off_topic"],
            frustrated=self._moments["frustrated"],
            tired=self._moments["tired"],
            breakthroughs=self._moments["breakthrough"],
        )
