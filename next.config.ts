import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  experimental: { cpus: 2 },
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
