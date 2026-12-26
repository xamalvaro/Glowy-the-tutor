/**
 * Flow tests for ticket 12: the real web app against a local LiveKit server and a fake Sheet.
 * No keys needed, but they need these running (see docs/qa/qa-harness/README.md):
 *   livekit-server --dev --bind 127.0.0.1 --node-ip 127.0.0.1
 *   node docs/qa/qa-harness/fake-sheet.js apps-script/lib.js
 *   the web app built and started with the settings in docs/qa/qa-harness/env.example.sh
 * Then run: FLOW_E2E=1 npx playwright test e2e/flow.spec.ts --workers=1
 * Without FLOW_E2E=1 the file is skipped, so the normal e2e run stays key-free and fast.
 * Glowy is played by a second browser page that joins the room with livekit-client.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import path from "node:path";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { encode } from "next-auth/jwt";
import { listenToMusic, musicLevel } from "./listen";

test.skip(process.env.FLOW_E2E !== "1", "needs LiveKit and the fake Sheet (set FLOW_E2E=1)");
test.describe.configure({ mode: "serial" });

const BASE = "http://localhost:3100";
const SHEET = process.env.SHEET_FAKE_URL ?? "http://127.0.0.1:3200";
const rooms = new RoomServiceClient("http://127.0.0.1:7880", "devkey", "secret");
const UMD = path.resolve("node_modules/livekit-client/dist/livekit-client.umd.js");

test.use({
  // Full Chrome, not Playwright's default headless shell: the shell refuses the microphone.
  channel: "chromium",
  launchOptions: {
    executablePath: process.env.PW_CHROME_PATH,
    args: [
      "--use-fake-device-for-media-stream",
      "--disable-features=WebRtcHideLocalIpsWithMdns",
      "--autoplay-policy=no-user-gesture-required",
    ],
  },
});

const PLAN = {
  weekOf: "2026-12-14",
  focusSkillId: "R-cvc",
  focusSkillName: "CVC words",
  subject: "reading",
  decision: "repeat",
  activities: "",
  winsToMention: "",
  reviewSkillIds: [],
  source: "guardian",
};

async function sheet(body: Record<string, unknown>) {
  await fetch(`${SHEET}/set`, { method: "POST", body: JSON.stringify(body) });
}

async function clearRooms() {
  for (const r of await rooms.listRooms()) await rooms.deleteRoom(r.name);
}

test.beforeEach(async () => {
  await clearRooms();
  await sheet({ plan: null, usage: [], placement: null });
});

async function learner(
  browser: Browser,
  mic = true,
): Promise<{ context: BrowserContext; page: Page }> {
  const secret = process.env.AUTH_SECRET ?? "";
  const cookie = await encode({
    token: { email: "learner@example.com", name: "QA", sub: "qa" },
    secret,
    salt: "authjs.session-token",
  });
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 412, height: 915 },
    permissions: mic ? ["microphone"] : [],
  });
  await context.addCookies([{ name: "authjs.session-token", value: cookie, url: BASE }]);
  // She has already seen "How the show works" (ticket 19), so Start goes straight to the mic.
  await context.addInitScript(() => localStorage.setItem("glowy.firstVisitSeen", "1"));
  return { context, page: await context.newPage() };
}

async function lessonRoomName(): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const open = (await rooms.listRooms()).find((r) => r.name.startsWith("lesson-"));
    if (open) return open.name;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("no lesson room opened");
}

/** Glowy, played by a second page that joins the lesson room like the agent would. */
async function joinGlowy(browser: Browser) {
  const roomName = await lessonRoomName();
  const agentToken = new AccessToken("devkey", "secret", { identity: "glowy-agent", ttl: "5m" });
  agentToken.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
  });
  const jwt = await agentToken.toJwt();
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await page.goto("/preview?screen=start");
  await page.addScriptTag({ path: UMD });
  await page.evaluate(
    async ({ token }) => {
      const lk = (window as unknown as { LivekitClient: typeof import("livekit-client") })
        .LivekitClient;
      const room = new lk.Room();
      const got: unknown[] = [];
      room.on(lk.RoomEvent.DataReceived, (payload: Uint8Array) => {
        got.push(JSON.parse(new TextDecoder().decode(payload)));
      });
      await room.connect("ws://127.0.0.1:7880", token);
      Object.assign(window, { __room: room, __got: got });
    },
    { token: jwt },
  );
  return {
    received: () => page.evaluate(() => (window as unknown as { __got: unknown[] }).__got),
    say: (message: unknown) =>
      page.evaluate(async (m) => {
        const room = (window as unknown as { __room: import("livekit-client").Room }).__room;
        await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(m)), {
          reliable: true,
          topic: "glowy",
        });
      }, message),
    leave: () =>
      page.evaluate(() =>
        (window as unknown as { __room: import("livekit-client").Room }).__room.disconnect(),
      ),
    close: () => context.close(),
  };
}

