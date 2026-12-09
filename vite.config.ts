// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, type Plugin } from "vite";

function youtubeSearchDevPlugin(): Plugin {
  return {
    name: "youtube-search-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/youtube/search", async (req, res, next) => {
        if (req.method !== "GET") {
          res.statusCode = 405;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ success: false, results: [], error: "Method not allowed" }));
          return;
        }
        try {
          const url = new URL(req.url || "/", "http://localhost");
          const query = url.searchParams.get("q") || "";
          const limit = parseInt(url.searchParams.get("limit") || "12", 10);
          const env = loadEnv(server.config.mode, process.cwd(), "");
          const rawKey = (env["YOUTUBE_API_KEY"] || process.env["YOUTUBE_API_KEY"] || "").trim();
          const apiKey = rawKey.replace(/^["']|["']$/g, "");
          const mod = await server.ssrLoadModule("/src/lib/youtubeService.server.ts");
          const result = await mod.searchYouTubeServer(query, limit, apiKey);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [youtubeSearchDevPlugin()],
  },
});
