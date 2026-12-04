import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // the shared package is built to dist by the workspace build; Next bundles it for the browser
  transpilePackages: ["@foolproof/shared"],
};
export default config;
