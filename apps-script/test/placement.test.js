// The sound check: saving parts, writing her first plan, and reading and math taking turns afterwards.
// Runs Code.js and lib.js through doPost with a small in-memory spreadsheet.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const lib = require("../lib.js");

const SECRET = "0123456789abcdef-test";
const STARTER = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2]];
const TYPED = ["2026-12-21", "R-cvc", "repeat", "", "", "", ""];

function book({ plan = [], skills = STARTER, noTab = false, failMail = false } = {}) {
  const mail = [];
  const sheets = {};
  const mk = (name, rows = []) => {
    const data = [["header"], ...rows.map((r) => r.slice())];
    sheets[name] = {
      data,
      getLastRow: () => data.length,
      getMaxRows: () => 1000,
      getLastColumn: () => Math.max(...data.map((r) => r.length)),
      setFrozenRows() {},
      clear: () => { data.length = 0; },
      appendRow: (v) => data.push(v),
      getRange: (r, c, n, w) => ({
        getValues: () => data.slice(r - 1, r - 1 + n),
        setValues: (vals) => vals.forEach((v, i) => { assert.equal(v.length, w, "row width"); data[r - 1 + i] = v; }),
      }),
    };
    return sheets[name];
  };
  for (const t of ["Results", "Flags", "Usage", "Attempts", "Sessions", "Profile", "Metrics"]) mk(t);
  mk("Plan", plan);
  mk("Skills", skills);
  if (!noTab) mk("Placement");
  const props = { SHEET_SECRET: SECRET, GUARDIAN_EMAIL: "guardian@example.com", AUTO_PLAN: "on" };
  const ctx = {
    console: { log() {}, error() {} }, Intl, Date, JSON,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => mk(n) }) },
    MailApp: { sendEmail: (to, subject, body) => { if (failMail) throw new Error("quota"); mail.push({ to, subject, body }); } },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  for (const f of ["lib.js", "Code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
  const post = (b) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: SECRET, ...b }) } }).text);
  return { post, sheets, mail };
}
const part = (skillId, o = {}) => ({ action: "logPlacement", sessionId: "s-1", skillId, right: 4, asked: 4, missed: "", ...o });
const settle = (skillId, startSkillId) => part(skillId, { right: 2, asked: 4, missed: "ship, stop", startSkillId });
const engagement = { learnerTalkSec: 1, glowyTalkSec: 1, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 0 };
const lesson = (sessionId, skillId, firstTry = true) => ({
  action: "logSession", sessionId, skillId, minutes: 9, endedReason: "done", engagement,
  attempts: Array.from({ length: 6 }, () => ({ skillId, item: "x", correct: true, firstTry, hints: 0, hintType: "none", strategy: "", latencySec: 2 })),
});

test("a new Sheet, or one with no Placement tab yet, says both halves still need checking", () => {
  const { post } = book({ noTab: true });
  assert.deepEqual(post({ action: "getPlacement" }), {
    ok: true, reading: { checked: [], startSkillId: null }, math: { checked: [], startSkillId: null }, guardianEmail: "guardian@example.com",
  });
});

test("a finished part is remembered, so a check she left half way carries on from there", () => {
  const { post, sheets, mail } = book({ noTab: true });
  assert.equal(post(part("R-sounds")).ok, true);
  assert.deepEqual(post({ action: "getPlacement" }).reading, { checked: ["R-sounds"], startSkillId: null });
  assert.equal(sheets.Plan.data.length, 1, "no plan until the subject is settled");
  assert.equal(mail.length, 0);
});

test("settling a subject fills in Skills, beats an older typed Plan row, and emails the guardian", () => {
  const { post, sheets, mail } = book({ plan: [TYPED] });
  post(part("R-sounds"));
  post(settle("R-blends", "R-blends"));
  assert.equal(post({ action: "getPlacement" }).reading.startSkillId, "R-blends");
  const plan = post({ action: "getPlan" }).plan;
  assert.deepEqual([plan.focusSkillId, plan.focusSkillName, plan.reviewSkillIds], ["R-blends", "Blends and digraphs", ["R-cvc", "R-sounds"]]);
  const ids = sheets.Skills.data.slice(1).map((r) => r[0]);
  assert.equal(ids.length, new Set(ids).size, "no skill twice");
  assert.equal(ids.length, 16);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, "guardian@example.com");
  assert.match(mail[0].subject, /reading starts at Blends and digraphs/);
  assert.match(mail[0].body, /2 of 4 \(missed ship, stop\)/);
});

test("a retry adds no second row, plan or email, and a mail failure still saves everything", () => {
  const { post, sheets, mail } = book();
  post(settle("R-cvc", "R-cvc"));
  assert.equal(post(settle("R-cvc", "R-cvc")).duplicate, true);
  assert.deepEqual([sheets.Plan.data.length, sheets.Placement.data.length, mail.length], [2, 2, 1]);
  const broken = book({ failMail: true });
  assert.equal(broken.post(settle("R-cvc", "R-cvc")).ok, true);
  assert.equal(broken.post({ action: "getPlan" }).plan.focusSkillId, "R-cvc");
});

test("bad parts are refused", () => {
  const { post } = book();
  assert.equal(post(part("R-nope")).error, "bad skillId");
  assert.equal(post(part("R-cvc", { right: 5 })).error, "bad right");
  assert.equal(post(part("R-cvc", { startSkillId: "M-times" })).error, "bad startSkillId");
});

