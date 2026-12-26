# Contracts between the three parts

Parallel threads build against this file. Change it only through the planner thread.

## Settings (names only; values live in each host's settings, never in code)
| Name | Used by | What |
|---|---|---|
| `SHEET_URL` | web, agent | Apps Script web app URL |
| `SHEET_SECRET` | web, agent, apps-script | Shared secret sent in every request body |
| `GUARDIAN_EMAIL` | apps-script | Where flags are emailed |
| `ALLOWED_EMAILS` | web | Comma-separated Google accounts allowed to sign in |
| `MONTHLY_CAP_USD` | web, apps-script (weekly email) | Default 40 |
| `DAILY_LIMIT_MIN` | web, agent | Default 60. Set the same value in both places |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | web, agent | LiveKit Cloud |
| `ANTHROPIC_API_KEY`, `DEEPGRAM_API_KEY`, `ELEVEN_API_KEY`, `ELEVEN_VOICE_ID` | agent | Model and voice providers |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` | web | Google sign-in |

## Apps Script (one URL, POST JSON, always `{"secret": "...", "action": "...", ...}`)
Replies are `{"ok": true, ...}` or `{"ok": false, "error": "..."}`. Text that starts with `= + - @` is stored with a leading `'` so the Sheet never runs it as a formula.
| action | Request fields | Reply fields |
|---|---|---|
| `getPlan` | `subject?` (reading or math: what her ticket says; only chooses between two `auto` rows that take turns) | `plan: {weekOf, focusSkillId, focusSkillName, subject, decision, activities, winsToMention, daysSinceLesson, recentScores}` (`daysSinceLesson`: number or null; `recentScores`: up to 3 like `"6 of 8"`, oldest first) |
| `logResult` | `skillId` (text, `R-` or `M-`), `itemsRight`, `itemsTotal`, `wcpm?` (whole numbers), `errors` (text, may be empty), `strategy` (text), `mood` (`easy`\|`ok`\|`frustrated`), `minutes`, `resultId` (ticket 14/15: `<sessionId>-r<n>`; a repeat with the same id is ignored) | `row` (`duplicate: true` on a repeat) |
| `raiseFlag` | `severity ("urgent"|"check_in"), summary, source ("live"|"after_session")` | `row` (also emails `GUARDIAN_EMAIL`) |
| `logUsage` | `sessionId` (letters, digits, `-`), `minutes`, `costCents` (whole cents). One row per sessionId: a repeat is ignored (ticket 15) | `row` (`duplicate: true` on a repeat) |
| `getUsage` | none | `todayMinutes, monthCostCents` (Pacific time) |

## LiveKit room
- Room name: `lesson-<sessionId>`. The web route mints the token with participant metadata `{"sessionId": "...", "subject": "reading"|"math", "outfit": "<outfit>"}`. It never includes the email.
- `POST /api/session` first takes a start lock (ticket 26, S11): it creates the guard room `start-lock` with its own sessionId as metadata. LiveKit returns the existing room to a second creator, so only the request that sees its own sessionId goes on, and the loser gets 409 `session_open`. The guard is deleted when the start finishes, and a guard left by a crash closes itself after 60 s. The winner then refuses with 409 `session_open` while any `lesson-` room is open (one lesson at a time), else creates the room with the agent `glowy` dispatched into it, then mints a 2-minute, mic-only token. LiveKit errors give 502 `livekit_unavailable`.
- The agent ends the session when the learner leaves the room.

