const { test } = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../lib.js");

const att = (o = {}) => ({ skillId: "R-cvc", item: "cat", correct: true, firstTry: true, hints: 0, hintType: "none", strategy: "", latencySec: 3, ...o });
const goodSession = (o = {}) => ({ action: "logSession", sessionId: "s-1", skillId: "R-cvc", minutes: 9, endedReason: "done", attempts: [att()], engagement: { learnerTalkSec: 60, glowyTalkSec: 180, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 1 }, ...o });

// Parsed attempt rows: [date, sessionId, skillId, item, correct, firstTry, hints, hintType, strategy, latencySec]
const arow = (date, skill, firstTry, hints = 0, hintType = "none", latency = 3, correct = true) => [date, "s", skill, "x", correct, firstTry, hints, hintType, "", latency];
const A = (rows) => lib.parseAttempts(rows);

test("logSession validation refuses out-of-range values and keeps good ones", () => {
  assert.equal(lib.validateRequest(goodSession()).ok, true);
  assert.equal(lib.validateRequest(goodSession({ attempts: Array(201).fill(att()) })).error, "bad attempts");
  assert.equal(lib.validateRequest(goodSession({ attempts: "nope" })).error, "bad attempts");
  assert.equal(lib.validateRequest(goodSession({ engagement: { learnerTalkSec: -1, glowyTalkSec: 0, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 0 } })).error, "bad engagement");
  assert.equal(lib.validateRequest(goodSession({ endedReason: "bored" })).error, "bad endedReason");
});

test("logSession accepts null latency and empty strategy, rounds latency to one decimal, and a wrong answer is never first try", () => {
  const r = lib.validateRequest(goodSession({ attempts: [att({ latencySec: null }), att({ latencySec: 2.346, strategy: "" }), att({ correct: false, firstTry: true })] }));
  assert.equal(r.ok, true);
  assert.equal(r.value.attempts[0].latencySec, null);
  assert.equal(r.value.attempts[1].latencySec, 2.3);
  assert.equal(r.value.attempts[2].firstTry, false);
});

test("updateProfile validation: at most 10 ops, 140 chars, known sections and op names", () => {
  const ok = (ops) => lib.validateRequest({ action: "updateProfile", sessionId: "s1", ops });
  assert.equal(ok([{ op: "add", section: "helps", text: "Pictures help." }]).ok, true);
  assert.equal(ok(Array(11).fill({ op: "remove", id: "n1" })).error, "bad ops");
  assert.equal(ok([{ op: "add", section: "helps", text: "x".repeat(141) }]).error, "bad ops");
  assert.equal(ok([{ op: "add", section: "helps", text: "x".repeat(140) }]).ok, true);
  assert.equal(ok([{ op: "add", section: "family", text: "ok" }]).error, "bad ops");
  assert.equal(ok([{ op: "delete", id: "n1" }]).error, "bad ops");
  assert.equal(ok([{ op: "edit", id: "n1", text: "two\nlines" }]).error, "bad ops");
});

test("session numbers count the focus skill only; review items don't change accuracy", () => {
  const eng = { learnerTalkSec: 30, glowyTalkSec: 90, offTopic: 0, frustrated: 0, tired: 0, breakthroughs: 0 };
  const s = lib.sessionStats("R-cvc", [att(), att({ firstTry: false, hints: 2, hintType: "chunk", latencySec: 9 }), att({ skillId: "M-add-20", firstTry: false, correct: false })], eng);
  assert.equal(s.attempts, 3);
  assert.equal(s.firstTryPct, 50);
  assert.equal(s.hintsPerItem, 1);
  assert.equal(s.medianLatencySec, 6);
  assert.equal(s.learnerTalkPct, 25);
});

test("weeks run Monday to Sunday in Pacific dates", () => {
  assert.equal(lib.weekStart("2026-12-21"), "2026-12-21"); // Monday
  assert.equal(lib.weekStart("2026-12-27"), "2026-12-21"); // Sunday
  assert.equal(lib.weekStart("2026-12-20"), "2026-12-14"); // Sunday before
});