/**
 * Start a show with Glowy already in the room: the start request is held back until he has
 * joined, so the learner's page finds him in the room when it joins.
 */
async function startShowWithGlowy(
  page: Page,
  browser: Browser,
  visit = true,
  button = "Start the show",
) {
  let glowy: Awaited<ReturnType<typeof joinGlowy>> | undefined;
  await page.route("**/api/session", async (route) => {
    const response = await route.fetch();
    glowy = await joinGlowy(browser);
    await route.fulfill({ response });
  });
  if (visit) await page.goto("/");
  await page.getByRole("button", { name: button }).click();
  await expect(page.locator(".show.lesson")).toBeVisible();
  if (!glowy) throw new Error("Glowy did not join");
  return glowy;
}

async function startShow(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start the show" }).click();
}

test("mic blocked: never books or joins, and says how to allow it", async ({ browser }) => {
  const { context, page } = await learner(browser, false);
  await startShow(page);
  await expect(page.locator(".problem")).toContainText("Glowy can't hear you yet");
  await expect(page.getByText("Tap the lock icon next to the address.")).toBeVisible();
  expect(await rooms.listRooms()).toEqual([]);
  // Trying again gives the same plain steps, never "another tab".
  await page.getByRole("button", { name: "Start the show" }).click();
  await expect(page.locator(".problem")).toContainText("Glowy can't hear you yet");
  await expect(page.locator(".problem")).not.toContainText("another tab");
  expect(await rooms.listRooms()).toEqual([]);
  await context.close();
});

/** Safari's sound rule: outside the tap itself, `resume()` never settles. */
async function soundOnlyInATap(context: BrowserContext) {
  await context.addInitScript(() => {
    let tapping = false;
    window.addEventListener(
      "click",
      () => {
        tapping = true;
        setTimeout(() => (tapping = false), 0);
      },
      true,
    );
    const resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function () {
      return tapping ? resume.call(this) : new Promise<void>(() => undefined);
    };
  });
}

test("Safari: the show starts though sound is only allowed in the tap", async ({ browser }) => {
  const { context, page } = await learner(browser);
  await soundOnlyInATap(context);
  const glowy = await startShowWithGlowy(page, browser);
  await glowy.close();
  await context.close();
});

test("music: plays on the start screen, is silent once the show is on, and is back at the end", async ({
  browser,
}) => {
  const { context, page } = await learner(browser);
  await listenToMusic(page);
  await page.goto("/");
  await page.getByText("GLOW UP TOUR").click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(0.01);

  const glowy = await startShowWithGlowy(page, browser, false);
  await expect.poll(() => musicLevel(page)).toBeLessThan(0.0005);
  await glowy.say({ type: "end", reason: "done", win: "You read chop." });
  await expect(page.getByText("You read chop.")).toBeVisible();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(0.01);
  await glowy.close();
  await context.close();
});

