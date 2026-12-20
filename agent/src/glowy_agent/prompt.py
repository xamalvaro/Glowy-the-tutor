"""Fills `prompts/tutor.md` with today's plan and the learner profile."""

import re
from pathlib import Path

from glowy_agent.sheet import Plan

PROMPT_PATH = Path(__file__).resolve().parents[2] / "prompts" / "tutor.md"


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