test("first-try accuracy is per skill and per week", () => {
  const out = lib.firstTryByWeek(A([arow("2026-12-14", "R-cvc", true), arow("2026-12-15", "R-cvc", false), arow("2026-12-21", "R-cvc", true), arow("2026-12-21", "M-add-20", false)]));
  assert.deepEqual(out, [
    { week: "2026-12-14", skillId: "R-cvc", attempts: 2, firstTryPct: 50 },
    { week: "2026-12-21", skillId: "M-add-20", attempts: 1, firstTryPct: 0 },
    { week: "2026-12-21", skillId: "R-cvc", attempts: 1, firstTryPct: 100 },
  ]);
});

test("hints per item and answer time (right answers only, median)", () => {
  const rows = A([arow("2026-12-14", "R-cvc", false, 2, "chunk", 10), arow("2026-12-15", "R-cvc", true, 0, "none", 2), arow("2026-12-16", "R-cvc", true, 0, "none", 4), arow("2026-12-16", "R-cvc", false, 1, "chunk", 99, false)]);
  assert.deepEqual(lib.hintsPerItemByWeek(rows), [{ week: "2026-12-14", items: 4, hintsPerItem: 0.75 }]);
  assert.deepEqual(lib.answerTimeByWeek(rows), [{ week: "2026-12-14", rights: 3, medianSec: 4 }]);
});

test("tracker scores: reading WCPM mean and math score percent, per week", () => {
  const results = lib.parseResults([
    ["2026-12-15", "R-cvc", "8/10", 40, "none", "ok", 5, "x"],
    ["2026-12-16", "R-cvc", "9/10", 50, "none", "ok", 5, "x"],
    ["2026-12-16", "M-add-20", "3/4", "3/4", "none", "ok", 5, "x"],
    ["2026-12-16", "R-cvc", "9/10", "9/10", "none", "ok", 5, "x"],
  ]);
  assert.deepEqual(lib.trackerScoresByWeek(results), [
    { week: "2026-12-14", subject: "math", measure: "score %", value: 75 },
    { week: "2026-12-14", subject: "reading", measure: "WCPM", value: 45 },
  ]);
});

test("retention looks only at a skill's items 7 or more days after it was advanced", () => {
  const plans = lib.parsePlans([["2026-12-07", "R-cvc", "repeat", "", ""], ["2026-12-14", "M-add-20", "advance", "", "", "auto", "R-cvc"]]);
  const rows = A([arow("2026-12-15", "R-cvc", false), arow("2026-12-21", "R-cvc", true), arow("2026-12-22", "R-cvc", false)]);
  assert.deepEqual(lib.retention(rows, plans), [{ skillId: "R-cvc", advancedOn: "2026-12-14", attempts: 2, firstTryPct: 50 }]);
});

test("hint effectiveness: share of attempts right after each hint type", () => {
  const rows = A([arow("2026-12-14", "R-cvc", false, 1, "chunk"), arow("2026-12-14", "R-cvc", false, 1, "chunk", 3, false), arow("2026-12-14", "R-cvc", false, 2, "picture"), arow("2026-12-14", "R-cvc", true)]);
  assert.deepEqual(lib.hintEffectiveness(rows), [
    { hintType: "chunk", tries: 2, rightAfter: 1, pct: 50 },
    { hintType: "picture", tries: 1, rightAfter: 1, pct: 100 },
  ]);
});

test("engagement per week: per-10-minute rates and how sessions ended", () => {
  const rows = lib.parseSessions([
    ["2026-12-14", "a", "R-cvc", 10, "done", 5, 80, 0.5, 3, 30, 1, 2, 0, 1],
    ["2026-12-15", "b", "R-cvc", 10, "time", 5, 80, 0.5, 3, 20, 1, 0, 0, 0],
  ]);
  assert.deepEqual(lib.engagementByWeek(rows), [{ week: "2026-12-14", sessions: 2, minutesPerSession: 10, learnerTalkPct: 25, offTopicPer10: 1, frustratedPer10: 1, breakthroughs: 1, endings: "done 1, time 1" }]);
});