test("music: stays off after a show with a serious moment", async ({ browser }) => {
  const { context, page } = await learner(browser);
  await listenToMusic(page);
  const glowy = await startShowWithGlowy(page, browser);
  await glowy.say({ type: "serious", on: true });
  await glowy.say({ type: "end", reason: "done", win: "" });
  await page.getByRole("button", { name: "Close for now" }).click();
  await expect(page.getByRole("button", { name: "Start the show" })).toBeVisible();
  await page.getByText("GLOW UP TOUR").click();
  await page.waitForTimeout(1500);
  expect(await musicLevel(page)).toBeLessThan(0.0005);
  await glowy.close();
  await context.close();
});

test("Glowy never arrives: the listening state stops with a plain message", async ({ browser }) => {
  test.setTimeout(60_000);
  const { context, page } = await learner(browser);
  await startShow(page);
  await expect(page.locator(".show.lesson")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Glowy can't make it right now" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("heading", { name: "That's a wrap!" })).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Start the show" })).toBeVisible();
  await context.close();
});

test("Glowy leaves mid-show: same calm message", async ({ browser }) => {
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await expect(page.locator(".show.lesson")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("heading", { name: "Glowy can't make it right now" })).toHaveCount(0);
  await glowy.leave();
  await expect(page.getByRole("heading", { name: "Glowy can't make it right now" })).toBeVisible({
    timeout: 8000,
  });
  await glowy.close();
  await context.close();
});

test("End: tells Glowy, waits for his end message, and shows the real win", async ({ browser }) => {
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await expect(page.locator(".show.lesson")).toBeVisible();
  await page.getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Yes, end it" }).click();
  await expect.poll(glowy.received).toContainEqual({ type: "end" });
  // Still waiting: the generic end screen has not replaced the lesson yet.
  await page.waitForTimeout(1500);
  await expect(page.locator(".show.lesson")).toBeVisible();
  await glowy.say({ type: "end", reason: "done", win: "You got 7 of 8 short vowel words." });
  await expect(page.getByText("You got 7 of 8 short vowel words.")).toBeVisible();
  await glowy.close();
  await context.close();
});

test("End: if Glowy stays quiet, the end screen comes after 5 seconds", async ({ browser }) => {
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await page.getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Yes, end it" }).click();
  await expect(page.getByRole("heading", { name: "That's a wrap!" })).toBeVisible({
    timeout: 8000,
  });
  await glowy.close();
  await context.close();
});

test("a dropped connection is a calm lost-connection screen, not a celebration", async ({
  browser,
}) => {
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await expect(page.locator(".show.lesson")).toBeVisible();
  const name = await lessonRoomName();
  await rooms.removeParticipant(name, `learner-${name.replace("lesson-", "")}`);
  await expect(page.getByRole("heading", { name: "We lost the connection" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "That's a wrap!" })).toHaveCount(0);
  await expect(page.locator(".confetti")).toHaveCount(0);
  await glowy.close();
  await context.close();
});

test("right after a show: packing up, not 'another tab'; another real tab says so", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await glowy.say({ type: "progress", right: 3, total: 3 });
  await page.getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Yes, end it" }).click();
  await glowy.say({ type: "end", reason: "done", win: "You read chop." });
  await page.getByRole("button", { name: "See you tomorrow" }).click();
  await expect(page.getByRole("heading", { name: "Today's show is done!" })).toBeVisible();
  await page.getByRole("button", { name: "Do another show" }).click();
  await expect(page.locator(".problem")).toContainText("Your show starts by itself");
  await expect(page.locator(".problem")).not.toContainText("another tab");
  await glowy.close();
  await context.close();

  // A lesson really open in a second tab of the same browser.
  await clearRooms();
  const second = await learner(browser);
  const glowy2 = await startShowWithGlowy(second.page, browser);
  await expect(second.page.locator(".show.lesson")).toBeVisible();
  const other = await second.context.newPage();
  await startShow(other);
  await expect(other.locator(".problem")).toContainText("another tab");

  // She closes the lesson tab: the start screen waits and starts by itself, no "another tab".
  await second.page.close();
  await other.getByRole("button", { name: "Start the show" }).click();
  await expect(other.locator(".problem")).toContainText("Your show starts by itself");
  await clearRooms();
  await expect(other.locator(".show.lesson")).toBeVisible({ timeout: 15_000 });
  await glowy2.close();
  await second.context.close();
});

