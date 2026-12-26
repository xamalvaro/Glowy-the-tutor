# Sheet backend setup (guardian, about 15 minutes)

You end with one web app URL (`SHEET_URL`) and one secret (`SHEET_SECRET`). Both go into the web and agent settings later. Never put either in code.

## 1. Make the Sheet
1. In Google Sheets, create a new spreadsheet named "Glowy". Use the same Google account that will own the script.
2. Go straight to step 2 below. `setUpSheet` (step 2b) makes all ten tabs, the headers, the Pacific time zone and two starter skills for you. The rest of this step explains what is in them.
3. The tabs and their columns:

| Tab | Columns (A, B, C, ...) |
|---|---|
| `Results` | date, skill, score, wcpm_or_math_score, errors, mood, minutes, strategy, resultId (filled in by the code, which skips repeats) |
| `Plan` | week_of, focus_skill, decision, activities, wins_to_mention |
| `Flags` | time, severity, summary, source, handled (a checkbox after `setUpSheet`) |
| `Skills` | skill_id, name, order |
| `Usage` | date, session_id, minutes, costCents |
| `Attempts` | date, sessionId, skillId, item, correct, firstTry, hints, hintType, strategy, latencySec |
| `Sessions` | date, sessionId, skillId, minutes, endedReason, attempts, firstTryPct, hintsPerItem, medianLatencySec, learnerTalkPct, offTopic, frustrated, tired, breakthroughs |
| `Profile` | id, section, text, strength, locked, updatedAt, source |
| `Placement` | date, subject, skill, right, asked, missed, start_skill, sessionId (filled in by the sound check on her first visit) |
| `Metrics` | leave empty (even the header row is rewritten); it is redrawn after every lesson |

The `Plan` tab also has `source` and `reviewSkillIds` as columns 6 and 7. Leave `source` empty on rows you type (empty counts as `guardian`). `reviewSkillIds` is a comma-separated list of skill ids for the warm-up review (may be empty).

On `Profile`, a ticked box in column E means `locked`: Glowy never edits, strengthens, weakens or removes that note. **A note you type yourself (empty `source` column) counts as locked too**, ticked or not, so Glowy never rewrites or deletes it. Only notes Glowy wrote (`source` is `auto`) can change. To let Glowy take over a note of yours, type `auto` in its `source` cell. Sections are `helps`, `avoid`, `talk`, `hooks`, `energy`, `watch`. You can type your own notes (leave `id` empty, it is filled in; strength 1 to 5).

4. You can leave `Skills` alone: the sound check adds the full list, in teaching order. A skill id starts with `R-` for reading or `M-` for math. These two are filled in from the start:

| skill_id | name | order |
|---|---|---|
| `R-cvc` | CVC words | 1 |
| `M-add-20` | Add within 20 | 2 |

5. You can leave `Plan` empty: the sound check writes her first rows, and reading and math then take turns. To choose for yourself, add a row. Your newest row wins and stops the turns.
   - `focus_skill`: a skill id from `Skills`.
   - `decision`: exactly `advance`, `repeat` or `step back`.
   - `activities` and `wins_to_mention`: plain text. They are passed to the tutor as written, so write short sentences.

## 2. Paste the code
1. In the Sheet: Extensions > Apps Script.
2. Delete the default `Code.gs`. Create two files named `Code` and `lib` (they show as `Code.gs` and `lib.gs`) and paste in `Code.js` and `lib.js` from this folder.
3. Project Settings (gear) > tick **Show "appsscript.json" manifest file in editor**. Open `appsscript.json` and replace its content with the one in this folder.

`lib.js` ends with a line starting `if (typeof module`. Leave it; it does nothing in Apps Script.

## 2b. Set the Sheet up (one click)
In the Apps Script editor pick `setUpSheet` in the dropdown and press Run (approve the permission). It is safe to run again. It:
- in a brand-new spreadsheet, makes all ten tabs with their headers, two starter skills and the Pacific time zone. If any of the tabs already exist it leaves them alone;
- adds dropdowns to the `Plan` tab: `focus_skill` only accepts an id from `Skills` (so "r-CVC" is refused instead of silently giving Glowy no plan), and `decision` only accepts `advance`, `repeat` or `step back`;
- turns `Flags` column E (`handled`) into a checkbox. **When you have dealt with a flag, tick the checkbox in column E.** Unticked urgent rows show in red;
- sets plain text on the date columns, on the Results score columns (C and D) and on the Attempts `item` column, so "7/8" is never turned into a date;
- freezes the header row on every tab;
- adds a **Start here** tab with the three weekly steps and how to change her plan.

New flags are written with a Pacific time like `2026-12-20 5:00 PM` into the first empty row, so they stay near the top even when column E is full of checkboxes. Run it again after you paste new code.

## 3. Set Script Properties
Project Settings > Script Properties > Add:

| Property | Value |
|---|---|
| `SHEET_SECRET` | A long random string of letters and numbers only, 32 or more. Make one with a password manager. Requests are refused if it is under 16. |
| `GUARDIAN_EMAIL` | The address that gets flag emails and the weekly update (yours). |
| `LEARNER_NAME` | Optional. Her first name (more than one: separate with commas). It is only used to refuse any profile note that contains it, and is never sent to a model or put in an email. |
| `AUTO_PLAN` | `on` or `off` (default off). On: after each lesson the Sheet applies the tracker's rules and adds a Plan row marked `auto`. A row you type always wins for its week. |
| `MONTHLY_CAP_USD` | Optional. Only used to show "cost so far of cap" in the weekly update (default 40). |

