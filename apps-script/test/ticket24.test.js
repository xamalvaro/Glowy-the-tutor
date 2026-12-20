// Ticket 24: Sheet data you can trust. S2, S3 (Sheet half), S8, S9, S10, S12 (Sheet half), with Sheet-shaped rows.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const lib = require("../lib.js");
const fx = require("./fixture.js");

const TODAY = "2026-12-23"; // a Wednesday

// ---- S2: auto-plan needs enough focus attempts ----

// Plan row typed last week, so auto-plan is allowed to act this week.
const plans = [[fx.asDate("2026-12-14"), "R-cvc", "repeat", "", "", "", ""]];
const run = (sessions, attempts) => lib.nextPlan([], sessions, plans, fx.skills, TODAY, attempts);

test("S2: two days with one right answer each do not advance her", () => {
  const sessions = [fx.sessionRow("2026-12-21", "s1", "R-cvc", 1, 100), fx.sessionRow("2026-12-22", "s2", "R-cvc", 1, 100)];
  const attempts = [...fx.attemptRows("2026-12-21", "s1", "R-cvc", 1), ...fx.attemptRows("2026-12-22", "s2", "R-cvc", 1)];
  assert.equal(run(sessions, attempts), null);
});

test("S2: five right answers on each of two days still advance her", () => {
  const sessions = [fx.sessionRow("2026-12-21", "s1", "R-cvc", 5, 100), fx.sessionRow("2026-12-22", "s2", "R-cvc", 5, 100)];
  const attempts = [...fx.attemptRows("2026-12-21", "s1", "R-cvc", 5), ...fx.attemptRows("2026-12-22", "s2", "R-cvc", 5)];
  const next = run(sessions, attempts);
  assert.deepEqual([next.decision, next.focusSkillId], ["advance", "R-blends"]);
});

test("S2: one session with one miss does not step her back, five misses do", () => {
  assert.equal(run([fx.sessionRow("2026-12-22", "s1", "R-cvc", 1, 0)], fx.attemptRows("2026-12-22", "s1", "R-cvc", 1, 0)), null);
  const next = run([fx.sessionRow("2026-12-22", "s1", "R-cvc", 5, 0)], fx.attemptRows("2026-12-22", "s1", "R-cvc", 5, 0));
  assert.equal(next.decision, "step back");
});

test("S2: review attempts on another skill don't make a session count", () => {
  const sessions = [fx.sessionRow("2026-12-22", "s1", "R-cvc", 8, 0)];
  const attempts = [...fx.attemptRows("2026-12-22", "s1", "R-cvc", 2, 0), ...fx.attemptRows("2026-12-22", "s1", "R-blends", 6, 6)];
  assert.equal(run(sessions, attempts), null);
});

// ---- S3 (Sheet half): privacy ----

const NOW = new Date("2026-12-20T12:00:00Z");
const add = (text) => lib.applyProfileOps([], [{ op: "add", section: "helps", text }], NOW, { learnerNames: lib.learnerNames("Mia") });

test("S3: notes that name a person, family, a pet, a place, health, or LEARNER_NAME are refused", () => {
  for (const text of [
    "Mia answers faster when Glowy uses her name.",
    "Likes examples about her sisters and friends.",
    "Her teachers use number lines in class.",
    "Loves stories about her dog Biscuit.",
    "Talks about her mum and nana a lot.",
    "Dyscalculia means she needs objects first.",
    "Takes meds in the morning, so mornings are slow.",
    "Likes examples from Mexico and her trip to Disneyland.",
    "mia likes pictures.",
  ]) {
    const r = add(text);
    assert.deepEqual([r.applied, r.skipped], [0, [{ index: 0, reason: "not allowed" }]], text);
  }
});

test("S3: plain learning notes still go in, including number lists", () => {
  for (const text of ["Pictures help her see the sum.", "Skip counts 10, 20, 30, 40 easily now.", "Glowy's jokes keep her going.", "Says yeah when unsure."]) {
    assert.equal(add(text).applied, 1, text);
  }
});

test("S3: an edit to a private note is refused and the old text stays", () => {
  const notes = [{ id: "n1", section: "helps", text: "Pictures help.", strength: 3, locked: false, updatedAt: "", source: "auto" }];
  const r = lib.applyProfileOps(notes, [{ op: "edit", id: "n1", text: "Her sister Rosa helps." }], NOW, {});
  assert.deepEqual([r.applied, r.notes[0].text], [0, "Pictures help."]);
});

// ---- S9: guardian notes are locked ----

