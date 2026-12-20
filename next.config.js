/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";
import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import("next").NextConfig} */
const config = {
  // Reduce peak memory during Vercel/CI builds (avoids OOM retries).
  experimental: {
    webpackMemoryOptimizations: true,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://upload-widget.cloudinary.com https://widget.cloudinary.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://avatars.githubusercontent.com https://github.com https://lh3.googleusercontent.com https://s.gravatar.com https://res.cloudinary.com",
              "media-src 'self' blob: https://res.cloudinary.com",
              "font-src 'self' data:",
              "connect-src 'self' https://*.auth0.com https://api.github.com https://api.stripe.com https://*.sentry.io https://*.ingest.sentry.io https://api.cloudinary.com https://res.cloudinary.com https://generativelanguage.googleapis.com",
              "frame-src 'self' https://*.auth0.com https://js.stripe.com https://hooks.stripe.com https://widget.cloudinary.com",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
  webpack: (webpackConfig, { dev, nextRuntime }) => {
    if (!dev) {
      // PackFileCacheStrategy "Serializing big strings" can spike memory on small builders.
      webpackConfig.cache = false;
    }
    // Auth0 DPoP lazily imports Node crypto. Edge runtime skips that path.
    if (nextRuntime === "edge") {
      webpackConfig.resolve.fallback = {
        ...webpackConfig.resolve.fallback,
        crypto: false,
      };
    }
    return webpackConfig;
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "github.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "s.gravatar.com",
      },
    ],
  },
};

// Skip Sentry's webpack/turbo wrapper in `next dev` — its boolean
// `compiler.define` values and tunnel rewrites can break Turbopack chunk URLs
// ("can't infer type of chunk from URL <id>"). Production builds still wrap.
const sentryOptions = {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "gitwork-ac",
  project: "javascript-nextjs",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser envelopes through Next.js so ad blockers do not drop client events.
  tunnelRoute: "/monitoring",

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  },
};

export default process.env.NODE_ENV === "development"
  ? config
  : withSentryConfig(config, sentryOptions);
