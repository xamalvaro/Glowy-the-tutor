"""Session limit, 2-minute warning and silence hang-up. The only place timers live.

`LimitMonitor` is a plain state machine over an injected clock, so tests drive it with a fake
clock. The worker calls `check()` about once a second.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Final, Literal

EndReason = Literal["done", "time", "silence", "daily_limit", "guardian"]

SESSION_LIMIT_S: Final = 20 * 60
WARNING_BEFORE_S: Final = 2 * 60
SILENCE_S: Final = 3 * 60
DAILY_LIMIT_MIN_DEFAULT: Final = 60


@dataclass(frozen=True)
class Warn:
    minutes_left: int


@dataclass(frozen=True)
class End:
    reason: EndReason


Action = Warn | End


def session_limit_s(
    today_minutes: float, daily_limit_min: int = DAILY_LIMIT_MIN_DEFAULT
) -> tuple[int, EndReason]:
    """Seconds this session may run, and the reason it ends if that limit is what binds."""
    left_s = int(max(0.0, daily_limit_min - today_minutes) * 60)
    if left_s < SESSION_LIMIT_S:
        return left_s, "daily_limit"
    return SESSION_LIMIT_S, "time"


class LimitMonitor:
    def __init__(
        self,
        clock: Callable[[], float],
        *,
        limit_s: int = SESSION_LIMIT_S,
        limit_reason: EndReason = "time",
        warning_before_s: int = WARNING_BEFORE_S,
        silence_s: int = SILENCE_S,
    ) -> None:
        self._clock = clock
        self._limit_s = limit_s
        self._limit_reason: EndReason = limit_reason
        self._warning_at_s = max(0, limit_s - warning_before_s)
        self._silence_s = silence_s
        self._started = clock()
        self._last_speech = self._started
        self._paused_since: float | None = None
        self._warned = False

    def elapsed_s(self) -> float:
        return self._clock() - self._started

    def minutes_used(self) -> int:
        """Whole minutes used, rounded up, for the Usage row."""
        elapsed = self.elapsed_s()
        return int(-(-elapsed // 60)) if elapsed > 0 else 0

    def note_speech(self) -> None:
        self._last_speech = self._clock()

    def set_paused(self, on: bool) -> None:
        """Pausing stops the silence timer and holds the warning. The session limit runs on."""
        if on and self._paused_since is None:
            self._paused_since = self._clock()
        elif not on and self._paused_since is not None:
            self._last_speech = self._clock()
            self._paused_since = None

    def check(self) -> Action | None:
        now = self._clock()
        elapsed = now - self._started
        if elapsed >= self._limit_s:
            return End(self._limit_reason)
        if self._paused_since is None and now - self._last_speech >= self._silence_s:
            return End("silence")
        if self._paused_since is None and not self._warned and elapsed >= self._warning_at_s:
            self._warned = True
            return Warn(minutes_left=max(1, round((self._limit_s - elapsed) / 60)))
        return None