test("stuck alert fires after 3 weeks with no first-try gain, not when she is improving", () => {
  const week = (monday, firstTries) => firstTries.map((f) => arow(monday, "R-cvc", f));
  const flat = A([...week("2026-12-07", [true, false, false]), ...week("2026-12-14", [true, false, false]), ...week("2026-12-21", [true, false, false])]);
  assert.equal(lib.stuckAlert(flat, "R-cvc", "2026-12-27").lastPct, 33.3);
  const rising = A([...week("2026-12-07", [true, false, false]), ...week("2026-12-14", [true, true, false]), ...week("2026-12-21", [true, true, false, true])]);
  assert.equal(lib.stuckAlert(rising, "R-cvc", "2026-12-27"), null);
  assert.equal(lib.stuckAlert(flat.slice(3), "R-cvc", "2026-12-27"), null); // only two weeks of data
});

// ---- profile ----

const note = (o = {}) => ({ id: "n1", section: "helps", text: "Pictures help.", strength: 3, locked: false, updatedAt: "2026-12-01T00:00:00.000Z", source: "auto", ...o });
const NOW = new Date("2026-12-20T18:00:00Z");

test("profile ops: add starts at strength 2 with source auto; strengthen caps at 5; weaken below 1 removes", () => {
  const r = lib.applyProfileOps([note({ strength: 5 }), note({ id: "n2", text: "Short turns.", strength: 1 })], [{ op: "add", section: "talk", text: "Says yeah when unsure." }, { op: "strengthen", id: "n1" }, { op: "weaken", id: "n2" }], NOW);
  assert.equal(r.applied, 3);
  const added = r.notes.find((n) => n.text.startsWith("Says yeah"));
  assert.deepEqual([added.strength, added.source, added.locked], [2, "auto", false]);
  assert.equal(r.notes.find((n) => n.id === "n1").strength, 5);
  assert.equal(r.notes.find((n) => n.id === "n2"), undefined);
});

test("profile ops never touch a locked note, and say why they skipped", () => {
  const r = lib.applyProfileOps([note({ locked: true })], [{ op: "remove", id: "n1" }, { op: "edit", id: "n1", text: "x" }, { op: "weaken", id: "zzz" }], NOW);
  assert.equal(r.applied, 0);
  assert.deepEqual(r.skipped, [{ index: 0, reason: "locked" }, { index: 1, reason: "locked" }, { index: 2, reason: "unknown note" }]);
  assert.equal(r.notes[0].text, "Pictures help.");
});

test("at 30 notes an add drops the weakest unlocked oldest note; all locked means the add is refused", () => {
  const thirty = Array.from({ length: 30 }, (_, i) => note({ id: "n" + (i + 1), text: "Note " + (i + 1), strength: 3, updatedAt: "2026-12-" + String(i + 1).padStart(2, "0") }));
  thirty[4].strength = 1;
  thirty[2].strength = 1; // same strength, older than index 4? n3 is Dec 3, n5 is Dec 5
  const r = lib.applyProfileOps(thirty, [{ op: "add", section: "hooks", text: "Animals." }], NOW);
  assert.equal(r.notes.length, 30);
  assert.equal(r.notes.find((n) => n.id === "n3"), undefined);
  assert.ok(r.notes.find((n) => n.id === "n5"));
  const locked = thirty.map((n) => ({ ...n, locked: true }));
  const refused = lib.applyProfileOps(locked, [{ op: "add", section: "hooks", text: "Animals." }], NOW);
  assert.deepEqual(refused.skipped, [{ index: 0, reason: "full" }]);
  assert.equal(refused.notes.length, 30);
});

