import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const projectRoot = import.meta.dirname;
const classicScripts = [
  "Frontend/Dashboard/auth.js",
  "Frontend/Dashboard/dashboard-admin.js",
  "Frontend/Dashboard/dashboard-live-data.js",
  "Frontend/Dashboard/dashboard-modules.js",
  "Frontend/Dashboard/supabase-client.js",
  "Frontend/Dashboard/supabase-config.js",
  "Frontend/Login/login.js",
];

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        homepage: resolve(projectRoot, "Frontend/homepage/index.html"),
        login: resolve(projectRoot, "Frontend/Login/index.html"),
        dashboard: resolve(projectRoot, "Frontend/Dashboard/index.html"),
        store: resolve(projectRoot, "Frontend/Store/store.html"),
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
