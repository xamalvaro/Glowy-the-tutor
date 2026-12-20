from glowy_agent.engagement import EngagementTracker


class Clock:
    def __init__(self) -> None:
        self.now = 100.0

    def __call__(self) -> float:
        return self.now


def make() -> tuple[EngagementTracker, Clock]:
    clock = Clock()
    return EngagementTracker(clock), clock


def test_answer_time_runs_from_glowy_stopping_to_her_starting() -> None:
    tracker, clock = make()
    tracker.agent_speaking(True)
    clock.now += 4
    tracker.agent_speaking(False)
    clock.now += 2.34
    tracker.learner_speaking(True)
    assert tracker.take_answer_time() == 2.3
    assert tracker.take_answer_time() is None  # once per answer


def test_speaking_over_glowy_gives_no_answer_time() -> None:
    tracker, clock = make()
    tracker.agent_speaking(True)
    clock.now += 1
    tracker.learner_speaking(True)  # she barges in
    assert tracker.take_answer_time() is None


def test_answer_time_is_capped_at_120_seconds() -> None:
    tracker, clock = make()
    tracker.agent_speaking(True)
    tracker.agent_speaking(False)
    clock.now += 500
    tracker.learner_speaking(True)
    assert tracker.take_answer_time() == 120.0


def test_talk_time_counts_both_voices_including_one_still_going() -> None:
    tracker, clock = make()
    tracker.agent_speaking(True)
    clock.now += 10
    tracker.agent_speaking(False)
    tracker.learner_speaking(True)
    clock.now += 3
    tracker.learner_speaking(False)
    tracker.learner_speaking(True)
    clock.now += 2
    counts = tracker.counts()
    assert (counts.glowy_talk_sec, counts.learner_talk_sec) == (10, 5)


def test_repeated_state_events_do_not_double_count() -> None:
    tracker, clock = make()
    tracker.agent_speaking(True)
    clock.now += 5
    tracker.agent_speaking(True)
    clock.now += 5
    tracker.agent_speaking(False)
    tracker.agent_speaking(False)
    assert tracker.counts().glowy_talk_sec == 10


def test_moments_are_counted_and_unknown_ones_refused() -> None:
    tracker, _ = make()
    assert tracker.note_moment("off_topic") and tracker.note_moment("off_topic")
    assert tracker.note_moment("breakthrough")
    assert not tracker.note_moment("angry")
    counts = tracker.counts()
    assert (counts.off_topic, counts.breakthroughs, counts.frustrated) == (2, 1, 0)
    assert counts.to_body()["offTopic"] == 2
