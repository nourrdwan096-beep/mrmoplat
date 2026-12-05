import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.DISABLE_HMR === 'true' && process.env.NODE_ENV === 'development'
    ? { distDir: '.next-dev' }
    : {}),
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  transpilePackages: ['motion'],
  webpack: (config, { dev }) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }

    if (!dev) {
      config.optimization = {
        ...config.optimization,
        concatenateModules: false,
      };
      config.resolve = {
        ...config.resolve,
        extensionAlias: {
          ...(config.resolve?.extensionAlias || {}),
          '.js': ['.ts', '.tsx', '.js'],
          '.jsx': ['.tsx', '.jsx'],
        },
      };
    }

    return config;
  },
};

export default nextConfig;
