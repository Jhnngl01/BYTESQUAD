import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const projectRoot = import.meta.dirname;
const classicScripts = [
  "Dashboard/auth.js",
  "Dashboard/dashboard-admin.js",
  "Dashboard/dashboard-live-data.js",
  "Dashboard/dashboard-modules.js",
  "Dashboard/supabase-client.js",
  "Dashboard/supabase-config.js",
  "Login/login.js",
];

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        homepage: resolve(projectRoot, "homepage/index.html"),
        login: resolve(projectRoot, "Login/index.html"),
        dashboard: resolve(projectRoot, "Dashboard/index.html"),
      },
    },
  },
  plugins: [
    {
      name: "copy-classic-scripts",
      apply: "build",
      generateBundle() {
        for (const file of classicScripts) {
          this.emitFile({
            type: "asset",
            fileName: file,
            source: readFileSync(resolve(projectRoot, file)),
          });
        }
      },
    },
  ],
});
