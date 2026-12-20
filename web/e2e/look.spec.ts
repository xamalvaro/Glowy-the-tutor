import { expect, test, type Page } from "@playwright/test";

const BLUE = "rgb(29, 53, 86)";

async function box(page: Page, selector: string) {
  // Wait for the page to render first: the preview fills in after hydration.
  await page.locator(selector).first().waitFor();
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} is not visible`);
  return b;
}

test.describe("MacBook start and end", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "needs a desktop browser; the macbook project runs these");

  test("start: help sits in the top bar, the ticket is in the top half, two columns", async ({
    page,
  }) => {
    await page.goto("/preview?screen=start");
    const bar = await box(page, ".topbar");
    const help = await box(page, ".helpbtn");
    expect(help.y).toBeGreaterThanOrEqual(bar.y - 1);
    expect(help.y + help.height).toBeLessThanOrEqual(bar.y + bar.height + 1);
    expect(help.y).toBeLessThan(120);
    const ticket = await box(page, ".ticket");
    expect(ticket.y + ticket.height / 2).toBeLessThan(450);
    const stage = await box(page, ".startstage");
    expect(stage.x + stage.width).toBeLessThanOrEqual(ticket.x + 1);
  });

  test("end: help in the top bar, one centred column", async ({ page }) => {
    await page.goto("/preview?screen=end");
    const help = await box(page, ".helpbtn");
    expect(help.y).toBeLessThan(120);
    const wrap = await box(page, ".wrapup");
    expect(Math.abs(wrap.x + wrap.width / 2 - 720)).toBeLessThan(4);
    const hero = await box(page, ".hero");
    expect(hero.y).toBeLessThan(wrap.y);
  });

  test("lesson: bigger tiles and buttons on the wide wall", async ({ page }) => {
    await page.goto("/preview?screen=lesson-reading");
    const tile = await box(page, ".letters span");
    expect(tile.width).toBeGreaterThanOrEqual(112);
    const say = await page.getByRole("button", { name: "Say it again" }).boundingBox();
    expect(say?.height).toBeGreaterThanOrEqual(60);
  });

  test("serious: the whole page is blue past the 1280px column", async ({ page }) => {
    await page.goto("/preview?screen=lesson-serious");
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
    expect(bg).toContain(BLUE);
  });
});

test.describe("phone, 360 by 740", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("lesson: Say it again, Pause and End are on screen on the groups card", async ({ page }) => {
    await page.goto("/preview?screen=lesson-groups");
    for (const name of ["Say it again", "Pause", "End"]) {
      const b = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(b, name).not.toBeNull();
      expect(b!.y + b!.height, name).toBeLessThanOrEqual(740);
    }
  });

  test("lesson: after End, Yes, end it is on screen and End the show? comes first", async ({
    page,
  }) => {
    await page.goto("/preview?screen=lesson-groups");
    await page.getByRole("button", { name: "End", exact: true }).click();
    const ask = await box(page, ".ask-end");
    const keep = await page.getByRole("button", { name: "Keep going" }).boundingBox();
    const yes = await page.getByRole("button", { name: "Yes, end it" }).boundingBox();
    expect(yes!.y + yes!.height).toBeLessThanOrEqual(740);
    expect(ask.y + ask.height).toBeLessThanOrEqual(keep!.y);
    const border = await page
      .getByRole("button", { name: "Yes, end it" })
      .evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(border).toBe("rgb(255, 90, 110)");
  });

  test("start: the Start button is reachable without scrolling", async ({ page }) => {
    await page.goto("/preview?screen=start");
    const b = await page.getByRole("button", { name: "Start the show" }).boundingBox();
    expect(b!.y + b!.height).toBeLessThanOrEqual(740);
  });

  test("end: confetti stays in the top 40% of the screen", async ({ page }) => {
    await page.goto("/preview?screen=end");
    const c = await box(page, ".confetti");
    expect(c.y).toBeLessThanOrEqual(1);
    expect(c.y + c.height).toBeLessThanOrEqual(0.4 * 740 + 1);
  });
});

test("serious: a calm card, no crowd and no count, blue page", async ({ page }) => {
  await page.goto("/preview?screen=lesson-serious");
  await expect(page.getByText("You can talk to me, or to a person right now")).toBeVisible();
  await expect(page.getByRole("link", { name: "Call 988" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Text HOME to 741741/ }).first()).toBeVisible();
  await expect(page.getByText("Or tell a grown-up you trust.")).toBeVisible();
  await expect(page.getByText("Tonight's show is about to start")).toHaveCount(0);
  await expect(page.locator(".crowd")).toHaveCount(0);
  await expect(page.getByText(/Glowsticks lit/)).toHaveCount(0);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
  expect(bg).toContain(BLUE);
});

test("help: opening it pauses the show and closing resumes it", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Need help now?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Glowy is paused while this is open")).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Back to the show" }).click();
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(0);
});

test("help: stays paused on close when she had already paused", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Need help now?" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Back to the show" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
});

test("help dialog: one full-width button per line, each with its purpose", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Need help now?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Crisis line, talk to someone")).toBeVisible();
  await expect(dialog.getByText("Crisis Text Line, if typing is easier")).toBeVisible();
  await expect(dialog.getByText("1-800-422-4453, if someone is hurting you")).toBeVisible();
  await expect(dialog.getByText("Emergency")).toBeVisible();
  const links = await dialog.getByRole("link").all();
  const widths = await Promise.all(links.map(async (l) => (await l.boundingBox())!.width));
  expect(new Set(widths.map((w) => Math.round(w))).size).toBe(1);
});

test("captions: solid backing, line height 1.5; wall label in sentence case", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  const style = await page.locator(".sub").evaluate((el) => {
    const s = getComputedStyle(el);
    return { image: s.backgroundImage, line: parseFloat(s.lineHeight) / parseFloat(s.fontSize) };
  });
  expect(style.image).toBe("none");
  expect(style.line).toBeCloseTo(1.5, 2);
  await expect(page.locator(".ledbar").getByText("Glow up tour", { exact: true })).toBeVisible();
});