test("no signal: the screen says so, and Glowy leaving because of it is not his fault", async ({
  browser,
}) => {
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  const pill = page.locator(".onstage .status");
  await expect(pill).toHaveText("Your turn, I'm listening");
  await context.setOffline(true);
  await expect(pill).toContainText("Lost the signal");
  await context.setOffline(false);
  await expect(pill).toHaveText("Your turn, I'm listening");
  await glowy.leave();
  await expect(page.getByRole("heading", { name: "We lost the connection" })).toBeVisible();
  await glowy.close();
  await context.close();
});

test("Glowy teaches another subject than her ticket: the screen follows him", async ({
  browser,
}) => {
  await sheet({ plan: PLAN });
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  await expect(page.getByRole("heading", { name: "Reading night" })).toBeAttached();
  await glowy.say({ type: "night", subject: "math" });
  await expect(page.getByRole("heading", { name: "Math night" })).toBeAttached();
  await glowy.close();
  await context.close();
});

test("fewer than 5 minutes left today: the session route refuses", async ({ browser }) => {
  const { context, page } = await learner(browser);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
    new Date(),
  );
  const ask = () =>
    page.evaluate(async () => {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subject: "reading", outfit: "lyric" }),
      });
      return { status: res.status, body: (await res.json()) as { reason?: string } };
    });
  await page.goto("/");
  await sheet({ usage: [[today, "a", 56, 100]] });
  expect(await ask()).toEqual({ status: 429, body: { ok: false, reason: "daily_limit" } });
  await sheet({ usage: [[today, "a", 55, 100]] });
  expect((await ask()).status).toBe(200);
  await context.close();
});

