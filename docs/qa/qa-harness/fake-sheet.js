// Fake Apps Script web app for QA: real lib.js validation and sums, in-memory tabs.
const http = require("http");
const lib = require(process.argv[2]);
const SECRET = "qa-sheet-secret-1234567890";
const state = { usage: [], plan: JSON.parse(process.env.FAKE_PLAN || "null"), placement: null, calls: [] };
http.createServer((req, res) => {
  let data = "";
  req.on("data", (c) => (data += c));
  req.on("end", () => {
    if (req.url === "/state") { res.end(JSON.stringify(state)); return; }
    if (req.url.startsWith("/set")) { Object.assign(state, JSON.parse(data)); res.end("{}"); return; }
    let body; try { body = JSON.parse(data); } catch { res.end(JSON.stringify({ ok: false, error: "bad json" })); return; }
    state.calls.push(body.action);
    if (!lib.hasValidSecret(body, SECRET)) { res.end(JSON.stringify({ ok: false, error: "forbidden" })); return; }
    const v = lib.validateRequest(body);
    if (!v.ok) { res.end(JSON.stringify(v)); return; }
    const now = new Date();
    let out;
    if (body.action === "getUsage") out = { ok: true, ...lib.sumUsage(state.usage, now) };
    else if (body.action === "getPlan") out = state.plan ? { ok: true, plan: state.plan } : { ok: false, error: "no plan" };
    // No placement set: answer like a Sheet from before the sound check.
    else if (body.action === "getPlacement") out = state.placement ? { ok: true, ...state.placement } : { ok: false, error: "unknown action" };
    else out = { ok: true, row: 2 };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  });
}).listen(3200, "127.0.0.1");
