import type { NextConfig } from 'next';

const config: NextConfig = {
  // The app has no server: every state it shows is computed in the browser.
  // A static export can be hosted anywhere and opened offline once loaded.
  output: 'export',
  reactStrictMode: true,
  devIndicators: false,
  // Keep the toolchain from writing its own files into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Set when the export is served from somewhere other than the site root.
  assetPrefix: process.env.NEUROGRAPH_ASSET_PREFIX || undefined,
};

export default config;
