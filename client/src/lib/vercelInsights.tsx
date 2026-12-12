import { Analytics, type BeforeSendEvent } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";

/**
 * Vercel Web Analytics + Speed Insights (free on Hobby). Off unless the build has
 * VITE_VERCEL_ANALYTICS=1: the scripts are served from the deployment itself
 * (/_vercel/...), which only exists once Analytics/Speed Insights are enabled in
 * the Vercel dashboard. Both are same-origin, so the CSP needs no change.
 */
export function vercelInsightsEnabled(env: Record<string, unknown> = import.meta.env): boolean {
  return env.PROD === true && env.VITE_VERCEL_ANALYTICS === "1";
}

/** Drop query strings and hashes (payment references, search terms) before anything is sent. */
export function scrubInsightsUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url.split(/[?#]/)[0];
  }
}

export function VercelInsights() {
  if (!vercelInsightsEnabled()) return null;
  return (
    <>
      <Analytics mode="production" beforeSend={(event: BeforeSendEvent) => ({ ...event, url: scrubInsightsUrl(event.url) })} />
      <SpeedInsights beforeSend={event => ({ ...event, url: scrubInsightsUrl(event.url) })} />
    </>
  );
}
