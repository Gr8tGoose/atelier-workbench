import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: { port: 4390, proxy: { "/api": "http://127.0.0.1:4391" } },
  build: { outDir: "dist" },
});
