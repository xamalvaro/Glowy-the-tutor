// Wires lib.js to the web app (SpreadsheetApp, MailApp). Logic lives in lib.js.
// In Apps Script all files share one global scope, so lib.js functions are called directly.

var TABS = { results: "Results", plan: "Plan", flags: "Flags", skills: "Skills", usage: "Usage", attempts: "Attempts", sessions: "Sessions", profile: "Profile", metrics: "Metrics", placement: "Placement" };
var WIDTH = { attempts: 10, sessions: 14, profile: 7, plan: 7, skills: 3 };

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: "bad json" });
  }
  if (!hasValidSecret(body, props.getProperty("SHEET_SECRET"))) return reply({ ok: false, error: "forbidden" });
  var checked = validateRequest(body);
  if (!checked.ok) return reply({ ok: false, error: checked.error });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply({ ok: false, error: "busy" });
  try {
    return reply(handle(body.action, checked.value, props, new Date()));
  } catch (err) {
    console.error("action failed: " + body.action);
    return reply({ ok: false, error: "server error" });
  } finally {
    lock.releaseLock();
  }
}

function handle(action, v, props, now) {
  switch (action) {
    case "getPlan": {
      var lessons = rowsIfTab(TABS.sessions);
      var plan = buildPlan(dataRows(TABS.plan), dataRows(TABS.skills), lessons, v.subject);
      if (plan) Object.assign(plan, planHistory(plan.focusSkillId, lessons, rowsIfTab(TABS.results), pacificDate(now)));
      return plan ? { ok: true, plan: plan } : { ok: false, error: "no plan" };
    }
    case "logResult": {
      // A retry of the same result must not add a second row. Column 9 holds the resultId.
      if (v.resultId) {
        var seen = dataRows(TABS.results);
        for (var k = 0; k < seen.length; k++) {
          if (String(seen[k][8]) === v.resultId) return { ok: true, row: k + 2, duplicate: true };
        }
      }
      return { ok: true, row: append(TABS.results, buildResultRow(v, now)) };
    }
    case "raiseFlag": {
      var row = appendInFirstEmptyRow(TABS.flags, buildFlagRow(v, now));
      var email = buildFlagEmail(v, now);
      var to = props.getProperty("GUARDIAN_EMAIL");
      // The row is saved first. A mail failure must not lose the flag or hide it from the caller.
      var mailed = false;
      try {
        if (to) {
          MailApp.sendEmail(to, email.subject, email.body);
          mailed = true;
        }
      } catch (err) {
        console.error("flag email failed");
      }
      return { ok: true, row: row, mailed: mailed };
    }
    case "logUsage": {
      // One Usage row per sessionId (column 2): a retry must not double-count minutes or cost.
      var used = dataRows(TABS.usage);
      for (var u = 0; u < used.length; u++) {
        if (String(used[u][1]) === v.sessionId) return { ok: true, row: u + 2, duplicate: true };
      }
      return { ok: true, row: append(TABS.usage, buildUsageRow(v, now)) };
    }
    case "getUsage": {
      var sums = sumUsage(dataRows(TABS.usage), now);
      return { ok: true, todayMinutes: sums.todayMinutes, monthCostCents: sums.monthCostCents };
    }
    case "logSession":
      return logSession(v, props, now);
    case "getProfile":
      return getProfile();
    case "getPlacement": {
      // guardianEmail lets the website tell his visits from hers. It never reaches the browser.
      var state = placementState(rowsIfTab(TABS.placement));
      return { ok: true, reading: state.reading, math: state.math, guardianEmail: props.getProperty("GUARDIAN_EMAIL") || "" };
    }
    case "logPlacement":
      return logPlacement(v, props, now);
    case "updateProfile":
      return updateProfile(v, now, props);
  }
  return { ok: false, error: "unknown action" };
}

function requireTabs(names) {
  names.forEach(function (n) {
    if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n)) throw new Error("missing tab " + n);
  });
}

