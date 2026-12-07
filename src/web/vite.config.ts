import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * The API's port. It is read from the environment so the dev server and the API agree without the
 * port being written twice; `API_PORT` is what the API itself reads (see `src/api/src/config/config.ts`).
 */
const apiPort = process.env["API_PORT"] ?? "4000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    /**
     * Bind to the IPv4 loopback rather than the default `localhost`.
     *
     * On Windows, `localhost` resolves to the IPv6 loopback first, so the dev server ended up bound
     * to `[::1]:5173` only. Chrome, on the other hand, tries `127.0.0.1` first for `localhost` — so
     * the browser got `ERR_CONNECTION_REFUSED` while `curl http://[::1]:5173` worked fine. Binding
     * IPv4 explicitly puts the server where the browser actually looks.
     */
    host: "127.0.0.1",
    /**
     * The web app talks to the API at `/api` (see `API_BASE_URL` in `App.tsx`), but the API mounts
     * its routers at the root — `/auth`, `/batches`, `/weighing-session` and so on. The proxy
     * therefore **strips** the `/api` prefix on the way out, so the browser sees one origin and the
     * API sees the paths it actually serves.
     */
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
        /**
         * The stream route is a server-sent-event stream, and a proxy that buffers its response
         * would hold the frames until the stream ended — which is never. The buffer is turned off
         * for the event stream, so each frame reaches the browser as the station writes it.
         */
        configure: (proxy) => {
          proxy.on("proxyRes", (proxyRes) => {
            const contentType = proxyRes.headers["content-type"];
            if (
              contentType !== undefined &&
              contentType.includes("text/event-stream")
            ) {
              proxyRes.headers["x-accel-buffering"] = "no";
            }
          });
        },
      },
    },
  },
});