test("an edit marks the note as auto; a duplicate add is skipped", () => {
  const r = lib.applyProfileOps([note()], [{ op: "edit", id: "n1", text: "Number lines help." }, { op: "add", section: "helps", text: "number lines help." }], NOW);
  assert.equal(r.notes[0].source, "auto");
  assert.deepEqual(r.skipped, [{ index: 1, reason: "duplicate" }]);
});

test("rows typed by the guardian get ids; rows with a bad section are kept aside, not lost", () => {
  const p = lib.parseProfileRows([["", "helps", "Pictures help.", "", false, "", ""], ["n1", "helps", "Old.", 4, true, "", "auto"], ["", "gossip", "Not a section.", 3, false, "", ""]]);
  assert.equal(p.changed, true);
  assert.deepEqual(p.notes.map((n) => n.id), ["n2", "n1"]);
  assert.equal(p.rest.length, 1);
  assert.equal(lib.toProfileRows(p.notes, p.rest).length, 3);
});

test("stored note text can't run as a formula", () => {
  const rows = lib.toProfileRows([note({ text: '=IMPORTXML("http://x.test")' })], []);
  assert.equal(rows[0][2], "'=IMPORTXML(\"http://x.test\")");
});

test("rendered profile: at most 1,500 characters, strongest notes survive, grouped by section", () => {
  const filler = Array.from({ length: 30 }, (_, i) => note({ id: "w" + i, section: "avoid", text: ("Weak note " + i + " ").padEnd(139, "z"), strength: 1 }));
  const strong = note({ id: "s", section: "talk", text: "Says yeah when unsure.", strength: 5 });
  const strongHelp = note({ id: "h", section: "helps", text: "Pictures help.", strength: 4 });
  const out = lib.renderProfile([...filler, strong, strongHelp]);
  assert.ok(out.length <= 1500);
  assert.ok(out.includes("Says yeah when unsure."));
  assert.ok(out.indexOf("Pictures help.") < out.indexOf("Says yeah"), "helps section comes before talk");
  assert.equal(lib.renderProfile([]), "");
});

// ---- auto plan ----

const skills = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2], ["R-blends", "Blends", 3]];
const sess = (date, skill, pct, frustrated = 0) => [date, "s" + date + skill + pct, skill, 8, "done", 10, pct, 0.5, 3, 30, 0, frustrated, 0, 0];
const guardianPlan = (weekOf = "2026-12-14", focus = "R-cvc") => [weekOf, focus, "repeat", "x", "y"];

test("nextPlan advances after 90%+ on two separate days: next skill of the same subject, old one to review (last 3)", () => {
  const plans = [["2026-12-14", "R-cvc", "repeat", "x", "y", "auto", "M-a,M-b,M-c"]];
  const out = lib.nextPlan([], [sess("2026-12-15", "R-cvc", 92), sess("2026-12-16", "R-cvc", 95)], plans, skills, "2026-12-27");
  assert.equal(out.decision, "advance");
  assert.equal(out.focusSkillId, "R-blends");
  assert.deepEqual(out.reviewSkillIds, ["R-cvc", "M-a", "M-b"]);
  assert.equal(out.source, "auto");
});

test("one strong day is not enough, and two sessions on the same day count once", () => {
  const out = lib.nextPlan([], [sess("2026-12-15", "R-cvc", 92), sess("2026-12-15", "R-cvc", 95)], [guardianPlan()], skills, "2026-12-27");
  assert.equal(out.decision, "repeat");
  assert.notEqual(out.focusSkillId, "R-blends");
});

test("two days where only one is 90% or more does not advance", () => {
  const out = lib.nextPlan([], [sess("2026-12-15", "R-cvc", 75), sess("2026-12-16", "R-cvc", 95)], [guardianPlan()], skills, "2026-12-27");
  assert.equal(out.decision, "repeat");
  assert.equal(out.focusSkillId, "R-cvc");
});

