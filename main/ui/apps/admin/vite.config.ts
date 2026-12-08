import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/admin/",
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    port: 5174,
    host: "127.0.0.1",
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd())],
    },
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
});