## 4. Deploy as a web app
1. Deploy > New deployment > type **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**. (The secret is the lock; the URL alone does nothing.)
3. Deploy, then approve the permissions when asked (spreadsheet access and sending email). Google shows an "unverified app" warning because it is your own script: Advanced > Go to project.
4. Copy the **Web app URL**. That is `SHEET_URL`.

After any code change, use Deploy > Manage deployments > edit > New version. The URL stays the same.

## 5. Check it works
Optional: your first lesson also tests this. To check it on its own, replace the two values and run this in a terminal (the `-L` is needed because Apps Script redirects):

```
curl -sL -X POST "$SHEET_URL" -H "Content-Type: application/json" -d '{"secret":"YOUR_SECRET","action":"getUsage"}'
```

- Expect `{"ok":true,"todayMinutes":0,"monthCostCents":0}`.
- A wrong secret gives `{"ok":false,"error":"forbidden"}`.
- Send a test flag: `-d '{"secret":"YOUR_SECRET","action":"raiseFlag","severity":"check_in","summary":"setup test","source":"live"}'`. You should get an email titled "Glowy check-in" and a row in `Flags`. Delete the test row after.

## 6. Turn on the weekly update
1. In the Apps Script editor pick the function `installWeeklyDigest` in the dropdown and press Run. Approve the new permission (it lets the script make its own trigger).
2. Check Triggers (clock icon): one trigger for `sendWeeklyDigest`, weekly, **Monday, 7 AM to 8 AM** (Pacific). It reports on the week that just ended, so a lesson on Sunday evening is in it. Running `installWeeklyDigest` again replaces it, never doubles it, and removes the old Sunday trigger. (If you run `sendWeeklyDigest` by hand on a Monday it reports on last week; on any other day it shows the week so far.)
3. To test now, run `sendWeeklyDigest` by hand. The subject names what needs you (for example "Glowy weekly: 1 flag to check, CVC words stuck", or "nothing needs you"). The top of the email is a "Needs you this week" box with unhandled flags, a stuck skill, and any Plan row that Glowy ignores ("Plan row 5 ignored: …"), with links to the Flags and Plan tabs. Conflicting signals (a note says pictures help, the numbers say they don't) show as one "Mixed" line. The email has charts (accuracy, independence, reading speed or math score, retention) drawn inline, what Glowy works on next and why, what works and what does not, engagement and mood, minutes and cost against the cap, flag counts, and a stuck-skill warning. It never has her name, and never copies flag text (open the Flags tab for that).
4. After pasting new code, edit `appsscript.json` too (a new `script.scriptapp` permission) and make a new deployment version.

## Things to know
- **Sound check:** on her first visit Glowy asks a few questions and finds where reading and math each start. You get an email for each. To run one again, delete its rows in the `Placement` tab. It never starts for the account in `GUARDIAN_EMAIL`, so sign in to the site with that address when you test.
- New actions: `logSession` (one Sessions row, the Attempts rows, a fresh Metrics tab, then the next Plan row if `AUTO_PLAN` is on), `getProfile`, `updateProfile`. A `logSession` sent twice with the same `sessionId` is saved once.
- Weeks run Monday to Sunday, Pacific time. Accuracy, hints and answer time in `Sessions` count only the lesson's focus skill; review warm-up items are still in `Attempts`.
- Auto-plan: 90%+ first try on two separate days moves to the next skill of the same subject (in `Skills` order) and adds the old one to `reviewSkillIds` (last 3); 70 to 89% repeats with "switch activity type"; under 70% or 2+ frustrated moments steps back. A lesson only counts toward these rules if it had at least 5 attempts on the focus skill, so a short session never moves her on or back. A row you type for this week or later stops auto-plan until next week. Skim the Profile tab weekly at first: edit, delete or lock any note.
- If the newest Plan row has a typo (a skill id not in `Skills`, or a decision other than advance, repeat or step back), Glowy uses the last good row instead. The ignored row shows as "Plan row N ignored: …" at the top of the `Metrics` tab and in the weekly email, and auto-plan waits until you fix it.
- Profile notes that name a person, family, a place or a health word, or contain `LEARNER_NAME`, are refused by `updateProfile` (they show as `not allowed` in its reply). The same list runs in the agent.
- `logSession` also writes the session's `Usage` row if `logUsage` never arrived, so the daily limit and the monthly cap still count those minutes.
- Errors you may see: `no plan` (the `Plan` tab is empty before the sound check, or none of its rows has a good skill id and decision), `server error` (a tab is missing or misnamed), `bad ...` (a field failed validation).
- Flag emails never include the learner's name. The row is saved before the email is sent, so a mail failure never loses a flag (the reply then has `"mailed": false`).
- Apps Script limits: about 100 emails a day on a free account and one script call about once a second, far above what Glowy needs.
- Changing the secret: edit the Script Property, then update `SHEET_SECRET` in the web and agent settings together.
