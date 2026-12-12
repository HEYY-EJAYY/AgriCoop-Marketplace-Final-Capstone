import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

import type { Plugin } from "vite";

const supabaseUrl = process.env.VITE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/** Product photos and API data come from Supabase: open that connection early (LCP). */
const supabasePreconnect: Plugin = {
  name: "agricoop-supabase-preconnect",
  transformIndexHtml() {
    if (!/^https?:\/\//.test(supabaseUrl)) return [];
    const origin = new URL(supabaseUrl).origin;
    return [
      { tag: "link", attrs: { rel: "preconnect", href: origin, crossorigin: "" }, injectTo: "head-prepend" },
      { tag: "link", attrs: { rel: "dns-prefetch", href: origin }, injectTo: "head-prepend" },
    ];
  },
};

/**
 * The public pages people land on most (marketplace, product page) are lazy routes, so their code
 * used to start downloading only after the main script ran. Preload those route chunks (and the
 * chunks they import) from the HTML so they download alongside the main script (LCP).
 * React stays in the main chunk; nothing about chunking changes.
 */
const PRELOADED_ROUTES = ["client/src/pages/Marketplace.tsx", "client/src/pages/ProductDetails.tsx"];
const routePreload: Plugin = {
  name: "agricoop-route-preload",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(_html, ctx) {
      const bundle = ctx.bundle;
      if (!bundle) return [];
      const chunks = Object.values(bundle).filter((item): item is Extract<typeof item, { type: "chunk" }> => item.type === "chunk");
      const entry = chunks.find(chunk => chunk.isEntry);
      const alreadyLoaded = new Set([entry?.fileName, ...(entry?.imports ?? [])]);
      const files = new Set<string>();
      const visit = (fileName: string) => {
        if (alreadyLoaded.has(fileName) || files.has(fileName)) return;
        files.add(fileName);
        chunks.find(chunk => chunk.fileName === fileName)?.imports.forEach(visit);
      };
      for (const chunk of chunks) {
        const id = chunk.facadeModuleId?.replace(/\\/g, "/") ?? "";
        if (PRELOADED_ROUTES.some(route => id.endsWith(route))) visit(chunk.fileName);
      }
      return Array.from(files).map(fileName => ({ tag: "link", attrs: { rel: "modulepreload", crossorigin: "", href: `/${fileName}` }, injectTo: "head" as const }));
    },
  },
};

const plugins = [react(), tailwindcss(), supabasePreconnect, routePreload];

export default defineConfig({
  plugins,
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""),
    // Vercel Image Optimization only exists on Vercel deployments.
    "import.meta.env.VITE_IMAGE_OPTIMIZER": JSON.stringify(process.env.VERCEL ? "1" : ""),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        // Keep React in one graph. Splitting react vs radix/vendor caused
        // "Cannot read properties of undefined (reading 'forwardRef')" in production.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@supabase")) return "supabase";
          if (id.includes("lucide-react")) return "icons";
        },
      },
    },
  },
  server: {
    host: true,
    allowedHosts: ["localhost", "127.0.0.1"],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
