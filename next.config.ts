import type { NextConfig } from "next";

const buildWorkers = Number(process.env.NEXT_BUILD_CPUS) > 0 ? Math.floor(Number(process.env.NEXT_BUILD_CPUS)) : undefined;

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // the user guide reads its Markdown at runtime: ship it with the standalone build
  outputFileTracingIncludes: { "/wiki/**": ["./content/wiki/**/*"] },
  // the Docker build skips the type check (CI runs it) – see Dockerfile, build arg TYPECHECK
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_TYPECHECK === "1" },
  experimental: {
    // fewer build workers need less memory: the Docker build uses 1 (fits a 2 GB server), see Dockerfile
    ...(buildWorkers ? { cpus: buildWorkers } : {}),
    serverActions: { bodySizeLimit: "25mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // the service worker must always be fetched fresh, or devices keep an old one for a day
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
