import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    minify: true,
    outDir: "dist-export",
    lib: {
      entry: "src/export-entry.jsx",
      name: "AtelierApp",
      formats: ["iife"],
      fileName: () => "atelier-runtime.js",
      cssFileName: "atelier-runtime",
    },
    emptyOutDir: true,
  },
});
