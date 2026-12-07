import { defineConfig } from "@playwright/test";
import { config as loadEnv } from "dotenv";

/**
 * Production / local acceptance suite for every role (`pnpm e2e`).
 * Settings come from `.env.e2e` (gitignored) or the process environment (GitHub Actions secrets).
 *
 * Safety:
 * - Only the live AgriCoop site or a local server is allowed as the target.
 * - Traces and videos are OFF: Playwright traces record typed values, including passwords.
 * - Screenshots are taken explicitly by the spec, with emails/phones/addresses blurred first.
 */
loadEnv({ path: ".env.e2e", quiet: true });

const baseURL = process.env.E2E_BASE_URL ?? "";
const allowed = new Set(["agricoop-marketplace-final-capstone.vercel.app", "localhost", "127.0.0.1"]);
if (!baseURL || !allowed.has(new URL(baseURL).hostname)) {
  throw new Error("Set E2E_BASE_URL to https://agricoop-marketplace-final-capstone.vercel.app or a local server.");
}

export default defineConfig({
  testDir: "e2e-prod",
  outputDir: "e2e-results/playwright",
  timeout: 15 * 60_000,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "e2e-results/report.json" }]],
  use: {
    baseURL,
    channel: process.env.E2E_CHANNEL || "chrome",
    headless: process.env.CI ? true : process.env.E2E_HEADLESS === "1",
    viewport: { width: 1280, height: 900 },
    trace: "off",
    video: "off",
    screenshot: "off",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
  },
});
