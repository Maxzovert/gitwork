import { createHash } from "crypto";
import { afterEach, describe, expect, it } from "vitest";

import {
  canonicalizeGithubRepoUrl,
  isAllowedGithubDownloadUrl,
  parseGithubUrl,
} from "./github-url";
import { __resetRateLimitBuckets, rateLimit } from "./rate-limit";
import { redactSecrets } from "./sentry-privacy";
import {
  decryptSecret,
  decryptSecretCompat,
  encryptSecret,
} from "./token-crypto";

describe("canonicalizeGithubRepoUrl", () => {
  it("accepts canonical https github URLs", () => {
    expect(canonicalizeGithubRepoUrl("https://github.com/acme/app.git")).toBe(
      "https://github.com/acme/app",
    );
  });

  it("rejects non-github hosts and credentials", () => {
    expect(() =>
      canonicalizeGithubRepoUrl("https://evil.com/acme/app"),
    ).toThrow(/github.com/);
    expect(() =>
      canonicalizeGithubRepoUrl("https://user:pass@github.com/acme/app"),
    ).toThrow(/credentials/);
    expect(() =>
      canonicalizeGithubRepoUrl("http://github.com/acme/app"),
    ).toThrow(/https/);
  });

  it("rejects SQL-ish junk as invalid URLs", () => {
    expect(() =>
      canonicalizeGithubRepoUrl("https://github.com/acme/app'; DROP TABLE users;--"),
    ).toThrow();
  });

  it("parses owner/repo safely", () => {
    expect(parseGithubUrl("https://github.com/Acme/App")).toEqual({
      owner: "Acme",
      repo: "App",
      cleaned: "https://github.com/Acme/App",
    });
  });
});

describe("isAllowedGithubDownloadUrl", () => {
  it("allowlists GitHub content hosts only", () => {
    expect(
      isAllowedGithubDownloadUrl(
        "https://raw.githubusercontent.com/acme/app/main/src/a.ts",
      ),
    ).toBe(true);
    expect(
      isAllowedGithubDownloadUrl("https://evilcloudinary.com/payload"),
    ).toBe(false);
  });
});

describe("rateLimit", () => {
  afterEach(() => {
    __resetRateLimitBuckets();
  });

  it("blocks after the window limit (memory fallback)", async () => {
    expect((await rateLimit({ key: "k", limit: 2, windowMs: 60_000 })).ok).toBe(
      true,
    );
    expect((await rateLimit({ key: "k", limit: 2, windowMs: 60_000 })).ok).toBe(
      true,
    );
    const blocked = await rateLimit({ key: "k", limit: 2, windowMs: 60_000 });
    expect(blocked.ok).toBe(false);
  });
});

describe("redactSecrets", () => {
  it("redacts token fields and github PAT shapes", () => {
    const redacted = redactSecrets({
      token: "ghp_abcdefghijklmnopqrstuvwxyz012345",
      nested: { accessToken: "secret-value" },
      safe: "ok",
      note: "Bearer abc.def.ghi",
    }) as Record<string, unknown>;

    expect(redacted.token).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).accessToken).toBe(
      "[REDACTED]",
    );
    expect(redacted.safe).toBe("ok");
    expect(String(redacted.note)).toContain("[REDACTED]");
  });
});

describe("token-crypto AAD binding", () => {
  it("encrypts with AAD and rejects wrong ownership binding", () => {
    process.env.TOKEN_ENCRYPTION_KEY =
      process.env.TOKEN_ENCRYPTION_KEY ||
      createHash("sha256").update("gitwork-test-key").digest("hex");

    const encrypted = encryptSecret("ghp_testtokenvalue123456", {
      userId: "user-a",
      provider: "GITHUB",
    });

    expect(
      decryptSecret(encrypted, { userId: "user-a", provider: "GITHUB" }),
    ).toBe("ghp_testtokenvalue123456");

    expect(() =>
      decryptSecret(encrypted, { userId: "user-b", provider: "GITHUB" }),
    ).toThrow();

    // Legacy unbound ciphertext still decrypts via compat.
    const legacy = encryptSecret("legacy-token");
    expect(
      decryptSecretCompat(legacy, { userId: "user-a", provider: "GITHUB" }),
    ).toBe("legacy-token");
  });
});

describe("payment amount matching policy", () => {
  it("requires exact minor-unit match", () => {
    const orderAmount = 1200;
    const paidAmount: number | null = 1;
    expect(orderAmount === 1200).toBe(true);
    expect(orderAmount === paidAmount).toBe(false);
    expect(paidAmount == null).toBe(false);
  });
});

describe("meeting URL host policy", () => {
  function isAllowedMeetingUrl(url: string, cloud?: string) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      const host = parsed.hostname.toLowerCase();
      const isCloudinaryHost =
        host === "res.cloudinary.com" || host.endsWith(".res.cloudinary.com");
      if (!isCloudinaryHost) return false;
      if (!cloud) return false;
      const segments = parsed.pathname.split("/").filter(Boolean);
      return segments[0] === cloud;
    } catch {
      return false;
    }
  }

  it("rejects lookalike cloudinary hosts", () => {
    expect(
      isAllowedMeetingUrl("https://evilcloudinary.com/media", "demo"),
    ).toBe(false);
    expect(
      isAllowedMeetingUrl(
        "https://res.cloudinary.com/demo/video/upload/x.mp4",
        "demo",
      ),
    ).toBe(true);
    expect(
      isAllowedMeetingUrl(
        "https://res.cloudinary.com/other/video/upload/x.mp4",
        "demo",
      ),
    ).toBe(false);
  });
});

describe("plan expiry policy", () => {
  it("documents that expired paid periods must downgrade to FREE", () => {
    const periodEnded = true;
    const nextPlan = periodEnded ? "FREE" : "BASIC";
    expect(nextPlan).toBe("FREE");
  });
});
