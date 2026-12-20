# Spec: Glowy voice tutor, first version

Agreed with Alvaro on 2026-12-20. Words follow `GLOSSARY.md`. Design source: the "Virtual idol tutor" design doc and the "Glowy character sheet" (artifacts in the project).

## What it does
1. The learner opens the site in Chrome (Android phone or MacBook) and signs in with Google. Only allowed accounts get in.
2. Start screen: Glowy (happy face), the AI notice ("Glowy is an AI character Alvaro made for you"), today's subject, a choice of that subject's two outfits, and a big Start button. Help button always visible.
3. Start checks the daily limit and monthly cap, then joins a LiveKit room. The agent loads the Plan and greets her.
4. Lesson: live voice conversation. Glowy's face follows face tags, his mouth follows voice loudness, his words show as large captions. Screen cards show the word, sentence, number line or groups being worked on.
5. After each quick check the tutor calls `log_result`; at 90% or better Glowy switches to Encore for a moment.
6. Off-topic: one or two sentences of interest, then back to the lesson. Safety rules override everything: gentle face, stage outfit, crisis lines, `flag_for_alvaro`.
7. Limits: 2-minute warning, 20-minute session limit, silence hang-up after 3 minutes, 60-minute daily limit, monthly cap (default $40). Glowy wraps up kindly.
8. At the end: a Usage row, a short "great job" screen with one specific win, and the after-session check on the transcript. The transcript is then discarded.

## Out of scope (for now)
Writing the weekly Plan automatically, editing Glowy in the app, running the placement check, offline use, any other learner, push or SMS alerts.

## Module shape
```
web/            Next.js on Vercel. Sign-in, start screen, lesson screen.
  src/glowy/      glowySvg(face, outfit) + mouth level. Deep module: callers never touch SVG parts.
  src/lesson/     LiveKit room client: audio, captions, face tags, screen cards.
  app/api/session Checks allowlist + limits, mints the LiveKit token.
agent/          Python LiveKit Agents worker on LiveKit Cloud.
  prompts/tutor.md  The system prompt (from the design doc, plus face tags and show_on_screen).
  tutor.py          Pipeline: Deepgram Flux -> Claude Opus 5.5 -> ElevenLabs Flash.
  tools.py          log_result, flag_for_alvaro, show_on_screen.
  limits.py         Session limit, warning, silence hang-up (fake-clock tested).
  after_check.py    Haiku 5.5 transcript check.
apps-script/    The only reader and writer of the Sheet. lib.js (pure, Node-tested) + Code.js.
```

## Data
Sheet tabs: Results (date, skill, score, WCPM or math score, errors, mood, minutes, strategy; first six match the progress tracker skill), Plan (week_of, focus skill, advance/repeat/step back, activities, wins to mention), Flags (time, severity, summary, source, handled), Skills (skill_id, name, order), Usage (date, session_id, minutes, costCents).

Data messages browser <-> agent (LiveKit data channel, JSON, zod-checked in web):
- `{type:"face", face}` · `{type:"caption", text}` · `{type:"card", card}` · `{type:"outfit", outfit}` · `{type:"warning", minutesLeft}` · `{type:"end", reason, win}`

## Setup the guardian does (after the build)
Create accounts and paste keys into settings: Anthropic API, Deepgram, ElevenLabs, LiveKit Cloud, Vercel, a Google Cloud OAuth client; make the Sheet from the template and deploy the Apps Script. A step-by-step setup guide ships with ticket 7.

## Tickets (one session each, Sonnet unless noted)
| # | Ticket | Touches | Blocked by |
|---|---|---|---|
| 1 | Skeleton and checks: folders, TS strict, Next.js, Python project, ruff/mypy, ESLint/Prettier, Vitest, pytest, Playwright smoke, CI workflow file | all (root) | none |
| 2 | Sheet backend: tab template, Apps Script endpoints with secret, flag emails, cap maths in lib.js | apps-script/ | 1 |
| 3 | Sign-in and session route: Google sign-in, allowlist, daily and monthly checks, LiveKit token | web/app/api, web/auth | 1, 2 (contract only) |
| 4 | Voice agent tracer bullet: pipeline, tutor prompt, Plan load, tools, limits, data messages. Verify the current Deepgram Flux plugin for LiveKit first | agent/ | 1, 2 (contract only) |
| 5 | Lesson screen: port Glowy art, start screen, captions, screen cards, mouth from audio, help button, end screen. Needs the mockup OK | web/src | 1, mockup |
| 6 | After-session check and Usage row | agent/after_check.py, agent/tutor.py end hook | 4 |
| 7 | Safety test run, security review (Opus), setup guide for Alvaro | docs/, agent/tests | 2-6 |

Waves (need the GitHub repo so each thread has its own branch; until then tickets run one after another in this thread):
- Wave 1: 1
- Wave 2: 2 · 3 · 4 (separate folders; 3 and 4 code against ticket 2's contract)
- Wave 3: 5 · 6
- Wave 4: 7
