import { defineConfig, Plugin } from "vite";
import path from "path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Troca a API real (src/api.ts) pela API de demonstração que roda no navegador.
const demoApi: Plugin = {
  name: "demo-api",
  enforce: "pre",
  async resolveId(source, importer) {
    if (!importer || !/(^|\/)api\.ts$/.test(source)) return null;
    const resolved = path.resolve(path.dirname(importer), source);
    if (resolved === path.resolve(__dirname, "src/api.ts")) return path.resolve(__dirname, "src/demo/api.ts");
    return null;
  },
};

export default defineConfig({
  mode: "demo",
  plugins: [demoApi, react(), tailwindcss()],
  build: { outDir: "dist-demo", assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false },
});
