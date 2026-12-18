import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The floating dev badge covers the sider footer in screenshots compared with reference/screenshots.
  devIndicators: false,
  // antd + AG Grid are client-heavy; keep defaults simple (no cacheComponents) until a page needs it.
};

export default nextConfig;