/** Writes the session's Usage row unless one with that sessionId exists. */
function ensureUsageRow(v, now) {
  var used = dataRows(TABS.usage);
  for (var u = 0; u < used.length; u++) {
    if (String(used[u][1]) === v.sessionId) return;
  }
  append(TABS.usage, usageRowFromSession(v, now));
}

/** Saves the session and its attempts, refreshes Metrics, and (if AUTO_PLAN is on) writes the next Plan row. Runs under the doPost lock. */
function logSession(v, props, now) {
  requireTabs([TABS.sessions, TABS.attempts, TABS.metrics, TABS.plan, TABS.skills, TABS.results, TABS.usage]);
  // The minutes must count even when logUsage never got through (S12). One Usage row per sessionId, so this is safe on a retry too.
  ensureUsageRow(v, now);
  // A retry of the same session must not double-count it.
  var existing = dataRows(TABS.sessions);
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i][1]) === v.sessionId) return { ok: true, row: i + 2, duplicate: true, attemptsSaved: 0, attemptsSkipped: 0, plan: null };
  }
  var row = append(TABS.sessions, buildSessionRow(v, now));
  appendRows(TABS.attempts, buildAttemptRows(v.sessionId, v.attempts, now), WIDTH.attempts);
  var plan = null;
  // The session is saved. A failure below must not make the agent think it was lost.
  try {
    var today = pacificDate(now);
    writeMetrics(buildMetricsSheet(readAll(), today));
    if (String(props.getProperty("AUTO_PLAN")).toLowerCase() === "on") {
      var all = readAll();
      var next = nextPlan(all.results, all.sessions, all.plans, all.skills, today, all.attempts, subjectOf(v.skillId));
      if (next) {
        appendRows(TABS.plan, [buildPlanRow(next)], WIDTH.plan);
        plan = buildPlan(dataRows(TABS.plan), all.skills);
      }
    }
  } catch (err) {
    console.error("metrics or auto plan failed after logSession");
  }
  return { ok: true, row: row, attemptsSaved: v.attempts.length, attemptsSkipped: v.attemptsSkipped, plan: plan };
}

/** Rows of a tab, or none when the tab isn't there (a Sheet made before the sound check has no Placement tab yet). */
function rowsIfTab(name) {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name) ? dataRows(name) : [];
}

function ensurePlacementTab(book) {
  if (book.getSheetByName(TABS.placement)) return;
  var sheet = book.insertSheet(TABS.placement);
  sheet.getRange(1, 1, 1, HEADERS.placement.length).setValues([HEADERS.placement]);
  sheet.setFrozenRows(1);
}

/** Saves one finished part of the sound check. The part that settles a subject also fills in the Skills tab, writes the Plan row and emails the guardian. */
function logPlacement(v, props, now) {
  requireTabs([TABS.plan, TABS.skills]);
  ensurePlacementTab(SpreadsheetApp.getActiveSpreadsheet());
  // A retry, or a part that was already settled, must not add a second row or a second plan.
  var before = placementState(dataRows(TABS.placement))[v.subject];
  if (before.startSkillId !== null || before.checked.indexOf(v.skillId) >= 0) return { ok: true, duplicate: true };
  if (v.startSkillId) {
    // The plan goes first: if it fails, the part is not saved and the agent's retry does it all again.
    appendRows(TABS.skills, missingSkillRows(dataRows(TABS.skills)), WIDTH.skills);
    appendRows(TABS.plan, [buildPlanRow(placementPlan(v.startSkillId, pacificDate(now)))], WIDTH.plan);
  }
  var row = append(TABS.placement, buildPlacementRow(v, now));
  if (v.startSkillId) {
    try {
      var to = props.getProperty("GUARDIAN_EMAIL");
      var email = buildPlacementEmail(v.subject, v.startSkillId, dataRows(TABS.placement), dataRows(TABS.skills));
      if (to) MailApp.sendEmail(to, email.subject, email.body);
    } catch (err) {
      console.error("sound check email failed");
    }
  }
  return { ok: true, row: row };
}

