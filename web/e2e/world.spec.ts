import { expect, test, type Page } from "@playwright/test";

/** Animations that are moving right now (paused ones don't count). */
const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

test.describe("motion switch, on a device that asks for reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("motion is on by default; switching it off stops everything and is remembered", async ({
    page,
  }) => {
    await page.goto("/preview?screen=lesson-math");
    const motion = page.getByRole("switch", { name: "Motion" });
    await expect(motion).toBeChecked();
    expect(await moving(page)).toBeGreaterThan(10);

    await motion.click();
    await expect(motion).not.toBeChecked();
    expect(await moving(page)).toBe(0);

    await page.reload();
    await expect(motion).not.toBeChecked();
    expect(await moving(page)).toBe(0);
    await motion.click();
    expect(await moving(page)).toBeGreaterThan(10);
  });
});

test("the motion switch is a full tap target on every screen", async ({ page }) => {
  for (const screen of ["start", "lesson-reading", "lesson-serious", "end"]) {
    await page.goto(`/preview?screen=${screen}`);
    const box = await page.getByRole("switch", { name: "Motion" }).boundingBox();
    expect(box!.height, screen).toBeGreaterThanOrEqual(44);
    expect(box!.width, screen).toBeGreaterThanOrEqual(44);
  }
});

test("Glowy's body moves, not just his mouth", async ({ page }) => {
  await page.goto("/preview?screen=lesson-math");
  for (const part of [".head", ".arm-l", ".arm-r"]) {
    const pose = () =>
      page
        .locator(`.performer ${part}`)
        .first()
        .evaluate((el) => getComputedStyle(el).transform);
    const before = await pose();
    await expect.poll(pose, { message: part }).not.toBe(before);
  }
});

test("curtains cover the wall until the first card", async ({ page }) => {
  await page.goto("/preview?screen=lesson-idle");
  await expect(page.getByText("Tonight's show is about to start")).toBeVisible();
  await page.goto("/preview?screen=lesson-reading");
  await expect(page.locator(".curtain")).toBeHidden();
  await expect(page.getByText("Tonight's show is about to start")).toHaveCount(0);
});

test("pause holds the whole arena still", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect.poll(() => moving(page)).toBe(0);
});

test("a serious moment: only Glowy moves, and only his breathing and blinking", async ({
  page,
}) => {
  await page.goto("/preview?screen=lesson-serious");
  await expect(page.locator("main.serious")).toBeVisible();
  const visible = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => ((a.effect as KeyframeEffect).target as Element).closest(".rig, .set, .crowd"))
      .filter((el) => el && !el.closest(".rig")),
  );
  expect(visible).toEqual([]);
  await expect(page.locator(".beams")).toHaveCSS("opacity", "0");
  await expect(page.locator(".seats")).toHaveCSS("opacity", "0");
});
