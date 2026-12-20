# Wave 2 briefs (run in parallel, Sonnet)

Shared rules for all three threads:
- The code lives in `/mnt/project-files/glowy-tutor/` (no GitHub repo yet). Copy your folder to your own working directory to build, because node_modules and .venv are slow on the shared mount. Copy the source back without them when done.
- Edit only your own folder. Read `README.md`, `GLOSSARY.md`, `docs/spec.md`, `docs/contracts.md`, `coding-standards.md` and `docs/adr/` first. If the contract needs to change, ask the planner thread ("Build Glowy voice tutor app") instead of editing it.
- Keep tests lean: behaviour from the outside, and show that each new test can fail. Run your folder's checks from `README.md` after each step.
- End with a dated entry in the `PROGRESS.md` log (yours only, don't touch "Now"), merge danger, and rated retro ideas.
- No real keys exist yet. Use fakes in tests and never commit a secret.

## Ticket 2: Sheet backend (`apps-script/`)
Build the five actions in `docs/contracts.md` (`getPlan`, `logResult`, `raiseFlag`, `logUsage`, `getUsage`) with the secret check. Put pure logic in `lib.js` (validation, row building, Pacific-time "today" and "this month" sums, flag email subject and body) and test it with Node. `Code.js` only wires to SpreadsheetApp and MailApp. Add `apps-script/SETUP.md`: how to make the Sheet (tabs Results, Plan, Flags, Skills, Usage with the columns in the spec, Skills pre-filled with the skill ids from the spec), paste the code, set Script Properties, and deploy as a web app. Urgent flag subject: "URGENT: Glowy flag". Check-in subject: "Glowy check-in". The email never includes the learner's name.

## Ticket 3: Sign-in and session route (`web/`, but not `web/src/glowy/` or screens)
Google sign-in (Auth.js or the current Next.js-recommended way; read `web/AGENTS.md`, since this Next.js version differs from training data) that only lets `ALLOWED_EMAILS` in. A `POST /api/session` route: checks sign-in, calls `getUsage`, refuses when the daily limit or monthly cap is reached (a clear JSON reason), and otherwise mints a LiveKit token for room `lesson-<sessionId>` with the metadata in the contract. Parse Apps Script replies with zod. Unit test the limit decision and allowlist as pure functions. Keep `page.tsx` a placeholder with a sign-in button; ticket 5 builds the real screens.

## Ticket 4: Voice agent (`agent/`)
First check the current LiveKit Agents Python docs for the Deepgram Flux STT plugin, the Anthropic LLM plugin (model `claude-opus-5-5`, low effort, prompt caching) and ElevenLabs Flash TTS. Build the worker (agent name `glowy`): load the plan with `getPlan`, fill `agent/prompts/tutor.md` from the "Virtual idol tutor" design doc's system prompt (plus the face-tag line from the character sheet, and the `show_on_screen` tool), tools `log_result`, `flag_for_alvaro` and `show_on_screen`, face tags through `faces.split_face_tag`, and all data messages in the contract. Limits in `limits.py` with a fake clock: 2-minute warning, 20-minute session limit, silence hang-up after 3 minutes. Write `logUsage` at session end. Add `agent/tests/safety_cases.yaml` with the six test conversations from the design doc (for ticket 7 to run live). Ticket 6 adds the after-session check later, so leave a clear hook for it.
