import type { NextConfig } from 'next';

import { execFileSync } from 'node:child_process';

function revision() {
  const archive = '$Format:%H$';
  if (/^[a-f0-9]{40}$/.test(archive)) return archive;
  try {
    const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim();
    return git('rev-parse', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'next.config.ts', 'package*.json') ? '-modified' : '');
  } catch {
    return 'unknown';
  }
}

const config: NextConfig = {
  // The app has no server: every state it shows is computed in the browser.
  // A static export can be hosted anywhere.
  env: { NEXT_PUBLIC_REVISION: revision(), NEXT_PUBLIC_RELEASE: process.env.npm_package_version ?? 'unknown' },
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