function readProfile() {
  requireTabs([TABS.profile]);
  var parsed = parseProfileRows(dataRows(TABS.profile));
  if (parsed.changed) replaceRows(TABS.profile, toProfileRows(parsed.notes, parsed.rest), WIDTH.profile);
  return parsed;
}

function getProfile() {
  var parsed = readProfile();
  return { ok: true, notes: parsed.notes.map(publicNote), rendered: renderProfile(parsed.notes) };
}

function updateProfile(v, now, props) {
  var parsed = readProfile();
  var result = applyProfileOps(parsed.notes, v.ops, now, { learnerNames: learnerNames(props && props.getProperty("LEARNER_NAME")) });
  replaceRows(TABS.profile, toProfileRows(result.notes, parsed.rest), WIDTH.profile);
  console.log("profile update: " + result.applied + " applied, " + result.skipped.length + " skipped");
  return { ok: true, applied: result.applied, skipped: result.skipped };
}

function readAll() {
  return {
    attempts: dataRows(TABS.attempts),
    sessions: dataRows(TABS.sessions),
    results: dataRows(TABS.results),
    plans: dataRows(TABS.plan),
    skills: dataRows(TABS.skills),
  };
}

/** Adds rows below the last one in one call (appendRow per row is too slow for 200 attempts). */
function appendRows(name, rows, width) {
  if (!rows.length) return;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("missing tab " + name);
  var first = sheet.getLastRow() + 1;
  ensureRows(sheet, first + rows.length - 1);
  sheet.getRange(first, 1, rows.length, width).setValues(rows);
}

/** Replaces everything below the header row. */
function replaceRows(name, rows, width) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("missing tab " + name);
  var last = sheet.getLastRow();
  if (last >= 2) sheet.getRange(2, 1, last - 1, width).clearContent();
  if (!rows.length) return;
  ensureRows(sheet, rows.length + 1);
  sheet.getRange(2, 1, rows.length, width).setValues(rows);
}

function ensureRows(sheet, needed) {
  var have = sheet.getMaxRows();
  if (have < needed) sheet.insertRowsAfter(have, needed - have);
}

function writeMetrics(grid) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABS.metrics);
  if (!sheet) throw new Error("missing tab " + TABS.metrics);
  sheet.clear();
  ensureRows(sheet, grid.length);
  sheet.getRange(1, 1, grid.length, grid[0].length).setValues(grid);
}

// ---- weekly email ----

/** Time trigger target (Monday 7 AM Pacific). Reports on the week that just ended. Emails GUARDIAN_EMAIL; charts are drawn with the Charts service and sent inline. */
function sendWeeklyDigest() {
  var props = PropertiesService.getScriptProperties();
  var to = props.getProperty("GUARDIAN_EMAIL");
  if (!to) {
    console.error("weekly digest: GUARDIAN_EMAIL is not set");
    return;
  }
  var raw = readAll();
  raw.usage = dataRows(TABS.usage);
  raw.flags = dataRows(TABS.flags);
  raw.profile = dataRows(TABS.profile);
  var capUsd = Number(props.getProperty("MONTHLY_CAP_USD"));
  var realToday = pacificDate(new Date());
  var opts = { monthlyCapCents: capUsd > 0 ? Math.round(capUsd * 100) : 4000, today: realToday };
  // Links are a nicety: a failure here must not stop the email.
  try {
    var book = SpreadsheetApp.getActiveSpreadsheet();
    var base = book.getUrl();
    var tabUrl = function (name) {
      var sheet = book.getSheetByName(name);
      return sheet ? base + "#gid=" + sheet.getSheetId() : base;
    };
    opts.sheetUrl = base;
    opts.flagsUrl = tabUrl(TABS.flags);
    opts.planUrl = tabUrl(TABS.plan);
  } catch (err) {
    console.error("weekly digest: no sheet links");
  }
  var digest = buildDigest(raw, digestDay(realToday), opts);
  var images = {};
  digest.charts.forEach(function (c) {
    try {
      images["chart_" + c.id] = drawChart(c);
    } catch (err) {
      console.error("chart failed: " + c.id);
    }
  });
  MailApp.sendEmail({ to: to, subject: digest.subject, body: digest.text, htmlBody: digest.html, inlineImages: images });
}

