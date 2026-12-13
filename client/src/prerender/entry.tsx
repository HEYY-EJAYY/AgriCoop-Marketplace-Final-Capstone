/**
 * Build-time prerender of the public, data-free pages (home, about, privacy, terms) so their HTML
 * paints before any JavaScript runs (mobile LCP). Rendered signed-out with no data; on load the SPA
 * replaces this markup with the live React tree (createRoot, not hydration), so it never needs to match.
 * Used only by scripts/prerender.mjs after `vite build`.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { renderToString } from "react-dom/server";
import superjson from "superjson";
import { Router } from "wouter";
import { trpc } from "@/lib/trpc";
import Home from "@/pages/Home";
import About from "@/pages/About";
import Privacy from "@/pages/Privacy";
import Terms from "@/pages/Terms";

export const PRERENDER_PAGES = { "/": Home, "/about": About, "/privacy": Privacy, "/terms": Terms } as const;

export function render(path: keyof typeof PRERENDER_PAGES): string {
  const Page = PRERENDER_PAGES[path];
  // Queries never run during renderToString; this client only satisfies the providers.
  const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  const trpcClient = trpc.createClient({ links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })] });
  return renderToString(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <Router ssrPath={path}>
          <Page />
        </Router>
      </QueryClientProvider>
    </trpc.Provider>,
  );
}
