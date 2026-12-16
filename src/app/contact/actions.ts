"use server";

import { headers } from "next/headers";

import { SUPPORT_EMAIL } from "@/components/public-site";
import { escapeHtml, isEmailConfigured, sendEmail } from "@/lib/email";
import { clientIpFromHeaders, rateLimit } from "@/lib/rate-limit";

export type ContactState = {
  error?: string;
  ok?: boolean;
  message?: string;
};

const TOPICS: Record<string, string> = {
  product: "Product question",
  billing: "Billing or refund",
  privacy: "Privacy request",
  other: "Something else",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value: string, max: number) {
  return value.trim().slice(0, max);
}

export async function sendContactMessage(
  _prev: ContactState,
  formData: FormData,
): Promise<ContactState> {
  if (String(formData.get("website") ?? "").trim()) {
    return {
      ok: true,
      message: "Message sent. We'll reply to the email you entered.",
    };
  }

  const name = clean(String(formData.get("name") ?? ""), 80);
  const email = clean(String(formData.get("email") ?? ""), 160).toLowerCase();
  const topic = String(formData.get("topic") ?? "");
  const message = clean(String(formData.get("message") ?? ""), 4000);

  if (name.length < 2) return { error: "Enter your name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  if (!TOPICS[topic]) return { error: "Choose a topic." };
  if (message.length < 10) {
    return { error: "Write a short message so we know how to help." };
  }

  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const limited = await rateLimit({
    key: `contact:${ip}`,
    limit: 5,
    windowMs: 60 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many messages from this network. Try again later." };
  }

  if (!isEmailConfigured()) {
    return {
      error: `Email isn't available from this form right now. Write to ${SUPPORT_EMAIL} instead.`,
    };
  }

  const subject = `[Gitwork] ${TOPICS[topic]} — ${name}`;
  const text = [`From: ${name} <${email}>`, `Topic: ${TOPICS[topic]}`, "", message].join(
    "\n",
  );
  const html = `<p style="margin:0 0 12px"><strong>${escapeHtml(name)}</strong> &lt;${escapeHtml(email)}&gt;</p><p style="margin:0 0 12px">Topic: ${escapeHtml(TOPICS[topic])}</p><p style="margin:0;white-space:pre-wrap">${escapeHtml(message)}</p>`;

  const result = await sendEmail({
    to: SUPPORT_EMAIL,
    subject,
    text,
    html,
    replyTo: email,
  });

  if (result.skipped || result.error) {
    return {
      error: `We couldn't send that just now. Email ${SUPPORT_EMAIL} and we'll reply from there.`,
    };
  }

  return {
    ok: true,
    message: "Message sent. We'll reply to the email you entered.",
  };
}
