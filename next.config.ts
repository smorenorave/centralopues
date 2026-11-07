import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next-production-v2",
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  serverExternalPackages: ["pdf-parse", "xlsx"],
  productionBrowserSourceMaps: false,
  outputFileTracingIncludes: {
    "/api/catalog/pdf": ["./node_modules/@fontsource/noto-sans/files/noto-sans-latin-*-normal.woff"],
  },
};

export default nextConfig;
