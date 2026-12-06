import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./DashboardAnalytics.tsx", import.meta.url), "utf8");
const start = source.indexOf("function Donut");
const donut = source.slice(start, start + 1600);

describe("dashboard donut accessibility", () => {
  it("hides the unlabeled Recharts sectors and keeps a text summary", () => {
    expect(donut).toMatch(/<div aria-hidden="true">\s*<ResponsiveContainer/);
    expect(donut).toContain('<figcaption className="sr-only">{summary}</figcaption>');
  });

  it("keeps the Pie layer out of the tab order inside the aria-hidden wrapper (axe aria-hidden-focus)", () => {
    expect(donut).toMatch(/<Pie [^>]*rootTabIndex=\{-1\}/);
  });
});

describe("single page h1", () => {
  for (const page of ["Activity", "OrderDetail", "Reports", "AuditLogs"]) {
    it(`${page} leaves the h1 to the shell header`, () => {
      const pageSource = readFileSync(new URL(`../../pages/${page}.tsx`, import.meta.url), "utf8");
      expect(pageSource).not.toMatch(/<h1[\s>]/);
    });
  }
});

describe("text contrast on messages and dashboards", () => {
  const failing = /text-\[#(66766b|647568|6e7d73|728076|637568|78907d|647365|4e8257|6d9852|5d8a5e|638947|4c834d|68924d)\]/;
  for (const file of ["../../pages/Messages.tsx", "../../pages/Dashboard.tsx", "../AgriShell.tsx"]) {
    it(`${file} has no text colours below 4.5:1`, () => {
      expect(readFileSync(new URL(file, import.meta.url), "utf8")).not.toMatch(failing);
    });
  }
});
