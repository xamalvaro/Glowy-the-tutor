import { expect, test } from "@playwright/test";
import { listenToMusic, musicLevel } from "./listen";

const HEARD = 0.01;
const SILENT = 0.0005;

test("music plays on the start screen; the switch stops it and is remembered", async ({ page }) => {
  await listenToMusic(page);
  await page.goto("/preview?screen=start");
  const music = page.getByRole("switch", { name: "Music" });
  await expect(music).toBeChecked();
  await page.getByText("GLOW UP TOUR").click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(HEARD);

  await music.click();
  await expect(music).not.toBeChecked();
  await expect.poll(() => musicLevel(page)).toBeLessThan(SILENT);

  await page.reload();
  await expect(music).not.toBeChecked();
  await page.getByText("GLOW UP TOUR").click();
  await page.waitForTimeout(1500);
  expect(await musicLevel(page)).toBeLessThan(SILENT);

  await music.click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(HEARD);
});

test("music goes quiet while the crisis lines are open", async ({ page }) => {
  await listenToMusic(page);
  await page.goto("/preview?screen=start");
  await page.getByText("GLOW UP TOUR").click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(HEARD);
  await page.getByRole("button", { name: "Need help now?" }).click();
  await expect.poll(() => musicLevel(page)).toBeLessThan(SILENT);
  await page.getByRole("button", { name: "Back to the show" }).click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(HEARD);
});

test("music only plays on a happy ending", async ({ page }) => {
  await listenToMusic(page);
  await page.goto("/preview?screen=end");
  await page.getByText("ENCORE!").click();
  await expect.poll(() => musicLevel(page)).toBeGreaterThan(HEARD);
  await page.goto("/preview?screen=end-gentle");
  await page.getByRole("heading", { name: "Thank you for tonight" }).click();
  await page.waitForTimeout(1500);
  expect(await musicLevel(page)).toBeLessThan(SILENT);
});

test("the music switch is a full tap target and the top bar stays inside the screen", async ({
  page,
}) => {
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 800 });
    for (const screen of ["start", "soundcheck", "end"]) {
      await page.goto(`/preview?screen=${screen}`);
      const music = await page.getByRole("switch", { name: "Music" }).boundingBox();
      expect(music!.height, `${screen} ${width}`).toBeGreaterThanOrEqual(44);
      expect(music!.width, `${screen} ${width}`).toBeGreaterThanOrEqual(44);
      const help = await page.getByRole("button", { name: "Need help now?" }).boundingBox();
      expect(help!.x + help!.width, `${screen} ${width}`).toBeLessThanOrEqual(width);
      // At 320 the help button may drop to its own line; from 360 it shares the bar.
      if (width < 360) continue;
      expect(
        Math.abs(help!.y + help!.height / 2 - (music!.y + music!.height / 2)),
        `${screen} ${width}`,
      ).toBeLessThan(4);
    }
  }
});
