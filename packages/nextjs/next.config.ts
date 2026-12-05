import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "../.."),
  reactStrictMode: true,
  devIndicators: false,
  typescript: {
    ignoreBuildErrors: process.env.NEXT_PUBLIC_IGNORE_BUILD_ERROR === "true",
  },
  eslint: {
    ignoreDuringBuilds: process.env.NEXT_PUBLIC_IGNORE_BUILD_ERROR === "true",
  },
  webpack: (config, { dev }) => {
    config.resolve.fallback = { fs: false, net: false, tls: false };
    // RainbowKit → wagmi → Base account → @coinbase/cdp-sdk 1.64 imports the @x402/* payment packages, which it
    // lists as OPTIONAL peers (so npm never installs them) yet imports anyway. Webpack then fails every page on the
    // unresolvable import. Docket never makes x402 payments, so each family (and its subpaths) resolves to an empty
    // module. Remove this once cdp-sdk stops importing optional peers.
    config.resolve.alias = {
      ...config.resolve.alias,
      ...Object.fromEntries(["core", "evm", "svm", "extensions", "express", "fetch"].map(p => [`@x402/${p}`, false])),
    };
    config.externals.push("pino-pretty", "lokijs", "encoding");
    if (dev) {
      config.watchOptions = {
        followSymlinks: true,
      };
      config.snapshot = { ...(config.snapshot as object), managedPaths: [] };
    }
    return config;
  },
};

module.exports = nextConfig;
