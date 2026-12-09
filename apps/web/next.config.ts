import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone for the Docker image.
  output: "standalone",
  // Monorepo: trace files from the repo root so shared packages/* are included.
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // Temporary share links for testing with friends: Tailscale Funnel
      // (<machine>.<tailnet>.ts.net) and Cloudflare quick tunnels (<random>.trycloudflare.com).
      // Those proxies may report a different host to the server than the browser's address
      // bar, which Next.js would reject as a cross-site form post. Session cookies are
      // SameSite=lax, so another site on these domains still can't post as a signed-in user.
      // Replace with the real domain at launch.
      allowedOrigins: ["**.ts.net", "*.trycloudflare.com"],
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
