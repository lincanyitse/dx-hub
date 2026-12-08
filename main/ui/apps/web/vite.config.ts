import path from "node:path";
import { fileURLToPath } from "node:url";

import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, searchForWorkspaceRoot } from "vite";

const workspaceRoot = searchForWorkspaceRoot(path.dirname(fileURLToPath(import.meta.url)));

export default defineConfig({
  plugins: [reactRouter()],
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    port: 5173,
    host: "127.0.0.1",
    fs: {
      allow: [workspaceRoot],
    },
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
  ssr: {
    noExternal: [/^@dx-hub\//],
  },
});
