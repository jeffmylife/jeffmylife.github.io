import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  headers: () => [
    {
      source: "/nocturne.html",
      headers: [
        { key: "Content-Disposition", value: 'attachment; filename="nocturne.html"' },
        { key: "X-Robots-Tag", value: "noindex" },
      ],
    },
    {
      source: "/ashen-vespers.html",
      headers: [
        { key: "Content-Disposition", value: 'attachment; filename="ashen-vespers.html"' },
        { key: "X-Robots-Tag", value: "noindex" },
      ],
    },
  ],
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
