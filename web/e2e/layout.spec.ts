import { expect, test, type Page } from "@playwright/test";

const SIDEWAYS = { width: 839, height: 412 };

/** Android's font size setting makes every piece of text bigger. Do the same, by scaling each computed font size. */
async function scaleText(page: Page, factor: number) {
  await page.evaluate((f) => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * f}px`;
    }
  }, factor);
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

async function inView(page: Page, name: string | RegExp) {
  const box = await page.getByRole("button", { name }).first().boundingBox();
  expect(box, String(name)).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(SIDEWAYS.height);
}

test.describe("a phone on its side (839 x 412)", () => {
  test.use({ viewport: SIDEWAYS });

  test("lesson: the card, Glowy, the pill and all the buttons show without scrolling", async ({
    page,
  }) => {
    await page.goto("/preview?screen=lesson-math");
    await noSidewaysScroll(page);
    await expect(page.locator(".wall")).toBeInViewport();
    await expect(page.locator(".performer")).toBeInViewport();
    await expect(page.locator(".status")).toBeInViewport();
    await expect(page.locator(".crowdbox")).toBeInViewport();
    for (const name of ["Say it again", "Pause", "End", "Need help now?"]) {
      await inView(page, new RegExp(`^${name}`));
    }
    const card = await page.locator(".wall").boundingBox();
    const stage = await page.locator(".onstage").boundingBox();
    expect(card!.x).toBeLessThan(stage!.x);
  });

  test("start: Start the show is in reach, Glowy sits beside the ticket and the marquee hides", async ({
    page,
  }) => {
    await page.goto("/preview?screen=start");
    await noSidewaysScroll(page);
    await expect(page.locator(".marquee")).toBeHidden();
    await inView(page, "Start the show");
    const hero = await page.locator(".hero").boundingBox();
    const ticket = await page.locator(".ticket").boundingBox();
    expect(hero!.x + hero!.width).toBeLessThanOrEqual(ticket!.x + 1);
  });

  test("the first-visit ticket fits too", async ({ page }) => {
    await page.goto("/preview?screen=start");
    await page.getByRole("button", { name: "Start the show" }).click();
    await noSidewaysScroll(page);
    await inView(page, "Got it, start the show");
  });
});

test.describe("first visit", () => {
  test("explains the show once, then remembers", async ({ page }) => {
    await page.goto("/preview?screen=start");
    await page.getByRole("button", { name: "Start the show" }).click();
    await expect(page.getByRole("heading", { name: "How the show works" })).toBeVisible();
    await expect(
      page.getByText("Your browser will ask to use your microphone. Tap Allow."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Got it, start the show" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Start the show" }).click();
    await expect(page.getByRole("heading", { name: "How the show works" })).toHaveCount(0);
  });

  test("works when storage is blocked", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new Error("blocked");
        },
      });
    });
    await page.goto("/preview?screen=start");
    await page.getByRole("button", { name: "Start the show" }).click();
    await expect(page.getByRole("heading", { name: "How the show works" })).toBeVisible();
    await page.getByRole("button", { name: "Got it, start the show" }).click();
  });
});

test.describe("150% text", () => {
  for (const screen of ["start", "start-plan-math", "lesson-reading", "lesson-math"]) {
    test(`${screen}: nothing runs off the side, help stays whole and the chip clears it`, async ({
      page,
    }) => {
      await page.goto(`/preview?screen=${screen}`);
      await scaleText(page, 1.5);
      await noSidewaysScroll(page);
      const help = page.getByRole("button", { name: "Need help now?" });
      const helpBox = await help.boundingBox();
      const chipBox = await page.locator(".topbar .chip").boundingBox();
      expect(helpBox!.x + helpBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(helpBox!.height).toBeLessThan(70); // one line, not cut or stacked
      const apart =
        chipBox!.x + chipBox!.width <= helpBox!.x + 1 ||
        chipBox!.y + chipBox!.height <= helpBox!.y + 1 ||
        helpBox!.y + helpBox!.height <= chipBox!.y + 1;
      expect(apart).toBe(true);
    });
  }

  test("start: Start the show stays on screen without scrolling", async ({ page }) => {
    test.skip(page.viewportSize()!.width >= 900, "phone layout only");
    await page.goto("/preview?screen=start");
    await scaleText(page, 1.5);
    const b = await page.getByRole("button", { name: "Start the show" }).boundingBox();
    expect(b!.y + b!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });
});
