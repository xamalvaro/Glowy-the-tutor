import { expect, test } from "@playwright/test";

test("start: the chosen option has a tick, and radios use roving tabindex with arrow keys", async ({
  page,
}) => {
  await page.goto("/preview?screen=start");
  const reading = page.getByRole("radio", { name: "Reading" });
  const math = page.getByRole("radio", { name: "Math" });
  await expect(reading).toHaveAttribute("tabindex", "0");
  await expect(math).toHaveAttribute("tabindex", "-1");
  const tick = await reading.evaluate((el) => getComputedStyle(el, "::before").content);
  expect(tick).toContain("✓");
  const unchosen = await math.evaluate((el) => getComputedStyle(el, "::before").content);
  expect(unchosen).not.toContain("✓");

  await reading.focus();
  await page.keyboard.press("ArrowRight");
  await expect(math).toBeChecked();
  await expect(math).toBeFocused();
  await expect(math).toHaveAttribute("tabindex", "0");
  await expect(reading).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("ArrowLeft");
  await expect(reading).toBeChecked();
  // The outfit group wraps round too.
  await page.getByRole("radio", { name: "Lyric writer" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Story mode" })).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Lyric writer" })).toBeChecked();
});

test("lesson: heading, status pill, no live captions, plain Glowy label", async ({ page }) => {
  await page.goto("/preview?screen=lesson-math");
  await expect(page.getByRole("heading", { level: 1, name: "Math night" })).toHaveCount(1);
  await expect(page.locator(".sub")).not.toHaveAttribute("aria-live", /.+/);
  await expect(page.locator(".status")).toHaveAttribute("role", "status");
  const label = await page.locator(".performer svg").getAttribute("aria-label");
  expect(label).toMatch(/^Glowy is \w+/);
  expect(label).not.toContain("looking");
});

test("forced colours: buttons, the help button and chosen options keep borders", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/preview?screen=start");
  for (const sel of [".btn.go", ".helpbtn", ".pick button"]) {
    const w = await page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).borderTopWidth);
    expect(parseFloat(w), sel).toBeGreaterThanOrEqual(2);
  }
  const outline = await page
    .getByRole("radio", { name: "Reading" })
    .evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(parseFloat(outline)).toBeGreaterThanOrEqual(3);
  await page.goto("/preview?screen=lesson-reading");
  const status = await page
    .locator(".status")
    .evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(parseFloat(status)).toBeGreaterThanOrEqual(2);
});