test("S9: a note the guardian typed can't be edited, weakened or removed, and isn't pushed out when the profile is full", () => {
  const typed = { id: "n1", section: "helps", text: "Pictures help.", strength: 1, locked: false, updatedAt: "2026-01-01T00:00:00.000Z", source: "guardian" };
  const r = lib.applyProfileOps([typed], [{ op: "edit", id: "n1", text: "Number lines help." }, { op: "weaken", id: "n1" }, { op: "remove", id: "n1" }], NOW, {});
  assert.deepEqual([r.applied, r.skipped.map((s) => s.reason), r.notes[0].text], [0, ["locked", "locked", "locked"], "Pictures help."]);
  const full = Array.from({ length: 30 }, (_, i) => ({ ...typed, id: "n" + (i + 1), text: "Note " + i }));
  assert.deepEqual(lib.applyProfileOps(full, [{ op: "add", section: "hooks", text: "Animals." }], NOW, {}).skipped, [{ index: 0, reason: "full" }]);
  assert.equal(lib.publicNote(typed).locked, true);
});

// ---- S8: Monday report about the week just ended ----

test("S8: a Sunday evening lesson is in the Monday email, and notes join without stray full stops", () => {
  const raw = {
    attempts: fx.attemptRows("2026-12-27", "s9", "R-cvc", 6, 3),
    sessions: [fx.sessionRow("2026-12-27", "s9", "R-cvc", 6, 50, { minutes: 12 })],
    results: [], plans: [[fx.asDate("2026-12-21"), "R-cvc", "repeat", "", "", "auto", ""]], skills: fx.skills, usage: [], flags: [],
    profile: [["n1", "helps", "Pictures help her.", 4, false, "", "auto"], ["n2", "helps", "Short turns help.", 3, false, "", "auto"]],
  };
  assert.equal(lib.digestDay("2026-12-28"), "2026-12-27", "Monday means the week that just ended");
  assert.equal(lib.digestDay("2026-12-23"), "2026-12-23", "a test run midweek shows that week so far");
  const monday = lib.buildDigest(raw, lib.digestDay("2026-12-28"), { today: "2026-12-28" });
  assert.match(monday.text, /Week of Dec 21: 1 lesson, 12 minutes/);
  const old = lib.buildDigest(raw, "2026-12-28", {});
  assert.match(old.text, /Week of Dec 28: 0 lessons/, "the week the old code would have reported");
  assert.match(monday.text, /Working: Pictures help her; Short turns help\./);
  assert.ok(!/\.;/.test(monday.text) && !/\.<\/li>/.test(monday.html));
});

// ---- S10: a typo in the newest Plan row ----

test("S10: the newest unusable Plan row is skipped, and the email and Metrics say so", () => {
  const rows = [[fx.asDate("2026-12-14"), "R-cvc", "repeat", "a", "", "", ""], [fx.asDate("2026-12-21"), "R-cvc", "Repeat it", "", "", "", ""]];
  assert.equal(lib.buildPlan(rows, fx.skills).decision, "repeat");
  assert.equal(lib.buildPlan(rows, fx.skills).activities, "a");
  const warnings = lib.planWarnings(rows, fx.skills, TODAY);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^Plan row 3 ignored: it has the decision "Repeat it"/);
  assert.match(warnings[0], /Glowy is using row 2 instead\./);
  const raw = { attempts: [], sessions: [], results: [], plans: rows, skills: fx.skills };
  const grid = lib.buildMetricsSheet(raw, TODAY);
  assert.match(String(grid[0][0]), /^Plan row 3 ignored/);
  assert.equal(new Set(grid.map((r) => r.length)).size, 1);
  const d = lib.buildDigest({ ...raw, usage: [], flags: [], profile: [] }, TODAY, {});
  assert.match(d.text, /Plan row 3 ignored/);
  assert.match(d.subject, /Plan needs a fix/);
});

test("S10: with no usable row at all there is no plan, and auto-plan leaves a typo alone", () => {
  assert.equal(lib.buildPlan([[fx.asDate("2026-12-21"), "r-CVC", "repeat", "", "", "", ""]], fx.skills), null);
  const bad = [[fx.asDate("2026-12-14"), "R-cvc", "repeat", "", "", "", ""], [fx.asDate("2026-12-21"), "R-cvc", "Repeat it", "", "", "", ""]];
  const sessions = [fx.sessionRow("2026-12-22", "s1", "R-cvc", 5, 0)];
  assert.equal(lib.nextPlan([], sessions, bad, fx.skills, TODAY, fx.attemptRows("2026-12-22", "s1", "R-cvc", 5, 0)), null);
});