function drawChart(c) {
  var table = Charts.newDataTable().addColumn(Charts.ColumnType.STRING, "x");
  c.series.forEach(function (s) { table.addColumn(Charts.ColumnType.NUMBER, s.name); });
  c.labels.forEach(function (label, i) {
    table.addRow([label].concat(c.series.map(function (s) { return s.values[i]; })));
  });
  var builder = c.kind === "bar" ? Charts.newColumnChart() : Charts.newLineChart();
  var chart = builder
    .setDataTable(table.build())
    .setColors(["#1f6fb2", "#d95f02", "#2a9d57", "#7b3fa0"])
    .setDimensions(640, 320)
    .setLegendPosition(Charts.Position.BOTTOM)
    .build();
  return chart.getAs("image/png").setName(c.id + ".png");
}

/** Run once by hand from the editor: makes the Monday 7 AM Pacific trigger (replacing any old one, including the old Sunday one). */
function installWeeklyDigest() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sendWeeklyDigest") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("sendWeeklyDigest").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).inTimezone("America/Los_Angeles").create();
}

// Row 1 of each tab. Metrics is redrawn after every lesson, so it starts empty.
var HEADERS = {
  results: ["date", "skill", "score", "wcpm_or_math_score", "errors", "mood", "minutes", "strategy", "resultId"],
  plan: ["week_of", "focus_skill", "decision", "activities", "wins_to_mention", "source", "reviewSkillIds"],
  flags: ["time", "severity", "summary", "source", "handled"],
  skills: ["skill_id", "name", "order"],
  usage: ["date", "session_id", "minutes", "costCents"],
  attempts: ["date", "sessionId", "skillId", "item", "correct", "firstTry", "hints", "hintType", "strategy", "latencySec"],
  sessions: ["date", "sessionId", "skillId", "minutes", "endedReason", "attempts", "firstTryPct", "hintsPerItem", "medianLatencySec", "learnerTalkPct", "offTopic", "frustrated", "tired", "breakthroughs"],
  profile: ["id", "section", "text", "strength", "locked", "updatedAt", "source"],
  metrics: [],
  placement: ["date", "subject", "skill", "right", "asked", "missed", "start_skill", "sessionId"],
};
var STARTER_SKILLS = [["R-cvc", "CVC words", 1], ["M-add-20", "Add within 20", 2]];

/**
 * In a brand-new spreadsheet (none of Glowy's tabs yet), makes all ten tabs with their headers and two starter skills.
 * If some tabs exist it does nothing, so a renamed tab still fails clearly instead of being replaced by an empty one.
 */
function makeTabsIfNew(book) {
  var keys = Object.keys(TABS);
  if (keys.some(function (key) { return book.getSheetByName(TABS[key]); })) return;
  book.setSpreadsheetTimeZone("America/Los_Angeles");
  keys.forEach(function (key) {
    var sheet = book.insertSheet(TABS[key]);
    var header = HEADERS[key];
    if (header.length) sheet.getRange(1, 1, 1, header.length).setValues([header]);
  });
  book.getSheetByName(TABS.skills).getRange(2, 1, STARTER_SKILLS.length, 3).setValues(STARTER_SKILLS);
  var profile = book.getSheetByName(TABS.profile);
  profile.getRange(2, 5, Math.max(profile.getMaxRows() - 1, 1), 1).insertCheckboxes();
}

