# Glowy UI and UX review, second pass

Reviewed 2026-12-20. This pass only lists what the first review (`ui-ux-review.md`) and the QA sweep (`qa-sweep-2026-12-20.md`) missed. No app code was changed. Every suggested change has a before-and-after mockup on the mockup page (`mockups-2/index.html`, also created as a private artifact, link in the thread).

**How it was checked:** built `web/` with `GLOWY_PREVIEW=1` and opened all 10 preview screens plus help, pause, sign-in and serious-mode help in headless Chrome. Sizes: Pixel 7 (412×839), the same phone sideways (839×412) and MacBook (1440×900). Modes: 150% text (as with Android's font size setting), simulated deuteranopia, forced colours (high contrast) and reduced motion. Also read the accessibility tree and the keyboard tab order. The Sunday email was rendered from `buildDigest` with the wave 5 test data, and the Sheet's tabs were read from `SETUP.md` and `lib.js`. The "after" phone shots are the real app with the change applied in the browser, so fonts and sizes are real. The email, Sheet and screen-reader panels are drawn mockups.

**Not checked:** a real phone, live audio and mic (so turn-taking timing), a live TalkBack or VoiceOver pass, and Gmail's own rendering of the email.

## Summary

The edges are where it's weakest. A sideways phone hides every control. Her first visit has no explanation before Chrome asks for the mic. In a lesson, she can't see whether Glowy heard her or what he heard, and Pause looks almost the same as playing. After a serious moment, the help dialog and the end screen still use party wording. For Alvaro, the Sunday email puts the open flag on its last line and contradicts itself. The Sheet breaks silently on a mistyped skill id.

## Findings, most important first

| # | Severity | Where | Problem | Suggested change |
|---|---|---|---|---|
| 1 | High | Phone sideways (landscape) | At 839×412 only the top bar and the card show. Glowy, the turn pill, the crowd and Say it again, Pause and End are all below the fold. On the start screen, Start the show is off screen. The phone layout is one column until 900px, so a sideways phone gets it. | Add a short-screen layout (`orientation: landscape` and `max-height: 520px`). In a lesson, the card goes on the left, with Glowy, the pill, a short crowd and the buttons on the right. On the start screen, Glowy goes beside the ticket and the marquee hides. |
| 2 | High | First visit | Nothing says this is a talking lesson, or how turns work. The first tap on Start the show triggers Chrome's mic prompt with no warning. If she taps Block, QA #1 shows what follows. | Show a one-time "How the show works" ticket, remembered in `localStorage`. It has three lines using the real pills: "Glowy is talking: listen", "Your turn: just say it out loud", and "Say it again / Pause any time". Under them, "Chrome will ask to use your microphone. Tap Allow." The button reads "Got it, start the show". |
| 3 | Medium-high | Turn-taking | The teal "Your turn" pill's bars move the same whether she speaks or not, and only Glowy's words are shown. A misheard "three" or "thirteen" turns a right answer wrong with no visible reason. That's a bad surprise with dyscalculia. | Drive the pill's bars from her mic level (the local track's audio level, the same way the mouth works), and show "I hear you" while she speaks. Show a short "You said: three" chip under the caption. This needs a small agent change: send her final transcript as a new `{type:"heard", text}` message (bounded, like captions). |
| 4 | Medium-high | Pause | Paused only changes the small pill. The card, caption, Glowy and crowd stay bright, and Resume looks like any other button. Say it again stays active and sends `repeat` while paused. | When paused, put a card on the LED wall: "Paused. Take your time. Glowy will wait. Your mic is off." Dim the stage and crowd, hide Say it again, and make Resume the big coral button. |
| 5 | Medium-high | Tone after a serious moment | In serious mode, the help dialog closes with the coral party button "Back to the show". After a lesson with a serious moment, the end screen keeps "That's a wrap! Great job tonight.", the "Show complete" chip, the lightstick count and "See you tomorrow". (The first review's #2 covers the lesson screen only.) | In serious mode, the dialog button is calm blue: "Close and go back to Glowy". The gentle end screen says "Thank you for tonight. Telling someone how you feel takes courage. You can talk to Alvaro or another grown-up you trust any time." It hides the crowd and count, changes the chip to "Show over", and has a calm blue "Close for now". |
| 6 | Medium | End screen numbers | The win says "You read 7 of 8 words", while the crowd lights all 8, because `EndScreen` sets `shown = total` for a finished show. Two different numbers next to each other are what dyscalculia trips on. | Light the real count, and show "7 of 8 Glowsticks lit" so it matches the sentence. |
| 7 | Medium | Sunday email (`buildDigest`) | The unhandled flag is the last line, after three charts. "Teaching moves that worked: Pictures help." sits just above "What did not work: pictures (0 of 3 right after)". It has decimals ("16.7%") and jargon ("frustration 2.5 per 10 min", "step back: CVC words (auto)"). The subject line is the same every week, there's no link to the Sheet, and the footer is 12px grey. | Put a "Needs you this week" box at the top for open flags and a stuck skill, with a link to the Flags tab, and name them in the subject: "Glowy weekly: 1 flag to check, CVC words stuck". Merge conflicting signals into one "mixed" line. Round percentages. Write plain sentences ("She got frustrated twice"). Link the Plan tab and the Sheet (the script can use `SpreadsheetApp.getActive().getUrl()`), with the footer at 14px. |
| 8 | Medium | The Sheet as Alvaro's interface | Plan's `focus_skill` is typed by hand: "r-CVC" doesn't match "R-cvc", so `buildPlan` returns null and Glowy runs with no plan, with no warning. Flags `handled` is checked with `toBool`, so typing "yes" or "done" still counts as not handled. Flag times are written as UTC ISO text (`2026-12-23T01:00:00.000Z` for a 5 PM Pacific flag). Headers are code names. | Add a one-click `setUpSheet()` (run like `installWeeklyDigest`). It adds data-validation dropdowns from `Skills` for focus skill and for decision, and a checkbox on Flags `handled`. It turns unhandled urgent rows red with conditional formatting, freezes row 1, and adds a "Start here" tab with three steps. Write flag times as Pacific text. Optionally, the digest can warn "Plan row for Dec 28 names a skill that isn't in Skills". |
| 9 | Medium | Large text (Android font size) | At 150%, "Tonight · 20 min" runs under "Need help now?" and the help label is cut off (both are `nowrap`). The marquee and Glowy push the ticket and Start far down. | Let the top bar wrap, with help kept whole on the right. At large text sizes, shrink the marquee and Glowy. Add a 150%-text check to the e2e screens test. |
| 10 | Medium-low | Colour-only states | Lit sound tiles and the chosen ticket options differ only by colour. With deuteranopia (simulated), lit and unlit tiles look almost the same. In forced colours, the chosen option, lit tiles and the Start button lose their styling, so Start looks like plain text. | Lit tiles get a thicker border and a tick in the dot, and unlit tiles a dashed border. Chosen options get a tick. Add a `@media (forced-colors: active)` block with borders on `.btn`, `.helpbtn`, `.pick button` and `.status`, and an outline on the chosen and lit items. |
| 11 | Medium-low | Screen reader and Select to Speak | Captions are `aria-live="polite"`, so TalkBack reads each sentence while Glowy's voice says it. The change to "Your turn" isn't announced. The lesson has no heading. Glowy's label reads "Glowy, looking listening". The ticket's `role="radio"` buttons are separate tab stops and don't move with arrow keys. | Turn the caption live region off while his audio plays (or always; the voice already carries it). Make the turn pill `role="status"`. Add a visually hidden `h1` ("Math night"). Use labels like "Glowy is listening". Give the radio groups roving tabindex and arrow keys. |
| 12 | Low | Lesson start | Every lesson opens with "0 of 8 Glowsticks lit": a zero on screen before she has said anything. | Until the first stick lights, say "Get one right to light a Glowstick". |
| 13 | Low | End after quiet | After the show stops for silence, the button still says "See you tomorrow", though she can start again now. | Match the button to the reason: "Back to the start" after quiet, "See you tomorrow" after a full show or the daily limit, "OK" for guardian. |
| 14 | Low | Sign-in | It's the only screen without "Need help now?", and she sees it whenever her sign-in runs out. | Add the same top bar with the help button. |

## Checked and fine

- Reduced motion: the beams, voice bars and sweep stop, confetti is static, and "Glowy is talking" vs "Your turn" still differ by words and colour.
- Turn pill colours under deuteranopia: yellow and teal still differ clearly in lightness.
- No sideways scroll at any size or mode tested, including 150% text.
- The help dialog's crisis links are real `tel:` and `sms:` links, and the dialog traps focus (native `<dialog>`).
- The flag email and the digest never include her name or the flag text, as intended.

## Overlaps with earlier docs

- #1 (sideways) is new. It goes with first review #4 (controls pinned in reach on phones), and one ticket can do both.
- #2 (first visit) is the "before" half of QA #1 (mic blocked). Priming should cut how often she hits it.
- #4 (pause) depends on QA #18 (Pause doesn't stop Glowy) for the agent side.
- #5 is the end-screen and dialog half of first review #2 (serious mode).

## Suggested order

1. #1, #2 and #9 together: one web ticket, mostly CSS plus a first-visit flag.
2. #4, #5, #6, #12, #13 and #14: one small web ticket of copy and state changes.
3. #7 and #8: one Apps Script ticket for Alvaro's side.
4. #3: needs the agent's `heard` message and the browser's mic level.
5. #10 and #11 as accessibility polish.
