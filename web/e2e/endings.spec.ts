import { expect, test } from "@playwright/test";

test("gentle end: calm copy, no crowd or count, Show over, Close for now", async ({ page }) => {
  await page.goto("/preview?screen=end-gentle");
  await expect(page.getByRole("heading", { name: "Thank you for tonight" })).toBeVisible();
  await expect(page.getByText("Telling someone how you feel takes courage.")).toBeVisible();
  await expect(page.getByText("Show over")).toBeVisible();
  await expect(page.getByRole("button", { name: "Close for now" })).toBeVisible();
  await expect(page.getByRole("img", { name: /fans holding a lit lightstick/ })).toHaveCount(0);
  await expect(page.getByText(/Glowsticks lit/)).toHaveCount(0);
  await expect(page.getByText("That's a wrap!")).toHaveCount(0);
});

test("a finished show lights the real count, matching the win", async ({ page }) => {
  await page.goto("/preview?screen=end");
  await expect(page.getByText("You read 7 of 8 words")).toBeVisible();
  await expect(page.getByText("7 Glowsticks lit")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "7 of 8 fans holding a lit lightstick" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "See you tomorrow" })).toBeVisible();
});

test("the ticket after a finished show says today is done, and packing up is not an error", async ({
  page,
}) => {
  await page.goto("/preview?screen=start-done");
  await expect(page.getByRole("heading", { name: "Today's show is done!" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Do another show" })).toBeEnabled();
  await expect(page.getByText("Done for today")).toBeVisible();
  await expect(page.getByText(/20.min|Math night/)).toHaveCount(0); // nothing left to do
  await page.goto("/preview?screen=start-packing");
  await expect(page.getByText("Your show starts by itself")).toHaveCSS("color", "rgb(34, 20, 28)");
});

test("the end button matches the reason", async ({ page }) => {
  await page.goto("/preview?screen=end-silence");
  await expect(page.getByRole("button", { name: "Back to the start" })).toBeVisible();
});

test("serious help dialog closes with a calm blue button", async ({ page }) => {
  await page.goto("/preview?screen=end-gentle");
  await page.getByRole("button", { name: "Need help now?" }).click();
  const close = page.getByRole("button", { name: "Close and go back to Glowy" });
  await expect(close).toBeVisible();
  await expect(close).toHaveCSS("background-color", "rgb(127, 176, 232)");
  await close.click();
  await expect(close).toBeHidden();
});

test("normal help dialog keeps Back to the show", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Need help now?" }).click();
  await expect(page.getByRole("button", { name: "Back to the show" })).toBeVisible();
});

test("sign-in screen has Need help now? and a sentence-case ticket label", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Need help now?" })).toBeVisible();
  await expect(page.getByText("Admit one · Glowsticks fan seat")).toBeVisible();
  await expect(page.getByText("ADMIT ONE", { exact: true })).toHaveCount(0);
});