test("70 to 89 percent repeats with a switch of activity type", () => {
  const out = lib.nextPlan([], [sess("2026-12-15", "R-cvc", 75)], [["2026-12-14", "R-cvc", "advance", "x", "y"]], skills, "2026-12-27");
  assert.deepEqual([out.decision, out.activities, out.focusSkillId], ["repeat", "switch activity type", "R-cvc"]);
});

test("under 70 percent, or 2 frustrated moments, steps back with the subject's words", () => {
  const low = lib.nextPlan([], [sess("2026-12-15", "R-cvc", 60)], [guardianPlan()], skills, "2026-12-27");
  assert.deepEqual([low.decision, low.activities], ["step back", "back to the last solid pattern"]);
  const math = lib.nextPlan([], [sess("2026-12-15", "M-add-20", 95, 2)], [guardianPlan("2026-12-14", "M-add-20")], skills, "2026-12-27");
  assert.deepEqual([math.decision, math.activities], ["step back", "back to objects or pictures"]);
});

test("nextPlan never overrides this week's guardian row, but does continue from an older one", () => {
  const sessions = [sess("2026-12-22", "R-cvc", 50)];
  assert.equal(lib.nextPlan([], sessions, [guardianPlan("2026-12-21")], skills, "2026-12-23"), null);
  assert.equal(lib.nextPlan([], sessions, [guardianPlan("2026-12-14")], skills, "2026-12-23").decision, "step back");
});

test("nextPlan returns null when nothing would change, or there are no sessions on the focus skill", () => {
  const sessions = [sess("2026-12-15", "R-cvc", 60)];
  const first = lib.nextPlan([], sessions, [guardianPlan()], skills, "2026-12-27");
  const written = [guardianPlan(), lib.buildPlanRow(first)];
  assert.equal(lib.nextPlan([], sessions, written, skills, "2026-12-27"), null);
  assert.equal(lib.nextPlan([], [sess("2026-12-15", "M-add-20", 60)], [guardianPlan()], skills, "2026-12-27"), null);
});

// ---- weekly digest ----

function digestRaw() {
  const rows = [];
  for (const [monday, firsts] of [["2026-12-07", [1, 0, 0]], ["2026-12-14", [1, 0, 0]], ["2026-12-21", [1, 0, 0]]]) for (const f of firsts) rows.push(arow(monday, "R-cvc", !!f, f ? 0 : 1, f ? "none" : "chunk", 4, !!f));
  for (let i = 0; i < 3; i++) rows.push(arow("2026-12-22", "R-cvc", false, 1, "picture", 4, false));
  return {
    attempts: rows,
    sessions: [sess("2026-12-22", "R-cvc", 40, 2)],
    results: [["2026-12-08", "R-cvc", "8/10", 40, "none", "ok", 5, "x"], ["2026-12-15", "R-cvc", "8/10", 46, "none", "easy", 5, "x"], ["2026-12-22", "R-cvc", "7/10", 50, "none", "frustrated", 5, "x"]],
    plans: [["2026-12-21", "R-cvc", "step back", "back to the last solid pattern", "", "auto", ""]],
    skills,
    usage: [["2026-12-22", "s", 8, 21]],
    flags: [["2026-12-23T01:00:00.000Z", "check_in", "private words here", "live", false]],
    profile: [["n1", "helps", "Pictures help.", 4, false, "", "auto"], ["n2", "avoid", "Long word lists drain her", 3, false, "", "auto"]],
  };
}

