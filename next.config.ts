import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is built into plain files in dist/, which Cloudflare serves for free.
  // Not out/: exporting empties its folder, and the standalone game builds live there.
  output: "export",
  distDir: process.env.NODE_ENV === "production" ? "dist" : ".next",
  typedRoutes: true,
  images: {
    unoptimized: true,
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
