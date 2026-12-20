"""Face tags: the tutor starts each reply with [face]; the app shows it and never speaks it."""

import re
from typing import Final, Literal, get_args

Face = Literal[
    "happy",
    "excited",
    "proud",
    "thinking",
    "listening",
    "surprised",
    "oops",
    "gentle",
    "sleepy",
    "wink",
]
FACES: Final[tuple[Face, ...]] = get_args(Face)
DEFAULT_FACE: Final[Face] = "happy"

_TAG = re.compile(r"^\s*\[([a-z]+)\]\s*")


def split_face_tag(reply: str) -> tuple[Face, str]:
    """Return (face, text to speak). Unknown or missing tags fall back to the default face."""
    match = _TAG.match(reply)
    if match is None:
        return DEFAULT_FACE, reply.strip()
    name = match.group(1)
    text = reply[match.end() :].strip()
    for face in FACES:
        if face == name:
            return face, text
    return DEFAULT_FACE, text


class FaceTagFilter:
    """Strips the face tag from a streamed reply, one chunk at a time.

    Feed chunks in order. Each call returns (face or None, text safe to speak). The face is
    returned once, as soon as the tag is complete. A reply with no tag leaves the face alone.
    """

    _MAX_TAG_LEN = 16

    def __init__(self) -> None:
        self._pending = ""
        self._decided = False

    def feed(self, chunk: str) -> tuple[Face | None, str]:
        if self._decided:
            return None, chunk
        self._pending += chunk
        head = self._pending.lstrip()
        if head == "":
            return None, ""
        if not head.startswith("["):
            return self._release(None)
        close = head.find("]")
        if close == -1:
            if len(head) > self._MAX_TAG_LEN:
                return self._release(None)
            return None, ""
        face, text = split_face_tag(head)
        known = head[1:close] in FACES
        self._pending = ""
        self._decided = True
        return (face if known else None), text

    def flush(self) -> str:
        """Text held back while a tag was still incomplete; call when the reply ends."""
        text, self._pending = self._pending, ""
        self._decided = True
        return text

    def _release(self, face: Face | None) -> tuple[Face | None, str]:
        text, self._pending = self._pending, ""
        self._decided = True
        return face, text
