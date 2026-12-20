from glowy_agent import messages


def test_heard_message_is_trimmed_and_bounded() -> None:
    assert messages.heard("  three \n") == {"type": "heard", "text": "three"}
    assert messages.heard("   ") is None
    long = messages.heard("word " * 40)
    assert long is not None and len(long["text"]) <= 80
