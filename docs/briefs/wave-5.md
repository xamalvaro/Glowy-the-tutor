# Wave 5 and 6 briefs: Glowy learns how to teach her (Sonnet)

Read first: `docs/spec-learner-profile.md` (the feature), `docs/contracts.md` section "Wave 5" (exact shapes), `GLOSSARY.md` section "Learning about her", `docs/adr/0005-learner-profile-notes-only.md`, `coding-standards.md`, `README.md`.

Alvaro chose **auto plan on** (2026-12-20): the plan advances itself, and his own Plan rows still win.

Shared rules:
- The code lives in `/mnt/project-files/glowy-tutor/` (no GitHub repo yet). Copy your folder to your own working directory to build (node_modules and .venv are slow on the shared mount), then copy the source back without them.
- Edit only the files your ticket lists. **Don't touch `web/`**: ticket 8 is working there. If the contract needs to change, ask the planner thread ("Build Glowy voice tutor app") instead of editing it.
- Privacy is a feature: never store audio or transcripts, and never put her name in code, prompts, tests or logs. Use fakes for every key.
- Lean tests: test behaviour from outside, and show each new test can fail. Run your folder's checks from `README.md` after each step.
- End with a dated entry in the `PROGRESS.md` log (yours only, don't touch "Now"), with merge danger, "after merging, you need to", and rated retro ideas.

## Wave 5 (run in parallel)

### Ticket 9: Sheet stores attempts, profile and metrics (`apps-script/` only)
- `logSession`: validate, then append one Sessions row (with the computed per-session numbers) and the Attempts rows, recompute the Metrics tab, then run `nextPlan` if `AUTO_PLAN` is `on`, and return the new plan or `null`. Hold the script lock for the whole thing.
- `getProfile` and `updateProfile` exactly as the contract says: locked notes skipped, strength 1–5, a cap of 30 notes, a 140-character limit, `cellText` on every stored text, and `source` set to `auto` on notes the updater writes. `rendered` puts the strongest notes first, grouped by section, within 1,500 characters.
- Metrics as pure functions in `lib.js`, one per row of the spec's metrics table. Pacific-time weeks, Monday to Sunday.
- `nextPlan(results, sessions, plans, skills, today)`, pure, using the progress tracker's rules: 90% or more first-try on the focus skill on two separate days means advance to the next skill in Skills order and add the old one to `reviewSkillIds` (keep the last 3). 70–89% means repeat, with `activities` changed to "switch activity type". Below 70%, or 2 or more frustrated moments in the last session, means step back (in math: "back to objects or pictures"; in reading: "back to the last solid pattern"). Never override a guardian row newer than the latest auto row.
- Weekly digest: an installable time trigger (Sunday 6 PM Pacific) emails `GUARDIAN_EMAIL` with at most 8 lines: what's working (the best hint type, the biggest gain), what isn't, the stuck alert, and the plan changes this week. No learner name. Add the install step to `SETUP.md`.
- Update `SETUP.md`: the new tabs and columns, the Plan columns, the Profile "locked" checkbox, `AUTO_PLAN`, and the trigger.

### Ticket 10: Agent measures and uses the profile (`agent/`, not `after_check.py`)
- Tools: `log_attempt(item, correct, first_try, hints, hint_type, strategy)` and `note_moment(kind)`. Both stay in memory (no Sheet call per answer) and never raise into the talk.
- Answer time: measure from the end of Glowy's speech to the start of her speech using the session's state events, and attach it to the next `log_attempt`. Talk time for her and for Glowy comes from the same events. Put this in a small `engagement.py`, tested with a fake clock.
- At start: `getProfile`. Its `rendered` text goes into `prompts/tutor.md` as `{{learner_profile}}`, with instructions: use what helps, avoid what doesn't, match how she talks, and never mention the profile or notes to her. Add the plan's `reviewSkillIds` to the warm-up instructions. Also tell the tutor to call `log_attempt` for every item and `note_moment` when it notices one.
- At end, in the same `finally` as `logUsage`: `logSession`. Add `attempts`, `engagement` and `flagged` (whether any live flag was raised) to `SessionSummary`, so ticket 11's hook can read them.
- Extend `tests/test_contract.py` so the real `logSession` body passes `apps-script/lib.js` validation once ticket 9 lands. Until then, mark it to skip when the validator is missing.

## Wave 6 (after ticket 10 lands)

### Ticket 11: Profile updater (`agent/src/glowy_agent/profile_update.py`, one registration line in `tutor.py`, tests)
- A session-end hook, registered after `after_check.run`. It does nothing if `summary.flagged`, if the after-session check raised a flag, or if there were fewer than 3 attempts.
- It calls `PROFILE_MODEL` (default `claude-sonnet-5-5`, low effort) with the current notes and their ids, an attempts summary (by hint type: tries, right after), the engagement numbers, and the transcript. It asks for JSON `{ops:[...]}`, at most 10, and teaches the model the profile rules from the spec, with a few good and bad example notes.
- A code privacy filter before sending: drop any note over 140 characters, any with a quote longer than 3 words, any with 5 or more digits in a row, `@` or `http`, any with words from a small blocked list (family words, places, health, self-harm, abuse, boyfriend or girlfriend, and so on), and any note outside the six sections. Log only counts.
- Send it with `updateProfile`. On an API or format error, retry once, then skip. Never raise.
- Tests use a fake model client: a normal session produces valid ops; a disclosure transcript plus `flagged` produces no call at all; a model reply with a banned note gets filtered out; a bad JSON reply gets one retry, then a skip.
