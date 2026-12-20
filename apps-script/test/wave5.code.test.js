// Runs Code.js and lib.js with fake Apps Script services and calls doPost / the trigger functions from the outside.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const SECRET = "0123456789abcdef-test";

function setup(tabs, props = {}, now = "2026-12-22T18:00:00Z") {
  const sent = [];
  const events = [];
  const triggers = [];
  const sheets = {};
  for (const [name, rows] of Object.entries(tabs)) {
    const data = [["header"], ...rows];
    sheets[name] = {
      data,
      getLastRow: () => data.length,
      getMaxRows: () => data.length,
      insertRowsAfter: () => events.push("insertRows"),
      getLastColumn: () => Math.max(...data.map((r) => r.length)),
      clear: () => { data.length = 0; },
      appendRow: (v) => data.push(v),
      getRange: (r, c, n, w) => ({
        getValues: () => data.slice(r - 1, r - 1 + n),
        clearContent: () => { for (let i = 0; i < n; i++) data[r - 1 + i] = []; data.length = Math.max(1, data.findLastIndex((x) => x.length) + 1); },
        setValues: (vals) => { vals.forEach((v, i) => { assert.equal(v.length, w, "row width"); data[r - 1 + i] = v; }); },
      }),
    };
  }
  const P = { SHEET_SECRET: SECRET, GUARDIAN_EMAIL: "guardian@example.com", ...props };
  const chart = (kind) => { const b = { kind }; for (const m of ["setDataTable", "setColors", "setDimensions", "setLegendPosition"]) b[m] = () => b; b.build = () => ({ getAs: () => ({ setName() { return this; } }) }); return b; };
  const ctx = {
    console, Intl, Date, JSON,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => P[k] }) },
    LockService: { getScriptLock: () => ({ tryLock() { events.push("lock"); return true; }, releaseLock() { events.push("unlock"); } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => { if (sheets[n]) events.push("read " + n); return sheets[n] || null; } }) },
    MailApp: { sendEmail: (...a) => sent.push(a.length === 1 ? a[0] : { to: a[0], subject: a[1], body: a[2] }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
    Charts: { ColumnType: { STRING: "s", NUMBER: "n" }, Position: { BOTTOM: "b" }, newDataTable: () => { const t = { addColumn: () => t, addRow: () => t, build: () => ({}) }; return t; }, newLineChart: () => chart("line"), newColumnChart: () => chart("col") },
    ScriptApp: {
      WeekDay: { SUNDAY: "SUNDAY", MONDAY: "MONDAY" },
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => { const t = { fn, getHandlerFunction: () => fn }; const b = { timeBased: () => b, onWeekDay: (d) => { t.day = d; return b; }, atHour: (h) => { t.hour = h; return b; }, inTimezone: (z) => { t.zone = z; return b; }, create: () => { triggers.push(t); return t; } }; return b; },
    },
  };
  vm.createContext(ctx);
  // The fake clock: new Date() with no arguments is "now".
  const RealDate = Date;
  ctx.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return new RealDate(now).getTime(); } };
  for (const f of ["lib.js", "Code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: SECRET, ...body }) } }).text);
  return { post, sent, sheets, events, triggers, run: (code) => vm.runInContext(code, ctx) };
}

const skills = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2], ["R-blends", "Blends", 3]];
const tabs = (o = {}) => ({ Results: [], Plan: [["2026-12-21", "R-cvc", "repeat", "x", "y"]], Flags: [], Skills: skills, Usage: [], Attempts: [], Sessions: [], Profile: [], Metrics: [], ...o });
const att = (o = {}) => ({ skillId: "R-cvc", item: "cat", correct: true, firstTry: true, hints: 0, hintType: "none", strategy: "", latencySec: 3, ...o });
const eng = { learnerTalkSec: 60, glowyTalkSec: 180, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 0 };
const session = (o = {}) => ({ action: "logSession", sessionId: "s-1", skillId: "R-cvc", minutes: 9, endedReason: "done", attempts: [att(), att({ firstTry: false, hints: 1, hintType: "chunk" })], engagement: eng, ...o });

test("logSession writes one Sessions row, the Attempts rows and the Metrics tab, all under the lock", () => {
  const { post, sheets, events } = setup(tabs());
  const r = post(session());
  assert.deepEqual([r.ok, r.attemptsSaved, r.plan], [true, 2, null]);
  assert.equal(r.row, 2);
  assert.equal(sheets.Sessions.data.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(sheets.Sessions.data[1].slice(1, 8))), ["s-1", "R-cvc", 9, "done", 2, 50, 0.5]);
  assert.equal(sheets.Attempts.data.length, 3);
  assert.equal(sheets.Attempts.data[2][7], "chunk");
  assert.ok(sheets.Metrics.data.some((row) => row[0] === "Hint effectiveness: share right after each hint type"));
  assert.equal(events[0], "lock");
  assert.equal(events[events.length - 1], "unlock");
});

