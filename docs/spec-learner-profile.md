# Spec: Glowy learns how to teach her (learner profile and metrics)

Asked by Alvaro on 2026-12-20. Words follow `GLOSSARY.md`; contract changes are in `docs/contracts.md` under "Wave 5".

## What it does
1. **Glowy remembers what works.** A short **learner profile** (at most 30 notes, about 1,500 characters) lives in a Profile tab. It's read at the start of every session and put into the tutor prompt, so Glowy uses the hints, examples and pacing that work for her and avoids the ones that don't.
2. **The profile updates itself after every session.** A Claude Sonnet 5.5 call reads that session's attempts, engagement counts and the in-memory transcript, then proposes small edits: add a note, strengthen or weaken one, or remove one. Code checks every edit before it's saved. The transcript is then thrown away, as before.
3. **Every answer is measured.** During the lesson Glowy records each attempt: the item, whether she got it right first time, how many hints she needed, which kind of hint, her strategy, and how long she took to answer. He also notes moments (off topic, frustrated, tired, breakthrough). The Sheet stores these in Attempts and Sessions tabs.
4. **Metrics show what is working.** A Metrics tab, recalculated after each session, and a short weekly email on Monday morning (about the week just ended) show what's working and what isn't.
5. **The plan advances itself** (if Alvaro picks that on the decision card). After each session the Sheet applies the progress tracker's rules and writes the next Plan row, marked `auto`. A row Alvaro types himself always wins.

## Metrics (all computed in `apps-script/lib.js`, deterministic)
| Metric | How | Shows |
|---|---|---|
| First-try accuracy per skill, per week | right first time / attempts | Is the skill landing |
| Hints per item, per week | mean hints | Is she getting more independent |
| Answer time, per week | median `latencySec` of right answers | Is it getting automatic (fluency) |
| Reading speed and math score | from Results (WCPM, score) | The tracker's own numbers |
| Retention | first-try accuracy on a skill's items 7 or more days after it was advanced | Does it stick |
| Hint effectiveness | for each hint type, the share of attempts right after that hint | Which teaching moves work for her |
| Engagement | minutes per session, her share of talk time, off-topic and frustration per 10 minutes, how sessions end | Is she enjoying it |
| Stuck alert | no first-try gain on the focus skill for 3 weeks | The tracker's "ask the school for an evaluation" rule, in the weekly email |

## Profile rules (privacy first: she's a minor)
- Six sections: `helps` (what helps her learn), `avoid` (what doesn't work), `talk` (how she says things, such as "she says 'yeah' when unsure"), `hooks` (examples that grab her), `energy` (pacing, when she tires), `watch` (error patterns like b/d).
- Each note is one plain sentence of 140 characters or less about **learning only**. Never names, places, people, family, health, feelings about home, school drama, or anything from a safety moment. No quotes of her words longer than three words. No numbers with five or more digits.
- If a session had any flag, live or after-session, the profile isn't updated from that session at all.
- Alvaro can read, edit, delete or **lock** any note in the Sheet. The updater never touches a locked note.
- No audio is ever stored. Speech patterns are stored only as short notes like the `talk` example above.

## Minimum evidence for automatic decisions (added after QA sweep 2)
No automatic decision is made from thin data: auto plan counts a session only if it has at least 5 attempts on the focus skill, the stuck alert needs at least 3 counted sessions, and the profile updater needs at least 3 attempts. The thresholds are guesses until real data comes in; revisit after her first month.

## Out of scope (for now)
A progress page in the web app, sharing reports with her school, fine-tuning or training any model, and storing transcripts.

## Tickets (Sonnet)
| # | Ticket | Touches | Blocked by |
|---|---|---|---|
| 9 | Sheet: tabs Attempts, Sessions, Profile, Metrics; Plan gets `source` and `reviewSkillIds`; actions `logSession`, `getProfile`, `updateProfile`; metrics in lib.js; weekly digest trigger; `nextPlan` auto-plan if chosen; SETUP.md update | apps-script/ | contract (done) |
| 10 | Agent measures and uses the profile: tools `log_attempt` and `note_moment`, answer timing and talk-time counters, `getProfile` into the prompt, review warm-up from `reviewSkillIds`, `logSession` at the end, `SessionSummary` carries attempts and engagement | agent/ (not after_check.py) | contract (done) |
| 11 | Profile updater: `profile_update.py` session-end hook (Sonnet 5.5) proposing ops, a code privacy filter, skip on any flag, register the hook, and tests including a disclosure transcript that must produce no ops | agent/profile_update.py, one line in tutor.py, tests | 10 |

Waves: **wave 5**: 9 and 10 in parallel (separate folders, neither touches web/, where ticket 8 is running). **Wave 6**: 11.
