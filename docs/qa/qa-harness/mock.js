const { chromium } = require("/tmp/qa/glowy-tutor/web/node_modules/playwright");
const B = "http://localhost:3100/preview?screen=";
const O = "/tmp/qa/mock/";
const LAPTOP_FIX = `@media (min-width:900px){.start>.topbar,.end>.topbar{grid-area:auto}}`;
const SHORT_FIX = `@media (max-height:760px) and (max-width:899px){
 .show{gap:8px;padding-top:10px}
 .lesson .onstage{min-height:0}
 .lesson .performer{width:84px}
 .lesson .floor{display:none}
 .lesson .crowd{max-height:64px}
 .lesson .card{padding:10px 12px}
 .lesson .controls{flex-wrap:nowrap;gap:8px}
 .lesson .controls .btn{padding:8px 14px;font-size:16px;white-space:nowrap}
 .startstage .hero{width:110px}
 .startstage{min-height:0}
 .start .marquee{padding-block:6px}
}`;
async function shot(p, name, opts = {}) { await p.waitForTimeout(350); await p.screenshot({ path: O + name + ".png", ...opts }); }
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const phone = await b.newPage({ viewport: { width: 412, height: 915 } });
  const laptop = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const small = await b.newPage({ viewport: { width: 360, height: 740 } });
  const ticket = async (name, text, button) => {
    await phone.goto(B + "start"); await phone.waitForTimeout(300);
    await phone.evaluate(([t, btn]) => { document.querySelector(".problem").textContent = t; if (btn) document.querySelector(".ticket .btn.go").textContent = btn; }, [text, button]);
    const box = await phone.locator(".ticket").boundingBox();
    await shot(phone, name, { clip: box });
  };
  // 1 mic
  await ticket("01-before", "The show can't connect right now. Check the internet and try again.");
  await ticket("01-after", "Glowy can't hear you yet. Tap the lock icon by the address, allow the microphone, then try again.");
  // 2 waiting for Glowy
  await phone.goto(B + "lesson-sentence"); await phone.waitForTimeout(300);
  await phone.evaluate(() => { document.querySelector(".card").outerHTML = '<div class="card card-idle"><div class="card-label">Tonight\'s show is about to start</div></div>'; document.querySelector(".sub").innerHTML = "&nbsp;"; document.querySelector(".status").className = "status"; document.querySelector(".status span:last-child").textContent = "Your turn, I'm listening"; });
  await shot(phone, "02-before");
  await phone.evaluate(() => { document.querySelector(".card-label").textContent = "Glowy is coming on stage…"; document.querySelector(".status span:last-child").textContent = "Getting ready…"; document.querySelectorAll(".controls .btn").forEach((x, i) => { if (i < 2) x.disabled = true; x.style.opacity = i < 2 ? .45 : 1; }); });
  await shot(phone, "02-after");
  await ticket("02-after-timeout", "Glowy couldn't get on stage. Try again in a minute, and tell Alvaro if it keeps happening.");
  // 3 end win
  for (const [n, win] of [["03-before", "Great job tonight."], ["03-before-b", "You got 7 of 8 on M-add-20."], ["03-after", "You got 7 of 8 on adding within 20, and you used make-ten all by yourself."]]) {
    await phone.goto(B + "end"); await phone.waitForTimeout(300);
    await phone.evaluate((w) => (document.querySelector(".wrapup p").textContent = w), win);
    await shot(phone, n);
  }
  // 4 lost connection
  await phone.goto(B + "end"); await phone.evaluate(() => (document.querySelector(".wrapup p").textContent = "Great job tonight.")); await shot(phone, "04-before");
  await phone.goto(B + "end-silence"); await phone.waitForTimeout(300);
  await phone.evaluate(() => { document.querySelector(".chip").textContent = "Show interrupted"; document.querySelector(".wrapup h1").textContent = "We lost the connection"; document.querySelector(".wrapup p").textContent = "It's not your fault. Check the Wi-Fi, then start the show again."; document.querySelector(".controls .btn").textContent = "Back to the ticket"; });
  await shot(phone, "04-after");
  // 5 laptop layout
  for (const s of ["start", "end"]) {
    await laptop.goto(B + s); await shot(laptop, `05-${s}-before`);
    await laptop.addStyleTag({ content: LAPTOP_FIX }); await shot(laptop, `05-${s}-after`);
  }
  // 6 small phone
  for (const s of ["lesson-math", "start"]) {
    await small.goto(B + s); await shot(small, `06-${s}-before`);
    await small.addStyleTag({ content: SHORT_FIX }); await shot(small, `06-${s}-after`);
    console.log(s, "after: bottom of last button", await small.evaluate(() => Math.max(...[...document.querySelectorAll(".controls .btn, .ticket .btn.go")].map(e => e.getBoundingClientRect().bottom))));
  }
  // 7 chip
  await phone.goto(B + "lesson-math"); const chip = async (n, t) => { await phone.evaluate((t) => (document.querySelector(".chip").textContent = t), t); await shot(phone, n, { clip: { x: 0, y: 0, width: 412, height: 400 } }); };
  await chip("07-before", "2 min left"); await chip("07-after", "1 min left");
  // 8 session_open after a show
  await ticket("08-before", "A show is already on in another tab. Close it, wait a minute, and try again.");
  await ticket("08-after", "Glowy is still packing up from the last show. Trying again…", "Getting the show ready…");
  // 9 number line overshoot: before = to 10, after = widened to 20
  await phone.goto(B + "lesson-math"); await shot(phone, "09-after", { clip: { x: 0, y: 60, width: 412, height: 240 } });
  // 10 skill name
  await phone.goto(B + "start-plan-math"); await phone.waitForTimeout(300);
  await phone.evaluate(() => (document.querySelector(".tonight b").textContent = "cvc words")); await shot(phone, "10-before", { clip: await phone.locator(".ticket").boundingBox() });
  await phone.evaluate(() => (document.querySelector(".tonight b").textContent = "CVC words")); await shot(phone, "10-after", { clip: await phone.locator(".ticket").boundingBox() });
  // 11 server trouble
  await ticket("11-after", "Glowy's backstage isn't answering. Try again in a few minutes, or tell Alvaro.");
  // 12 auth denied
  await phone.goto("http://localhost:3100/api/auth/error?error=AccessDenied"); await shot(phone, "12-before");
  await phone.goto(B + "start"); await phone.waitForTimeout(300);
  await phone.evaluate(() => { document.querySelector(".marquee-sub").textContent = "Glowy is getting ready"; const t = document.querySelector(".ticket"); t.innerHTML = '<div class="tour">ADMIT ONE · GLOWSTICKS FAN SEAT</div><h1>This ticket isn\'t on the list</h1><p class="tonight">That Google account can\'t come to the show. Sign in with the account Alvaro set up for you.</p><button class="btn go">Try another account</button><p class="ai-note">Glowy is an AI character Alvaro made for you.</p>'; document.querySelector(".topbar").style.visibility = "hidden"; document.querySelectorAll(".monitor").forEach(m => m.remove()); });
  await shot(phone, "12-after");
  // 13 plan loading
  await phone.goto(B + "start"); await phone.waitForTimeout(300); await shot(phone, "13-before", { clip: await phone.locator(".ticket").boundingBox() });
  await phone.evaluate(() => { document.querySelector(".tonight b").textContent = "…"; document.querySelectorAll(".pick")[0].style.visibility = "hidden"; const g = document.querySelector(".ticket .btn.go"); g.textContent = "Getting tonight's lesson…"; g.disabled = true; });
  await shot(phone, "13-after", { clip: await phone.locator(".ticket").boundingBox() });
  await b.close();
})();
