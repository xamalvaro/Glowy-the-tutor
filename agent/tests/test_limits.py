from glowy_agent.limits import End, LimitMonitor, Warn, session_limit_s


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_quiet_start_has_no_action() -> None:
    clock = FakeClock()
    assert LimitMonitor(clock).check() is None


def test_warning_comes_once_two_minutes_before_the_limit() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    for _ in range(17):  # keep her talking so silence never fires
        clock.now += 60
        m.note_speech()
        assert m.check() is None
    clock.now += 60
    m.note_speech()
    assert m.check() == Warn(minutes_left=2)
    assert m.check() is None


def test_session_ends_at_twenty_minutes() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    clock.now += 20 * 60
    m.note_speech()
    assert m.check() == End("time")


def test_three_minutes_of_silence_hangs_up() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    clock.now += 179
    assert m.check() is None
    clock.now += 1
    assert m.check() == End("silence")


def test_speech_resets_the_silence_timer() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    clock.now += 150
    m.note_speech()
    clock.now += 150
    assert m.check() is None


def test_pause_stops_silence_timer_but_not_the_session_limit() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    m.set_paused(True)
    clock.now += 600
    assert m.check() is None
    m.set_paused(False)
    clock.now += 179
    assert m.check() is None
    clock.now += 700
    assert m.check() == End("time")


def test_the_warning_waits_for_the_end_of_a_pause() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    clock.now += 1000
    m.set_paused(True)
    clock.now += 100
    assert m.check() is None
    m.set_paused(False)
    assert m.check() == Warn(minutes_left=2)


def test_daily_limit_shortens_the_session_and_names_the_reason() -> None:
    assert session_limit_s(0) == (1200, "time")
    assert session_limit_s(50) == (600, "daily_limit")
    assert session_limit_s(75) == (0, "daily_limit")
    clock = FakeClock()
    limit, reason = session_limit_s(55)
    m = LimitMonitor(clock, limit_s=limit, limit_reason=reason)
    clock.now += 300
    m.note_speech()
    assert m.check() == End("daily_limit")


def test_minutes_used_rounds_up() -> None:
    clock = FakeClock()
    m = LimitMonitor(clock)
    assert m.minutes_used() == 0
    clock.now += 61
    assert m.minutes_used() == 2
