/**
 * The floating "Your order" button on /marketplace (hidden from xl up).
 * Below md it sits above the mobile bottom nav (3.75rem + safe area, see AgriShell);
 * from md up there is no bottom nav.
 */
export const MOBILE_ORDER_BUTTON_OFFSET = "bottom-[calc(3.75rem+env(safe-area-inset-bottom)+0.75rem)] md:bottom-5";
/** Room under the listing grid so the last row's buttons scroll clear of that button. */
export const MOBILE_ORDER_BUTTON_CLEARANCE = "pb-20 xl:pb-0";
