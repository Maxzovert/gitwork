import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    DATABASE_URL: z.string().url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_URL: z.string().url().optional(),
    GITHUB_TOKEN: z.string().optional(),
    /** Direct GitHub OAuth App (login + repo API). Not Auth0 social. */
    GITHUB_CLIENT_ID: z.string().min(1).optional(),
    GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
    /** 64-char hex (32 bytes) used for AES-256-GCM of user API tokens */
    TOKEN_ENCRYPTION_KEY: z.string().min(32).optional(),
    /** HS256 secret for gitwork_session JWTs (prefer dedicated; ≥32 chars). */
    APP_SESSION_SECRET: z.string().min(32).optional(),
    /** Server pepper for email/password hashes. bcrypt adds the per-user salt. */
    PASSWORD_PEPPER: z.string().min(32).optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
    /** Upstash Redis REST (rate limits, locks, oauth state, session cache). */
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    /** Claude Sonnet for Pro/Plus code review. Missing key falls back to Gemini. */
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().min(1).optional(),
    /** Voyage embeddings for new Pro/Plus repos, and reranking. */
    VOYAGE_API_KEY: z.string().min(1).optional(),
    VOYAGE_EMBED_MODEL: z.string().min(1).optional(),
    VOYAGE_RERANK_MODEL: z.string().min(1).optional(),
    /** Bearer token for /api/cron/sweep-jobs. */
    CRON_SECRET: z.string().min(16).optional(),
    /** Resend transactional email (optional in local/dev) */
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Verified sender, e.g. Gitwork <onboarding@resend.dev> or your domain */
    EMAIL_FROM: z.string().min(3).optional(),
  },

  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {
    // NEXT_PUBLIC_CLIENTVAR: z.string(),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    APP_URL: process.env.APP_URL,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY,
    APP_SESSION_SECRET: process.env.APP_SESSION_SECRET,
    PASSWORD_PEPPER: process.env.PASSWORD_PEPPER,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
    VOYAGE_API_KEY: process.env.VOYAGE_API_KEY,
    VOYAGE_EMBED_MODEL: process.env.VOYAGE_EMBED_MODEL,
    VOYAGE_RERANK_MODEL: process.env.VOYAGE_RERANK_MODEL,
    CRON_SECRET: process.env.CRON_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});
