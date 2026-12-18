import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // antd + AG Grid are client-heavy; keep defaults simple (no cacheComponents) until a page needs it.
};

export default nextConfig;
