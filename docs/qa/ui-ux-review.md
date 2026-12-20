# Glowy UI and UX review

Reviewed 2026-12-20 against the approved concert look (`mockups/lesson-screen/`), `docs/spec.md` and the PROGRESS log. No app code was changed. Before-and-after mockups for every suggestion are on the published mockup page (link in the thread).

**How it was checked:** built `web/` with `GLOWY_PREVIEW=1`, opened all 10 preview screens plus the help dialog, end confirm, pause and sign-in at Pixel 7 (412×839), a small Android (360×640) and MacBook (1440×900) in headless Chrome, and read the screen code. The "after" mockups are screenshots of a throwaway copy of the app with the suggested changes applied, so they show real fonts, sizes and layout. That copy is not in the project.

**Not checked:** a real phone, real audio and mic, a screen reader pass, live caption timing. Those need a live session.

## Summary

The phone look is strong and mostly kind to her: Atkinson Hyperlegible on the cards, big captions with extra spacing, 44px+ tap targets everywhere, lightsticks instead of scores, and the help button on every screen. The biggest problems are (1) the MacBook start and end screens are broken, (2) serious mode still looks like a game and never pauses for the help dialog, and (3) the number line gives away the answer and is busier than it needs to be for dyscalculia.

## Findings, most important first

| # | Severity | Where | Problem | Suggested change |
|---|---|---|---|---|
| 1 | High | MacBook start and end | The layout breaks at 900px and wider. On the start screen the "Need help now?" button drops below the ticket, the marquee becomes a big empty black box and the ticket is squeezed to the right. The end screen crams Glowy, the button and the text into one row. Cause: `.start .topbar` / `.end .topbar` keep `grid-area: top` while the grid's areas are set to `none`, so the grid makes extra columns (`concert.css` wide-screen block). | Give start a real two-column layout (stage left, ticket right, top bar across) and end a single centred column. One-line cause fix: `.start > .topbar, .end > .topbar { grid-area: auto }`. Add a MacBook screenshot test that checks the help button sits in the top bar. |
| 2 | High | Serious mode | When something serious happens the LED wall shows "Tonight's show is about to start", the crowd still shows "0 of 8 Glowsticks lit", and on a MacBook the blue calm light stops at 1280px with purple either side. | In serious mode, the wall shows a calm card: "You can talk to me, or to a person right now", Call 988 and Text 741741 buttons, "Or tell a grown-up you trust." Hide the crowd and the count. Make the whole page blue. |
| 3 | High | Help button | Opening "Need help now?" does not pause Glowy. He keeps talking and the mic stays on while she reads the crisis lines. | Opening help pauses the lesson (same path as Pause) and says so at the top: "Glowy is paused while this is open." Closing it resumes. |
| 4 | High | Phone lesson and start | Say it again, Pause and End fall below the fold on the groups card at Pixel 7 size, and "Yes, end it" is off screen after tapping End. On a 360×640 phone she has to scroll to find Start. On a voice-first screen these buttons are her only manual controls. | Pin the controls to the bottom of the screen with a soft fade behind them, make the crowd shorter on phones, and on short screens keep Start pinned at the bottom of the ticket. Put "End the show?" on its own line above "Keep going" and a coral-outlined "Yes, end it". |
| 5 | Medium-high | Number line (dyscalculia) | The card for "8 + 5 = ?" already draws both hops and labels the landing at 13 while Glowy asks "then how many more?", so the answer is on screen. All 21 ticks look the same, and on a phone the numbers are about 11–14px. | Show only the hops she has done, plus a dashed "+?" hop for the one she is working on. Bold ticks and labels at 0, 5, 10, 15, 20, faint ticks between. Labels about 40% bigger. Needs a small agent change: send the card again after each hop rather than all hops at once. Also check whether Atkinson's slashed zero confuses her; if it does, use the display font for numbers. |
| 6 | Medium | Status pill (voice flow) | There are only two states: "Glowy is talking" and "Your turn, I'm listening". In the gap while Glowy thinks after her answer, the pill says it's her turn, so she may say it again or talk over him. | Add a third state, "Glowy is thinking", lilac with slow dots, driven by the LiveKit agent state (`thinking`). |
| 7 | Medium | MacBook lesson | The LED wall is large but its content is not: sound tiles are 64px in a 330px card, buttons are 21px, the Glowsticks count is about 13px. | On wide screens, sound tiles 112px, sentences 60px, sums 80px, the number line full width, buttons 24px and 60px tall, the count 20px. |
| 8 | Medium | Groups card (dyscalculia) | Four dots are laid out 3 + 1, which she has to count one by one. | Use dice patterns (2×2 for 4, 3×2 for 6) so each group can be seen at a glance, with bigger dots. |
| 9 | Medium-low | Captions (dyslexia) | The caption sits on a striped "LED" texture. Patterned backgrounds behind text are harder for dyslexic readers. | Solid dark backing, line height 1.5. Keep sending one sentence at a time (already done). |
| 10 | Medium-low | Help dialog | On a phone the labels wrap unevenly ("Crisis Text Line" drops under its button), and "Childhelp" doesn't say when to use it. | One full-width button per line with a plain purpose under it: "Crisis line, talk to someone", "If typing is easier", "1-800-422-4453, if someone is hurting you", "Emergency". |
| 11 | Low | End screen | On a phone the confetti lands on the win sentence (it covers part of "sounded"). | Keep confetti in the top 40% of the screen. |
| 12 | Low | Time chip (dyscalculia) | "On air" says nothing about time until "2 min left" suddenly appears. | A "Show time" bar that fills up, with no numbers, until the 2-minute warning. |
| 13 | Low | Capitals (dyslexia) | "ADMIT ONE · GLOWSTICKS FAN SEAT" and the "GLOW UP TOUR" wall label are all capitals, which are harder to read. | Sentence case for those two. Keep the big glowing marquee title as a logo. |
| 14 | Low | Prompt copy | "Tap each sound with me" is the right phonics move (finger tapping), but on a touch screen she may tap the tiles, which do nothing. | Change the prompt line to "Tap your fingers for each sound", or make the tiles light up when tapped. |

## What already works (keep it)

- Every button and link is at least 44px tall at every width tested (the e2e test checks this).
- Atkinson Hyperlegible on cards, captions at 20–26px with extra letter and word spacing, warm paper behind the lesson cards.
- Progress is shown as lit lightsticks ("3 of 8 Glowsticks lit"), concrete and light on numbers.
- The help button is on every screen and comes forward in serious mode. End asks once before ending.
- Reduced motion turns off the beam sweep and the voice bars. Confetti doesn't move.
- The AI notice is on the start and sign-in screens.
- Main text contrast is high (dark ink on paper, white on near-black).

## Suggested order

1. #1, #2, #3 together (one small web ticket, mostly CSS plus a pause call from the help button).
2. #4 and #10 (phone controls and the help dialog).
3. #5 and #6 (each needs a small agent change: per-hop cards, and the agent state sent to the screen).
4. The rest as polish.
