import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: "http://localhost:3100",
    // Set PW_CHROME_PATH to use an installed Chrome instead of Playwright's download.
    launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {},
  },
  webServer: {
    command: "export GLOWY_PREVIEW=1; npm run build && npx next start -p 3100",
    port: 3100,
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    { name: "android-phone", use: { ...devices["Pixel 7"] } },
    {
      name: "macbook",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
