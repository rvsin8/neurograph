import type { NextConfig } from 'next';

const config: NextConfig = {
  // The app has no server: every state it shows is computed in the browser.
  // A static export can be hosted anywhere and opened offline once loaded.
  output: 'export',
  reactStrictMode: true,
  agentRules: false,
  devIndicators: false,
  // Relative asset URLs let the export run from a sub-path.
  assetPrefix: process.env.NEUROGRAPH_ASSET_PREFIX || undefined,
};

export default config;
