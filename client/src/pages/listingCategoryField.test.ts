import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORY_MAX_LENGTH, listingCategoryOptions, NEW_CATEGORY_OPTION, normalizeNewCategory } from "./Dashboard";

const source = readFileSync(new URL("./Dashboard.tsx", import.meta.url), "utf8");
const field = source.slice(source.indexOf("function ListingCategoryField("), source.indexOf("function AdminDashboard() {"));

describe("officer listing category dropdown", () => {
  it("lists every category in use plus the current one, trimmed, unique and sorted", () => {
    const products = [{ category: "Vegetables" }, { category: " fruits " }, { category: "Grains" }, { category: "Vegetables" }, { category: null }, { category: "" }];
    expect(listingCategoryOptions(products, "Spices")).toEqual(["fruits", "Grains", "Spices", "Vegetables"]);
    expect(listingCategoryOptions([], "Root crops")).toEqual(["Root crops"]);
  });

  it("accepts a trimmed new category of 1 to 80 characters", () => {
    expect(normalizeNewCategory("  Herbs  ")).toBe("Herbs");
    expect(normalizeNewCategory("   ")).toBeNull();
    expect(normalizeNewCategory("x".repeat(CATEGORY_MAX_LENGTH))).toHaveLength(80);
    expect(normalizeNewCategory("x".repeat(CATEGORY_MAX_LENGTH + 1))).toBeNull();
  });

  it("is a labelled <select> that saves on change and is disabled while saving", () => {
    expect(source).not.toContain("admin-listing-categories");
    expect(source).not.toContain('list="admin-listing-categories"');
    expect(field).toContain("<label htmlFor={selectId}>Category</label>");
    expect(field).toContain("id={selectId}");
    expect(field).toContain("disabled={pending}");
    expect(field).toContain("if (value !== category) onSave(value");
    expect(field).toContain("<option value={NEW_CATEGORY_OPTION}>Add new category…</option>");
    expect(NEW_CATEGORY_OPTION).not.toBe("");
  });

  it("'Add new category…' reveals a labelled input with Save and Cancel using the same mutation", () => {
    expect(field).toContain("<label htmlFor={newId}>New category</label>");
    expect(field).toContain("maxLength={CATEGORY_MAX_LENGTH}");
    expect(field).toContain("disabled={pending || !nextCategory}");
    expect(field).toMatch(/>\s*Save\s*</);
    expect(field).toMatch(/>\s*Cancel\s*</);
    expect(source).toContain("onSave={(category, done) => setFulfillment.mutate({ productId: product.id, category }, { onSuccess: done })}");
    expect(source).toContain("categories={listingCategoryOptions(overview?.products ?? [], product.category)}");
  });

  it("keeps the controls inside the card (min-w-0, full-width, wrapping buttons)", () => {
    expect(field).toContain('className="w-full min-w-0 rounded-md border');
    expect(field).toContain('className="flex min-w-0 flex-wrap gap-2"');
  });
});
