import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRIVACY_REQUEST_HREF, SUPPORT_CATEGORIES, initialSupportCategory } from "./supportCategories";

describe("support categories", () => {
  it("offers a Privacy category", () => {
    expect(SUPPORT_CATEGORIES.map(option => option.label)).toContain("Privacy");
  });

  it("preselects privacy from the privacy-notice link", () => {
    expect(initialSupportCategory(new URL(PRIVACY_REQUEST_HREF, "http://x").search)).toBe("privacy");
  });

  it("falls back to general for missing or unknown categories", () => {
    expect(initialSupportCategory("")).toBe("general");
    expect(initialSupportCategory("?category=<script>")).toBe("general");
  });
});

describe("privacy notice wording", () => {
  const source = readFileSync(new URL("../pages/Privacy.tsx", import.meta.url), "utf8");

  it("has no remaining placeholders or draft banner, and shows its last-updated date", () => {
    expect(source).not.toMatch(/\[[^\]]*(to be (added|confirmed))[^\]]*\]/i);
    expect(source).not.toMatch(/Draft for review/i);
    expect(source).toContain("PRIVACY_LAST_UPDATED");
  });

  it("states the agreed retention periods and reply time without an email address", () => {
    expect(source).toContain("within 30 days");
    expect(source).toContain("up to 5 years");
    expect(source).toContain("We aim to reply within 15 days.");
    expect(source).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });
});
