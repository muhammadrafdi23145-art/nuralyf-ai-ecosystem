import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    if (process.env.NODE_ENV === "development") {
      return [
        {
          source: "/api/gateway/:path*",
          destination: "http://127.0.0.1:8000/api/gateway/:path*",
        },
        {
          source: "/api/orchestrator/:path*",
          destination: "http://127.0.0.1:8001/api/orchestrator/:path*",
        },
      ];
    }
    return [];
  },
};

export default nextConfig;