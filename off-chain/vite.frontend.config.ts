import { resolve } from "node:path";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// BayarAman preprod frontend. `just frontend` serves frontend/ on
// http://localhost:5173; VITE_PROVIDER_KEY may be prefilled from the repo
// root .env.local (see ../.env.example), or pasted into the page.
export default defineConfig({
  root: resolve(__dirname, "frontend"),
  envDir: resolve(__dirname, ".."),
  server: { port: 5173 },
  // MeshJS pulls in a few Node builtins (crypto, stream, buffer).
  plugins: [nodePolyfills({ globals: { Buffer: true, process: true } })],
});
