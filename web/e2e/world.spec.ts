import { expect, test, type Page } from "@playwright/test";

/** Animations that are moving right now (paused ones don't count). */
const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

/** Quicker than this and a movement reads as a jump. */
const FASTEST = 0.9;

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
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return `${s.rotate} ${s.transform}`;
        });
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

/** The fastest his crown and each hand move over every change of turn, in drawing units per ms. */
async function fastestMoves(page: Page): Promise<number[]> {
  await page.goto("/preview?screen=lesson-live");
  await page.locator(".performer .arm-r").first().waitFor();
  await page.waitForTimeout(700); // let him pop in first
  // Follow his crown and both hands over every change of turn.
  return page.evaluate(async () => {
    const spots = [
      [".puff", 120, 52],
      [".arm-l path", 40, 214],
      [".arm-r path", 200, 214],
    ] as const;
    const scale = document.querySelector(".performer svg")!.getBoundingClientRect().width / 240;
    // A hand is wherever the arm's line ends, so a redrawn arm counts too.
    const where = () =>
      spots.map(([part, x, y]) => {
        const el = document.querySelector<SVGGraphicsElement>(`.performer ${part}`)!;
        const at =
          el instanceof SVGPathElement
            ? el.getPointAtLength(el.getTotalLength())
            : new DOMPoint(x, y);
        return new DOMPoint(at.x, at.y).matrixTransform(el.getScreenCTM()!);
      });
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    let time = await frame();
    let before = where();
    const start = time;
    const top = spots.map(() => 0);
    while (time - start < 7200) {
      const now = await frame();
      const after = where();
      const ms = Math.max(now - time, 16);
      after.forEach((p, i) => {
        const moved = Math.hypot(p.x - before[i]!.x, p.y - before[i]!.y) / scale;
        top[i] = Math.max(top[i]!, moved / ms);
      });
      time = now;
      before = after;
    }
    return top;
  });
}

test("Glowy never jumps when he starts or stops talking, listening or thinking", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the small screen draws fast enough to catch a one-frame jump");
  // In drawing units (he is 300 tall) per millisecond.
  for (const speed of await fastestMoves(page)) expect(speed).toBeLessThan(FASTEST);
});

test("his arms hold still when a busy device starts a blend a moment late", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the small screen draws fast enough to catch a one-frame jump");
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const blend = animate.apply(this, args);
      blend.startTime = Number(document.timeline.currentTime) + 60;
      return blend;
    };
  });
  for (const speed of await fastestMoves(page)) expect(speed).toBeLessThan(FASTEST);
});
