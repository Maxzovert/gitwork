import "server-only";

import { Resend } from "resend";
import { env } from "@/env";

let resendClient: Resend | null | undefined;

function getResend() {
  if (resendClient !== undefined) return resendClient;
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    resendClient = null;
    return null;
  }
  resendClient = new Resend(apiKey);
  return resendClient;
}

export function isEmailConfigured() {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export type SendEmailParams = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
};

/**
 * Soft-fail email send. Missing Resend config is a no-op so local/dev
 * without keys does not break indexing or meeting flows.
 */
export async function sendEmail(params: SendEmailParams) {
  const resend = getResend();
  const from = env.EMAIL_FROM;

  if (!resend || !from) {
    if (env.NODE_ENV === "development") {
      console.info(
        "[email] Skipped (set RESEND_API_KEY and EMAIL_FROM to enable):",
        params.subject,
        "→",
        params.to,
      );
    }
    return { skipped: true as const };
  }

  const to = Array.isArray(params.to) ? params.to : [params.to];
  if (to.length === 0) {
    return { skipped: true as const };
  }

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: params.subject,
    html: params.html,
    text: params.text,
    replyTo: params.replyTo,
  });

  if (error) {
    console.error("[email] Resend error:", error);
    return { skipped: false as const, error };
  }

  return { skipped: false as const, id: data?.id };
}

export function appBaseUrl() {
  return (
    env.APP_URL?.replace(/\/$/, "") ||
    process.env.APP_BASE_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function transactionalEmailHtml(params: {
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}) {
  const cta =
    params.ctaLabel && params.ctaUrl
      ? `<p style="margin:24px 0 0">
          <a href="${escapeHtml(params.ctaUrl)}"
             style="display:inline-block;background:#141413;color:#f3f0ee;text-decoration:none;padding:12px 18px;border-radius:12px;font-size:14px;font-weight:500">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </p>`
      : "";

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f3f0ee;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#141413">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:560px;background:#fcfbfa;border-radius:16px;padding:28px;border:1px solid #d1cdc7">
            <tr>
              <td>
                <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#cf4500">Gitwork</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:500;color:#141413">${escapeHtml(params.title)}</h1>
                <div style="font-size:14px;line-height:1.6;color:#141413">${params.body}</div>
                ${cta}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
