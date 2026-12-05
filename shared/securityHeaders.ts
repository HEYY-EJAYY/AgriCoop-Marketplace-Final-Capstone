/**
 * Content-Security-Policy for the AgriCoop web app. The same string is written to vercel.json
 * (see securityHeaders.test.ts, which keeps the two in sync).
 *
 * - Scripts: own origin only. The one inline handler (font stylesheet onload="this.media='all'")
 *   is allowed by its hash, not by 'unsafe-inline'.
 * - Styles: own origin, Google Fonts CSS, and inline styles (React style props and the chart
 *   component's generated <style>).
 * - Supabase (*.supabase.co): API, Auth, Storage images and Realtime websockets; the wildcard
 *   also covers a staging project.
 */
export const FONT_ONLOAD_HASH = "'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='";

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-hashes' ${FONT_ONLOAD_HASH}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.supabase.co",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "report-uri /api/csp-report",
].join("; ");
