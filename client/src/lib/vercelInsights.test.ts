import { describe, expect, it } from "vitest";
import { scrubInsightsUrl, vercelInsightsEnabled } from "./vercelInsights";

describe("Vercel insights", () => {
  it("is off by default and in development", () => {
    expect(vercelInsightsEnabled({ PROD: true })).toBe(false);
    expect(vercelInsightsEnabled({ PROD: false, VITE_VERCEL_ANALYTICS: "1" })).toBe(false);
    expect(vercelInsightsEnabled({ PROD: true, VITE_VERCEL_ANALYTICS: "1" })).toBe(true);
  });

  it("never sends query strings or hashes", () => {
    expect(scrubInsightsUrl("https://x.vercel.app/payment/return?ref=abc#top")).toBe("https://x.vercel.app/payment/return");
    expect(scrubInsightsUrl("/marketplace?search=rice")).toBe("/marketplace");
  });
});