test("a retry of the same session id does not add rows again", () => {
  const { post, sheets } = setup(tabs());
  post(session());
  const again = post(session());
  assert.deepEqual([again.ok, again.attemptsSaved], [true, 0]);
  assert.equal(sheets.Sessions.data.length, 2);
  assert.equal(sheets.Attempts.data.length, 3);
});

test("logSession refuses a body with no attempts list and writes nothing", () => {
  const { post, sheets } = setup(tabs());
  assert.deepEqual(post(session({ attempts: "nope" })), { ok: false, error: "bad attempts" });
  assert.equal(sheets.Sessions.data.length, 1);
  assert.equal(sheets.Attempts.data.length, 1);
});

test("QA19: logSession saves the session and good attempts and reports attemptsSkipped", () => {
  const { post, sheets } = setup(tabs());
  const r = post(session({ attempts: [att(), att({ hints: 9 }), att({ item: "😀".repeat(50) })] }));
  assert.deepEqual([r.ok, r.attemptsSaved, r.attemptsSkipped], [true, 2, 1]);
  assert.equal(sheets.Attempts.data.length, 3);
  assert.equal(Array.from(sheets.Attempts.data[2][3]).length, 40);
});

test("QA12: a repeated logUsage sessionId writes nothing and says duplicate", () => {
  const { post, sheets } = setup(tabs());
  const u = { action: "logUsage", sessionId: "s-9", minutes: 5, costCents: 20 };
  const first = post(u);
  assert.equal(first.duplicate, undefined);
  const again = post(u);
  assert.deepEqual([again.ok, again.duplicate, again.row], [true, true, first.row]);
  assert.equal(sheets.Usage.data.length, 2);
  assert.equal(post({ action: "getUsage" }).monthCostCents, 20);
});

test("QA12: a repeated logResult resultId writes nothing; a new id or no id still writes", () => {
  const { post, sheets } = setup(tabs());
  const r = { action: "logResult", skillId: "R-cvc", itemsRight: 3, itemsTotal: 4, errors: "", strategy: "x", mood: "ok", minutes: 2, resultId: "s-9-r1" };
  const first = post(r);
  assert.deepEqual([first.ok, first.duplicate], [true, undefined]);
  assert.equal(sheets.Results.data[1][8], "s-9-r1");
  const again = post(r);
  assert.deepEqual([again.ok, again.duplicate, again.row], [true, true, first.row]);
  assert.equal(sheets.Results.data.length, 2);
  post({ ...r, resultId: "s-9-r2" });
  post({ ...r, resultId: undefined });
  assert.equal(sheets.Results.data.length, 4);
  assert.equal(post({ ...r, resultId: "=bad" }).error, "bad resultId");
});

test("with AUTO_PLAN on, a rough session writes a step-back Plan row marked auto and returns it", () => {
  const { post, sheets } = setup(tabs({ Plan: [["2026-12-14", "R-cvc", "repeat", "x", "y"]] }), { AUTO_PLAN: "on" });
  const r = post(session({ attempts: Array.from({ length: 5 }, () => att({ firstTry: false, correct: false })) }));
  assert.equal(r.plan.decision, "step back");
  assert.equal(r.plan.source, "auto");
  assert.equal(r.plan.focusSkillName, "CVC words");
  const row = sheets.Plan.data[sheets.Plan.data.length - 1];
  assert.deepEqual([row[2], row[5], row[6]], ["step back", "auto", ""]);
  assert.equal(sheets.Plan.data.length, 3);
  assert.equal(post({ action: "getPlan" }).plan.decision, "step back");
});

test("with AUTO_PLAN off or unset, the Plan tab is never written", () => {
  for (const props of [{}, { AUTO_PLAN: "off" }]) {
    const { post, sheets } = setup(tabs({ Plan: [["2026-12-14", "R-cvc", "repeat", "x", "y"]] }), props);
    const r = post(session({ attempts: [att({ firstTry: false, correct: false })] }));
    assert.equal(r.plan, null);
    assert.equal(sheets.Plan.data.length, 2);
  }
});

test("a guardian row for this week wins over auto-plan", () => {
  const { post, sheets } = setup(tabs(), { AUTO_PLAN: "on" });
  assert.equal(post(session({ attempts: [att({ firstTry: false, correct: false })] })).plan, null);
  assert.equal(sheets.Plan.data.length, 2);
});

test("a metrics failure after saving still reports the session as saved", () => {
  const t = tabs();
  const { post, sheets } = setup(t);
  sheets.Metrics.getRange = () => { throw new Error("boom"); };
  const r = post(session());
  assert.deepEqual([r.ok, r.attemptsSaved], [true, 2]);
});

