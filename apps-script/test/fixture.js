// A "Sheet-shaped" fixture: rows as getValues() really returns them, not tidy strings (S1, S5, S2, S10).
//  - Dates come back as Date objects when a cell looks like a date.
//  - A checkbox column is pre-filled with FALSE on every row, used or not.
//  - A score typed as "7/8" can come back as July 8 when the column isn't Plain text.
// Check these shapes against a real Sheet once (run setUpSheet, call logResult, look at Results column C).

const skills = [["R-cvc", "CVC words", 1], ["R-blends", "Blends", 2], ["M-add-20", "Add within 20", 3]];

/** What Sheets hands back for a typed "YYYY-MM-DD" cell: a Date on that day (placed at 12:00 Pacific so any test machine reads the same day). */
const asDate = (ds) => new Date(ds + "T20:00:00Z");

/** What Sheets hands back for a typed score "7/8" in a General-format cell: a Date for July 8 of that year. */
const scoreAsDate = (right, total, year = 2026) => new Date(year, right - 1, total);

/** n untouched checkbox rows on the Flags tab: nothing but FALSE in column E. */
const emptyFlagRows = (n) => Array.from({ length: n }, () => ["", "", "", "", false]);

/** An Attempts row: date, sessionId, skillId, item, correct, firstTry, hints, hintType, strategy, latencySec. */
const attemptRow = (date, sessionId, skillId, firstTry, o = {}) => [asDate(date), sessionId, skillId, o.item || "cat", firstTry || !!o.correct, firstTry, o.hints || 0, o.hintType || "none", "", o.latency === undefined ? 3 : o.latency];

/** n Attempts rows for one session on one skill. firstTry: how many of them were right first try. */
const attemptRows = (date, sessionId, skillId, n, firstTry = n) => Array.from({ length: n }, (_, i) => attemptRow(date, sessionId, skillId, i < firstTry));

/** A Sessions row: date, sessionId, skillId, minutes, endedReason, attempts, firstTryPct, hintsPerItem, medianLatencySec, talkPct, offTopic, frustrated, tired, breakthroughs. */
const sessionRow = (date, sessionId, skillId, attempts, firstTryPct, o = {}) => [asDate(date), sessionId, skillId, o.minutes || 10, "done", attempts, firstTryPct, 0, 3, 40, 0, o.frustrated || 0, 0, 0];

module.exports = { skills, asDate, scoreAsDate, emptyFlagRows, attemptRow, attemptRows, sessionRow };
