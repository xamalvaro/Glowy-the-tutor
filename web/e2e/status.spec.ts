import { expect, test } from "@playwright/test";

test("lesson start: a time bar and no zero count", async ({ page }) => {
  await page.goto("/preview?screen=lesson-groups");
  await expect(page.getByText("Show time")).toBeVisible();
  await expect(page.getByText("Get one right to light a Glowstick")).toBeVisible();
  await expect(page.getByText(/0 of 8/)).toHaveCount(0);
});

test("paused: a card on the wall, no Say it again, a big Resume", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused. Take your time.")).toBeVisible();
  await expect(page.getByText("Your mic is off.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Say it again" })).toHaveCount(0);
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toHaveCSS("background-color", "rgb(255, 90, 110)");
  await resume.click();
  await expect(page.getByRole("button", { name: "Say it again" })).toBeVisible();
});

test("no signal: says so instead of Your turn, and End looks like a working button", async ({
  page,
}) => {
  await page.goto("/preview?screen=lesson-lost");
  await expect(page.locator(".onstage .status")).toHaveText("Lost the signal, hang on…");
  await expect(page.getByRole("button", { name: "End", exact: true })).toHaveCSS("opacity", "1");
});

test("after the warning the chip counts min left, with no bar", async ({ page }) => {
  await page.goto("/preview?screen=lesson-math");
  await expect(page.getByText("2 min left")).toBeVisible();
  await expect(page.getByText("Show time")).toHaveCount(0);
});