## Web routes
Both check the signed-in email against `ALLOWED_EMAILS` first (401 `not_signed_in`, 403 `not_allowed`).
| Route | Reply |
|---|---|
| `POST /api/session` | see LiveKit room, above |
| `GET /api/plan` | `{ok: true, subject: "reading"\|"math", skillName, minutesLeft}` (`minutesLeft`: the smaller of 20 and what's left today, ticket 19/S13) from Apps Script `getPlan`. Nothing else from the Plan reaches the browser. Errors: 500 `not_configured`, 502 `plan_unavailable` (no Plan row, Sheet down). |

The start screen calls `GET /api/plan`. With a plan, the subject is fixed to the planned one and she only picks between that subject's two outfits (the first is the default), so the outfit and the lesson can't disagree. Without one (error or still loading) she can pick Reading or Math as before.

## Data messages, agent to browser (topic `glowy`, JSON)
| type | fields | Browser does |
|---|---|---|
| `face` | `face` (one of the 10) | swap Glowy's face |
| `outfit` | `outfit` (one of the 6) | swap outfit. `encore` is sent on a 90%+ result and the browser goes back to the earlier outfit after 4 s by itself; the agent never sends a revert. `stage` on any flag. |
| `caption` | `text` (the face tag already removed) | show as LED subtitle |
| `card` | `card: {kind: "word", text, sounds: string[], lit: number} | {kind: "sentence", text} | {kind: "numberLine", from, to, start, hops: number[], working?: boolean, question} | {kind: "groups", groups, each, question}` | show on the LED wall |
| `progress` | `right, total` | light that many crowd lightsticks. In a lesson Glowy sends it after every right answer, with `right` and `total` both her right answers so far; it never goes down |
| `night` | `subject` ("reading"\|"math") | sent when Glowy teaches another subject than her ticket said, or she asks to change: the title and stage follow him |
| `warning` | `minutesLeft` | update the time chip |
| `serious` | `on: boolean` | beams off, blue house lights, help button forward |
| `end` | `reason ("done"|"time"|"silence"|"daily_limit"|"guardian"), win` | end screen |
| `heard` | `text` (her final transcript of one turn, at most 80 characters; ticket 22; `a sound` when she made a letter sound instead of a word) | show a small "You said: …" chip under the caption until Glowy speaks again |

Card limits (both sides refuse anything bigger, and the agent checks before it tells the model "shown"): numberLine numbers are whole numbers within ±1000, `to - from` is 1 to 200, at most 20 hops, and `start` plus every running total of `hops` stays within `from`..`to`; groups: `groups` 1–12 and `each` 1–12; word: 1–20 `sounds`, each 1–20 characters, `lit` 0..number of sounds; text fields at most 400 characters.

## Browser to agent (topic `glowy`, JSON)
`{type: "repeat"}` (Say it again; the agent ignores a repeat within 3 s of the last) · `{type: "pause", on: boolean}` (Glowy says nothing until `on: false`) · `{type: "end"}`

## Sound check (placement)
Glowy runs it by voice on the learner's first visit. Why it works this way: `docs/adr/0007-sound-check.md`.

| action | Request fields | Reply fields |
|---|---|---|
| `getPlacement` | none | `reading` and `math`, each `{checked: skillId[], startSkillId: string or null}`; `guardianEmail` (web server only, never sent to the browser) |
| `logPlacement` | `sessionId`, `skillId` (on the ladder), `right`, `asked` (1 to 20), `missed` (text, at most 400, may be empty), `startSkillId?` (on the part that settles the subject) | `row` (`duplicate: true` when that part, or the whole subject, is already saved) |

- Placement tab: date | subject | skill | right | asked | missed | start_skill | sessionId. Made on first use. Deleting a subject's rows makes Glowy check it again.
- The part with `startSkillId` also adds any missing ladder skills to Skills, adds an `auto` Plan row, and emails `GUARDIAN_EMAIL`.
- `getPlan` after that: the newest `auto` rows for reading and math take turns (the subject not in the last Sessions row that counts; reading first). A lesson counts with 5 answers or 10 minutes, so a dropped one keeps its turn. A guardian row ends the turns and wins, as before.
- `POST /api/session` takes an optional `trial: "sound_check"` or `"letter"` (guardian only, ignored otherwise) and replies with `soundCheck: boolean`. The server picks the mode and adds `"mode": "sound_check"`, `"sound_check_trial"` or `"letter_trial"` to the participant metadata; a lesson has no `mode`.
- `GET /api/plan` replies `{ok, soundCheck: "new" or "resume", minutesLeft}` while the learner's sound check isn't finished, and adds `guardian: true` for the guardian. The guardian is whoever signs in with the `GUARDIAN_EMAIL` address.
- A Sheet that doesn't know `getPlacement` yet means normal lessons.
- During a sound check, `progress` counts questions answered, not right answers. No Sessions, Attempts or Results rows are written; Usage and flags are.

## Wave 5: learner profile and metrics (tickets 9 to 11)
All lengths are characters; anything longer or out of range is refused (`{ok:false,error:"bad <field>"}`).

### Changed: `getPlan`
Reply `plan` also has `reviewSkillIds: string[]` (may be empty) and `source: "auto"|"guardian"`. A Plan row with an empty source column counts as `guardian`. The newest guardian row wins over any auto row written before it; an auto row written after it wins.

### New actions
| action | Request fields | Reply fields |
|---|---|---|
| `logSession` | `sessionId`, `skillId`, `minutes`, `costCents?` (whole cents; optional, see "Second QA sweep changes"), `endedReason` (the `end` reasons), `attempts` (at most 200, see below), `engagement` (see below) | `row`, `attemptsSaved`, `attemptsSkipped` (ticket 15: a bad attempt is skipped, not the whole session; `item` and `strategy` are cut to 40 and 60 characters counted as code points, not refused), `plan` (the new auto plan, or `null` if unchanged or auto-plan is off) |
| `getProfile` | none | `notes: [{id, section, text, strength, locked, updatedAt}]` (`locked` is `true` for a ticked note and for any note with source `guardian`, ticket 24), `rendered` (at most 1,500 characters, strongest notes first, grouped by section, for the prompt) |
| `updateProfile` | `sessionId`, `ops` (at most 10, see below) | `applied`, `skipped` (with a reason each) |

`attempts[]`: `{skillId, item (≤40), correct: bool, firstTry: bool, hints (0–5), hintType ("sound_it_out"|"chunk"|"picture"|"number_line"|"make_ten"|"skip_count"|"count_on"|"other"|"none"), strategy (≤60, may be empty), latencySec (0–120, one decimal, or null)}`

`engagement`: `{learnerTalkSec, glowyTalkSec, offTopic, frustrated, tired, breakthroughs}` (whole numbers ≥ 0)

`ops[]`: `{op:"add", section, text}` · `{op:"strengthen"|"weaken"|"remove", id}` · `{op:"edit", id, text}`. Sections: `helps`, `avoid`, `talk`, `hooks`, `energy`, `watch`. Text: one sentence, at most 140 characters. New notes start at strength 2, range 1–5; weakening below 1 removes the note. Locked notes are skipped. When there are more than 30 notes, the weakest unlocked, oldest note is dropped.

### Sheet tabs (new)
- **Attempts**: date | sessionId | skillId | item | correct | firstTry | hints | hintType | strategy | latencySec
- **Sessions**: date | sessionId | skillId | minutes | endedReason | attempts | firstTryPct | hintsPerItem | medianLatencySec | learnerTalkPct | offTopic | frustrated | tired | breakthroughs
- **Profile**: id | section | text | strength | locked (checkbox) | updatedAt | source (`auto`|`guardian`)
- **Weekly digest**: emailed Monday at 7 AM Pacific about the Monday-to-Sunday week just ended (ticket 24, S8; it was Sunday 6 PM).
- **Metrics**: rewritten after every `logSession`; one block per metric in `docs/spec-learner-profile.md`
- **Plan** gains columns: source | reviewSkillIds (comma-separated)

### Settings (new)
| Name | Used by | What |
|---|---|---|
| `AUTO_PLAN` | apps-script | `on` or `off` (Script Property) |
| `PROFILE_MODEL` | agent | default `claude-sonnet-5-5` |

## Second QA sweep changes (tickets 24 and 25)
- `logSession` also takes `costCents` (whole cents). If no Usage row exists for its `sessionId`, it writes one, so the minutes still count when `logUsage` failed (S12).
- `updateProfile` refuses any note that names a person: a capitalised word that isn't the first word, other than "Glowy" and "I", or the `LEARNER_NAME` setting. It also refuses notes with family, place or health words, using the same list as the agent's filter (S3).
- The agent runs the same privacy check on the free-text fields `item`, `strategy` and `errors` before sending them, and replaces a failing value with `-` (S14).
- Auto plan counts only sessions with 5 or more focus attempts (S2). Notes with source `guardian` count as locked (S9).

| Setting | Used by | What |
|---|---|---|
| `LEARNER_NAME` | agent, apps-script | Optional. Her first name, used only to block it from notes and free text. It's never sent to a model |
