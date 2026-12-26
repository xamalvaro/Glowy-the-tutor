"""Fills the prompts: `tutor.md` for lessons, `placement.md` for the sound check."""

import re
from pathlib import Path

from glowy_agent.sheet import Plan

PROMPT_PATH = Path(__file__).resolve().parents[2] / "prompts" / "tutor.md"
PLACEMENT_PATH = PROMPT_PATH.with_name("placement.md")
LONG_BREAK_DAYS = 14
SHARED_FROM = "\nBOUNDARIES\n"  # tutor.md from here on (boundaries and safety) holds in every mode


def format_plan(plan: Plan | None, subject: str = "") -> str:
    if plan is None or not plan.focus_skill_id:
        if subject in ("reading", "math"):
            return (
                f"No plan could be loaded. She has already picked {subject} on the start "
                f"screen, so do {subject} and never ask her which subject. Do a gentle warm-up "
                "and start with a skill she already knows."
            )
        return (
            "No plan could be loaded. Do a gentle warm-up, ask her which she'd like "
            "(reading or math), and start with a skill she already knows."
        )
    lines = [
        f"Focus skill: {plan.focus_skill_name or plan.focus_skill_id} ({plan.focus_skill_id})",
        f"Decision: {plan.decision or 'repeat'}",
    ]
    if plan.activities:
        lines.append(f"Activities: {plan.activities}")
    if plan.wins_to_mention:
        lines.append(f"Wins to mention: {plan.wins_to_mention}")
    if plan.review_skill_ids:
        lines.append(
            "Review skills for the warm-up (mix one or two items from each in, as a check that "
            f"it stuck): {', '.join(plan.review_skill_ids)}"
        )
    if plan.recent_scores:
        lines.append(
            "Her latest quick checks on this skill, oldest first (only for you, unless she asks "
            f"how she's doing): {', '.join(plan.recent_scores)}"
        )
    days = plan.days_since_lesson
    if days is not None and days >= LONG_BREAK_DAYS:
        lines.append(
            f"Her last lesson was {days} days ago. Say you're glad she's back, never make her feel "
            "bad about the break, and make the warm-up a little longer."
        )
    elif days is not None:
        ago = {0: "earlier today", 1: "yesterday"}.get(days, f"{days} days ago")
        lines.append(f"Her last lesson was {ago}.")
    return "\n".join(lines)


def format_profile(rendered: str) -> str:
    return rendered.strip() or "Nothing learned yet. Notice what works for her as you go."


def render_prompt(template: str, plan: Plan | None, profile: str = "", subject: str = "") -> str:
    values = {"today_plan": format_plan(plan, subject), "learner_profile": format_profile(profile)}
    # One pass, so text inside the plan or profile is never treated as another placeholder.
    return re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m.group(1), m.group(0)), template)


def load_prompt(
    plan: Plan | None, profile: str = "", path: Path = PROMPT_PATH, subject: str = ""
) -> str:
    return render_prompt(path.read_text(encoding="utf-8"), plan, profile, subject)


TRIAL_NOTE = (
    "\n\nTONIGHT IS A TRIAL: the grown-up who looks after her is trying this out, not her. Nothing "
    "goes on her records and her plan doesn't change. If they ask, say so plainly. Otherwise run "
    "it the same way."
)


def load_placement_prompt(trial: bool = False) -> str:
    """The sound check's own rules, plus the boundaries and safety rules straight from the tutor
    prompt, so the two can never disagree."""
    _, marker, rules = PROMPT_PATH.read_text(encoding="utf-8").partition(SHARED_FROM)
    if not marker:
        raise ValueError("tutor.md has no BOUNDARIES section")
    template = PLACEMENT_PATH.read_text(encoding="utf-8")
    prompt = template.replace("{{shared_rules}}", marker.strip() + "\n" + rules.strip())
    return prompt + TRIAL_NOTE if trial else prompt
