import { expect, test } from "@playwright/test";

const SCREENS = [
  "start",
  "start-plan-math",
  "lesson-reading",
  "lesson-math",
  "lesson-groups",
  "lesson-sentence",
  "lesson-serious",
  "lesson-lost",
  "lesson-soundcheck",
  "soundcheck",
  "soundcheck-resume",
  "soundcheck-mic",
  "start-guardian",
  "start-done",
  "start-packing",
  "end",
  "end-gentle",
  "end-silence",
];

for (const screen of SCREENS) {
  test(`${screen}: fits the width, no console errors, tap targets at least 44px`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`/preview?screen=${screen}`);
    await expect(page.getByRole("button", { name: "Need help now?" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    for (const button of await page.getByRole("button").all()) {
      const box = await button.boundingBox();
      if (box) expect(box.height, await button.innerText()).toBeGreaterThanOrEqual(44);
    }
    expect(errors).toEqual([]);
  });
}

test("help button opens the crisis lines and closes again", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Need help now?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link", { name: "Call 988" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /741741/ })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Call 911" })).toBeVisible();
  await dialog.getByRole("button", { name: "Back to the show" }).click();
  await expect(dialog).toBeHidden();
});

test("start screen: the subject changes the outfit choices", async ({ page }) => {
  await page.goto("/preview?screen=start");
  await expect(page.getByRole("radio", { name: "Lyric writer" })).toBeChecked();
  await page.getByRole("radio", { name: "Math" }).click();
  await expect(page.getByRole("radio", { name: "Dance numbers" })).toBeChecked();
  await expect(page.getByText("Glowy is an AI character Alvaro made for you.")).toBeVisible();
});

test("start screen with a plan: subject is fixed and its outfits are offered", async ({ page }) => {
  await page.goto("/preview?screen=start-plan-math");
  await expect(page.getByRole("radio", { name: "Reading" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Dance numbers" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Lyric writer" })).toHaveCount(0);
  await expect(page.getByText("adding to 20")).toBeVisible();
});

test("lesson: the end button asks once, and pause changes the status", async ({ page }) => {
  await page.goto("/preview?screen=lesson-reading");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "End", exact: true }).click();
  await expect(page.getByText("End the show?")).toBeVisible();
  await page.getByRole("button", { name: "Keep going" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await page.getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Yes, end it" }).click();
  await expect(page.getByRole("heading", { name: "That's a wrap!" })).toBeVisible();
});

test("lesson: LED wall shows the number line and captions; serious mode brings help forward", async ({
  page,
}) => {
  await page.goto("/preview?screen=lesson-math");
  await expect(page.getByRole("img", { name: /Number line from 0 to 20/ })).toBeVisible();
  await expect(page.getByText("5 Glowsticks lit")).toBeVisible();
  await page.goto("/preview?screen=lesson-serious");
  await expect(page.locator("main.serious")).toBeVisible();
  await expect(page.locator(".helpbtn.forward")).toBeVisible();
});

test("sound check on a small phone: the button covers none of the words", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const screen of ["soundcheck", "soundcheck-resume"]) {
    await page.goto(`/preview?screen=${screen}`);
    const go = await page.getByRole("button", { name: "Let's go" }).boundingBox();
    const note = await page.getByText("Your browser will ask to use your microphone").boundingBox();
    if (!go || !note) throw new Error("missing");
    expect(note.y + note.height).toBeLessThanOrEqual(go.y);
    expect(go.y + go.height).toBeLessThanOrEqual(740);
  }
});

test("sound check: nobody cheers when an answer lights a Glowstick", async ({ page }) => {
  await page.goto("/preview?screen=lesson-soundcheck");
  await expect(page.getByText("3 of 10 Glowsticks lit")).toBeVisible();
  await expect(page.locator(".show.lesson.cheer")).toHaveCount(0);
  await page.goto("/preview?screen=lesson-reading");
  await expect(page.locator(".show.lesson.cheer")).toHaveCount(1);
});
