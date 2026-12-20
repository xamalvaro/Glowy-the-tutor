const { test } = require("node:test");
const assert = require("node:assert/strict");
const { hasValidSecret } = require("../lib.js");

const SECRET = "0123456789abcdef-test";

test("accepts the exact secret", () => {
  assert.equal(hasValidSecret({ secret: SECRET }, SECRET), true);
});

test("rejects a wrong or missing secret", () => {
  assert.equal(hasValidSecret({ secret: "nope" }, SECRET), false);
  assert.equal(hasValidSecret({}, SECRET), false);
  assert.equal(hasValidSecret(null, SECRET), false);
});

test("rejects everything when the script has no secret set", () => {
  assert.equal(hasValidSecret({ secret: undefined }, undefined), false);
  assert.equal(hasValidSecret({ secret: "" }, ""), false);
});

const lib = require("../lib.js");
const { cellText, validateRequest, buildResultRow, buildFlagRow, buildUsageRow, sumUsage, buildPlan, buildFlagEmail, pacificDate } = lib;

const goodResult = { action: "logResult", skillId: "R-cvc", itemsRight: 8, itemsTotal: 10, errors: "mixed up b and d", strategy: "tap each sound", mood: "ok", minutes: 6 };

test("validateRequest accepts each action and rejects unknown ones", () => {
  assert.equal(validateRequest({ action: "getPlan" }).ok, true);
  assert.equal(validateRequest({ action: "getUsage" }).ok, true);
  assert.equal(validateRequest(goodResult).ok, true);
  assert.equal(validateRequest({ action: "dropTable" }).ok, false);
});

test("logResult rejects impossible scores and bad skill ids", () => {
  assert.equal(validateRequest({ ...goodResult, itemsRight: 11 }).ok, false);
  assert.equal(validateRequest({ ...goodResult, itemsTotal: 0, itemsRight: 0 }).ok, false);
  assert.equal(validateRequest({ ...goodResult, skillId: "X-nope" }).ok, false);
  assert.equal(validateRequest({ ...goodResult, minutes: -1 }).ok, false);
  assert.equal(validateRequest({ ...goodResult, wcpm: 1.5 }).ok, false);
});

test("logResult takes errors as text, empty allowed, and only the three moods", () => {
  assert.equal(validateRequest({ ...goodResult, errors: "" }).ok, true);
  assert.equal(validateRequest({ ...goodResult, errors: 2 }).ok, false);
  assert.equal(validateRequest({ ...goodResult, mood: "=HYPERLINK(1)" }).ok, false);
});

test("text that Sheets would run as a formula is stored as plain text", () => {
  const now = new Date("2026-12-20T18:00:00Z");
  const row = buildResultRow({ ...validateRequest({ ...goodResult, strategy: '=IMPORTXML("http://x.test",A1)', errors: "" }).value, wcpm: null }, now);
  assert.equal(row[7], "'=IMPORTXML(\"http://x.test\",A1)");
  assert.equal(row[4], "none");
  assert.equal(buildFlagRow({ severity: "urgent", summary: "+1 and -2", source: "live" }, now)[2], "'+1 and -2");
  assert.equal(cellText("counted on from 8"), "counted on from 8");
});

test("logUsage only takes plain session ids", () => {
  const usage = { action: "logUsage", minutes: 3, costCents: 10 };
  assert.equal(validateRequest({ ...usage, sessionId: "6f1c-22ab" }).ok, true);
  assert.equal(validateRequest({ ...usage, sessionId: "=A1" }).ok, false);
});

test("validated values drop unknown fields such as the secret", () => {
  const r = validateRequest({ ...goodResult, secret: "x", extra: 1 });
  assert.equal("secret" in r.value, false);
  assert.equal("extra" in r.value, false);
});

test("raiseFlag and logUsage reject bad input; costCents must be whole cents", () => {
  assert.equal(validateRequest({ action: "raiseFlag", severity: "panic", summary: "s", source: "live" }).ok, false);
  assert.equal(validateRequest({ action: "raiseFlag", severity: "urgent", summary: " ", source: "live" }).ok, false);
  assert.equal(validateRequest({ action: "raiseFlag", severity: "urgent", summary: "s", source: "live" }).ok, true);
  assert.equal(validateRequest({ action: "logUsage", sessionId: "a", minutes: 5, costCents: 12.5 }).ok, false);
  assert.equal(validateRequest({ action: "logUsage", sessionId: "a", minutes: 5, costCents: 12 }).ok, true);
});

