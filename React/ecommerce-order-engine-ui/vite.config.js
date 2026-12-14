
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const backendTarget =
    env.DEV_API_PROXY_TARGET || "http://localhost:8080";

  return {
    plugins: [react()],

    server: {
      port: 5173,

      proxy: {
        "/api": {
          target: backendTarget,
          changeOrigin: true,
          secure: true,
        },

        "/oauth2": {
          target: backendTarget,
          changeOrigin: true,
          secure: true,
        },

        "/login/oauth2": {
          target: backendTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
  };
});