// ---- S1 fixture: a score Sheets turned into a date still counts ----

test("a Results score that Sheets turned into a date is read back as right/total", () => {
  const rows = [[fx.asDate("2026-12-22"), "R-cvc", fx.scoreAsDate(7, 8), 40, "none", "ok", 5, "x"]];
  assert.deepEqual(lib.parseResults(rows).map((r) => [r.right, r.total]), [[7, 8]]);
});

test("a Flags tab full of checkbox FALSE rows counts no flags", () => {
  const d = lib.buildDigest({ attempts: [], sessions: [], results: [], plans: [], skills: fx.skills, usage: [], flags: fx.emptyFlagRows(997), profile: [] }, TODAY, {});
  assert.equal(d.subject, "Glowy weekly: nothing needs you");
});

// ---- S12 (Sheet half): logSession writes the Usage row when it's missing ----

const SECRET = "0123456789abcdef-test";
function book(tabs, props = {}) {
  const sheets = {};
  for (const [name, rows] of Object.entries(tabs)) {
    const data = [["header"], ...rows];
    sheets[name] = {
      data,
      getLastRow: () => data.length, getMaxRows: () => data.length, insertRowsAfter() {}, getLastColumn: () => Math.max(...data.map((r) => r.length)), clear: () => { data.length = 0; },
      appendRow: (v) => data.push(v),
      getRange: (r, c, n, w) => ({ getValues: () => data.slice(r - 1, r - 1 + n), clearContent() {}, setValues: (vals) => vals.forEach((v, i) => { data[r - 1 + i] = v; }) }),
    };
  }
  const P = { SHEET_SECRET: SECRET, ...props };
  const ctx = {
    console, Intl, JSON,
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : ["2026-12-22T18:00:00Z"])); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => P[k] }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  for (const f of ["lib.js", "Code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
  return { sheets, post: (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: SECRET, ...body }) } }).text) };
}
const emptyTabs = () => ({ Results: [], Plan: [[fx.asDate("2026-12-21"), "R-cvc", "repeat", "", "", "", ""]], Flags: fx.emptyFlagRows(3), Skills: fx.skills, Usage: [], Attempts: [], Sessions: [], Profile: [], Metrics: [] });
const logSession = (o = {}) => ({ action: "logSession", sessionId: "s-1", skillId: "R-cvc", minutes: 9, endedReason: "done", attempts: [], engagement: { learnerTalkSec: 1, glowyTalkSec: 1, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 0 }, ...o });

test("S12: logSession writes the Usage row when it's missing, with the cost it was sent", () => {
  const { post, sheets } = book(emptyTabs());
  assert.equal(post(logSession({ costCents: 33 })).ok, true);
  assert.deepEqual(sheets.Usage.data.slice(1).map((r) => [r[1], r[2], r[3]]), [["s-1", 9, 33]]);
});

test("S12: no costCents falls back to the hourly rate, rounded up", () => {
  const { post, sheets } = book(emptyTabs());
  post(logSession());
  assert.equal(sheets.Usage.data[1][3], 30); // 9 min at $1.95/h = 29.25 cents
});

test("S12: when logUsage already saved the row, logSession doesn't add another, and a retry fills a lost row", () => {
  const { post, sheets } = book(emptyTabs());
  assert.equal(post({ action: "logUsage", sessionId: "s-1", minutes: 9, costCents: 30 }).ok, true);
  post(logSession({ costCents: 30 }));
  assert.equal(sheets.Usage.data.length, 2);
  const lost = book({ ...emptyTabs(), Sessions: [[fx.asDate("2026-12-22"), "s-1", "R-cvc", 9, "done", 0, null, null, null, null, 0, 0, 0, 0]] });
  const r = lost.post(logSession({ costCents: 30 }));
  assert.equal(r.duplicate, true);
  assert.equal(lost.sheets.Usage.data.length, 2);
});

test("S12: a bad costCents is refused", () => {
  assert.equal(lib.validateRequest(logSession({ costCents: -1 })).ok, false);
  assert.equal(lib.validateRequest(logSession({ costCents: 1.5 })).ok, false);
});

test("S3: updateProfile blocks LEARNER_NAME from the setting", () => {
  const { post } = book({ ...emptyTabs(), Profile: [] }, { LEARNER_NAME: "Mia" });
  const r = post({ action: "updateProfile", sessionId: "s-1", ops: [{ op: "add", section: "helps", text: "mia likes pictures." }, { op: "add", section: "helps", text: "Pictures help." }] });
  assert.deepEqual([r.applied, r.skipped], [1, [{ index: 0, reason: "not allowed" }]]);
});