for (const [status, reason] of [
  [500, "not_configured"],
  [502, "usage_unavailable"],
  [502, "livekit_unavailable"],
] as const) {
  test(`server trouble (${reason}) says something is wrong backstage, not 'check the internet'`, async ({
    browser,
  }) => {
    const { context, page } = await learner(browser);
    await page.route("**/api/session", (route) =>
      route.fulfill({ status, json: { ok: false, reason } }),
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Start the show" }).click();
    await expect(page.locator(".problem")).toContainText(
      "Something's wrong backstage. Alvaro's been told",
    );
    await expect(page.locator(".problem")).not.toContainText("internet");
    await context.close();
  });
}

test("start screen: no subject picker until the plan answers, plan name keeps its case, plan refetched after a show", async ({
  browser,
}) => {
  await sheet({ plan: PLAN });
  const { context, page } = await learner(browser);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/plan", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByText("Getting tonight's show ready")).toBeVisible();
  await expect(page.getByText(/(Reading|Math) night/)).toHaveCount(0); // not known yet
  await expect(page.getByRole("radio", { name: "Reading" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start the show" })).toBeDisabled();
  release();
  await expect(page.getByText("CVC words", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Reading" })).toHaveCount(0);
  await expect(page.getByText("Admit one · Glowsticks fan seat")).toBeVisible();

  // After a show, the plan is asked for again.
  await page.unroute("**/api/plan");
  await sheet({ plan: { ...PLAN, focusSkillName: "Adding within 20", subject: "math" } });
  const glowy = await startShowWithGlowy(page, browser, false);
  await page.getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Yes, end it" }).click();
  await glowy.say({ type: "end", reason: "done", win: "Nice." });
  await page.getByRole("button", { name: "See you tomorrow" }).click();
  await expect(page.getByText("Adding within 20", { exact: true })).toBeVisible();
  await glowy.close();
  await context.close();
});

test("the wrong Google account lands on a Glowy page with a way back", async ({ page }) => {
  await page.goto(`${BASE}/auth-error?error=AccessDenied`);
  await expect(
    page.getByRole("heading", { name: "That Google account can't come in" }),
  ).toBeVisible();
  await expect(page.getByText("Sign out and use your own account.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out and try again" })).toBeVisible();
});

const UNCHECKED = { checked: [], startSkillId: null };
const SETTLED = {
  reading: { checked: ["R-cvc"], startSkillId: "R-cvc" },
  math: { checked: ["M-add-10"], startSkillId: "M-add-10" },
};
const GUARDIAN = "guardian@example.com";

/** What the server told Glowy to do, from her token in the open room. */
async function modeInRoom(): Promise<unknown> {
  const people = await rooms.listParticipants(await lessonRoomName());
  const her = people.find((p) => p.identity.startsWith("learner-"));
  return (JSON.parse(her?.metadata ?? "{}") as { mode?: string }).mode;
}

test("first visit: the site opens on the sound check, and it is gone once Glowy is done", async ({
  browser,
}) => {
  // An older typed Plan row must not hide it.
  await sheet({
    plan: PLAN,
    placement: { reading: UNCHECKED, math: UNCHECKED, guardianEmail: GUARDIAN },
  });
  const { context, page } = await learner(browser);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hi! I'm Glowy" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  const glowy = await startShowWithGlowy(page, browser, false, "Let's go");
  await expect(page.getByRole("heading", { name: "Sound check" })).toBeAttached();
  expect(await modeInRoom()).toBe("sound_check");
  const choices = { kind: "sentence", text: "1\u2002ship\n2\u2002chip\n3\u2002chop" };
  await glowy.say({ type: "card", card: choices });
  await expect(page.getByText("chip")).toBeVisible();

  await sheet({ placement: { ...SETTLED, guardianEmail: GUARDIAN } });
  await glowy.say({ type: "progress", right: 6, total: 10 });
  await glowy.say({ type: "end", reason: "done", win: "Sound check done!" });
  await expect(page.getByText("Sound check done!")).toBeVisible();
  await expect(page.getByText(/Glowsticks? (is )?lit/)).toHaveCount(0); // it can't look like a score
  await page.getByRole("button", { name: "Back to the start" }).click();
  await expect(page.getByRole("heading", { name: "Ready for tonight's show?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start the show" })).toBeEnabled();
  await expect(page.getByText("CVC words", { exact: true })).toBeVisible();
  await glowy.close();
  await context.close();
});

test("a sound check left half way is offered again", async ({ browser }) => {
  await sheet({
    placement: { reading: SETTLED.reading, math: UNCHECKED, guardianEmail: GUARDIAN },
  });
  const { context, page } = await learner(browser);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Let's finish the sound check" })).toBeVisible();
  await context.close();
});

test("the guardian gets the normal start screen, and a trial only when he asks", async ({
  browser,
}) => {
  await sheet({
    plan: PLAN,
    placement: { reading: UNCHECKED, math: UNCHECKED, guardianEmail: "learner@example.com" },
  });
  const { context, page } = await learner(browser);
  const glowy = await startShowWithGlowy(page, browser);
  expect(await modeInRoom()).toBeUndefined();
  await glowy.close();
  await context.close();

  await clearRooms();
  const again = await learner(browser);
  const glowy2 = await startShowWithGlowy(again.page, browser, true, "Try her first-visit");
  expect(await modeInRoom()).toBe("sound_check_trial");
  await glowy2.close();
  await again.context.close();

  await clearRooms();
  const third = await learner(browser);
  const glowy3 = await startShowWithGlowy(third.page, browser, true, "Test how well Glowy hears");
  expect(await modeInRoom()).toBe("letter_trial");
  await glowy3.close();
  await third.context.close();
});

test("the learner can't turn a normal show into a trial", async ({ browser }) => {
  await sheet({ plan: PLAN, placement: { ...SETTLED, guardianEmail: GUARDIAN } });
  const { context, page } = await learner(browser);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try her first-visit" })).toHaveCount(0);
  const grant = await page.evaluate(async () => {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subject: "reading", outfit: "stage", trial: "letter" }),
    });
    return (await res.json()) as { soundCheck?: boolean };
  });
  expect(grant.soundCheck).toBe(false);
  await context.close();
});
