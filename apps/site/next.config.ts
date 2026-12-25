import type { NextConfig } from 'next';

/**
 * Static pages only (FRONTEND.md §4.2): `next build` writes plain HTML to
 * `out/`, with no server, cookies or tracking.
 */
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  // Workspace packages are TypeScript sources.
  transpilePackages: ['@evully/legal', '@evully/domain'],
  poweredByHeader: false,
};

export default config;
