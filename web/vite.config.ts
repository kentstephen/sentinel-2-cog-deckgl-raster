import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Project Pages site is served from /<repo>/.
  base: "/sentinel-2-cog-deckgl-raster/",
  plugins: [react()],
  worker: { format: "es" },
  server: { port: 5455, strictPort: true },
  // @developmentseed/geotiff worker pool uses top-level await.
  build: { target: "esnext" },
  // Pre-bundling rewrites `new URL("./worker.js", import.meta.url)` inside
  // `@developmentseed/geotiff/dist/pool/pool.js` to a path the optimizer
  // can't serve, so the decode worker pool fails to start and every tile
  // decode fails. Excluding keeps the original module URL intact.
  optimizeDeps: {
    exclude: ["@developmentseed/geotiff"],
  },
});
