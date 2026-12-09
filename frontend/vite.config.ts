import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/",
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules") || id.endsWith("?raw")) return;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react-vendor";
          if (id.includes("node_modules/@supabase/")) return "supabase-vendor";
          if (id.includes("node_modules/pdf-lib/")) return "pdf-vendor";
          if (id.includes("node_modules/sql.js/")) return "sql-vendor";
          if (id.includes("node_modules/pptxgenjs/")) return "pptx-vendor";
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": "/src",
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api/, ""),
        configure: proxy => {
          proxy.on("error", (error: Error, request, response) => {
            if (!response || !("writeHead" in response) || response.headersSent || response.writableEnded) return;
            console.error(`[Kortexa API proxy] ${request.method} ${request.url}`, error);
            response.writeHead(503, { "Content-Type": "application/json" });
            response.end(JSON.stringify({ code: "EDGE_API_OFFLINE", error: "The local Edge API is unavailable. Start pnpm dev:edge and try again." }));
          });
        },
      },
    },
  },
});
