# Waves 7 and 8: fixes from the QA sweep and the UI/UX review (Sonnet)

Sources: `docs/qa/qa-sweep-2026-12-20.md` (QA#) and `docs/qa/ui-ux-review.md` (UI#). The before-and-after mockups are in `docs/qa/qa-sweep-mockups.html` and `docs/qa/mockups/`: build to those. Duplicates are merged: QA7 = UI1, and QA8 is folded into UI4. QA20 (contract drift) is already fixed by the planner in `docs/contracts.md`, along with the new contract lines for tickets 14 and 15.

Shared rules:
- The code lives in `/mnt/project-files/glowy-tutor/`. Copy your folder to your own working directory to build, then copy the source back without node_modules or .venv.
- **Edit only the files your ticket owns** (listed below). If you need a file another ticket owns, add a new file, or ask the planner thread ("Build Glowy voice tutor app"). Each web ticket adds its own new e2e spec file and never edits another ticket's.
- Read `README.md`, `GLOSSARY.md`, `coding-standards.md` and `docs/contracts.md` first. Contract changes go through the planner.
- Each fix gets a test from the outside that fails before the fix. The QA harness in `docs/qa/qa-harness/` (local LiveKit, fake Sheet, minted cookie) reproduces the flow bugs, so use it to prove the fixes.
- Screenshots at 360×740, Pixel 7 and MacBook 1440×900 for anything visible. Compare against the mockups.
- End with your own dated `PROGRESS.md` log entry (don't touch "Now"), with merge danger, "after merging, you need to", and rated retro ideas.

## Wave 7 (four threads in parallel)

### Ticket 12: Web flow and error messages
**Owns:** `web/src/screens/Show.tsx`, `web/src/screens/Start.tsx`, `web/src/lesson/room.ts`, `web/src/lesson/state.ts`, `web/src/session/limits.ts`, `web/src/app/api/**`, `web/src/auth/**`, new `web/src/screens/ConnectionLost.tsx`, new `web/src/app/flow.css`, new `web/src/app/auth-error/` page, `web/e2e/flow.spec.ts`.
- **QA1 (mic blocked):** ask for the mic before joining the room. If it's refused, never book or join, and show plain steps to allow the mic in Chrome. Always disconnect a failed room.
- **QA2 (Glowy never arrives or leaves):** if the agent hasn't joined within 15 s, or leaves mid-show, stop the "listening" state and show "Glowy can't make it right now" with Try again.
- **QA3 (web half):** after "Yes, end it", send `end`, then wait up to 5 s for the agent's `end` (with its win) before disconnecting, so the real win shows.
- **QA5:** a dropped connection shows a calm "We lost the connection" screen (the new `ConnectionLost.tsx`), never the celebration.
- **QA6:** "another tab" only when the open room really is hers in another tab. Right after a show, say "Glowy is packing up, try again in a minute" and retry by itself.
- **QA13:** `/api/session` refuses (`daily_limit`) when fewer than 5 minutes are left today.
- **QA14:** server-side failures (`not_configured`, `usage_unavailable`, `livekit_unavailable`) say "Something's wrong backstage. Alvaro's been told" instead of "check the internet".
- **QA15:** keep the subject picker hidden until `/api/plan` answers (a short loading state), and refetch the plan after each show.
- **QA16:** don't lowercase `skillName`.
- **QA17:** set Auth.js's error page to a Glowy-styled page: "That Google account can't come in. Sign out and use your own account", with a sign-out-and-retry button.
- **UI13:** sentence case for "Admit one · Glowsticks fan seat" on the ticket.

### Ticket 13: Web look: MacBook, serious mode, help, phone controls
**Owns:** `web/src/app/concert.css`, `web/src/screens/LessonScreen.tsx`, `web/src/screens/EndScreen.tsx`, `web/src/screens/HelpDialog.tsx`, `web/src/stage/Rig.tsx`, `web/src/stage/Crowd.tsx`, `web/src/stage/Extras.tsx`, `web/e2e/look.spec.ts`.
- **UI1 / QA7 (MacBook start and end):** fix the grid (`.start > .topbar, .end > .topbar { grid-area: auto }`), give start a real two-column layout and end a centred column. Add a test that at 1440 px the help button is in the top bar and the ticket is in the top half.
- **UI2 (serious mode):** a calm card on the wall ("You can talk to me, or to a person right now", Call 988, Text 741741, "Or tell a grown-up you trust"), hide the crowd and the count, and make the whole page blue at every width.
- **UI3 (help pauses):** opening "Need help now?" uses the same pause as the Pause button and says "Glowy is paused while this is open". Closing it resumes.
- **UI4 / QA8 (phone controls):** pin Say it again, Pause and End to the bottom with a fade behind, make the crowd shorter on phones, keep Start reachable at 360×740, and put "End the show?" above "Keep going" and a coral-outlined "Yes, end it".
- **UI7:** bigger lesson content and buttons on wide screens (sizes in the review).
- **UI9:** a solid dark backing behind captions, with line height 1.5.
- **UI10:** the help dialog as one full-width button per line, each with a plain purpose under it.
- **UI11:** confetti only in the top 40% of the screen.
- **UI13 (wall label):** sentence case for the "Glow up tour" wall label, and keep the big marquee as a logo.

### Ticket 14: Agent fixes
**Owns:** `agent/src/glowy_agent/tutor.py`, `tools.py`, `prompt.py`, `prompts/tutor.md`, `sheet.py`, their tests, and a new `agent/tests/test_cards_contract.py`.
- **QA3 (agent half):** on the browser's `end`, send `end` with the win at once and skip the spoken goodbye.
- **QA4:** the win uses the skill's name from the plan ("7 of 8 short vowel words"), never the id.
- **QA9:** use the subject from the token metadata when there's no plan, and never ask "reading or math?" after she's picked.
- **QA10:** `build_card` enforces the new card limits in `docs/contracts.md` (groups, each, sounds, and hops landing within the line). The tool tells the model "not shown, <reason>" when it refuses. Add `test_cards_contract.py`, which runs `build_card` output through `web/src/lesson/messages.ts`'s zod in Node, like the existing Apps Script contract test (QA retro idea 2, rated 7/10).
- **QA12 (agent half):** send `resultId` (`<sessionId>-r<n>`) with every `logResult`.
- **QA18:** Pause interrupts Glowy's speech, and Resume prompts him to pick up gently ("Ready? Where were we...").

### Ticket 15: Sheet fixes
**Owns:** `apps-script/**`.
- **QA12:** one Usage row per `sessionId` and one Results row per `resultId`. A repeat returns `duplicate: true` and writes nothing.
- **QA19:** skip only the bad attempts (`attemptsSkipped`), and cut `item` and `strategy` by code points instead of refusing them.

## Wave 8 (after wave 7 lands)

### Ticket 16: Number line and groups for dyscalculia (web cards and agent)
**Owns:** `web/src/stage/Cards.tsx`, `web/src/lesson/numberLine.ts`, the agent's number-line instructions in `prompts/tutor.md`, and `tools.py` card building, and the card schema in `web/src/lesson/messages.ts`.
- **From ticket 14:** make the web zod match the contract card limits: `groups` and `each` must be 1–12 (it still allows 0), and `start` plus every running total of `hops` must stay within `from`..`to`. Then `agent/tests/test_cards_contract.py` must still pass.
- **UI5:** show only the hops she has done, plus a dashed "+?" for the one she's working on, with the agent resending the card after each hop. Bold ticks and labels at 0, 5, 10, 15 and 20, and labels about 40% bigger. Also ask Alvaro whether the slashed zero bothers her.
- **UI8:** dice patterns for groups, with bigger dots.
- **UI14:** change the prompt line to "Tap your fingers for each sound".
- **R2-10 (tiles):** lit sound tiles get a thicker border and a tick in the dot, and unlit tiles a dashed border, so they never differ by colour alone. Put new styles in a new `web/src/app/cards.css`.

### Ticket 17: Status bar (web)
**Owns:** the time chip and status pill in `LessonScreen.tsx` and `state.ts` (both are free after wave 7).
- **QA11:** count down after the 2-minute warning.
- **UI12:** a "Show time" bar that fills, with no numbers, before the warning.
- **UI6:** a third pill state, "Glowy is thinking", from the LiveKit agent state.
- **R2-4 (pause):** when paused, show a card on the wall ("Paused. Take your time. Glowy will wait. Your mic is off."), dim the stage and crowd, hide Say it again, and make Resume the big coral button.
- **R2-12:** until the first lightstick lights, say "Get one right to light a Glowstick" instead of "0 of 8".
- Put new styles in a new `web/src/app/status.css`, not concert.css.

### Ticket 18: Run the QA harness in CI (QA retro idea 1, rated 8/10)
**Owns:** `.github/workflows/ci.yml`, `docs/qa/qa-harness/` and a new `web/e2e/harness/` folder. Wire up the local LiveKit server, the fake Sheet and the minted cookie so the start, mic, no-agent, end and dropped-connection flows run on every push.
- **From ticket 19:** the harness's browser must set localStorage `glowy.firstVisitSeen=1` before the start page loads (as `learner()` in `web/e2e/flow.spec.ts` does), or the one-time "How the show works" ticket covers Start.
- **From ticket 14:** the `agent` CI job needs Node 22 and `npm ci` in `web/`, because `agent/tests/test_cards_contract.py` runs the web zod.

## Wave 9 (after wave 8 lands): from the second-pass UI/UX review (`docs/qa/ui-ux-review-2.md`, R2-#)

### Ticket 19: Sideways phone, first visit, large text (web)
**Owns:** `web/src/screens/Start.tsx`, new `web/src/screens/FirstVisit.tsx`, new `web/src/app/layout.css`, `web/e2e/layout.spec.ts`. Changes to the lesson screen are CSS only, in layout.css.
- **R2-1:** a short-screen layout (`orientation: landscape` and `max-height: 520px`). In a lesson, the card sits on the left, with Glowy, the pill, a short crowd and the buttons on the right. On start, Glowy goes beside the ticket and the marquee hides.
- **R2-2:** a one-time "How the show works" ticket (remembered in localStorage, with try/catch) using the real pills, plus "Chrome will ask to use your microphone. Tap Allow." and "Got it, start the show".
- **R2-9:** let the top bar wrap with help kept whole, and shrink the marquee and Glowy at large text. Add a 150%-text check to e2e.
- **S13:** `/api/plan` returns `minutesLeft`, and the start chip shows the real minutes (this ticket also owns `web/src/app/api/plan/**`).

### Ticket 20: Gentle endings, honest numbers, help everywhere (web)
**Owns:** `web/src/screens/EndScreen.tsx`, `web/src/screens/HelpDialog.tsx`, `web/src/screens/SignInScreen.tsx`, `web/e2e/endings.spec.ts`.
- **R2-5:** in serious mode, the help dialog button is calm blue: "Close and go back to Glowy". After a serious moment, use the gentle end screen copy from the review, hide the crowd and count, set the chip to "Show over", and make the button "Close for now".
- **R2-6:** light the real count on the end screen ("7 of 8 Glowsticks lit"), matching the win sentence.
- **R2-13:** the end button matches the reason: "Back to the start" after quiet, "See you tomorrow" after a full show or the daily limit, "OK" for guardian.
- **R2-14:** the sign-in screen gets the top bar with "Need help now?".
- **UI13 leftover (from ticket 12):** sentence case for the "ADMIT ONE" label in `SignInScreen.tsx`, to match the start ticket's "Admit one · Glowsticks fan seat".

### Ticket 21: Alvaro's side: Sunday email and Sheet setup (apps-script/). Can start right away, since nothing else touches apps-script/
- **R2-7:** a "Needs you this week" box at the top (open flags, a stuck skill) with a link to the Flags tab, both named in the subject. Merge conflicting signals into one "mixed" line, round percentages, write plain sentences, link the Plan tab and the Sheet, with the footer at 14px.
- **R2-8:** a one-click `setUpSheet()` that adds Skills-based dropdowns for the focus skill and decision, a checkbox for Flags `handled`, red formatting on unhandled urgent rows, a frozen header and a "Start here" tab. Write flag times as Pacific text. The digest warns when a Plan row names an unknown skill. Update `SETUP.md`.

### Ticket 22: "I hear you" (agent and web)
**Owns:** `agent/src/glowy_agent/tutor.py` (send `heard`), `web/src/lesson/messages.ts` (the `heard` schema), the turn pill in `web/src/screens/LessonScreen.tsx`, `web/src/lesson/mouth.ts` (reuse for the mic level). The planner adds `heard` to `docs/contracts.md` before this starts.
- **R2-3:** the pill's bars follow her mic level and show "I hear you" while she speaks. A "You said: three" chip under the caption, from a new `{type:"heard", text}` message (her final transcript, at most 80 characters).

## Wave 10 (last)

### Ticket 23: Accessibility polish (web)
**Owns:** `web/src/app/a11y.css` (new), small markup changes in `Start.tsx`, `LessonScreen.tsx` and `Cards.tsx` (all free by then).
- **R2-10 (rest):** chosen ticket options get a tick, and a `@media (forced-colors: active)` block adds borders to `.btn`, `.helpbtn`, `.pick button` and `.status`, plus outlines on the chosen and lit items.
- **R2-11:** no live captions for the screen reader (the voice already says them), the turn pill as `role="status"`, a visually hidden `h1`, "Glowy is listening" style labels, and roving tabindex with arrow keys on the ticket's radio groups.

## From the second-pass QA sweep (`docs/qa/qa-sweep-2-2026-12-20.md`, S#), most serious first
S7 (setup guide cleanup and `AUTO_PLAN=on`) and the minimum-evidence rule are already done by the planner. The contract changes are in `docs/contracts.md` under "Second QA sweep changes".

### Ticket 24: Sheet data you can trust (apps-script/). Queue right after ticket 21 lands, since both edit lib.js, Code.js and SETUP.md
Do S1 and S2 first.
- **S1:** set the Results score and WCPM-or-math columns and the Attempts item column to Plain text in code, and write scores as text that Sheets can't turn into a date. Add the step to `setUpSheet()` and SETUP.md.
- **S2:** auto plan ignores sessions with fewer than 5 focus attempts. Write one test each way.
- **S3 (Sheet half):** `updateProfile` refuses notes that name a person (see the contract), and blocks `LEARNER_NAME`.
- **S5:** count only Flags rows that have a time and severity, write new flags into the first empty row (not after 1,000 checkbox rows), and tell SETUP.md readers to "tick the checkbox in column E".
- **S8:** send the digest Monday at 7 AM about the week just ended, and strip trailing full stops when joining notes.
- **S9:** treat guardian-source notes as locked, and say so in SETUP.md.
- **S10:** fall back to the last valid Plan row, and show "Plan row N ignored: …" at the top of Metrics and in the email.
- **S12 (Sheet half):** `logSession` writes the Usage row when it's missing.
- **Retro idea 1 (8/10):** a "Sheet-shaped" test fixture (Dates, checkbox FALSE rows, a score turned into a date) used by the tests above.

### Ticket 25: Privacy and safety in the agent (agent/). Start now: it must land before ticket 16, which also edits tools.py
**Owns:** `agent/src/glowy_agent/profile_update.py`, new `agent/src/glowy_agent/privacy.py`, the hook loop in `tutor.py` (`_wrap_up` only), the free-text fields in `tools.py` (`log_result` and `log_attempt` only), their tests.
- **S3:** move the note filter into `privacy.py`. Match plurals and word stems, add the missing words (mum, nana, teachers, class, meds, dyslexia, dyscalculia and the like), drop notes with a capitalised word that isn't the first word (allow "Glowy" and "I"), and block `LEARNER_NAME`. Fix the false positive: "Skip counts 10, 20, 30, 40" must pass.
- **Retro idea 2 (7/10):** `agent/tests/privacy_notes.yaml` with about 30 notes that must be dropped (start with the 13 from the sweep) and 10 that must pass, run on every push.
- **S4:** skip the profile update when `getProfile` fails.
- **S6:** if any session-end hook raises, set `summary.flagged = True` before the next hook runs.
- **S14:** run the lighter `privacy.py` check on `item`, `strategy` and `errors`, and replace a failing value with "-".
- **S12 (agent half):** send `costCents` with `logSession`.

### Ticket 26: One lesson at a time, for real (web, wave 9)
**Owns:** `web/src/app/api/session/**`, `web/src/session/**`, `web/e2e/session.spec.ts`.
- **S11:** make two near-simultaneous Starts from two devices produce one lesson: for example, a fixed room name so the second create meets the first. Prove it with a test that fires two requests at once.

### S13 goes to ticket 19
Ticket 19 also owns `web/src/app/api/plan/**`: `/api/plan` returns `minutesLeft` (see the contract), and the start chip shows "Tonight · N min".
