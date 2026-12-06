import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOBILE_ORDER_BUTTON_CLEARANCE, MOBILE_ORDER_BUTTON_OFFSET } from "./mobileOrderButton";

const marketplace = readFileSync(new URL("../pages/Marketplace.tsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../components/AgriShell.tsx", import.meta.url), "utf8");

describe("marketplace floating order button tap target (axe target-size at 375px)", () => {
  it("sits above the mobile bottom nav instead of under it", () => {
    // AgriShell's mobile nav is 3.75rem + safe area tall and hidden from md up.
    expect(shell).toContain("pb-[calc(3.75rem+env(safe-area-inset-bottom))]");
    expect(MOBILE_ORDER_BUTTON_OFFSET).toContain("bottom-[calc(3.75rem+env(safe-area-inset-bottom)+0.75rem)]");
    expect(MOBILE_ORDER_BUTTON_OFFSET).toContain("md:bottom-5");
    expect(marketplace).toContain("fixed right-5 z-40 ${MOBILE_ORDER_BUTTON_OFFSET}");
    expect(marketplace).not.toContain("fixed bottom-5 right-5");
  });

  it("pads the listing grid on mobile so the last row clears the button", () => {
    expect(MOBILE_ORDER_BUTTON_CLEARANCE).toBe("pb-20 xl:pb-0");
    expect(marketplace).toContain("${canTrade ? MOBILE_ORDER_BUTTON_CLEARANCE : \"\"}");
  });
});
