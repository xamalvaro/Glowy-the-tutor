// Pure helpers for the Sheet web app. No Apps Script globals in this file, so Node can test it.
// Code.js wires these to SpreadsheetApp and MailApp.

var TIME_ZONE = "America/Los_Angeles";
var SEVERITIES = ["urgent", "check_in"];
var SOURCES = ["live", "after_session"];
var DECISIONS = ["advance", "repeat", "step back"];
var SUBJECTS = ["reading", "math"];
var MOODS = ["easy", "ok", "frustrated"];
var SESSION_ID = /^[A-Za-z0-9-]{1,100}$/;
var END_REASONS = ["done", "time", "silence", "daily_limit", "guardian"];
var HINT_TYPES = ["sound_it_out", "chunk", "picture", "number_line", "make_ten", "skip_count", "count_on", "other", "none"];
var SECTIONS = ["helps", "avoid", "talk", "hooks", "energy", "watch"];
var SECTION_TITLES = {
  helps: "What helps her learn",
  avoid: "What does not work",
  talk: "How she talks",
  hooks: "Examples that grab her",
  energy: "Pacing and energy",
  watch: "Errors to watch for",
};
var MAX_NOTES = 30;
var MAX_NOTE_CHARS = 140;
var RENDER_LIMIT = 1500;
var ENGAGEMENT_FIELDS = ["learnerTalkSec", "glowyTalkSec", "offTopic", "frustrated", "tired", "breakthroughs"];
var MIN_FOCUS_ATTEMPTS = 5;
// A lesson uses up its subject's turn with this many answers, or this many minutes. A dropped one doesn't.
var TURN_ATTEMPTS = 5;
var TURN_MINUTES = 10;
var RECENT_SCORES = 3;
var USAGE_CENTS_PER_HOUR = 195;
var STEP_BACK_TEXT = { math: "back to objects or pictures", reading: "back to the last solid pattern" };

/** True only when the request carries the exact shared secret. */
function hasValidSecret(body, secret) {
  if (typeof secret !== "string" || secret.length < 16) return false;
  if (body === null || typeof body !== "object" || typeof body.secret !== "string") return false;
  var given = body.secret;
  var diff = given.length ^ secret.length;
  for (var i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ (i < given.length ? given.charCodeAt(i) : 0);
  return diff === 0;
}

/**
 * Text that Sheets would read as a formula (=, +, -, @) gets a leading apostrophe, so words
 * steered by the learner's speech can never run IMPORTXML or IMAGE in the guardian's Sheet.
 */
function cellText(v) {
  var s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function isInt(v) {
  return typeof v === "number" && Number.isInteger(v);
}
function isNonNegInt(v) {
  return isInt(v) && v >= 0;
}
/** First n characters counted as code points, so an emoji is never split in half. */
function cutCodePoints(s, n) {
  var chars = Array.from(s);
  return chars.length > n ? chars.slice(0, n).join("") : s;
}
function isText(v, max) {
  return typeof v === "string" && v.trim().length > 0 && v.length <= max;
}

/** "YYYY-MM-DD" for an instant, as seen in Pacific time. */
function pacificDate(date) {
  var parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  var get = function (t) {
    return parts.filter(function (p) { return p.type === t; })[0].value;
  };
  return get("year") + "-" + get("month") + "-" + get("day");
}

/** "2026-12-20 5:00 PM" in Pacific time, for cells a person reads. */
function pacificText(date) {
  var parts = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(date);
  var get = function (t) {
    return parts.filter(function (p) { return p.type === t; })[0].value;
  };
  return get("year") + "-" + get("month") + "-" + get("day") + " " + get("hour") + ":" + get("minute") + " " + get("dayPeriod").toUpperCase();
}

/** Pacific day ("YYYY-MM-DD") of a Flags time cell: Pacific text, an old UTC ISO string, or a Date. "" if unreadable. */
function flagDay(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : pacificDate(v);
  var t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}T.*Z$/.test(t)) {
    var d = new Date(t);
    return isNaN(d.getTime()) ? "" : pacificDate(d);
  }
  return isDateStr(t.slice(0, 10)) ? t.slice(0, 10) : "";
}

/** Flags "handled" cell: a ticked box, or text a person would type (yes, done, handled, y, x). */
function isHandled(v) {
  return v === true || ["true", "yes", "y", "done", "handled", "x", "ok"].indexOf(String(v).trim().toLowerCase()) >= 0;
}

/** Subject comes from the skill id prefix: R- reading, M- math. Otherwise null. */
function subjectOf(skillId) {
  if (typeof skillId !== "string") return null;
  if (skillId.indexOf("R-") === 0) return "reading";
  if (skillId.indexOf("M-") === 0) return "math";
  return null;
}

/**
 * Validate a request body for one action. Returns {ok: true, value} with only the
 * known fields copied, or {ok: false, error}. Secret and action are checked elsewhere.
 */
