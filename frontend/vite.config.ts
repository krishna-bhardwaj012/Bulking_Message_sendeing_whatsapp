import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [
    react({
      jsxImportSource: undefined,
    }),
  ],
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),                        // frontend src
      "@assets": resolve(__dirname, "../attached_assets"),   // assets folder
      "@shared": resolve(__dirname, "../backend/shared"),    // shared folder
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:5000",
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
  },
});