test("weekly digest covers next focus and why, what works, engagement, cost, flags, stuck warning, with charts", () => {
  const d = lib.buildDigest(digestRaw(), "2026-12-27", { monthlyCapCents: 4000 });
  assert.match(d.text, /Next week: CVC words \(step back/);
  assert.match(d.text, /CVC words has not improved for 3 weeks/);
  assert.match(d.text, /Mixed on pictures: .*only 0 of 3 were right after/);
  assert.match(d.text, /Month so far \$0\.21 of \$40\.00/);
  assert.match(d.text, /1 flag this week, 1 not yet marked handled/);
  assert.match(d.text, /How she felt after lessons: 1 frustrated/);
  assert.deepEqual(d.charts.map((c) => c.id), ["accuracy", "independence", "tracker"]);
  assert.ok(d.html.includes('src="cid:chart_accuracy"'));
  assert.ok(d.html.includes("Long word lists drain her"));
  assert.ok(!d.text.includes("private words here") && !d.html.includes("private words here"), "flag text stays in the Sheet");
});

test("weekly digest says when a skill got harder three checks in a row, and only then", () => {
  const scores = (...list) => list.map((s, i) => [`2026-12-${21 + i}`, "R-cvc", s, "", "none", "ok", 5, "x"]);
  const digest = (results, day = "2026-12-27") => lib.buildDigest({ ...digestRaw(), results }, day, {});
  const line = "CVC words is getting harder: 7 of 8, 6 of 8, 4 of 8.";
  const d = digest(scores("7/8", "6/8", "4/8"));
  assert.ok(d.text.includes(line) && d.html.includes(line));
  for (const fine of [scores("6/8", "4/8"), scores("7/8", "4/8", "6/8"), scores("7/8", "7/8", "7/8")]) {
    assert.ok(!digest(fine).text.includes("getting harder"));
  }
  assert.ok(!digest(scores("7/8", "6/8", "4/8"), "2027-01-10").text.includes("getting harder"), "not again two weeks later");
});

test("weekly digest still works with no data at all", () => {
  const d = lib.buildDigest({ attempts: [], sessions: [], results: [], plans: [], skills, usage: [], flags: [], profile: [] }, "2026-12-27", {});
  assert.match(d.text, /0 lessons/);
  assert.match(d.text, /No flags/);
  assert.deepEqual(d.charts, []);
});

test("weekly digest escapes sheet text in the HTML", () => {
  const raw = digestRaw();
  raw.skills = [["R-cvc", "<b>x</b>", 1]];
  assert.ok(!lib.buildDigest(raw, "2026-12-27", {}).html.includes("<b>x</b>"));
});

test("the metrics sheet is rectangular, has every block, and a stuck line", () => {
  const raw = digestRaw();
  const grid = lib.buildMetricsSheet({ attempts: raw.attempts, sessions: raw.sessions, results: raw.results, plans: raw.plans }, "2026-12-27");
  assert.equal(new Set(grid.map((r) => r.length)).size, 1);
  const flat = grid.map((r) => r[0]);
  for (const title of ["First-try accuracy per skill, per week", "Hints per item, per week", "Answer time of right answers, per week", "Reading speed and math score, per week", "Retention: first-try 7+ days after advancing", "Hint effectiveness: share right after each hint type", "Engagement, per week", "Stuck alert"]) assert.ok(flat.includes(title), title);
  assert.ok(flat.some((c) => String(c).startsWith("STUCK: R-cvc")));
});

test("QA19: a bad attempt is skipped and counted, the good ones are kept", () => {
  const bad = [att({ hints: 6 }), att({ hintType: "magic" }), att({ latencySec: 121 }), att({ item: "   " }), null];
  const r = lib.validateRequest(goodSession({ attempts: [att(), ...bad, att({ item: "dog" })] }));
  assert.equal(r.ok, true);
  assert.equal(r.value.attempts.length, 2);
  assert.equal(r.value.attemptsSkipped, 5);
});

test("QA19: item and strategy are cut by code points, never refused or split", () => {
  const r = lib.validateRequest(goodSession({ attempts: [att({ item: "😀".repeat(50), strategy: "é".repeat(70) })] }));
  assert.equal(r.value.attemptsSkipped, 0);
  assert.equal(Array.from(r.value.attempts[0].item).length, 40);
  assert.equal(Array.from(r.value.attempts[0].strategy).length, 60);
  assert.ok(!/[\ud800-\udfff]/.test(r.value.attempts[0].item.replace(/[\ud800-\udbff][\udc00-\udfff]/g, "")));
});