/**
 * Run once by hand from the editor (safe to run again). In a new spreadsheet it first makes all the tabs.
 * Then it makes the Sheet hard to break by typing:
 * dropdowns for the Plan's focus skill and decision, a checkbox for Flags handled, red unhandled urgent flags,
 * frozen header rows, plain-text columns (dates, scores, items), and a "Start here" tab.
 */
function setUpSheet() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  makeTabsIfNew(book);
  if (book.getSheetByName(TABS.plan)) ensurePlacementTab(book);
  var tab = function (name) {
    var sheet = book.getSheetByName(name);
    if (!sheet) throw new Error("missing tab " + name);
    return sheet;
  };
  var rows = function (sheet) { return Math.max(sheet.getMaxRows() - 1, 1); };
  var plan = tab(TABS.plan);
  var flags = tab(TABS.flags);
  var skills = tab(TABS.skills);

  // Plan: focus skill must be one of the Skills ids; decision must be one of the three words.
  plan.getRange(2, 2, rows(plan), 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(skills.getRange("A2:A"), true).setAllowInvalid(false).setHelpText("Pick a skill from the Skills tab.").build()
  );
  plan.getRange(2, 3, rows(plan), 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(DECISIONS, true).setAllowInvalid(false).setHelpText("advance, repeat or step back.").build()
  );

  // Flags: a checkbox for handled, red rows for unhandled urgent flags.
  flags.getRange(2, 5, rows(flags), 1).insertCheckboxes();
  var redRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($B2="urgent",$E2<>TRUE)')
    .setBackground("#f4c7c3")
    .setRanges([flags.getRange(2, 1, rows(flags), 5)])
    .build();
  flags.setConditionalFormatRules(flags.getConditionalFormatRules().concat([redRule]));

  // Plain text, so "2026-12-20" stays a date string and "7/8" never becomes July 8 (S1).
  // [tab, first column, number of columns]
  [
    [TABS.results, 1, 1],
    [TABS.results, 3, 2],
    [TABS.plan, 1, 1],
    [TABS.usage, 1, 1],
    [TABS.flags, 1, 1],
    [TABS.attempts, 1, 1],
    [TABS.attempts, 4, 1],
    [TABS.sessions, 1, 1],
    [TABS.placement, 1, 1],
    [TABS.placement, 6, 1],
  ].forEach(function (spec) {
    var sheet = tab(spec[0]);
    sheet.getRange(1, spec[1], sheet.getMaxRows(), spec[2]).setNumberFormat("@");
  });
  Object.keys(TABS).forEach(function (key) {
    var sheet = book.getSheetByName(TABS[key]);
    if (sheet) sheet.setFrozenRows(1);
  });

  // "Start here" goes first.
  var start = book.getSheetByName("Start here") || book.insertSheet("Start here", 0);
  var text = startHereRows();
  start.clear();
  start.getRange(1, 1, text.length, 1).setValues(text);
  start.setColumnWidth(1, 640);
  start.getRange(1, 1).setFontWeight("bold").setFontSize(16);
  start.getRange(2, 1, text.length - 1, 1).setWrap(true).setFontSize(12);
  console.log("setUpSheet done");
}

/**
 * Writes a row into the first row whose first cell is empty (below the header), and returns its number.
 * appendRow would land below any pre-filled checkbox rows (S5).
 */
function appendInFirstEmptyRow(name, values) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("missing tab " + name);
  var last = sheet.getLastRow();
  var firstCol = last >= 2 ? sheet.getRange(2, 1, last - 1, 1).getValues() : [];
  var target = last + 1;
  for (var i = 0; i < firstCol.length; i++) {
    if (String(firstCol[i][0]).trim() === "") {
      target = i + 2;
      break;
    }
  }
  ensureRows(sheet, target);
  sheet.getRange(target, 1, 1, values.length).setValues([values]);
  return target;
}

/** Rows below the header row of a tab. */
function dataRows(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("missing tab " + name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
}

/** Appends a row and returns its 1-based row number. */
function append(name, values) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("missing tab " + name);
  sheet.appendRow(values);
  return sheet.getLastRow();
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
