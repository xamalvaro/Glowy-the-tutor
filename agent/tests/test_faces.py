from glowy_agent.faces import FACES, split_face_tag


def test_tag_is_removed_and_face_returned() -> None:
    assert split_face_tag("[proud] You split it into ten and four.") == (
        "proud",
        "You split it into ten and four.",
    )


def test_missing_tag_keeps_text_and_uses_happy() -> None:
    assert split_face_tag("Hi there!") == ("happy", "Hi there!")


def test_unknown_tag_is_never_spoken() -> None:
    assert split_face_tag("[angry] Hmm.") == ("happy", "Hmm.")


def test_all_ten_faces_are_known() -> None:
    assert len(FACES) == 10
    for face in FACES:
        assert split_face_tag(f"[{face}] ok")[0] == face


def _run(chunks: list[str]) -> tuple[str | None, str]:
    from glowy_agent.faces import FaceTagFilter

    f = FaceTagFilter()
    face: str | None = None
    out = ""
    for c in chunks:
        got, text = f.feed(c)
        face = got or face
        out += text
    return face, out + f.flush()


def test_stream_tag_split_across_chunks_is_never_spoken() -> None:
    assert _run(["[pr", "oud] Nice", " work."]) == ("proud", "Nice work.")


def test_stream_without_tag_keeps_face_unchanged() -> None:
    assert _run(["Hi ", "there"]) == (None, "Hi there")


def test_stream_unknown_tag_removed_and_face_unchanged() -> None:
    assert _run(["[angry] Hmm."]) == (None, "Hmm.")


def test_stream_ending_inside_a_tag_still_returns_the_text() -> None:
    assert _run(["[hap"]) == (None, "[hap")
