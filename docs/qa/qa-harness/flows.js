const W = "/tmp/qa/glowy-tutor/web/node_modules/";
const { chromium } = require(W + "playwright");
const { RoomServiceClient, DataPacket_Kind } = require(W + "livekit-server-sdk");
const fs = require("fs");
const OUT = "/tmp/qa/shots/";
fs.mkdirSync(OUT, { recursive: true });
const BASE = "http://localhost:3100";
const rooms = new RoomServiceClient("http://127.0.0.1:7880", "devkey", "secret");
const cookie = fs.readFileSync("/tmp/qa/cookie.txt", "utf8").trim();
const sheet = (obj) => fetch("http://127.0.0.1:3200/set", { method: "POST", body: JSON.stringify(obj) });
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function clearRooms() { for (const r of await rooms.listRooms()) await rooms.deleteRoom(r.name); }
async function send(msg) {
  const [room] = (await rooms.listRooms()).filter((r) => r.name.startsWith("lesson-"));
  await rooms.sendData(room.name, new TextEncoder().encode(JSON.stringify(msg)), DataPacket_Kind.RELIABLE, { topic: "glowy" });
}
async function ctx(browser, width, { mic = true, signedIn = true } = {}) {
  const c = await browser.newContext({ viewport: { width, height: width < 800 ? 915 : 900 }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800, permissions: mic ? ["microphone"] : [] });
  if (signedIn) await c.addCookies([{ name: "authjs.session-token", value: cookie, url: BASE }]);
  const p = await c.newPage();
  p.errors = [];
  p.on("console", (m) => { if (m.type() === "error") p.errors.push(m.text().slice(0, 200)); });
  p.on("pageerror", (e) => p.errors.push("pageerror " + e.message.slice(0, 200)));
  return { c, p };
}
const step = process.argv[2];
(async () => {
  const args = ["--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"];
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args });
  const fakeUi = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: [...args, "--use-fake-ui-for-media-stream"] });
  try {
    if (step === "screens") {
      const screens = ["start", "start-plan-math", "lesson-reading", "lesson-math", "lesson-groups", "lesson-sentence", "lesson-serious", "end", "end-gentle", "end-silence"];
      for (const w of [360, 412, 1440]) {
        const { c, p } = await ctx(browser, w, { signedIn: false });
        for (const s of screens) {
          await p.goto(`${BASE}/preview?screen=${s}`); await sleep(400);
          const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          const h = await p.evaluate(() => document.documentElement.scrollHeight);
          await p.screenshot({ path: `${OUT}${s}-${w}.png`, fullPage: true });
          log(w, s, "overflowX", over, "height", h);
        }
        await p.goto(`${BASE}/`); await sleep(500); await p.screenshot({ path: `${OUT}signin-${w}.png`, fullPage: true });
        log(w, "signin errors", p.errors);
        await c.close();
      }
    }
    if (step === "mic-denied") {
      await clearRooms(); await sheet({ plan: null, usage: [] });
      const { c, p } = await ctx(browser, 412, { mic: false });
      await p.goto(BASE); await sleep(1500);
      await p.screenshot({ path: `${OUT}flow-start-noplan-412.png` });
      await p.getByRole("button", { name: "Start the show" }).click();
      await sleep(4000);
      log("problem text:", await p.locator(".problem").innerText());
      await p.screenshot({ path: `${OUT}flow-mic-denied-412.png` });
      for (const r of await rooms.listRooms()) {
        const ps = await rooms.listParticipants(r.name);
        log("room", r.name, "participants", ps.map((x) => x.identity));
      }
      await p.getByRole("button", { name: "Start the show" }).click(); await sleep(2000);
      log("retry text:", await p.locator(".problem").innerText());
      await p.screenshot({ path: `${OUT}flow-mic-denied-retry-412.png` });
      log("errors", p.errors);
      await c.close();
      await sleep(3000);
      for (const r of await rooms.listRooms()) log("after tab closed: room", r.name, (await rooms.listParticipants(r.name)).length);
    }
    if (step === "lesson") {
      await clearRooms();
      await sheet({ plan: { weekOf: "2026-12-14", focusSkillId: "R-cvc", focusSkillName: "CVC words", subject: "reading", decision: "repeat", activities: "", winsToMention: "", reviewSkillIds: [], source: "guardian" }, usage: [] });
      const { c, p } = await ctx(fakeUi, 412);
      await p.goto(BASE); await sleep(1500);
      log("tonight:", await p.locator(".tonight").innerText());
      await p.screenshot({ path: `${OUT}flow-start-plan-412.png` });
      await p.getByRole("button", { name: "Start the show" }).click();
      await p.waitForSelector(".show.lesson", { timeout: 10000 });
      await sleep(1000);
      log("status with no agent:", await p.locator(".status").innerText(), "| chip:", await p.locator(".chip").first().innerText());
      await sleep(8000);
      await p.screenshot({ path: `${OUT}flow-lesson-noagent-412.png` });
      log("after 9s still:", await p.locator(".status").innerText());
      // A card bigger than the web allows, but one the agent's build_card accepts.
      await send({ type: "card", card: { kind: "groups", groups: 15, each: 2, question: "How many in all?" } });
      await sleep(500);
      log("groups 15 card shown?", await p.locator(".card").first().innerText());
      // Number line where the hop lands past `to`.
      await send({ type: "card", card: { kind: "numberLine", from: 0, to: 10, start: 8, hops: [5], question: "8 + 5 = ?" } });
      await sleep(500);
      await p.screenshot({ path: `${OUT}flow-numberline-overshoot-412.png` });
      const arc = await p.evaluate(() => { const svg = document.querySelector("svg.numline"); const path = svg && svg.querySelector("path"); return path ? path.getAttribute("d") : null; });
      log("overshoot arc path:", arc);
      await send({ type: "warning", minutesLeft: 2 });
      await sleep(500);
      log("chip at warning:", await p.locator(".chip").first().innerText());
      await sleep(65000);
      log("chip 65s later:", await p.locator(".chip").first().innerText());
      await send({ type: "outfit", outfit: "encore" }); await sleep(300);
      await p.screenshot({ path: `${OUT}flow-encore-412.png` });
      await p.getByRole("button", { name: "End", exact: true }).click();
      await p.getByRole("button", { name: "Yes, end it" }).click();
      await sleep(300);
      // The agent's own end message, with the win, arrives a moment later.
      try { await send({ type: "end", reason: "done", win: "You got 7 of 8 on R-cvc." }); } catch (e) { log("send end failed", e.message); }
      await sleep(1500);
      log("end screen text:", await p.locator(".wrapup").innerText().catch(() => "none"));
      await p.screenshot({ path: `${OUT}flow-end-own-412.png` });
      for (const r of await rooms.listRooms()) log("room after end", r.name, (await rooms.listParticipants(r.name)).map((x) => x.identity));
      await p.getByRole("button", { name: "See you tomorrow" }).click(); await sleep(800);
      log("back on start, tonight:", await p.locator(".tonight").innerText());
      log("errors", p.errors);
      await c.close();
    }
    if (step === "agent-end") {
      await clearRooms(); await sheet({ plan: null, usage: [] });
      const { c, p } = await ctx(fakeUi, 1440);
      await p.goto(BASE); await sleep(1200);
      await p.getByRole("radio", { name: "Math" }).click();
      await p.getByRole("button", { name: "Start the show" }).click();
      await p.waitForSelector(".show.lesson", { timeout: 10000 }); await sleep(800);
      await send({ type: "progress", right: 7, total: 8 });
      await send({ type: "end", reason: "time", win: "You got 7 of 8 on M-add-20." });
      await sleep(1000);
      log("agent end text:", await p.locator(".wrapup").innerText());
      await p.screenshot({ path: `${OUT}flow-end-agent-1440.png` });
      await c.close();
    }
    if (step === "drop") {
      await clearRooms(); await sheet({ plan: null, usage: [] });
      const { c, p } = await ctx(fakeUi, 412);
      await p.goto(BASE); await sleep(1200);
      await p.getByRole("button", { name: "Start the show" }).click();
      await p.waitForSelector(".show.lesson", { timeout: 10000 }); await sleep(800);
      const [room] = await rooms.listRooms();
      await rooms.removeParticipant(room.name, (await rooms.listParticipants(room.name))[0].identity);
      await sleep(1500);
      log("after connection lost:", await p.locator("main").getAttribute("class"), "|", await p.locator(".wrapup").innerText().catch(() => "none"));
      await p.screenshot({ path: `${OUT}flow-dropped-412.png` });
      await c.close();
    }
    if (step === "limits") {
      await clearRooms();
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
      await sheet({ plan: null, usage: [[today, "a", 59, 100]] });
      const { c, p } = await ctx(browser, 412);
      await p.goto(BASE); await sleep(1200);
      log("59 of 60 used; session route says:", await p.evaluate(async () => (await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject: "reading", outfit: "lyric" }) })).status));
      await clearRooms();
      await sheet({ usage: [[today, "a", 60, 100]] });
      await p.getByRole("button", { name: "Start the show" }).click(); await sleep(1500);
      log("60 used:", await p.locator(".problem").innerText());
      await p.screenshot({ path: `${OUT}flow-daily-limit-412.png` });
      await sheet({ usage: "broken" });
      await c.close();
    }
  } finally { await browser.close(); await fakeUi.close(); }
})();
