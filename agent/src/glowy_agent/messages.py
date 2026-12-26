"""Data messages from the agent to the browser (topic `glowy`), as in docs/contracts.md."""

import json
import logging
from typing import Any, Final, Literal, Protocol

from livekit import rtc

from glowy_agent.faces import Face
from glowy_agent.limits import EndReason
from glowy_agent.sounds import is_note

TOPIC: Final = "glowy"
Outfit = Literal["stage", "lyric", "story", "dance", "producer", "encore"]
OUTFIT_FOR: Final[dict[str, Outfit]] = {"reading": "lyric", "math": "dance"}
OUTFITS: Final[tuple[str, ...]] = ("stage", "lyric", "story", "dance", "producer", "encore")

Message = dict[str, Any]
log = logging.getLogger("glowy.messages")


def face(name: Face) -> Message:
    return {"type": "face", "face": name}


def outfit(name: Outfit) -> Message:
    return {"type": "outfit", "outfit": name}


def caption(text: str) -> Message:
    return {"type": "caption", "text": text}


HEARD_MAX: Final = 80


def heard(text: str) -> Message | None:
    """Her final transcript of one turn for the "You said" chip, or None when there is nothing."""
    clean = " ".join(text.split())
    if not clean:
        return None
    if is_note(clean):  # the note is written for the tutor, not for her
        clean = "a sound"
    if len(clean) > HEARD_MAX:
        clean = clean[: HEARD_MAX - 1].rstrip() + "\u2026"
    return {"type": "heard", "text": clean}


def card(card_body: Message) -> Message:
    return {"type": "card", "card": card_body}


def night(subject: str) -> Message:
    """The subject Glowy really teaches, when it isn't the one on her ticket."""
    return {"type": "night", "subject": subject}


def progress(right: int, total: int) -> Message:
    return {"type": "progress", "right": right, "total": total}


def warning(minutes_left: int) -> Message:
    return {"type": "warning", "minutesLeft": minutes_left}


def serious(on: bool) -> Message:
    return {"type": "serious", "on": on}


def end(reason: EndReason, win: str) -> Message:
    return {"type": "end", "reason": reason, "win": win}


class Publisher(Protocol):
    async def send(self, message: Message) -> None: ...


class RoomPublisher:
    """Sends messages over the LiveKit data channel. Never raises into the conversation."""

    def __init__(self, local_participant: rtc.LocalParticipant) -> None:
        self._participant = local_participant

    async def send(self, message: Message) -> None:
        try:
            await self._participant.publish_data(json.dumps(message), reliable=True, topic=TOPIC)
        except Exception as exc:  # a lost caption must never stop the lesson
            log.warning("data message %s failed: %s", message.get("type"), type(exc).__name__)