test("pacificDate rolls over at Pacific midnight, not UTC", () => {
  assert.equal(pacificDate(new Date("2026-12-21T07:59:00Z")), "2026-12-20");
  assert.equal(pacificDate(new Date("2026-12-21T08:01:00Z")), "2026-12-21");
  assert.equal(pacificDate(new Date("2026-07-01T06:59:00Z")), "2026-06-30"); // daylight time
});

test("result row follows the Results columns; math uses the score in the WCPM-or-math column", () => {
  const now = new Date("2026-12-20T20:00:00Z");
  assert.deepEqual(buildResultRow({ ...goodResult, wcpm: 42 }, now), ["2026-12-20", "R-cvc", "8/10", 42, "mixed up b and d", "ok", 6, "tap each sound", ""]);
  assert.equal(buildResultRow({ ...goodResult, skillId: "M-add-20", wcpm: null }, now)[3], "8/10");
});

test("flag row stores Pacific text time and handled=false; usage row uses the Pacific date", () => {
  const now = new Date("2026-12-21T03:00:00Z");
  assert.deepEqual(buildFlagRow({ severity: "urgent", summary: "s", source: "live" }, now), ["2026-12-20 7:00 PM", "urgent", "s", "live", false]);
  assert.deepEqual(buildUsageRow({ sessionId: "abc", minutes: 7.5, costCents: 31 }, now), ["2026-12-20", "abc", 7.5, 31]);
});

test("sumUsage: today by Pacific day, month by Pacific month, tolerates Date cells and junk", () => {
  const now = new Date("2026-12-20T18:00:00Z");
  const rows = [
    ["2026-12-20", "a", 10, 50],
    [new Date("2026-12-20T08:00:00Z"), "b", 5, 25], // Sheets turned the text into a Date
    ["2026-12-19", "c", 20, 100],
    ["2026-11-30", "d", 20, 999], // last month
    ["2026-12-20", "e", "x", "y"], // junk
  ];
  assert.deepEqual(sumUsage(rows, now), { todayMinutes: 15, monthCostCents: 175 });
  assert.deepEqual(sumUsage([], now), { todayMinutes: 0, monthCostCents: 0 });
});

test("a session just after UTC midnight still counts toward the Pacific day it started in", () => {
  const now = new Date("2026-12-21T02:00:00Z"); // 6pm Dec 20 Pacific
  assert.equal(sumUsage([["2026-12-20", "a", 10, 5]], now).todayMinutes, 10);
});

const skills = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2]];

test("buildPlan uses the latest row, finds the skill name, derives subject", () => {
  const plan = buildPlan([["2026-12-14", "R-cvc", "repeat", "a", "b"], ["2026-12-21", "M-add-20", "Advance", "count on", "good effort"]], skills);
  assert.deepEqual(plan, { weekOf: "2026-12-21", focusSkillId: "M-add-20", focusSkillName: "Add within 20", subject: "math", decision: "advance", activities: "count on", winsToMention: "good effort", reviewSkillIds: [], source: "guardian" });
});

test("buildPlan reads source and reviewSkillIds; an empty source counts as guardian", () => {
  const plan = buildPlan([["2026-12-21", "M-add-20", "repeat", "", "", "auto", "R-cvc, M-x"]], skills);
  assert.equal(plan.source, "auto");
  assert.deepEqual(plan.reviewSkillIds, ["R-cvc", "M-x"]);
});

test("buildPlan returns null for an empty tab, unknown skill or bad decision", () => {
  assert.equal(buildPlan([], skills), null);
  assert.equal(buildPlan([["2026-12-21", "R-zzz", "advance", "", ""]], skills), null);
  assert.equal(buildPlan([["2026-12-21", "R-cvc", "maybe", "", ""]], skills), null);
});

test("flag email subjects match ADR 0004 and the body never contains a learner name", () => {
  const now = new Date("2026-12-20T20:00:00Z");
  const urgent = buildFlagEmail({ severity: "urgent", summary: "said she feels unsafe", source: "live" }, now);
  const checkIn = buildFlagEmail({ severity: "check_in", summary: "frustrated", source: "after_session" }, now);
  assert.equal(urgent.subject, "URGENT: Glowy flag");
  assert.equal(checkIn.subject, "Glowy check-in");
  assert.match(urgent.body, /said she feels unsafe/);
  assert.match(checkIn.body, /after-session check/);
  assert.doesNotMatch(urgent.body + checkIn.body, /Dear|Hi [A-Z]/);
});
