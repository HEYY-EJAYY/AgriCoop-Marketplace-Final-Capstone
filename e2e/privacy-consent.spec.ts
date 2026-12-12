import { expect, test } from "@playwright/test";

/**
 * Public, read-only checks (no sign-in, nothing submitted):
 * the draft privacy notice renders, the footer links to it and labels sample
 * data, and the sign-up form cannot be submitted without privacy consent.
 */
test("privacy notice renders with RA 10173 rights and a last-updated date", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page).toHaveTitle("Privacy notice | AgriCoop");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
  await expect(page.getByText(/Last updated/)).toBeVisible();
  await expect(page.getByText("Republic Act No. 10173")).toBeVisible();
});

test("footer links to the privacy notice and labels sample data", async ({ page }) => {
  await page.goto("/marketplace");
  const footer = page.getByTestId("site-footer");
  await expect(footer.getByRole("link", { name: "Privacy notice" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByTestId("sample-data-notice")).toContainText("sample data");
});

test("sign-up requires privacy consent before submitting", async ({ page }) => {
  await page.goto("/auth");
  await page.getByRole("button", { name: "New to AgriCoop? Create an account" }).click();
  const consent = page.locator('input[name="privacy-consent"]');
  await expect(consent).toBeVisible();
  await expect(consent).toHaveAttribute("required", "");
  expect(await consent.evaluate(el => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
  await expect(page.locator("form").getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy");
});
