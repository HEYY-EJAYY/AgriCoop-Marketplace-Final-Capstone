import { expect, test, type Page } from "@playwright/test";

/**
 * Regression: Cooperative Officer > Products & Listings cards.
 * Controls (Fulfillment select, Category input, Hide, Delete) must stay inside
 * their own card at every width, and same-name listings must show a
 * distinguishing identity line (variety · price · seller · listing id).
 * Credentials come only from process env (never logged). Missing vars → skip.
 * Env vars: QA8_OFFICER_EMAIL / QA8_OFFICER_PASSWORD.
 */
const officerEmail = process.env.QA8_OFFICER_EMAIL?.trim() ?? "";
const officerPassword = process.env.QA8_OFFICER_PASSWORD?.trim() ?? "";
const hasOfficerCreds = Boolean(officerEmail && officerPassword);

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/auth");
  await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 30_000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await page.waitForURL(url => !url.pathname.startsWith("/auth"), { timeout: 45_000 });
}

for (const width of [360, 768, 1280, 1920]) {
  test(`officer listing cards keep controls inside the card at ${width}px`, async ({ page }, testInfo) => {
    test.skip(!hasOfficerCreds, "Missing QA8_OFFICER_EMAIL / QA8_OFFICER_PASSWORD");
    testInfo.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, officerEmail, officerPassword);
    await page.goto("/dashboard?section=products");
    const cards = page.getByTestId("admin-listing-card");
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });

    const overflow = await page.evaluate(() => {
      const problems: string[] = [];
      for (const card of document.querySelectorAll<HTMLElement>('[data-testid="admin-listing-card"]')) {
        const box = card.getBoundingClientRect();
        for (const control of card.querySelectorAll<HTMLElement>("select, input, button")) {
          const r = control.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.left < box.left - 1 || r.right > box.right + 1) {
            problems.push(`${control.tagName} ${control.getAttribute("aria-label") ?? control.textContent?.trim() ?? ""}`);
          }
        }
      }
      return problems;
    });
    expect(overflow).toEqual([]);
    await expect(cards.first()).toContainText(/Listing #\d+/);
  });
}
