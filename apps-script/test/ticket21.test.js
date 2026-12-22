// Ticket 21: the weekly email's "Needs you" box, plan warnings, flag times and setUpSheet (plus S1 and S5).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const lib = require("../lib.js");

const SECRET = "0123456789abcdef-test";
const skills = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2]];
const empty = (o = {}) => ({ attempts: [], sessions: [], results: [], plans: [], skills, usage: [], flags: [], profile: [], ...o });

test("flag times are Pacific text, and old UTC ISO flags still land on the right Pacific day", () => {
  assert.equal(lib.pacificText(new Date("2026-12-24T01:00:00Z")), "2026-12-23 5:00 PM");
  assert.equal(lib.flagDay("2026-12-24T01:00:00.000Z"), "2026-12-23");
  assert.equal(lib.flagDay("2026-12-23 5:00 PM"), "2026-12-23");
  assert.equal(lib.flagDay(new Date("2026-12-24T01:00:00Z")), "2026-12-23");
  assert.equal(lib.flagDay("nonsense"), "");
});

test("handled accepts a ticked box and the words a person would type", () => {
  for (const v of [true, "TRUE", "yes", "Done", " handled "]) assert.equal(lib.isHandled(v), true, String(v));
  for (const v of [false, "", "FALSE", "no", undefined]) assert.equal(lib.isHandled(v), false, String(v));
});

test("the email leads with a Needs you box and names flags and the stuck skill in the subject", () => {
  const raw = empty({
    plans: [["2026-12-21", "R-cvc", "repeat", "", "", "auto", ""]],
    flags: [["2026-12-23 5:00 PM", "urgent", "secret words", "live", false], ["2026-12-22 9:00 AM", "check_in", "x", "live", "yes"]],
  });
  const rows = [];
  for (const d of ["2026-12-08", "2026-12-15", "2026-12-22"]) for (const f of [true, false, false]) rows.push([d, "s", "R-cvc", "w", f, f, f ? 0 : 1, f ? "none" : "chunk", "", 3]);
  const d = lib.buildDigest({ ...raw, attempts: rows }, "2026-12-27", { sheetUrl: "https://sheet/x", flagsUrl: "https://sheet/x#gid=3", planUrl: "https://sheet/x#gid=2" });
  assert.equal(d.subject, "Glowy weekly: 1 flag to check, CVC words stuck");
  assert.ok(d.html.indexOf("Needs you this week") < d.html.indexOf("Week of"), "box comes first");
  assert.ok(d.html.includes('href="https://sheet/x#gid=3"') && d.html.includes('href="https://sheet/x#gid=2"'));
  assert.ok(d.html.includes("font-size:14px") && !d.html.includes("font-size:12px"));
  assert.ok(!d.text.includes("secret words") && !d.html.includes("secret words"));
  assert.match(d.text, /^NEEDS YOU THIS WEEK/);
});

test("a quiet week says nothing needs you, and a Sheet full of empty checkbox rows counts no flags", () => {
  const blank = Array.from({ length: 997 }, () => ["", "", "", "", false]);
  const d = lib.buildDigest(empty({ flags: blank }), "2026-12-27", {});
  assert.equal(d.subject, "Glowy weekly: nothing needs you");
  assert.match(d.text, /No flags\./);
  assert.ok(!/not yet marked handled/.test(d.text));
});

test("percentages are whole numbers and the sentences are plain", () => {
  const rows = [["2026-12-22", "s", "R-cvc", "a", true, true, 0, "none", "", 3], ["2026-12-22", "s", "R-cvc", "b", false, false, 1, "chunk", "", 3], ["2026-12-22", "s", "R-cvc", "c", false, false, 1, "chunk", "", 3], ["2026-12-22", "s", "R-cvc", "d", false, false, 1, "chunk", "", 3], ["2026-12-22", "s", "R-cvc", "e", false, false, 1, "chunk", "", 3], ["2026-12-22", "s", "R-cvc", "f", false, false, 1, "chunk", "", 3]];
  const d = lib.buildDigest(empty({ attempts: rows, plans: [["2026-12-21", "R-cvc", "step back", "", "", "auto", ""]] }), "2026-12-27", {});
  assert.ok(!/\d\.\d%/.test(d.text), d.text);
  assert.match(d.text, /17% right on the first try/);
  assert.ok(!/per 10 min|\(auto\)/.test(d.text));
  assert.match(d.text, /Glowy stepped back on CVC words\./);
});