function validateRequest(body) {
  var a = body.action;
  var err = function (m) { return { ok: false, error: m }; };
  switch (a) {
    case "getPlan":
      // The subject on her ticket, so Glowy teaches what the screen says. Optional, and anything else is ignored.
      return { ok: true, value: SUBJECTS.indexOf(body.subject) >= 0 ? { subject: body.subject } : {} };
    case "getUsage":
    case "getProfile":
    case "getPlacement":
      return { ok: true, value: {} };
    case "logPlacement":
      return validateLogPlacement(body);
    case "logSession":
      return validateLogSession(body);
    case "updateProfile":
      return validateUpdateProfile(body);
    case "logResult": {
      if (!isText(body.skillId, 40) || subjectOf(body.skillId) === null) return err("bad skillId");
      if (!isNonNegInt(body.itemsTotal) || body.itemsTotal < 1) return err("bad itemsTotal");
      if (!isNonNegInt(body.itemsRight) || body.itemsRight > body.itemsTotal) return err("bad itemsRight");
      if (body.wcpm !== undefined && body.wcpm !== null && !isNonNegInt(body.wcpm)) return err("bad wcpm");
      if (typeof body.errors !== "string" || body.errors.length > 400) return err("bad errors");
      if (!isText(body.strategy, 400)) return err("bad strategy");
      if (body.resultId !== undefined && body.resultId !== null && (typeof body.resultId !== "string" || !SESSION_ID.test(body.resultId))) return err("bad resultId");
      if (MOODS.indexOf(body.mood) < 0) return err("bad mood");
      if (typeof body.minutes !== "number" || !isFinite(body.minutes) || body.minutes < 0 || body.minutes > 180) return err("bad minutes");
      return {
        ok: true,
        value: {
          skillId: body.skillId,
          itemsRight: body.itemsRight,
          itemsTotal: body.itemsTotal,
          wcpm: body.wcpm === undefined ? null : body.wcpm,
          errors: body.errors,
          strategy: body.strategy,
          mood: body.mood,
          minutes: body.minutes,
          resultId: typeof body.resultId === "string" ? body.resultId : null,
        },
      };
    }
    case "raiseFlag":
      if (SEVERITIES.indexOf(body.severity) < 0) return err("bad severity");
      if (!isText(body.summary, 1000)) return err("bad summary");
      if (SOURCES.indexOf(body.source) < 0) return err("bad source");
      return { ok: true, value: { severity: body.severity, summary: body.summary, source: body.source } };
    case "logUsage":
      if (typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return err("bad sessionId");
      if (typeof body.minutes !== "number" || !isFinite(body.minutes) || body.minutes < 0 || body.minutes > 180) return err("bad minutes");
      if (!isNonNegInt(body.costCents)) return err("bad costCents");
      return { ok: true, value: { sessionId: body.sessionId, minutes: body.minutes, costCents: body.costCents } };
    default:
      return err("unknown action");
  }
}

/** Results row: date, skill, score, WCPM or math score, errors, mood, minutes, strategy, resultId (empty if the caller sent none). */
function buildResultRow(v, now) {
  var score = v.itemsRight + "/" + v.itemsTotal;
  var wcpmOrMath = v.wcpm !== null ? v.wcpm : score;
  return [pacificDate(now), cellText(v.skillId), score, wcpmOrMath, cellText(v.errors || "none"), v.mood, v.minutes, cellText(v.strategy), v.resultId || ""];
}

/** Flags row: time (Pacific text, like "2026-12-20 5:00 PM"), severity, summary, source, handled. */
function buildFlagRow(v, now) {
  return [pacificText(now), v.severity, cellText(v.summary), v.source, false];
}

/** Usage row: date (Pacific), session_id, minutes, costCents. */
function buildUsageRow(v, now) {
  return [pacificDate(now), v.sessionId, v.minutes, v.costCents];
}

/** Cost of a session when the caller didn't send costCents: minutes at the hourly rate, rounded up to a whole cent. */
function estimateCostCents(minutes) {
  return Math.ceil((minutes * USAGE_CENTS_PER_HOUR) / 60);
}

/** The Usage row a logSession carries, for when logUsage never got through (S12). */
function usageRowFromSession(v, now) {
  return buildUsageRow({ sessionId: v.sessionId, minutes: v.minutes, costCents: v.costCents === null || v.costCents === undefined ? estimateCostCents(v.minutes) : v.costCents }, now);
}

/**
 * Sum Usage rows for the Pacific day and month of `now`.
 * rows: [[date, sessionId, minutes, costCents], ...]. The date may be "YYYY-MM-DD"
 * text or a Date (Sheets turns date-looking text into Dates). Bad rows are skipped.
 */
function sumUsage(rows, now) {
  var today = pacificDate(now);
  var month = today.slice(0, 7);
  var todayMinutes = 0;
  var monthCostCents = 0;
  rows.forEach(function (r) {
    var d = r[0] instanceof Date ? pacificDate(r[0]) : String(r[0]).slice(0, 10);
    var minutes = Number(r[2]);
    var cents = Number(r[3]);
    if (d === today && isFinite(minutes)) todayMinutes += minutes;
    if (d.slice(0, 7) === month && isFinite(cents)) monthCostCents += cents;
  });
  return { todayMinutes: Math.round(todayMinutes * 100) / 100, monthCostCents: Math.round(monthCostCents) };
}

/**
 * Why a Plan row can't be used, in plain words, or "" if it can. The row is [week_of, focus_skill, decision, ...].
 */
function planRowProblem(row, skillRows) {
  var focus = String(row[1] === undefined ? "" : row[1]).trim();
  var known = skillRows.some(function (s) { return String(s[0]).trim() === focus; });
  if (!known) return "names a skill that isn't in Skills: " + (focus || "(empty)");
  if (subjectOf(focus) === null) return "has a skill id that doesn't start with R- or M-: " + focus;
  var decision = String(row[2] === undefined ? "" : row[2]).trim().toLowerCase();
  if (DECISIONS.indexOf(decision) < 0) return "has the decision \"" + String(row[2] === undefined ? "" : row[2]).trim() + "\" (use advance, repeat or step back)";
  return "";
}

/** Index of the newest Plan row that can be used, or -1. */
function lastValidPlanIndex(planRows, skillRows) {
  for (var i = planRows.length - 1; i >= 0; i--) {
    if (planRowProblem(planRows[i], skillRows) === "") return i;
  }
  return -1;
}

function isAutoRow(row) {
  return String(row[5] === undefined ? "" : row[5]).trim().toLowerCase() === "auto";
}

/** Index of the other subject's newest auto row that takes turns with the auto row at `newest`, or -1. A row the guardian typed ends the turns. */
function otherSubjectIndex(planRows, skillRows, newest) {
  if (newest < 0 || !isAutoRow(planRows[newest])) return -1;
  var subject = subjectOf(String(planRows[newest][1]).trim());
  for (var i = newest - 1; i >= 0; i--) {
    if (planRowProblem(planRows[i], skillRows) !== "") continue;
    if (!isAutoRow(planRows[i])) return -1;
    if (subjectOf(String(planRows[i][1]).trim()) !== subject) return i;
  }
  return -1;
}

/**
 * Index of the Plan row for the next lesson, or -1. Normally the newest usable row. After placement there is an auto row
 * for reading and one for math, so lessons take turns: the subject she didn't do last (reading first). `subject` is
 * the one already on her ticket, which wins over the turn.
 */
function todaysPlanIndex(planRows, skillRows, sessionRows, subject) {
  var newest = lastValidPlanIndex(planRows, skillRows);
  var other = otherSubjectIndex(planRows, skillRows, newest);
  if (other < 0) return newest;
  var newestSubject = subjectOf(String(planRows[newest][1]).trim());
  if (subject) return newestSubject === subject ? newest : other;
  var done = parseSessions(sessionRows).filter(function (s) { return s.attempts >= TURN_ATTEMPTS || s.minutes >= TURN_MINUTES; });
  var lastSubject = done.length ? subjectOf(done[done.length - 1].skillId) : "math";
  return newestSubject === lastSubject ? other : newest;
}

/** What Glowy may know about before tonight: days since her last lesson (null if none), and this skill's latest scores, oldest first. */
function planHistory(skillId, sessionRows, resultRows, today) {
  var dates = parseSessions(sessionRows).map(function (s) { return s.date; }).sort();
  var last = dates.pop();
  var days = last ? Math.round((Date.parse(today) - Date.parse(last)) / 86400000) : null;
  var scores = parseResults(resultRows).filter(function (r) { return r.skillId === skillId; }).slice(-RECENT_SCORES);
  return { daysSinceLesson: days, recentScores: scores.map(function (r) { return r.right + " of " + r.total; }) };
}

/** Today's Plan: the Plan row for the next lesson (a typo in a newer row is skipped, S10), joined with the Skills tab for the focus skill's name. */
function buildPlan(planRows, skillRows, sessionRows, subject) {
  var at = sessionRows ? todaysPlanIndex(planRows, skillRows, sessionRows, subject) : lastValidPlanIndex(planRows, skillRows);
  if (at < 0) return null;
  var row = planRows[at];
  var focusSkillId = String(row[1]).trim();
  var skill = skillRows.filter(function (s) { return String(s[0]).trim() === focusSkillId; })[0];
  var weekOf = row[0] instanceof Date ? pacificDate(row[0]) : String(row[0]).slice(0, 10);
  var decision = String(row[2]).trim().toLowerCase();
  return {
    weekOf: weekOf,
    focusSkillId: focusSkillId,
    focusSkillName: String(skill[1]),
    subject: subjectOf(focusSkillId),
    decision: decision,
    activities: String(row[3]),
    winsToMention: String(row[4]),
    reviewSkillIds: splitIds(row[6]),
    source: isAutoRow(row) ? "auto" : "guardian",
  };
}

/** Flag email. Never includes the learner's name: only severity, source, time and the summary. */
function buildFlagEmail(v, now) {
  var urgent = v.severity === "urgent";
  var when = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(now);
  var lines = [
    urgent ? "Glowy raised an urgent flag. Please check in with her as soon as you can." : "Glowy raised a check-in flag. Worth a chat when you can.",
    "",
    "Summary: " + v.summary,
    "Raised: " + (v.source === "live" ? "during the lesson" : "by the after-session check"),
    "Time: " + when + " Pacific",
    "",
    "It is also in the Flags tab of the Sheet. Mark it handled there when you have talked.",
  ];
  return { subject: urgent ? "URGENT: Glowy flag" : "Glowy check-in", body: lines.join("\n") };
}

// ---------------------------------------------------------------------------
// Wave 5: attempts, sessions, learner profile, metrics, auto plan, weekly digest
// ---------------------------------------------------------------------------

function splitIds(v) {
  return String(v === undefined || v === null ? "" : v)
    .split(",")
    .map(function (x) { return x.trim(); })
    .filter(function (x) { return x !== ""; });
}

function round(n, places) {
  var f = Math.pow(10, places);
  return Math.round(n * f) / f;
}

function median(nums) {
  if (!nums.length) return null;
  var s = nums.slice().sort(function (a, b) { return a - b; });
  var m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function toBool(v) {
  return v === true || String(v).trim().toLowerCase() === "true";
}

/** "YYYY-MM-DD" from a Date or from text that starts with a date. */
function dateStr(v) {
  return v instanceof Date ? pacificDate(v) : String(v).slice(0, 10);
}

function isDateStr(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function addDays(ds, n) {
  var d = new Date(ds + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the Pacific week that holds the date (weeks run Monday to Sunday). */
function weekStart(ds) {
  var dow = (new Date(ds + "T00:00:00Z").getUTCDay() + 6) % 7;
  return addDays(ds, -dow);
}

// ---- validation ----

function validAttempt(a) {
  if (a === null || typeof a !== "object") return null;
  if (!isText(a.skillId, 40) || subjectOf(a.skillId) === null) return null;
  if (typeof a.item !== "string") return null;
  var item = cutCodePoints(a.item, 40);
  if (item.trim().length === 0) return null;
  if (typeof a.correct !== "boolean" || typeof a.firstTry !== "boolean") return null;
  if (!isInt(a.hints) || a.hints < 0 || a.hints > 5) return null;
  if (HINT_TYPES.indexOf(a.hintType) < 0) return null;
  if (typeof a.strategy !== "string") return null;
  var lat = null;
  if (a.latencySec !== null && a.latencySec !== undefined) {
    if (typeof a.latencySec !== "number" || !isFinite(a.latencySec) || a.latencySec < 0 || a.latencySec > 120) return null;
    lat = round(a.latencySec, 1);
  }
  return {
    skillId: a.skillId,
    item: item,
    correct: a.correct,
    firstTry: a.firstTry && a.correct,
    hints: a.hints,
    hintType: a.hintType,
    strategy: cutCodePoints(a.strategy, 60),
    latencySec: lat,
  };
}

function validateLogSession(body) {
  var err = function (m) { return { ok: false, error: m }; };
  if (typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return err("bad sessionId");
  if (!isText(body.skillId, 40) || subjectOf(body.skillId) === null) return err("bad skillId");
  if (typeof body.minutes !== "number" || !isFinite(body.minutes) || body.minutes < 0 || body.minutes > 180) return err("bad minutes");
  if (END_REASONS.indexOf(body.endedReason) < 0) return err("bad endedReason");
  if (!Array.isArray(body.attempts) || body.attempts.length > 200) return err("bad attempts");
  var attempts = [];
  var skipped = 0;
  for (var i = 0; i < body.attempts.length; i++) {
    var a = validAttempt(body.attempts[i]);
    if (a === null) skipped++;
    else attempts.push(a);
  }
  var e = body.engagement;
  if (e === null || typeof e !== "object") return err("bad engagement");
  var engagement = {};
  for (var j = 0; j < ENGAGEMENT_FIELDS.length; j++) {
    var f = ENGAGEMENT_FIELDS[j];
    if (!isNonNegInt(e[f]) || e[f] > 1000000) return err("bad engagement");
    engagement[f] = e[f];
  }
  var costCents = null;
  if (body.costCents !== undefined && body.costCents !== null) {
    if (!isNonNegInt(body.costCents)) return err("bad costCents");
    costCents = body.costCents;
  }
  return { ok: true, value: { sessionId: body.sessionId, skillId: body.skillId, minutes: body.minutes, costCents: costCents, endedReason: body.endedReason, attempts: attempts, attemptsSkipped: skipped, engagement: engagement } };
}

function validateUpdateProfile(body) {
  var err = function (m) { return { ok: false, error: m }; };
  if (typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return err("bad sessionId");
  if (!Array.isArray(body.ops) || body.ops.length > 10) return err("bad ops");
  var ops = [];
  for (var i = 0; i < body.ops.length; i++) {
    var o = body.ops[i];
    if (o === null || typeof o !== "object") return err("bad ops");
    var needsId = ["strengthen", "weaken", "remove", "edit"].indexOf(o.op) >= 0;
    if (!needsId && o.op !== "add") return err("bad ops");
    if (needsId && !isText(o.id, 40)) return err("bad ops");
    if (o.op === "add" && SECTIONS.indexOf(o.section) < 0) return err("bad ops");
    if ((o.op === "add" || o.op === "edit") && (!isText(o.text, MAX_NOTE_CHARS) || /[\r\n]/.test(o.text))) return err("bad ops");
    var op = { op: o.op };
    if (needsId) op.id = o.id;
    if (o.op === "add") op.section = o.section;
    if (o.op === "add" || o.op === "edit") op.text = o.text.trim();
    ops.push(op);
  }
  return { ok: true, value: { sessionId: body.sessionId, ops: ops } };
}

// ---- row builders and readers ----

function cell(v) {
  return v === null || v === undefined ? "" : v;
}

/** Attempts row: date, sessionId, skillId, item, correct, firstTry, hints, hintType, strategy, latencySec. */
function buildAttemptRows(sessionId, attempts, now) {
  var date = pacificDate(now);
  return attempts.map(function (a) {
    return [date, sessionId, cellText(a.skillId), cellText(a.item), a.correct, a.firstTry, a.hints, a.hintType, cellText(a.strategy), cell(a.latencySec)];
  });
}

/** Numbers for one session. Accuracy, hints and answer time count the focus skill only (review items are other skills). */
function sessionStats(skillId, attempts, engagement) {
  var focus = attempts.filter(function (a) { return a.skillId === skillId; });
  var rights = focus.filter(function (a) { return a.correct && a.latencySec !== null; }).map(function (a) { return a.latencySec; });
  var talk = engagement.learnerTalkSec + engagement.glowyTalkSec;
  return {
    attempts: attempts.length,
    firstTryPct: focus.length ? round((100 * focus.filter(function (a) { return a.firstTry; }).length) / focus.length, 1) : null,
    hintsPerItem: focus.length ? round(focus.reduce(function (n, a) { return n + a.hints; }, 0) / focus.length, 2) : null,
    medianLatencySec: median(rights),
    learnerTalkPct: talk > 0 ? Math.round((100 * engagement.learnerTalkSec) / talk) : null,
  };
}

/** Sessions row: date, sessionId, skillId, minutes, endedReason, attempts, firstTryPct, hintsPerItem, medianLatencySec, learnerTalkPct, offTopic, frustrated, tired, breakthroughs. */
function buildSessionRow(v, now) {
  var s = sessionStats(v.skillId, v.attempts, v.engagement);
  var e = v.engagement;
  return [pacificDate(now), v.sessionId, cellText(v.skillId), v.minutes, v.endedReason, s.attempts, cell(s.firstTryPct), cell(s.hintsPerItem), cell(s.medianLatencySec), cell(s.learnerTalkPct), e.offTopic, e.frustrated, e.tired, e.breakthroughs];
}

function num(v) {
  if (v === "" || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function parseAttempts(rows) {
  var out = [];
  rows.forEach(function (r) {
    var d = dateStr(r[0]);
    if (!isDateStr(d) || !String(r[2]).trim()) return;
    out.push({ date: d, sessionId: String(r[1]), skillId: String(r[2]).trim(), correct: toBool(r[4]), firstTry: toBool(r[5]), hints: num(r[6]) || 0, hintType: String(r[7]), latencySec: num(r[9]) });
  });
  return out;
}

function parseSessions(rows) {
  var out = [];
  rows.forEach(function (r) {
    var d = dateStr(r[0]);
    if (!isDateStr(d) || !String(r[2]).trim()) return;
    out.push({ date: d, sessionId: String(r[1]), skillId: String(r[2]).trim(), minutes: num(r[3]) || 0, endedReason: String(r[4]), attempts: num(r[5]) || 0, firstTryPct: num(r[6]), hintsPerItem: num(r[7]), medianLatencySec: num(r[8]), learnerTalkPct: num(r[9]), offTopic: num(r[10]) || 0, frustrated: num(r[11]) || 0, tired: num(r[12]) || 0, breakthroughs: num(r[13]) || 0 });
  });
  return out;
}

/** Results rows: date, skill, score "r/t", wcpm_or_math, errors, mood, minutes, strategy. */
function parseResults(rows) {
  var out = [];
  rows.forEach(function (r) {
    var d = dateStr(r[0]);
    // A score Sheets turned into a date ("7/8" became July 8) is read back as month/day.
    var m = r[2] instanceof Date && !isNaN(r[2].getTime()) ? [null, r[2].getMonth() + 1, r[2].getDate()] : /^(\d+)\/(\d+)$/.exec(String(r[2]).trim());
    if (!isDateStr(d) || !m || Number(m[2]) === 0) return;
    var skillId = String(r[1]).trim();
    out.push({ date: d, skillId: skillId, subject: subjectOf(skillId), right: Number(m[1]), total: Number(m[2]), wcpm: typeof r[3] === "number" ? r[3] : null, mood: String(r[5]) });
  });
  return out;
}

function parsePlans(rows) {
  var out = [];
  rows.forEach(function (r) {
    var focus = String(r[1]).trim();
    var decision = String(r[2]).trim().toLowerCase();
    var weekOf = dateStr(r[0]);
    if (!isDateStr(weekOf) || subjectOf(focus) === null || DECISIONS.indexOf(decision) < 0) return;
    out.push({ weekOf: weekOf, focus: focus, decision: decision, activities: String(r[3] === undefined ? "" : r[3]), wins: String(r[4] === undefined ? "" : r[4]), source: String(r[5] === undefined ? "" : r[5]).trim().toLowerCase() === "auto" ? "auto" : "guardian", review: splitIds(r[6]) });
  });
  return out;
}

function skillName(skills, id) {
  var s = skills.filter(function (x) { return String(x[0]).trim() === id; })[0];
  return s ? String(s[1]) : id;
}

// ---- metrics (pure, one per row of the spec's table) ----

function groupBy(items, keyFn) {
  var map = {};
  var order = [];
  items.forEach(function (it) {
    var k = keyFn(it);
    if (!(k in map)) {
      map[k] = [];
      order.push(k);
    }
    map[k].push(it);
  });
  return order.sort().map(function (k) { return { key: k, items: map[k] }; });
}

function pct(part, whole) {
  return whole ? round((100 * part) / whole, 1) : null;
}

/** First-try accuracy per skill, per week: [{week, skillId, attempts, firstTryPct}]. */
function firstTryByWeek(attempts) {
  var out = [];
  groupBy(attempts, function (a) { return weekStart(a.date) + "|" + a.skillId; }).forEach(function (g) {
    var parts = g.key.split("|");
    out.push({ week: parts[0], skillId: parts[1], attempts: g.items.length, firstTryPct: pct(g.items.filter(function (a) { return a.firstTry; }).length, g.items.length) });
  });
  return out;
}

/** Mean hints per item, per week: [{week, items, hintsPerItem}]. */
function hintsPerItemByWeek(attempts) {
  return groupBy(attempts, function (a) { return weekStart(a.date); }).map(function (g) {
    return { week: g.key, items: g.items.length, hintsPerItem: round(g.items.reduce(function (n, a) { return n + a.hints; }, 0) / g.items.length, 2) };
  });
}

/** Median answer time of right answers, per week: [{week, rights, medianSec}]. */
function answerTimeByWeek(attempts) {
  var rights = attempts.filter(function (a) { return a.correct && a.latencySec !== null; });
  return groupBy(rights, function (a) { return weekStart(a.date); }).map(function (g) {
    return { week: g.key, rights: g.items.length, medianSec: round(median(g.items.map(function (a) { return a.latencySec; })), 1) };
  });
}

/** The tracker's own numbers from Results: reading WCPM (mean) and math score percent (mean), per week. */
function trackerScoresByWeek(results) {
  var out = [];
  groupBy(results, function (r) { return weekStart(r.date) + "|" + r.subject; }).forEach(function (g) {
    var parts = g.key.split("|");
    if (parts[1] === "reading") {
      var w = g.items.filter(function (r) { return r.wcpm !== null; }).map(function (r) { return r.wcpm; });
      if (w.length) out.push({ week: parts[0], subject: "reading", measure: "WCPM", value: round(w.reduce(function (a, b) { return a + b; }, 0) / w.length, 1) });
    } else if (parts[1] === "math") {
      out.push({ week: parts[0], subject: "math", measure: "score %", value: round(g.items.reduce(function (a, r) { return a + (100 * r.right) / r.total; }, 0) / g.items.length, 1) });
    }
  });
  return out;
}

/** The date each skill was advanced past: the first plan row that moved on from it (or lists it for review). */
function advancedOn(plans) {
  var out = {};
  // The row before this one in the same subject: after placement, reading and math rows are mixed together.
  var before = {};
  plans.forEach(function (p) {
    var subject = subjectOf(p.focus);
    var prev = before[subject];
    if (prev && prev !== p.focus && p.decision === "advance" && !(prev in out)) out[prev] = p.weekOf;
    before[subject] = p.focus;
    p.review.forEach(function (id) {
      if (!(id in out)) out[id] = p.weekOf;
    });
  });
  return out;
}

/** Retention: first-try accuracy on a skill's items 7 or more days after it was advanced. */
function retention(attempts, plans) {
  var adv = advancedOn(plans);
  var out = [];
  Object.keys(adv).forEach(function (id) {
    var cutoff = addDays(adv[id], 7);
    var later = attempts.filter(function (a) { return a.skillId === id && a.date >= cutoff; });
    if (later.length) out.push({ skillId: id, advancedOn: adv[id], attempts: later.length, firstTryPct: pct(later.filter(function (a) { return a.firstTry; }).length, later.length) });
  });
  return out;
}

/** For each hint type, the share of attempts that were right after that hint: [{hintType, tries, rightAfter, pct}]. */
function hintEffectiveness(attempts) {
  return groupBy(attempts.filter(function (a) { return a.hints > 0 && a.hintType !== "none"; }), function (a) { return a.hintType; }).map(function (g) {
    var right = g.items.filter(function (a) { return a.correct; }).length;
    return { hintType: g.key, tries: g.items.length, rightAfter: right, pct: pct(right, g.items.length) };
  });
}

/** Engagement per week: minutes per session, her talk share, off-topic and frustration per 10 minutes, how sessions end. */
function engagementByWeek(sessions) {
  return groupBy(sessions, function (s) { return weekStart(s.date); }).map(function (g) {
    var minutes = g.items.reduce(function (n, s) { return n + s.minutes; }, 0);
    var talk = g.items.filter(function (s) { return s.learnerTalkPct !== null; }).map(function (s) { return s.learnerTalkPct; });
    var endings = {};
    g.items.forEach(function (s) { endings[s.endedReason] = (endings[s.endedReason] || 0) + 1; });
    var per10 = function (field) { return minutes > 0 ? round((10 * g.items.reduce(function (n, s) { return n + s[field]; }, 0)) / minutes, 2) : null; };
    return {
      week: g.key,
      sessions: g.items.length,
      minutesPerSession: round(minutes / g.items.length, 1),
      learnerTalkPct: talk.length ? Math.round(talk.reduce(function (a, b) { return a + b; }, 0) / talk.length) : null,
      offTopicPer10: per10("offTopic"),
      frustratedPer10: per10("frustrated"),
      breakthroughs: g.items.reduce(function (n, s) { return n + s.breakthroughs; }, 0),
      endings: Object.keys(endings).sort().map(function (k) { return k + " " + endings[k]; }).join(", "),
    };
  });
}

/**
 * Stuck alert: the focus skill has attempts in each of the last 3 weeks (3 or more each), no first-try gain
 * from the first of those weeks to the last, and is still under 90%. Returns {skillId, weeks, firstPct, lastPct} or null.
 */
function stuckAlert(attempts, focusSkillId, today) {
  if (!focusSkillId) return null;
  var thisWeek = weekStart(today);
  var pcts = [];
  for (var back = 2; back >= 0; back--) {
    var w = addDays(thisWeek, -7 * back);
    var rows = attempts.filter(function (a) { return a.skillId === focusSkillId && weekStart(a.date) === w; });
    if (rows.length < 3) return null;
    pcts.push(pct(rows.filter(function (a) { return a.firstTry; }).length, rows.length));
  }
  if (pcts[2] > pcts[0] || pcts[2] >= 90) return null;
  return { skillId: focusSkillId, weeks: 3, firstPct: pcts[0], lastPct: pcts[2] };
}

/** The Metrics tab: one block per metric, as a rectangular array of rows. */
function buildMetricsSheet(raw, today) {
  var attempts = parseAttempts(raw.attempts);
  var sessions = parseSessions(raw.sessions);
  var results = parseResults(raw.results);
  var plans = parsePlans(raw.plans);
  var focus = plans.length ? plans[plans.length - 1].focus : null;
  var blocks = [
    ["First-try accuracy per skill, per week", ["week of", "skill", "attempts", "first-try %"], firstTryByWeek(attempts).map(function (r) { return [r.week, r.skillId, r.attempts, cell(r.firstTryPct)]; })],
    ["Hints per item, per week", ["week of", "items", "hints per item"], hintsPerItemByWeek(attempts).map(function (r) { return [r.week, r.items, r.hintsPerItem]; })],
    ["Answer time of right answers, per week", ["week of", "right answers", "median seconds"], answerTimeByWeek(attempts).map(function (r) { return [r.week, r.rights, r.medianSec]; })],
    ["Reading speed and math score, per week", ["week of", "subject", "measure", "value"], trackerScoresByWeek(results).map(function (r) { return [r.week, r.subject, r.measure, r.value]; })],
    ["Retention: first-try 7+ days after advancing", ["skill", "advanced on", "attempts", "first-try %"], retention(attempts, plans).map(function (r) { return [r.skillId, r.advancedOn, r.attempts, cell(r.firstTryPct)]; })],
    ["Hint effectiveness: share right after each hint type", ["hint type", "tries", "right after", "%"], hintEffectiveness(attempts).map(function (r) { return [r.hintType, r.tries, r.rightAfter, cell(r.pct)]; })],
    ["Engagement, per week", ["week of", "sessions", "minutes per session", "her talk %", "off topic per 10 min", "frustrated per 10 min", "breakthroughs", "how sessions ended"], engagementByWeek(sessions).map(function (r) { return [r.week, r.sessions, r.minutesPerSession, cell(r.learnerTalkPct), cell(r.offTopicPer10), cell(r.frustratedPer10), r.breakthroughs, r.endings]; })],
  ];
  var stuck = stuckAlert(attempts, focus, today);
  blocks.push(["Stuck alert", ["status"], [[stuck ? "STUCK: " + stuck.skillId + " has not improved for 3 weeks (" + stuck.firstPct + "% to " + stuck.lastPct + "% first-try). Consider asking the school for an evaluation." : "No skill is stuck"]]]);
  var out = [];
  var ignored = raw.skills ? planWarnings(raw.plans, raw.skills, today) : [];
  ignored.forEach(function (w) { out.push([cellText(w)]); });
  if (ignored.length) out.push([]);
  blocks.forEach(function (b) {
    out.push([cellText(b[0])]);
    out.push(b[1]);
    b[2].forEach(function (r) { out.push(r.map(function (c) { return typeof c === "string" ? cellText(c) : c; })); });
    if (!b[2].length) out.push(["no data yet"]);
    out.push([]);
  });
  var width = Math.max.apply(null, out.map(function (r) { return r.length; }));
  return out.map(function (r) {
    var padded = r.slice();
    while (padded.length < width) padded.push("");
    return padded;
  });
}

// ---- learner profile ----

// Same rules as the agent's privacy.py note_is_safe (docs/contracts.md): no names, family, places, health or contact details.
var BLOCKED_WORDS = {};
("mom mommy mum mummy mama mother dad daddy papa father parent stepmom stepdad stepmother " +
  "stepfather brother sister sibling uncle aunt aunty auntie niece nephew grandma grandpa " +
  "grandmother grandfather grandparent nana nan nanny granny gran cousin family relative " +
  "home house apartment address street neighbor neighbour city town country " +
  "school class classroom classmate teacher tutor principal bully bullied friend boyfriend " +
  "girlfriend crush kiss name nickname birthday trip vacation holiday " +
  "sick sickness illness doctor nurse hospital clinic medicine medication med meds pill pills " +
  "diagnosis disability dyslexia dyslexic dyscalculia dysgraphia adhd autism autistic anxiety " +
  "anxious depression depressed therapist therapy counselor counsellor divorce divorced " +
  "custody foster " +
  "suicide suicidal kill die dying death hurt hurts hit hits abuse abused touch touched " +
  "secret alone lonely scared afraid cry cried crying hungry money poor " +
  "church religion god gun drugs drink drunk vape").split(" ").forEach(function (w) { BLOCKED_WORDS[w] = true; });
var BLOCKED_STEMS = ["diagnos", "medicat", "therap", "dyslex", "dyscalc", "disabilit", "autis"];
var ALLOWED_CAPITALS = ["Glowy", "I", "I'm", "I'll", "I've", "I'd"];
var MAX_QUOTE_WORDS = 3;

/** Lower-cased names from the LEARNER_NAME setting (comma-separated, optional). Used only to block. */
function learnerNames(setting) {
  return String(setting === undefined || setting === null ? "" : setting).split(",").map(function (n) { return n.trim().toLowerCase(); }).filter(function (n) { return n; });
}

function wordForms(word) {
  var forms = [word];
  if (/ies$/.test(word) && word.length > 4) forms.push(word.slice(0, -3) + "y");
  if (/es$/.test(word) && word.length > 3) forms.push(word.slice(0, -2));
  if (/s$/.test(word) && word.length > 3) forms.push(word.slice(0, -1));
  return forms;
}

function hasBlockedWord(text) {
  var words = text.toLowerCase().match(/[a-z][a-z']*/g) || [];
  return words.some(function (raw) {
    var word = raw.replace(/'s$/, "").replace(/^'+|'+$/g, "");
    return wordForms(word).some(function (f) { return BLOCKED_WORDS[f] === true; }) || BLOCKED_STEMS.some(function (st) { return word.indexOf(st) === 0; });
  });
}

var QUOTE = /"([^"]*)"|\u201c([^\u201d]*)\u201d|(?<![A-Za-z])'([^']*)'(?![A-Za-z])/g;

function hasPersonName(text) {
  var tokens = text.replace(QUOTE, " ").split(/\s+/).filter(function (t) { return t; });
  var start = true;
  for (var i = 0; i < tokens.length; i++) {
    var word = tokens[i].replace(/^["'\u201c\u201d()\[\]:;,.!?]+|["'\u201c\u201d()\[\]:;,.!?]+$/g, "");
    if (word && !start && /^[A-Z]/.test(word) && ALLOWED_CAPITALS.indexOf(word) < 0 && word.length > 1 && word !== word.toUpperCase()) return true;
    start = /[.!?:]$/.test(tokens[i]);
  }
  return false;
}

/** The strict check for one profile note. `names`: the result of learnerNames(). */
function noteIsSafe(text, names) {
  if (typeof text !== "string" || !text.trim() || text.length > MAX_NOTE_CHARS) return false;
  var lowered = text.toLowerCase();
  if (text.indexOf("@") >= 0 || lowered.indexOf("http") >= 0 || lowered.indexOf("www.") >= 0) return false;
  if (/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b\d{3}[-.]\d{4}\b|\d{5}/.test(text)) return false;
  if ((names || []).some(function (n) { return new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(lowered); })) return false;
  if (hasBlockedWord(text)) return false;
  var quotes = text.matchAll(QUOTE);
  for (var q of quotes) {
    if ([q[1], q[2], q[3]].join(" ").split(/\s+/).filter(function (w) { return w; }).length > MAX_QUOTE_WORDS) return false;
  }
  return !hasPersonName(text);
}

/** Notes the guardian typed (source guardian) count as locked (S9). */
function isLockedNote(n) {
  return n.locked || n.source === "guardian";
}

/** Reads Profile rows (id, section, text, strength, locked, updatedAt, source). Fills missing ids. Rows that don't fit stay in `rest`. */
function parseProfileRows(rows) {
  var notes = [];
  var rest = [];
  var changed = false;
  var used = {};
  rows.forEach(function (r) {
    if (String(r[2] === undefined ? "" : r[2]).trim() === "") {
      if (r.some(function (c) { return String(c).trim() !== ""; })) rest.push(r);
      return;
    }
    var section = String(r[1]).trim().toLowerCase();
    if (SECTIONS.indexOf(section) < 0) {
      rest.push(r);
      return;
    }
    var id = String(r[0]).trim();
    if (id) used[id] = true;
    var strength = Math.round(Number(r[3]));
    var updated = r[5] instanceof Date ? r[5].toISOString() : String(r[5] === undefined ? "" : r[5]);
    var source = String(r[6] === undefined ? "" : r[6]).trim().toLowerCase() === "auto" ? "auto" : "guardian";
    notes.push({ id: id, section: section, text: String(r[2]).trim(), strength: strength >= 1 && strength <= 5 ? strength : 3, locked: toBool(r[4]), updatedAt: updated, source: source });
  });
  var counter = 0;
  notes.forEach(function (n) {
    if (n.id) return;
    do { counter++; } while (used["n" + counter]);
    n.id = "n" + counter;
    used[n.id] = true;
    changed = true;
  });
  return { notes: notes, rest: rest, changed: changed };
}

function toProfileRows(notes, rest) {
  return notes
    .map(function (n) { return [n.id, n.section, cellText(n.text), n.strength, n.locked, n.updatedAt, n.source]; })
    .concat(rest);
}

function renderNotes(notes) {
  var lines = [];
  SECTIONS.forEach(function (s) {
    var inSection = notes.filter(function (n) { return n.section === s; });
    if (!inSection.length) return;
    lines.push(SECTION_TITLES[s] + ":");
    inSection.forEach(function (n) { lines.push("- " + n.text); });
  });
  return lines.join("\n");
}

function strongestFirst(a, b) {
  return b.strength - a.strength || (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
}

/** Prompt text: strongest notes first until the 1,500 character budget is full, then grouped by section. */
function renderProfile(notes) {
  var chosen = [];
  notes.slice().sort(strongestFirst).forEach(function (n) {
    var attempt = chosen.concat([n]);
    if (renderNotes(attempt).length <= RENDER_LIMIT) chosen = attempt;
  });
  return renderNotes(
    chosen.sort(function (a, b) { return SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || strongestFirst(a, b); })
  );
}

function publicNote(n) {
  return { id: n.id, section: n.section, text: n.text, strength: n.strength, locked: isLockedNote(n), updatedAt: n.updatedAt };
}

/**
 * Applies validated ops. Locked notes and notes typed by the guardian are skipped, and so is any note text that fails
 * the privacy check. opts.learnerNames: from learnerNames(). Returns {notes, applied, skipped: [{index, reason}]}.
 */
function applyProfileOps(notes, ops, now, opts) {
  var names = (opts && opts.learnerNames) || [];
  var list = notes.map(function (n) { return Object.assign({}, n); });
  var stamp = now.toISOString();
  var applied = 0;
  var skipped = [];
  var added = {};
  var counter = 0;
  var find = function (id) { return list.filter(function (n) { return n.id === id; })[0]; };
  var sameText = function (section, text, exceptId) {
    return list.some(function (n) { return n.id !== exceptId && n.section === section && n.text.toLowerCase() === text.toLowerCase(); });
  };
  ops.forEach(function (o, i) {
    var skip = function (reason) { skipped.push({ index: i, reason: reason }); };
    if ((o.op === "add" || o.op === "edit") && !noteIsSafe(o.text, names)) return skip("not allowed");
    if (o.op === "add") {
      if (sameText(o.section, o.text, null)) return skip("duplicate");
      if (list.length >= MAX_NOTES) {
        var victims = list.filter(function (n) { return !isLockedNote(n) && !added[n.id]; });
        victims.sort(function (a, b) { return a.strength - b.strength || (a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0); });
        if (!victims.length) return skip("full");
        list.splice(list.indexOf(victims[0]), 1);
      }
      var id;
      do { counter++; id = "n" + counter; } while (find(id) || notes.some(function (n) { return n.id === id; }));
      list.push({ id: id, section: o.section, text: o.text, strength: 2, locked: false, updatedAt: stamp, source: "auto" });
      added[id] = true;
      applied++;
      return;
    }
    var note = find(o.id);
    if (!note) return skip("unknown note");
    if (isLockedNote(note)) return skip("locked");
    if (o.op === "strengthen") note.strength = Math.min(5, note.strength + 1);
    else if (o.op === "weaken") note.strength -= 1;
    else if (o.op === "edit") {
      if (sameText(note.section, o.text, note.id)) return skip("duplicate");
      note.text = o.text;
      note.source = "auto";
    }
    if (o.op === "remove" || note.strength < 1) list.splice(list.indexOf(note), 1);
    else note.updatedAt = stamp;
    applied++;
  });
  return { notes: list, applied: applied, skipped: skipped };
}

// ---- auto plan ----

/**
 * The next Plan row by the progress tracker's rules, or null when nothing changes.
 * Raw tab rows in, plain object out. A guardian row for this week or later is never overridden.
 */
function nextPlan(results, sessions, plans, skills, today, attemptRows, subject) {
  // A newest row that can't be used waits to be fixed: the warning shows, and auto-plan doesn't write over it (S10).
  var newest = plans[plans.length - 1];
  if (newest && planRowProblem(newest, skills) !== "") return null;
  // A row the guardian typed without a date stays until they change it.
  if (newest && !isAutoRow(newest) && !isDateStr(dateStr(newest[0]))) return null;
  var planRows = parsePlans(plans);
  // Reading and math each have their own auto rows after placement: carry on from this lesson's subject.
  if (subject && planRows.length && planRows[planRows.length - 1].source === "auto") {
    var sameSubject = planRows.filter(function (p) { return subjectOf(p.focus) === subject; });
    if (sameSubject.length) planRows = sameSubject;
  }
  var cur = planRows[planRows.length - 1];
  if (!cur) return null;
  if (cur.source === "guardian" && cur.weekOf >= weekStart(today)) return null;
  var skill = skills.filter(function (s) { return String(s[0]).trim() === cur.focus; })[0];
  if (!skill) return null;

  // Sessions on the focus skill since it became the focus (the unbroken run of plan rows with this focus).
  var start = cur.weekOf;
  for (var i = planRows.length - 2; i >= 0 && planRows[i].focus === cur.focus; i--) start = planRows[i].weekOf;
  // A session counts only with enough focus attempts (S2). Count them from the Attempts tab when given, else from the Sessions row.
  var focusAttempts = {};
  if (attemptRows) {
    parseAttempts(attemptRows).forEach(function (a) {
      if (a.skillId === cur.focus) focusAttempts[a.sessionId] = (focusAttempts[a.sessionId] || 0) + 1;
    });
  }
  var mine = parseSessions(sessions).filter(function (s) {
    var n = attemptRows ? focusAttempts[s.sessionId] || 0 : s.attempts;
    return s.skillId === cur.focus && s.date >= start && s.firstTryPct !== null && n >= MIN_FOCUS_ATTEMPTS;
  });
  if (!mine.length) return null;
  var last = mine[mine.length - 1];

  var days = groupBy(mine, function (s) { return s.date; }).map(function (g) {
    return g.items.reduce(function (n, s) { return n + s.firstTryPct; }, 0) / g.items.length;
  });
  var twoStrongDays = days.length >= 2 && days[days.length - 1] >= 90 && days[days.length - 2] >= 90;

  var focusSubject = subjectOf(cur.focus);
  var next = {
    weekOf: today,
    focusSkillId: cur.focus,
    decision: "repeat",
    activities: "",
    winsToMention: "",
    source: "auto",
    reviewSkillIds: cur.review.slice(0, 3),
  };
  var latestResult = parseResults(results).filter(function (r) { return r.skillId === cur.focus; }).pop();
  var wins = latestResult ? "Got " + latestResult.right + " of " + latestResult.total + " on " + String(skill[1]) + "." : "";

  if (last.frustrated >= 2 || last.firstTryPct < 70) {
    next.decision = "step back";
    next.activities = STEP_BACK_TEXT[focusSubject];
  } else if (twoStrongDays) {
    var order = skills
      .filter(function (s) { return subjectOf(String(s[0]).trim()) === focusSubject; })
      .sort(function (a, b) { return Number(a[2]) - Number(b[2]); });
    var idx = order.map(function (s) { return String(s[0]).trim(); }).indexOf(cur.focus);
    var following = order[idx + 1];
    if (following) {
      next.decision = "advance";
      next.focusSkillId = String(following[0]).trim();
      next.reviewSkillIds = [cur.focus].concat(cur.review.filter(function (id) { return id !== cur.focus; })).slice(0, 3);
      next.activities = "start the new skill, warm up with a quick review";
      wins = "Strong two days in a row on " + String(skill[1]) + ".";
    } else {
      next.activities = "keep practising, this is the last skill listed";
    }
  } else if (last.firstTryPct < 90) {
    next.activities = "switch activity type";
  } else {
    next.activities = "one more strong day, then move on";
  }
  next.winsToMention = wins;

  var same = next.focusSkillId === cur.focus && next.decision === cur.decision && next.activities === cur.activities && next.reviewSkillIds.join(",") === cur.review.join(",");
  return same ? null : next;
}

/** Plan tab row: week_of, focus_skill, decision, activities, wins_to_mention, source, reviewSkillIds. */
function buildPlanRow(plan) {
  return [plan.weekOf, plan.focusSkillId, plan.decision, cellText(plan.activities), cellText(plan.winsToMention), plan.source, plan.reviewSkillIds.join(",")];
}

// ---- weekly digest (Monday 7 AM Pacific, about the week just ended) ----

var HINT_LABELS = { sound_it_out: "sounding it out", chunk: "chunking the word", picture: "pictures", number_line: "the number line", make_ten: "making ten", skip_count: "skip counting", count_on: "counting on", other: "other hints" };

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function shortDate(ds) {
  var m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return m[Number(ds.slice(5, 7)) - 1] + " " + Number(ds.slice(8, 10));
}

function dollars(cents) {
  return "$" + (cents / 100).toFixed(2);
}

/** Why the plan says what it says, in plain words, from the focus skill's sessions. */
function planReason(plan, sessions) {
  var mine = sessions.filter(function (s) { return s.skillId === plan.focus && s.firstTryPct !== null; });
  var last = mine[mine.length - 1];
  if (!last) return "No lessons on this skill yet.";
  if (plan.decision === "advance") return "Two strong days in a row (90% or more first try).";
  if (plan.decision === "step back") return last.frustrated >= 2 ? "She seemed frustrated in the last lesson." : "Last lesson was " + last.firstTryPct + "% first try, under 70%.";
  if (plan.activities.indexOf("switch") >= 0) return "Last lesson was " + last.firstTryPct + "% first try, so a different kind of activity.";
  return "Last lesson was " + last.firstTryPct + "% first try; one more strong day to move on.";
}

/**
 * One line per skill practised this week whose last three scores only went down, like
 * "Add within 20 is getting harder: 7 of 8, 6 of 8, 4 of 8." Sooner and plainer than the stuck alert.
 */
function slippingLines(results, skills, inWeek) {
  return groupBy(results, function (r) { return r.skillId; }).map(function (g) {
    var last = g.items.slice(-RECENT_SCORES);
    var share = last.map(function (r) { return r.right / r.total; });
    if (last.length < RECENT_SCORES || !inWeek(last[last.length - 1].date)) return "";
    if (!(share[1] < share[0] && share[2] < share[1])) return "";
    return skillName(skills, g.key) + " is getting harder: " + last.map(function (r) { return r.right + " of " + r.total; }).join(", ") + ".";
  }).filter(function (line) { return line !== ""; });
}

/** Chart specs for the email: {id, title, kind, labels, series: [{name, values}], note}. Charts with too little data are left out. */
function digestCharts(attempts, results, plans, skills, today) {
  var charts = [];
  var weeks = [];
  for (var k = 7; k >= 0; k--) weeks.push(addDays(weekStart(today), -7 * k));
  var labels = weeks.map(shortDate);
  var count = function (series) { return series.filter(function (s) { return s !== null; }).length; };

  var focus = plans.length ? plans[plans.length - 1] : null;
  var ids = focus ? [focus.focus].concat(focus.review).filter(function (id, i, a) { return a.indexOf(id) === i; }) : [];
  var ft = firstTryByWeek(attempts);
  var accSeries = ids
    .map(function (id) {
      return { name: skillName(skills, id), values: weeks.map(function (w) { var r = ft.filter(function (x) { return x.week === w && x.skillId === id; })[0]; return r ? r.firstTryPct : null; }) };
    })
    .filter(function (s) { return count(s.values) >= 2; });
  if (accSeries.length) charts.push({ id: "accuracy", title: "Right on the first try (%)", kind: "line", labels: labels, series: accSeries });

  var hp = hintsPerItemByWeek(attempts);
  var hintVals = weeks.map(function (w) { var r = hp.filter(function (x) { return x.week === w; })[0]; return r ? r.hintsPerItem : null; });
  if (count(hintVals) >= 2) charts.push({ id: "independence", title: "Hints needed per item (lower is more independent)", kind: "line", labels: labels, series: [{ name: "Hints per item", values: hintVals }] });

  var ts = trackerScoresByWeek(results);
  var tracker = [
    { name: "Reading speed (words per minute)", values: weeks.map(function (w) { var r = ts.filter(function (x) { return x.week === w && x.subject === "reading"; })[0]; return r ? r.value : null; }) },
    { name: "Math score (%)", values: weeks.map(function (w) { var r = ts.filter(function (x) { return x.week === w && x.subject === "math"; })[0]; return r ? r.value : null; }) },
  ].filter(function (s) { return count(s.values) >= 2; });
  if (tracker.length) charts.push({ id: "tracker", title: "Reading speed and math score", kind: "line", labels: weeks.map(shortDate), series: tracker });

  var ret = retention(attempts, plans);
  if (ret.length) charts.push({ id: "retention", title: "Still right a week later (%)", kind: "bar", labels: ret.map(function (r) { return skillName(skills, r.skillId); }), series: [{ name: "First try, 7+ days after moving on", values: ret.map(function (r) { return r.firstTryPct; }) }] });
  return charts;
}

/** Words that point at a hint type in a profile note ("Pictures help."). */
var HINT_WORDS = { sound_it_out: /sound/i, chunk: /chunk/i, picture: /picture/i, number_line: /number line/i, make_ten: /(make|making) ten/i, skip_count: /skip/i, count_on: /count(ing)? on/i };

/** Times as a word: once, twice, 3 times. */
function times(n) {
  return n === 1 ? "once" : n === 2 ? "twice" : n + " times";
}

function plural(n, word) {
  return n + " " + word + (n === 1 ? "" : "s");
}

/**
 * Plan rows (this week on, plus the newest) that Glowy ignores, in plain words, with sheet row numbers (row 1 is the header).
 * Also lists review skills that aren't in Skills.
 */
function planWarnings(planRows, skillRows, today) {
  var known = skillRows.map(function (s) { return String(s[0]).trim(); });
  var wk = weekStart(today);
  var usedAt = lastValidPlanIndex(planRows, skillRows);
  var out = [];
  planRows.forEach(function (r, i) {
    var day = dateStr(r[0]);
    if (i !== planRows.length - 1 && !(isDateStr(day) && day >= wk)) return;
    if (!r.some(function (c) { return String(c).trim() !== ""; })) return;
    var label = "Plan row " + (i + 2);
    var problem = planRowProblem(r, skillRows);
    if (problem) {
      var fallback = i < usedAt ? "" : usedAt >= 0 ? " Glowy is using row " + (usedAt + 2) + " instead." : " Until you fix it, Glowy runs with no plan.";
      out.push(label + " ignored: it " + problem + "." + fallback);
    }
    splitIds(r[6]).forEach(function (id) {
      if (known.indexOf(id) < 0) out.push(label + " lists a review skill that isn't in Skills: " + id + ".");
    });
  });
  return out;
}

// ---- placement: the "sound check" Glowy runs on her first visit ----

/** Both skill ladders in teaching order. The agent's question bank (agent/src/glowy_agent/placement.py) uses the same ids; a test compares them. */
var LADDER = {
  reading: [
    ["R-sounds", "Letter sounds"],
    ["R-cvc", "CVC words"],
    ["R-blends", "Blends and digraphs"],
    ["R-silent-e", "Silent e words"],
    ["R-vowel-teams", "Vowel teams"],
    ["R-r-vowels", "R-controlled vowels"],
    ["R-long-words", "Longer words"],
    ["R-fluency", "Fluent reading"],
  ],
  math: [
    ["M-count-20", "Numbers to 20"],
    ["M-add-10", "Add and subtract within 10"],
    ["M-add-20", "Add within 20"],
    ["M-place-value", "Tens and ones"],
    ["M-add-100", "Two-digit add and subtract"],
    ["M-groups", "Equal groups"],
    ["M-times", "Multiplication facts"],
    ["M-big-numbers", "Bigger numbers"],
  ],
};

function ladderIds(subject) {
  return LADDER[subject].map(function (s) { return s[0]; });
}

/** One finished part of the sound check. startSkillId is set on the part that settles where the subject starts. */
function validateLogPlacement(body) {
  var err = function (m) { return { ok: false, error: m }; };
  if (typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return err("bad sessionId");
  var subject = subjectOf(body.skillId);
  if (subject === null || ladderIds(subject).indexOf(body.skillId) < 0) return err("bad skillId");
  if (!isInt(body.asked) || body.asked < 1 || body.asked > 20) return err("bad asked");
  if (!isNonNegInt(body.right) || body.right > body.asked) return err("bad right");
  if (typeof body.missed !== "string" || body.missed.length > 400) return err("bad missed");
  var start = body.startSkillId === undefined ? null : body.startSkillId;
  if (start !== null && ladderIds(subject).indexOf(start) < 0) return err("bad startSkillId");
  return { ok: true, value: { sessionId: body.sessionId, subject: subject, skillId: body.skillId, right: body.right, asked: body.asked, missed: body.missed, startSkillId: start } };
}

/** Placement row: date, subject, skill, right, asked, missed, start_skill, sessionId. */
function buildPlacementRow(v, now) {
  return [pacificDate(now), v.subject, v.skillId, v.right, v.asked, cellText(v.missed), v.startSkillId || "", v.sessionId];
}

/** What the Placement tab says so far: for each subject, the skills already checked and where she starts (null until settled). */
function placementState(rows) {
  var state = { reading: { checked: [], startSkillId: null }, math: { checked: [], startSkillId: null } };
  rows.forEach(function (r) {
    var skillId = String(r[2]).trim();
    var subject = subjectOf(skillId);
    if (subject === null || ladderIds(subject).indexOf(skillId) < 0) return;
    if (state[subject].checked.indexOf(skillId) < 0) state[subject].checked.push(skillId);
    var start = String(r[6] === undefined ? "" : r[6]).trim();
    if (ladderIds(subject).indexOf(start) >= 0) state[subject].startSkillId = start;
  });
  return state;
}

/** Skills rows for every ladder skill the tab doesn't have yet. Orders fit the starter rows (R-cvc is 1, M-add-20 is 2). */
function missingSkillRows(skillRows) {
  var have = skillRows.map(function (s) { return String(s[0]).trim(); });
  var out = [];
  ["reading", "math"].forEach(function (subject) {
    LADDER[subject].forEach(function (s, order) {
      if (have.indexOf(s[0]) < 0) out.push([s[0], s[1], order]);
    });
  });
  return out;
}

/** The first Plan row for a subject, from where the sound check says she starts. Warm-ups use the two skills just below it. */
function placementPlan(startSkillId, today) {
  var ids = ladderIds(subjectOf(startSkillId));
  var at = ids.indexOf(startSkillId);
  return {
    weekOf: today,
    focusSkillId: startSkillId,
    decision: "repeat",
    activities: "first lesson on this skill after the sound check, so begin with its first small step",
    winsToMention: "Finished the sound check.",
    source: "auto",
    reviewSkillIds: ids.slice(Math.max(0, at - 2), at).reverse(),
  };
}

/** Tells the guardian where a subject starts. Never includes the learner's name. */
function buildPlacementEmail(subject, startSkillId, placementRows, skillRows) {
  var name = skillName(skillRows, startSkillId);
  var lines = placementRows
    .filter(function (r) { return String(r[1]) === subject; })
    .map(function (r) {
      var missed = String(r[5]).replace(/^'/, "");
      return "- " + skillName(skillRows, String(r[2]).trim()) + ": " + r[3] + " of " + r[4] + (missed ? " (missed " + missed + ")" : "");
    });
  return {
    subject: "Glowy sound check: " + subject + " starts at " + name,
    body: ["She finished the " + subject + " half of Glowy's sound check. Her " + subject + " lessons will start at: " + name + ".", ""]
      .concat(lines, ["", "You don't need to do anything. To start somewhere else, add a row to the Plan tab. To run this half again, delete its rows in the Placement tab."])
      .join("\n"),
  };
}

/** The "Start here" tab: a title, three steps and what they mean, as rows of one column. */
function startHereRows() {
  return [
    ["Start here"],
    ["1. On her first visit, Glowy runs a short sound check and writes her first plan. After that he updates it himself. You only add a row when you want something else."],
    ["To change what she works on, add a row at the bottom of the Plan tab. Pick the focus skill: the Skills tab says what each code means (M- is math, R- is reading). Then pick the decision: advance means a new skill, repeat means more of the same, step back means go gentler."],
    ["Glowy also reads the activities column, so you can ask in your own words, like \"only subtraction this week\". Your row counts from her next lesson. Leave the date empty and it stays until you change it. With a date, Glowy takes over again the week after. To check it, open Glowy's website: the ticket says \"Tonight:\" and the skill you picked."],
    ["2. When Glowy emails you a flag, open the Flags tab, read it, and tick the handled box. Unhandled urgent flags show in red."],
    ["3. On Monday at 7 AM Pacific you get the weekly email about the week that just ended. Its \"Needs you this week\" box at the top says what to do."],
    ["Everything else (Results, Usage, Attempts, Sessions, Metrics) is filled in by Glowy. You can leave it alone."],
  ];
}

/** A note without its trailing full stop, so notes join cleanly ("a; b", not "a.; b"). */
function stripStop(text) {
  return String(text).trim().replace(/[.\s]+$/, "");
}

/**
 * The day whose week the weekly email covers. The email goes out Monday 7 AM about the week that just ended (S8), so a Monday
 * means the Sunday before. Any other day (a test run by hand) means that same day's week so far.
 */
function digestDay(today) {
  return weekStart(today) === today ? addDays(today, -1) : today;
}

/**
 * The weekly email (Monday 7 AM Pacific, about the week just ended). raw: attempts, sessions, results, plans, skills, usage, flags, profile (raw tab rows).
 * opts: {monthlyCapCents, sheetUrl, flagsUrl, planUrl}. Returns {subject, text, html, charts}. Never contains the learner's name.
 */
function buildDigest(raw, today, opts) {
  opts = opts || {};
  // `today` is a day in the week to report on (see digestDay). Month-so-far cost uses opts.today, the real day, when given.
  var realToday = opts.today || today;
  var attempts = parseAttempts(raw.attempts);
  var sessions = parseSessions(raw.sessions);
  var results = parseResults(raw.results);
  var plans = parsePlans(raw.plans);
  var wk = weekStart(today);
  var wkEnd = addDays(wk, 6);
  var inWeek = function (d) { return d >= wk && d <= wkEnd; };
  var capCents = opts.monthlyCapCents ? opts.monthlyCapCents : 4000;
  var whole = function (n) { return Math.round(n); };

  var wkSessions = sessions.filter(function (s) { return inWeek(s.date); });
  var wkAttempts = attempts.filter(function (a) { return inWeek(a.date); });
  var eng = engagementByWeek(wkSessions)[0] || null;
  var firstTry = wkAttempts.length ? whole(pct(wkAttempts.filter(function (a) { return a.firstTry; }).length, wkAttempts.length)) : null;
  var moods = { easy: 0, ok: 0, frustrated: 0 };
  results.filter(function (r) { return inWeek(r.date); }).forEach(function (r) { if (r.mood in moods) moods[r.mood]++; });

  // What's next, and why.
  var cur = plans[plans.length - 1] || null;
  var newestRow = raw.plans[lastValidPlanIndex(raw.plans, raw.skills)];
  // A row typed without a date is the plan too: read it as this week's.
  if (newestRow && !isDateStr(dateStr(newestRow[0]))) cur = parsePlans([[wk].concat(newestRow.slice(1))])[0];
  var next = null;
  if (cur) {
    // After placement the other subject takes turns with this one, so the email names both.
    var otherAt = otherSubjectIndex(raw.plans, raw.skills, lastValidPlanIndex(raw.plans, raw.skills));
    var otherFocus = otherAt < 0 ? "" : " In turn with " + skillName(raw.skills, String(raw.plans[otherAt][1]).trim()) + ".";
    next = { name: skillName(raw.skills, cur.focus), decision: cur.decision, activities: cur.activities, why: planReason(cur, sessions) + otherFocus, review: cur.review.map(function (id) { return skillName(raw.skills, id); }) };
  }
  var slipping = slippingLines(results, raw.skills, inWeek);
  var verbs = { advance: "moved on to", repeat: "kept", "step back": "stepped back on" };
  var changes = plans.filter(function (p) { return inWeek(p.weekOf); }).slice(-3).map(function (p) { return (p.source === "auto" ? "Glowy " : "You ") + verbs[p.decision] + " " + skillName(raw.skills, p.focus) + "."; });

  // What worked and what didn't (last 4 weeks, hint types tried at least 3 times), checked against Glowy's notes.
  var recent = attempts.filter(function (a) { return a.date >= addDays(today, -28); });
  var hints = hintEffectiveness(recent).filter(function (h) { return h.tries >= 3; });
  var label = function (h) { return (HINT_LABELS[h.hintType] || h.hintType) + " (" + h.rightAfter + " of " + h.tries + " right after)"; };
  var worked = hints.filter(function (h) { return h.pct >= 70; }).sort(function (a, b) { return b.pct - a.pct; }).slice(0, 2);
  var notWorked = hints.filter(function (h) { return h.pct < 50; }).sort(function (a, b) { return a.pct - b.pct; }).slice(0, 2);
  var profile = parseProfileRows(raw.profile || []).notes.sort(strongestFirst);
  var noteWorks = profile.filter(function (n) { return n.section === "helps"; }).slice(0, 2).map(function (n) { return stripStop(n.text); });
  var noteAvoid = profile.filter(function (n) { return n.section === "avoid"; }).slice(0, 2).map(function (n) { return stripStop(n.text); });
  var mixed = [];
  var says = function (notes, h) { var re = HINT_WORDS[h.hintType]; return !!re && notes.some(function (t) { return re.test(t); }); };
  notWorked = notWorked.filter(function (h) {
    if (!says(noteWorks, h)) return true;
    mixed.push("Mixed on " + (HINT_LABELS[h.hintType] || h.hintType) + ": Glowy's notes say it helps, but only " + h.rightAfter + " of " + h.tries + " were right after.");
    return false;
  });
  worked = worked.filter(function (h) {
    if (!says(noteAvoid, h)) return true;
    mixed.push("Mixed on " + (HINT_LABELS[h.hintType] || h.hintType) + ": Glowy's notes say it does not work, but " + h.rightAfter + " of " + h.tries + " were right after.");
    return false;
  });
  var workedList = worked.map(label).concat(noteWorks).slice(0, 4);
  var notWorkedList = notWorked.map(label).concat(noteAvoid).slice(0, 4);

  // Minutes and cost.
  var usage = raw.usage || [];
  var weekMinutes = 0;
  usage.forEach(function (r) { if (inWeek(dateStr(r[0])) && isFinite(Number(r[2]))) weekMinutes += Number(r[2]); });
  var month = sumUsage(usage, new Date(realToday + "T20:00:00Z"));

  // Flags.
  // Checkbox rows with no flag in them (just a FALSE in column E) are not flags.
  var flagRows = (raw.flags || []).filter(function (r) { return String(r[0]).trim() !== "" && SEVERITIES.indexOf(r[1]) >= 0; });
  var weekFlags = flagRows.filter(function (r) { return inWeek(flagDay(r[0])); });
  var open = flagRows.filter(function (r) { return !isHandled(r[4]); });
  var openUrgent = open.filter(function (r) { return r[1] === "urgent"; }).length;
  var urgentWeek = weekFlags.filter(function (r) { return r[1] === "urgent"; }).length;

  var stuck = stuckAlert(attempts, cur ? cur.focus : null, today);
  var stuckName = stuck ? skillName(raw.skills, stuck.skillId) : "";
  var stuckText = stuck ? stuckName + " has not improved for 3 weeks (" + whole(stuck.firstPct) + "% to " + whole(stuck.lastPct) + "% right on the first try). The tracker says to ask the school for an evaluation." : "";
  var warnings = planWarnings(raw.plans || [], raw.skills, today);

  // The box at the top: what only Alvaro can do.
  var needs = [];
  if (open.length) needs.push({ text: plural(open.length, "flag") + " not marked handled yet" + (openUrgent ? " (" + openUrgent + " urgent)" : "") + ". Open the Flags tab, read " + (open.length === 1 ? "it" : "them") + " and tick handled.", url: opts.flagsUrl, link: "Open the Flags tab" });
  if (stuck) needs.push({ text: stuckText, url: opts.planUrl, link: "Open the Plan tab" });
  warnings.forEach(function (w) { needs.push({ text: w, url: opts.planUrl, link: "Fix it in the Plan tab" }); });
  var subjectParts = [];
  if (open.length) subjectParts.push(plural(open.length, "flag") + " to check");
  if (stuck) subjectParts.push(stuckName + " stuck");
  if (warnings.length) subjectParts.push("Plan needs a fix");
  var subject = "Glowy weekly: " + (subjectParts.length ? subjectParts.join(", ") : "nothing needs you");

  var frustratedTotal = wkSessions.reduce(function (n, s) { return n + s.frustrated; }, 0);
  var moodParts = ["easy", "ok", "frustrated"].filter(function (m) { return moods[m]; }).map(function (m) { return moods[m] + " " + m; });
  var lines = {
    week: "Week of " + shortDate(wk) + ": " + plural(wkSessions.length, "lesson") + (wkSessions.length ? ", " + whole(wkSessions.reduce(function (n, s) { return n + s.minutes; }, 0)) + " minutes" : "") + (firstTry !== null ? ", " + firstTry + "% right on the first try" : "") + ".",
    next: next ? "Next week: " + next.name + " (" + next.decision + (next.activities ? ", " + next.activities : "") + "). " + next.why : "Next week: no plan row yet.",
    mixed: mixed.join(" "),
    worked: "Working: " + (workedList.join("; ") || "not enough data yet").replace(/\.$/, "") + ".",
    notWorked: "Not working: " + (notWorkedList.join("; ") || "nothing clear yet").replace(/\.$/, "") + ".",
    engagement: eng
      ? "Lessons ran about " + whole(eng.minutesPerSession) + " minutes. " + (eng.learnerTalkPct !== null ? "She did " + eng.learnerTalkPct + "% of the talking. " : "") + (frustratedTotal ? "She got frustrated " + times(frustratedTotal) + ". " : "She did not get frustrated. ") + (eng.breakthroughs ? plural(eng.breakthroughs, "breakthrough") + ". " : "") + (moodParts.length ? "How she felt after lessons: " + moodParts.join(", ") + "." : "")
      : "No lessons this week.",
    cost: "Used " + whole(weekMinutes) + " minutes this week. Month so far " + dollars(month.monthCostCents) + " of " + dollars(capCents) + " (" + Math.round((100 * month.monthCostCents) / capCents) + "%).",
    flags: weekFlags.length ? plural(weekFlags.length, "flag") + " this week" + (urgentWeek ? " (" + urgentWeek + " urgent)" : "") + ", " + open.length + " not yet marked handled." : open.length ? "No new flags this week, " + open.length + " older not marked handled." : "No flags.",
  };
  var text = [
    needs.length ? "NEEDS YOU THIS WEEK" : "Nothing needs you this week.",
    needs.map(function (n) { return "- " + n.text + (n.url ? " " + n.url : ""); }).join("\n"),
    "",
    lines.week,
    slipping.join("\n"),
    lines.next,
    changes.length ? "Plan changes this week: " + changes.join(" ") : "",
    lines.mixed,
    lines.worked,
    lines.notWorked,
    lines.engagement.trim(),
    lines.cost,
    "Flags: " + lines.flags,
    opts.sheetUrl ? "Sheet: " + opts.sheetUrl : "",
  ].filter(function (l, i) { return l !== "" || i === 2; }).join("\n");

  var charts = digestCharts(attempts, results, plans, raw.skills, today);
  var a = function (url, label) { return url ? '<a href="' + esc(url) + '" style="color:#1a56b0">' + esc(label) + "</a>" : ""; };
  var h = function (title, body) { return '<h3 style="margin:18px 0 4px;font-size:16px;color:#222">' + esc(title) + "</h3>" + body; };
  var p = function (s) { return '<p style="margin:4px 0;font-size:15px;line-height:1.4">' + esc(s) + "</p>"; };
  var list = function (items) { return items.length ? '<ul style="margin:4px 0;padding-left:20px;font-size:15px;line-height:1.4">' + items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>" : ""; };
  var box = needs.length
    ? '<div style="margin:10px 0;padding:12px;background:#fff3cd;border-left:4px solid #b26a00"><p style="margin:0 0 6px;font-size:16px;font-weight:bold;color:#222">Needs you this week</p>' +
      '<ul style="margin:4px 0;padding-left:20px;font-size:15px;line-height:1.4">' + needs.map(function (n) { return "<li>" + esc(n.text) + (n.url ? " " + a(n.url, n.link) : "") + "</li>"; }).join("") + "</ul></div>"
    : '<p style="margin:10px 0;padding:10px;background:#e6f4ea;border-left:4px solid #2a7d46;font-size:15px">Nothing needs you this week.</p>';
  var html =
    '<div style="max-width:480px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#222">' +
    '<h2 style="margin:0 0 6px;font-size:20px">Glowy weekly update</h2>' +
    box +
    p(lines.week) +
    slipping.map(p).join("") +
    h("What Glowy works on next", p(lines.next) + (next && next.review.length ? p("Warm-up review: " + next.review.join(", ") + ".") : "") + (changes.length ? p("Plan changes this week: " + changes.join(" ")) : "")) +
    charts.map(function (c) { return '<p style="margin:14px 0 2px;font-size:14px;color:#444"><b>' + esc(c.title) + '</b></p><img src="cid:chart_' + c.id + '" alt="' + esc(c.title) + '" style="width:100%;max-width:480px;height:auto">'; }).join("") +
    (mixed.length ? h("Mixed signals", list(mixed)) : "") +
    h("Teaching moves that worked", list(workedList) || p("Not enough data yet.")) +
    h("What did not work", list(notWorkedList) || p("Nothing clear yet.")) +
    h("Engagement and mood", p(lines.engagement.trim())) +
    h("Minutes and cost", p(lines.cost)) +
    h("Flags", p(lines.flags)) +
    '<p style="margin:18px 0 0;font-size:14px;line-height:1.4;color:#555">Numbers are in the Metrics tab of the Sheet. Notes Glowy has learned are in the Profile tab: edit or lock any of them.' +
    (opts.sheetUrl || opts.planUrl ? " Open " + [a(opts.planUrl, "the Plan tab"), a(opts.sheetUrl, "the Sheet")].filter(function (x) { return x; }).join(" or ") + "." : "") + "</p></div>";

  return { subject: subject, text: text, html: html, charts: charts };
}

if (typeof module !== "undefined") {
  module.exports = {
    noteIsSafe, learnerNames, digestDay, stripStop, planRowProblem, estimateCostCents, usageRowFromSession, isLockedNote, MIN_FOCUS_ATTEMPTS,
    hasValidSecret, cellText, pacificText, flagDay, isHandled, planWarnings, startHereRows, validateRequest, pacificDate, subjectOf, buildResultRow, buildFlagRow, buildUsageRow, sumUsage, buildPlan, planHistory, buildFlagEmail,
    weekStart, addDays, buildAttemptRows, sessionStats, buildSessionRow, parseAttempts, parseSessions, parseResults, parsePlans,
    firstTryByWeek, hintsPerItemByWeek, answerTimeByWeek, trackerScoresByWeek, retention, hintEffectiveness, engagementByWeek, stuckAlert, buildMetricsSheet,
    parseProfileRows, toProfileRows, renderProfile, publicNote, applyProfileOps, nextPlan, buildPlanRow, LADDER, placementState, missingSkillRows, placementPlan, buildDigest, digestCharts,
  };
}
