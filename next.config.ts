import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  experimental: { cpus: 2 },
  trailingSlash: true,
  images: { unoptimized: true },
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