test("a Plan row naming an unknown skill is flagged in the email", () => {
  const d = lib.buildDigest(empty({ plans: [["2026-12-28", "r-CVC", "repeat", "", "", "", ""]] }), "2026-12-27", {});
  assert.match(d.text, /Plan row 2 ignored: it names a skill that isn't in Skills: r-CVC/);
  assert.match(d.subject, /Plan needs a fix/);
  assert.deepEqual(lib.planWarnings([["2026-12-28", "R-cvc", "repeat", "", "", "", ""]], skills, "2026-12-27"), []);
  assert.match(lib.planWarnings([["2026-12-28", "R-cvc", "advanced", "", "", "", ""]], skills, "2026-12-27")[0], /decision "advanced"/);
});

// ---- setUpSheet and flag placement with a recording fake ----

function fakeBook(tabNames, flagsRows) {
  const log = [];
  const sheets = {};
  const mk = (name, rows) => {
    const data = [["header"], ...rows];
    const s = {
      name, data,
      getLastRow: () => data.length,
      getMaxRows: () => data.length + 20,
      insertRowsAfter: () => {},
      getLastColumn: () => 5,
      setFrozenRows: (n) => log.push(["freeze", name, n]),
      getConditionalFormatRules: () => [],
      setConditionalFormatRules: (r) => log.push(["rules", name, r.length]),
      getRange: (...a) => {
        const r = {
          getValues: () => data.slice(a[0] - 1, a[0] - 1 + a[2]),
          setValues: (vals) => vals.forEach((v, i) => { data[a[0] - 1 + i] = v; }),
          setNumberFormat: (f) => { log.push(["format", name, a.join(","), f]); return r; },
          setDataValidation: (v) => { log.push(["validation", name, a.join(","), v]); return r; },
          insertCheckboxes: () => { log.push(["checkbox", name, a.join(",")]); return r; },
          setFontWeight: () => r, setFontSize: () => r, setWrap: () => r,
        };
        return r;
      },
      clear: () => log.push(["clear", name]),
      setColumnWidth: () => {},
    };
    sheets[name] = s;
    return s;
  };
  tabNames.forEach((n) => mk(n, n === "Flags" ? flagsRows : []));
  const rule = { b: {} };
  const builder = { requireValueInRange: (r) => { builder.range = r; return builder; }, requireValueInList: (l) => { builder.list = l; return builder; }, setAllowInvalid: () => builder, setHelpText: () => builder, build: () => ({ range: builder.range, list: builder.list }), whenFormulaSatisfied: (f) => { rule.formula = f; return builder; }, setBackground: () => builder, setRanges: () => builder };
  const ctx = {
    console, Intl, Date, JSON,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ SHEET_SECRET: SECRET, GUARDIAN_EMAIL: "g@example.com" })[k] }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => { log.push(["insert", n]); return mk(n, []); }, setSpreadsheetTimeZone: (z) => log.push(["timezone", z]) }),
      newDataValidation: () => { builder.range = builder.list = undefined; return builder; },
      newConditionalFormatRule: () => builder,
    },
    MailApp: { sendEmail() {} },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  for (const f of ["lib.js", "Code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
  return { ctx, log, sheets, post: (b) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: SECRET, ...b }) } }).text) };
}
const TABS = ["Results", "Plan", "Flags", "Skills", "Usage", "Attempts", "Sessions", "Profile", "Metrics"];

test("setUpSheet adds dropdowns, a checkbox, the red rule, frozen headers, plain-text columns and Start here", () => {
  const { ctx, log } = fakeBook(TABS, []);
  ctx.setUpSheet();
  const has = (kind, tab, extra) => log.some((e) => e[0] === kind && e[1] === tab && (extra === undefined || e.join("|").includes(extra)));
  assert.ok(log.some((e) => e[0] === "validation" && e[1] === "Plan" && e[2].startsWith("2,2,") && e[3].range), "focus skill dropdown from Skills");
  assert.ok(log.some((e) => e[0] === "validation" && e[1] === "Plan" && e[2].startsWith("2,3,") && e[3].list.join() === "advance,repeat,step back"), "decision dropdown");
  assert.ok(has("checkbox", "Flags") && has("rules", "Flags"));
  for (const t of TABS) assert.ok(has("freeze", t), "frozen " + t);
  // S1: score columns C:D on Results and item column D on Attempts are plain text.
  assert.ok(log.some((e) => e[0] === "format" && e[1] === "Results" && e[2].startsWith("1,3,") && e[2].endsWith(",2") && e[3] === "@"));
  assert.ok(log.some((e) => e[0] === "format" && e[1] === "Attempts" && e[2].startsWith("1,4,") && e[3] === "@"));
  assert.ok(has("insert", "Start here"));
});

test("setUpSheet can be run twice and fails clearly when a tab is missing", () => {
  const { ctx } = fakeBook(TABS, []);
  ctx.setUpSheet();
  ctx.setUpSheet();
  const { ctx: bad } = fakeBook(TABS.filter((t) => t !== "Skills"), []);
  assert.throws(() => bad.setUpSheet(), /missing tab Skills/);
});

test("setUpSheet makes every tab in a brand-new spreadsheet, and Glowy can then use it", () => {
  const { ctx, log, sheets, post } = fakeBook([], []);
  ctx.setUpSheet();
  for (const t of TABS) assert.ok(sheets[t], "made " + t);
  assert.deepEqual(log.find((e) => e[0] === "timezone"), ["timezone", "America/Los_Angeles"]);
  assert.equal(sheets.Results.data[0].join(), "date,skill,score,wcpm_or_math_score,errors,mood,minutes,strategy,resultId");
  assert.deepEqual(sheets.Skills.data.slice(1).map((r) => r[0]), ["R-cvc", "M-add-20"]);
  assert.ok(log.some((e) => e[0] === "checkbox" && e[1] === "Profile"));
  const inserted = log.filter((e) => e[0] === "insert").length;
  ctx.setUpSheet();
  assert.equal(log.filter((e) => e[0] === "insert").length, inserted, "a second run adds no tabs");
  assert.equal(post({ action: "getUsage" }).ok, true);
});

test("S5: a new flag goes into the first empty row, above the pre-filled checkbox rows, with a Pacific time", () => {
  const rows = [["2026-12-20 9:00 AM", "check_in", "old", "live", true], ...Array.from({ length: 50 }, () => ["", "", "", "", false])];
  const { post, sheets } = fakeBook(TABS, rows);
  const r = post({ action: "raiseFlag", severity: "urgent", summary: "needs a call", source: "live" });
  assert.equal(r.ok, true);
  assert.equal(r.row, 3);
  assert.equal(sheets.Flags.data[2][1], "urgent");
  assert.match(sheets.Flags.data[2][0], /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} [AP]M$/);
  assert.equal(sheets.Flags.data.length, 52);
});
