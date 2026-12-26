"""Client for the Apps Script web app (docs/contracts.md). Never raises; failures become None."""

import logging
from dataclasses import dataclass, field
from typing import Any

import httpx

log = logging.getLogger("glowy.sheet")
MAX_PROFILE_CHARS = 1500


@dataclass(frozen=True)
class Plan:
    week_of: str = ""
    focus_skill_id: str = ""
    focus_skill_name: str = ""
    subject: str = ""
    decision: str = ""
    activities: str = ""
    wins_to_mention: str = ""
    review_skill_ids: tuple[str, ...] = ()
    days_since_lesson: int | None = None  # None: no lesson yet, or an older Sheet
    recent_scores: tuple[str, ...] = ()  # on the focus skill, oldest first, like "6 of 8"


EMPTY_PLAN = Plan()


def parse_plan(raw: object) -> Plan:
    if not isinstance(raw, dict):
        return EMPTY_PLAN

    def text(key: str) -> str:
        value = raw.get(key, "")
        if isinstance(value, list):
            return "; ".join(str(v) for v in value)
        return str(value) if value is not None else ""

    raw_review = raw.get("reviewSkillIds")
    review_parts = raw_review.split(",") if isinstance(raw_review, str) else raw_review
    review = tuple(
        part.strip()
        for part in (review_parts if isinstance(review_parts, list) else [])
        if isinstance(part, str) and part.strip()
    )

    days = raw.get("daysSinceLesson")
    scores = raw.get("recentScores")
    return Plan(
        week_of=text("weekOf"),
        focus_skill_id=text("focusSkillId"),
        focus_skill_name=text("focusSkillName"),
        subject=text("subject"),
        decision=text("decision"),
        activities=text("activities"),
        wins_to_mention=text("winsToMention"),
        review_skill_ids=review,
        days_since_lesson=days if isinstance(days, int) and days >= 0 else None,
        recent_scores=tuple(str(s)[:20] for s in scores) if isinstance(scores, list) else (),
    )


@dataclass(frozen=True)
class Placement:
    """How far the sound check has got, by subject: skills already checked, and where she starts
    (missing until that subject is settled)."""

    checked: dict[str, frozenset[str]] = field(default_factory=dict)
    start: dict[str, str] = field(default_factory=dict)

    def with_part(self, subject: str, skill_id: str, start: str | None) -> "Placement":
        checked = self.checked.get(subject, frozenset()) | {skill_id}
        return Placement(
            {**self.checked, subject: checked},
            self.start if start is None else {**self.start, subject: start},
        )


def parse_placement(reply: dict[str, Any]) -> Placement:
    checked: dict[str, frozenset[str]] = {}
    start: dict[str, str] = {}
    for subject in ("reading", "math"):
        part = reply.get(subject)
        if not isinstance(part, dict):
            continue
        ids = part.get("checked")
        checked[subject] = frozenset(str(i) for i in ids) if isinstance(ids, list) else frozenset()
        if isinstance(part.get("startSkillId"), str) and part["startSkillId"]:
            start[subject] = part["startSkillId"]
    return Placement(checked, start)


class SheetClient:
    def __init__(self, url: str, secret: str, http: httpx.AsyncClient | None = None) -> None:
        self._url = url
        self._secret = secret
        self._http = http or httpx.AsyncClient(timeout=15.0, follow_redirects=True)

    async def call(self, action: str, **fields: object) -> dict[str, Any] | None:
        """POST one action. Retries once. Returns the reply when `ok`, otherwise None."""
        body = {"secret": self._secret, "action": action, **fields}
        for attempt in (1, 2):
            try:
                response = await self._http.post(self._url, json=body)
                reply = response.json()
                if isinstance(reply, dict) and reply.get("ok") is True:
                    return reply
                # The Sheet's errors are fixed phrases, like "unknown action". Never her words.
                error = str(reply.get("error", ""))[:40] if isinstance(reply, dict) else ""
                log.warning("sheet %s refused (attempt %d): %s", action, attempt, error)
            except Exception as exc:
                log.warning("sheet %s failed (attempt %d): %s", action, attempt, type(exc).__name__)
        return None

    async def get_plan(self, subject: str = "") -> Plan | None:
        """Tonight's plan. `subject` is the one on her ticket, so he teaches what it says."""
        reply = await self.call("getPlan", **({"subject": subject} if subject else {}))
        return None if reply is None else parse_plan(reply.get("plan"))

    async def get_usage(self) -> tuple[float, int] | None:
        """(todayMinutes, monthCostCents), or None when the Sheet can't be reached."""
        reply = await self.call("getUsage")
        if reply is None:
            return None
        try:
            return float(reply["todayMinutes"]), int(reply["monthCostCents"])
        except (KeyError, TypeError, ValueError):
            return None

    async def get_profile(self) -> str:
        """The profile's `rendered` text for the prompt; empty when none or unreachable."""
        reply = await self.call("getProfile")
        rendered = None if reply is None else reply.get("rendered")
        return rendered.strip()[:MAX_PROFILE_CHARS] if isinstance(rendered, str) else ""

    async def get_placement(self) -> Placement | None:
        reply = await self.call("getPlacement")
        return None if reply is None else parse_placement(reply)

    async def log_session(
        self,
        session_id: str,
        skill_id: str,
        minutes: int,
        ended_reason: str,
        attempts: list[dict[str, Any]],
        engagement: dict[str, int],
        cost_cents: int | None = None,
    ) -> bool:
        reply = await self.call(
            "logSession",
            sessionId=session_id,
            skillId=skill_id,
            minutes=minutes,
            endedReason=ended_reason,
            attempts=attempts,
            engagement=engagement,
            **({} if cost_cents is None else {"costCents": cost_cents}),
        )
        return reply is not None

    async def log_usage(self, session_id: str, minutes: int, cost_cents: int) -> bool:
        reply = await self.call(
            "logUsage", sessionId=session_id, minutes=minutes, costCents=cost_cents
        )
        return reply is not None
