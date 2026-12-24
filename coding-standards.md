# Coding standards

The rules shared by all of Alvaro's projects are in `standards.md`. This file adds the rules for this repo, and wins where the two differ.

Alvaro owns this file. Read it, change it, and agents follow it.

## Everywhere
- Use glossary words for names: `logResult`, `raiseFlag`, `ScreenCard`, `skillId`. No synonyms ("alert", "score row", "avatar").
- No secret in code, tests, logs or the browser bundle. Keys live in Vercel / LiveKit Cloud / Apps Script settings only.
- Never log the learner's name, email, or transcript text. Log session ids, minutes, counts.
- Times are stored as ISO strings in UTC; "today" and "this month" are computed in `America/Los_Angeles`.
- Money is integer cents (`costCents`), never floats.

## web/ (TypeScript, Next.js)
- `strict: true`, `noUncheckedIndexedAccess: true`. Every `any` is a leak; use `unknown` and narrow.
- Data from outside (Apps Script replies, LiveKit data messages) is parsed with zod at the edge.
- Every server route checks the signed-in email against `ALLOWED_EMAILS` first.
- Accessibility is a feature: 44px tap targets, Atkinson Hyperlegible for anything she reads, motion can be switched off on every screen (ADR 0006), works at 360px wide and on a MacBook.
- Glowy's drawing lives in one module (`web/src/glowy/`) with one entry point: `glowySvg(face, outfit)`.

## agent/ (Python, LiveKit Agents)
- `mypy --strict` and `ruff` clean. Type every function.
- The tutor prompt lives in `agent/prompts/tutor.md`, not inside code strings.
- Tools (`log_result`, `flag_for_alvaro`, `show_on_screen`) validate inputs and never raise into the conversation; on failure they retry once, then record the error and carry on.
- Timers (session limit, silence hang-up) live in one place and are unit tested with a fake clock.

## apps-script/
- Pure functions (validation, cap maths, row building) live in `lib.js` and are tested with Node. `Code.js` only wires them to `doPost`.
- Reject any request without the right `SHEET_SECRET`.

## Tests
- Test behaviour from the outside. No tests that restate constants.
- A safety rule change needs a matching case in `agent/tests/safety_cases.yaml`.