test("after the check, reading and math take turns and each moves on by itself", () => {
  const { post, sheets } = book({ plan: [TYPED] });
  post(settle("R-cvc", "R-cvc"));
  post(settle("M-add-10", "M-add-10"));
  const focus = () => post({ action: "getPlan" }).plan.focusSkillId;
  assert.equal(focus(), "R-cvc", "reading goes first");
  post(lesson("a", "R-cvc"));
  assert.equal(focus(), "M-add-10");
  post(lesson("b", "M-add-10", false));
  assert.equal(focus(), "R-cvc");
  const last = sheets.Plan.data[sheets.Plan.data.length - 1];
  assert.deepEqual([last[1], last[2]], ["M-add-10", "step back"], "the math lesson changed the math row, not the reading one");
});

test("a dropped lesson keeps its turn, and Glowy gets the subject on her ticket", () => {
  const { post } = book();
  post(settle("R-cvc", "R-cvc"));
  post(settle("M-add-10", "M-add-10"));
  const plan = (subject) => post({ action: "getPlan", subject }).plan;
  post(lesson("a", "R-cvc"));
  assert.equal(plan().focusSkillId, "M-add-10");
  const dropped = lesson("b", "M-add-10");
  post({ ...dropped, minutes: 2, attempts: dropped.attempts.slice(0, 2) });
  assert.equal(plan().focusSkillId, "M-add-10", "two answers don't use up math's turn");
  post(lesson("c", "M-add-10"));
  assert.equal(plan().focusSkillId, "R-cvc");
  assert.equal(plan("math").focusSkillId, "M-add-10", "her ticket still says math");
  assert.equal(plan("singing").focusSkillId, "R-cvc", "anything else is ignored");
});

test("the plan says how long it has been and how this skill went lately, oldest first", () => {
  const { post, sheets } = book({ plan: [["2026-12-21", "M-add-20", "repeat", "", "", "", ""]] });
  const history = () => {
    const { daysSinceLesson, recentScores } = post({ action: "getPlan" }).plan;
    return { daysSinceLesson, recentScores };
  };
  assert.deepEqual(history(), { daysSinceLesson: null, recentScores: [] });
  for (const [day, skill, score] of [["01", "M-add-20", "8/8"], ["02", "M-add-20", "7/8"], ["03", "R-cvc", "2/8"], ["04", "M-add-20", "6/8"], ["05", "M-add-20", "4/8"]]) {
    sheets.Results.data.push([`2026-11-${day}`, skill, score, score, "none", "ok", 5, "x", ""]);
  }
  const old = lib.addDays(lib.pacificDate(new Date()), -25);
  sheets.Sessions.data.push([old, "s", "M-add-20", 9, "done", 8, 50, 1, 2, 40, 0, 0, 0, 0]);
  assert.deepEqual(history(), { daysSinceLesson: 25, recentScores: ["7 of 8", "6 of 8", "4 of 8"] });
});

test("a row the guardian types after the check wins, and stops the turns", () => {
  const { post, sheets } = book();
  post(settle("R-cvc", "R-cvc"));
  post(settle("M-add-10", "M-add-10"));
  sheets.Plan.data.push(["2026-12-28", "M-times", "repeat", "", "", "", ""]);
  assert.equal(post({ action: "getPlan", subject: "reading" }).plan.focusSkillId, "M-times", "even when her ticket said reading");
  post(lesson("a", "M-times"));
  assert.equal(post({ action: "getPlan" }).plan.focusSkillId, "M-times");
});

test("a typed row with no date stays until the guardian changes it, and the weekly email names it", () => {
  const { post, sheets } = book();
  post(settle("R-cvc", "R-cvc"));
  post(settle("M-add-20", "M-add-20"));
  sheets.Plan.data.push(["", "M-add-10", "repeat", "only subtraction", "", "", ""]);
  post(lesson("a", "M-add-20", false)); // one that began before the new row, and went badly
  assert.equal(post({ action: "getPlan" }).plan.focusSkillId, "M-add-10");
  const rows = (tab) => sheets[tab].data.slice(1);
  const raw = { attempts: [], sessions: [], results: [], plans: rows("Plan"), skills: rows("Skills"), usage: [], flags: [], profile: [] };
  assert.match(lib.buildDigest(raw, "2026-12-27", {}).text, /Next week: .*within 10 \(repeat, only subtraction\)/);
});

test("the ladder keeps its teaching order next to the starter skills, whatever order the rows are in", () => {
  const rows = STARTER.concat(lib.missingSkillRows(STARTER));
  const inOrder = (prefix) => rows.filter((r) => r[0].startsWith(prefix)).sort((a, b) => a[2] - b[2]).map((r) => r[0]);
  assert.deepEqual(inOrder("R-"), lib.LADDER.reading.map((s) => s[0]));
  assert.deepEqual(inOrder("M-"), lib.LADDER.math.map((s) => s[0]));
});

test("retention and the weekly email read mixed reading and math rows correctly", () => {
  const plans = [
    ["2026-12-01", "R-cvc", "repeat", "", "", "auto", ""],
    ["2026-12-01", "M-add-10", "repeat", "", "", "auto", ""],
    ["2026-12-08", "R-blends", "advance", "", "", "auto", ""],
  ];
  const attempts = [["2026-12-20", "s", "R-cvc", "cat", true, true, 0, "none", "", 2]];
  assert.deepEqual(lib.retention(lib.parseAttempts(attempts), lib.parsePlans(plans)).map((r) => r.skillId), ["R-cvc"]);
  const skills = STARTER.concat(lib.missingSkillRows(STARTER));
  const d = lib.buildDigest({ attempts, sessions: [], results: [], plans, skills, usage: [], flags: [], profile: [] }, "2026-12-20", {});
  assert.match(d.text, /Next week: Blends and digraphs .*In turn with Add and subtract within 10/);
});
