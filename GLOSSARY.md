# Glossary

Use these exact words in specs, file names, functions, Sheet tabs and on screen.

## People
- **Learner**: Alvaro's sister, the only person who has lessons. Never put her real name in code, prompts or logs.
- **Guardian**: Alvaro. Sets the plan, gets flags, can sign in to test.
- **Allowed account**: one of the two Google accounts (learner, guardian) that may sign in. Kept in the `ALLOWED_EMAILS` setting, never in code.

## Glowy
- **Glowy**: the tutor character, a living lightstick. Original, not based on a real idol. Refer to Glowy as "he".
- **Face**: one of ten expressions: `happy`, `excited`, `proud`, `thinking`, `listening`, `surprised`, `oops`, `gentle`, `sleepy`, `wink`.
- **Face tag**: `[face]` at the start of each tutor reply. The app strips it before speaking and shows that face.
- **Outfit**: one of six looks: `stage`, `lyric`, `story` (reading), `dance`, `producer` (math), `encore` (wins).
- **Mouth level**: 0 to 1 loudness of Glowy's voice audio, used to stretch the mouth.

- **Arena**: everything around Glowy: far seats, beams, stage set, curtains and crowd. It never carries letters or numbers.
- **Hush**: her turn with a card on the wall. The lights soften and hold still so she can read.
- **Motion switch**: the "Motion" button in the top bar. On by default; off stops all movement.

## Lessons
- **Subject**: `reading` or `math`. Comes from the skill id prefix (`R-` or `M-`).
- **Skill**: one step in the sequence, with a **skill id** such as `R-cvc` or `M-add-20`. Listed in the Skills tab.
- **Plan**: the guardian's choice of focus skill and whether to advance, repeat or step back. Stored in the Plan tab, loaded as `today_plan`.
- **Session**: one live voice conversation, at most 20 minutes.
- **Quick check**: 5 to 10 items at the end of a lesson step that produce a Result.
- **Result**: one row in the Results tab, in the progress tracker's log format.
- **Sound check**: the placement Glowy runs by voice on the learner's first visit. Finds the skill where reading and math each start. On screen and out loud it's always "sound check", never "test". In code: `placement`.
- **Part**: up to five sound check questions on one skill. Four right passes it; two misses end it, and that skill is where she starts.
- **Ladder**: the fixed order of skills for a subject, in `LADDER` (`apps-script/lib.js`).
- **Screen card**: what the tutor puts on screen big: a word, a sentence, a number line or equal groups. Sent with the `show_on_screen` tool.

- **Letter sound**: one sound that isn't a word, like "sss" or "t". The tutor calls `listen_for_sound` before asking for one.
- **Sound note**: the bracketed line the tutor gets when she makes a letter sound: long or short, with or without her voice. With the letter checker on, also whether the letter matched.
- **Letter checker**: tells the sound Glowy asked for from one other sound, when it is sure (`letters.py`, ADR 0009). Off in lessons unless `LETTER_CHECK` is `on`.
- **Letter trial**: the guardian's own test of the letter checker, from the start screen. Nothing is saved but the minutes.

## Safety
- **Flag**: an alert to the guardian. Severity is `urgent` or `check_in`. Stored in the Flags tab and emailed.
- **Live flag**: a flag raised by the tutor during a session (`flag_for_alvaro` tool).
- **After-session check**: a Claude Haiku read of the transcript after the session ends, which raises flags the live tutor missed.
- **Help button**: the always-visible "Need help now?" button with crisis lines.
- **Backstage**: the music loop on the start and end screens, never during a show (ADR 0010). The **Music switch** turns it off on that device.

## Limits
- **Session limit**: 20 minutes, with a 2-minute warning.
- **Silence hang-up**: the session ends after 3 minutes with no speech.
- **Daily limit**: 60 minutes of sessions per day (Pacific time).
- **Monthly cap**: estimated spend per calendar month, default $40, setting `MONTHLY_CAP_USD`.
- **Usage row**: one row in the Usage tab per session: minutes and estimated cost.

## Learning about her (wave 5)
- **Learner profile**: up to 30 short notes on how she learns best, in the Profile tab. Read into the prompt as `learner_profile`.
- **Profile note**: one sentence (≤140 characters) in a section: `helps`, `avoid`, `talk`, `hooks`, `energy`, `watch`. Has a strength 1–5 and can be **locked** by the guardian. Notes he typed himself (source `guardian`) always count as locked.
- **Profile update**: the session-end step where Claude proposes **profile ops** (add, strengthen, weaken, edit, remove) and code checks them.
- **Attempt**: one item she answered: right or not, first try or not, hints, hint type, strategy, answer time.
- **Answer time** (`latencySec`): seconds from the end of Glowy's question to the start of her answer.
- **Hint type**: the teaching move Glowy used: `sound_it_out`, `chunk`, `picture`, `number_line`, `make_ten`, `skip_count`, `count_on`, `other`, `none`.
- **Moment**: something Glowy notices: `off_topic`, `frustrated`, `tired`, `breakthrough`.
- **Engagement**: talk time for her and Glowy, plus moment counts, per session.
- **Session row**: one row per session in the Sessions tab.
- **Retention**: first-try accuracy on a skill 7 or more days after it was advanced.
- **Auto plan**: a Plan row written by the Sheet from the tracker rules (`source = auto`). A **guardian plan** row always wins over earlier auto rows.
- **Review skill**: a mastered skill mixed into the warm-up to check retention.
- **Weekly digest**: the Monday 7 AM email about the week just ended, with metrics and what's working.