test("a missing tab fails before anything is written", () => {
  const t = tabs();
  delete t.Metrics;
  const { post, sheets } = setup(t);
  assert.deepEqual(post(session()), { ok: false, error: "server error" });
  assert.equal(sheets.Sessions.data.length, 1);
});

test("getProfile gives ids, rendered text, and fills ids for rows the guardian typed", () => {
  const { post, sheets } = setup(tabs({ Profile: [["", "helps", "Pictures help.", 4, false, "", ""], ["n7", "avoid", "Long lists.", 2, true, "", "auto"], ["n8", "talk", "Says yeah when unsure.", 2, false, "", "auto"]] }));
  const r = post({ action: "getProfile" });
  // A note the guardian typed (empty source) is locked as far as Glowy is concerned (S9).
  assert.deepEqual(r.notes.map((n) => [n.id, n.section, n.strength, n.locked]), [["n1", "helps", 4, true], ["n7", "avoid", 2, true], ["n8", "talk", 2, false]]);
  assert.ok(r.rendered.length <= 1500 && r.rendered.includes("Pictures help."));
  assert.equal(sheets.Profile.data[1][0], "n1");
});

test("updateProfile applies ops to the Profile tab, skips locked notes, and marks new notes auto", () => {
  const { post, sheets } = setup(tabs({ Profile: [["n1", "helps", "Pictures help.", 3, false, "", "auto"], ["n2", "avoid", "Long lists.", 3, true, "", "guardian"]] }));
  const r = post({ action: "updateProfile", sessionId: "s-1", ops: [{ op: "strengthen", id: "n1" }, { op: "remove", id: "n2" }, { op: "add", section: "talk", text: "Says yeah when unsure." }] });
  assert.deepEqual([r.applied, r.skipped], [2, [{ index: 1, reason: "locked" }]]);
  const rows = sheets.Profile.data.slice(1);
  assert.deepEqual(rows.map((x) => [x[0], x[3], x[6]]), [["n1", 4, "auto"], ["n2", 3, "guardian"], ["n3", 2, "auto"]]);
  assert.equal(rows[1][4], true);
});

test("updateProfile refuses a long note and leaves the tab alone", () => {
  const { post, sheets } = setup(tabs({ Profile: [["n1", "helps", "Pictures help.", 3, false, "", "guardian"]] }));
  assert.equal(post({ action: "updateProfile", sessionId: "s-1", ops: [{ op: "add", section: "helps", text: "x".repeat(141) }] }).error, "bad ops");
  assert.equal(sheets.Profile.data.length, 2);
});

test("the new actions need the secret too", () => {
  const { sheets } = setup(tabs());
  const { post } = setup(tabs());
  assert.equal(post({ secret: "wrong", action: "getProfile" }).error, "forbidden");
  assert.equal(sheets.Profile.data.length, 1);
});

test("installWeeklyDigest makes one Monday 7 AM Pacific trigger, even when run twice", () => {
  const { run, triggers } = setup(tabs());
  run("installWeeklyDigest(); installWeeklyDigest();");
  assert.equal(triggers.length, 1);
  assert.deepEqual([triggers[0].fn, triggers[0].day, triggers[0].hour, triggers[0].zone], ["sendWeeklyDigest", "MONDAY", 7, "America/Los_Angeles"]);
});

test("sendWeeklyDigest emails the guardian a text and HTML body with inline charts, and no private text", () => {
  const attempts = [];
  for (const d of ["2026-12-08", "2026-12-15", "2026-12-22"]) attempts.push([d, "s", "R-cvc", "x", true, d === "2026-12-08", 0, "none", "", 3], [d, "s", "R-cvc", "y", false, false, 1, "chunk", "", 5]);
  const { run, sent } = setup(tabs({ Attempts: attempts, Flags: [["2026-12-23T01:00:00.000Z", "urgent", "secret words", "live", false]] }), { MONTHLY_CAP_USD: "25" }, "2026-12-27T02:00:00Z");
  run("sendWeeklyDigest()");
  assert.equal(sent.length, 1);
  const mail = sent[0];
  assert.equal(mail.to, "guardian@example.com");
  assert.match(mail.body, /of \$25\.00/);
  assert.ok(mail.htmlBody.includes("cid:chart_accuracy"));
  assert.ok(Object.keys(mail.inlineImages).includes("chart_accuracy"));
  assert.ok(!mail.body.includes("secret words"));
});

test("sendWeeklyDigest without GUARDIAN_EMAIL sends nothing and does not throw", () => {
  const { run, sent } = setup(tabs(), { GUARDIAN_EMAIL: undefined });
  run("sendWeeklyDigest()");
  assert.equal(sent.length, 0);
});
