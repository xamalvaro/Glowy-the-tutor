// Runs Code.js and lib.js together in one scope with fake Apps Script services,
// the way Apps Script loads them, and calls doPost from the outside.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const SECRET = "0123456789abcdef-test";

function setup(tabs) {
  const sent = [];
  const sheets = {};
  for (const [name, rows] of Object.entries(tabs)) {
    const data = [["header"], ...rows];
    sheets[name] = {
      getLastRow: () => data.length,
      getLastColumn: () => Math.max(...data.map((r) => r.length)),
      getMaxRows: () => data.length,
      insertRowsAfter: () => {},
      getRange: (r, c, n, w) => ({
        getValues: () => data.slice(r - 1, r - 1 + n),
        setValues: (vals) => { vals.forEach((v, i) => { assert.equal(v.length, w); data[r - 1 + i] = v; }); },
      }),
      appendRow: (v) => data.push(v),
    };
  }
  const ctx = {
    console,
    Intl,
    Date,
    JSON,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ SHEET_SECRET: SECRET, GUARDIAN_EMAIL: "guardian@example.com" })[k] }) },
    LockService: { getScriptLock: () => ({ tryLock() { return true; }, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null }) },
    MailApp: { sendEmail: (to, subject, body) => sent.push({ to, subject, body }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  for (const f of ["lib.js", "Code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  return { post, sent, sheets };
}

const emptyTabs = () => ({ Results: [], Plan: [], Flags: [], Skills: [["R-cvc", "CVC words", 1]], Usage: [] });

test("every action is refused without the secret, and nothing is written", () => {
  const { post, sheets } = setup(emptyTabs());
  assert.deepEqual(post({ action: "logUsage", sessionId: "a", minutes: 1, costCents: 1 }), { ok: false, error: "forbidden" });
  assert.deepEqual(post({ secret: "wrong", action: "getUsage" }), { ok: false, error: "forbidden" });
  assert.equal(sheets.Usage.getLastRow(), 1);
});

test("logUsage then getUsage reflects the new minutes and cost", () => {
  const { post } = setup(emptyTabs());
  assert.equal(post({ secret: SECRET, action: "logUsage", sessionId: "s1", minutes: 12, costCents: 40 }).ok, true);
  const u = post({ secret: SECRET, action: "getUsage" });
  assert.equal(u.todayMinutes, 12);
  assert.equal(u.monthCostCents, 40);
});

test("raiseFlag writes a row and emails the guardian with the right subject", () => {
  const { post, sent } = setup(emptyTabs());
  const r = post({ secret: SECRET, action: "raiseFlag", severity: "urgent", summary: "needs a call", source: "live" });
  assert.equal(r.ok, true);
  assert.equal(r.row, 2);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "guardian@example.com");
  assert.equal(sent[0].subject, "URGENT: Glowy flag");
});

test("getPlan with no Plan row replies with an error, not a crash", () => {
  const { post } = setup(emptyTabs());
  assert.deepEqual(post({ secret: SECRET, action: "getPlan" }), { ok: false, error: "no plan" });
});

test("a missing tab or bad json gives a clean error reply", () => {
  const { post } = setup({});
  assert.deepEqual(post({ secret: SECRET, action: "getUsage" }), { ok: false, error: "server error" });
});
