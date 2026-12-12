# Security tooling

Run these against the main app (`gitwork/`) and admin app (`admin/`) before production releases.

## npm audit

```bash
cd gitwork
npm audit --omit=dev
cd ../admin
npm audit --omit=dev
```

Prioritize high/critical advisories in Zod, Next.js, and packages on the request path. Re-test after upgrades.

## Gitleaks

```bash
gitleaks detect --source . --no-git -v
```

Fails if secrets are committed. Keep `.env` gitignored; never commit `TOKEN_ENCRYPTION_KEY`, Stripe keys, or GitHub client secrets.

## Semgrep

```bash
semgrep --config=p/owasp-top-ten --config=p/typescript gitwork/src admin/src
```

## OWASP ZAP (staging only)

1. Point ZAP at a **staging** deployment with synthetic data.
2. Authenticate with a test account.
3. Spider + active scan `/api/trpc`, `/api/webhooks/*`, `/api/auth/*`.
4. Do **not** run destructive scans against production.

## Vitest security suite

```bash
cd gitwork
npm test
```

Includes URL canonicalization, token AAD binding, secret redaction, rate-limit, and meeting-host policy tests.
