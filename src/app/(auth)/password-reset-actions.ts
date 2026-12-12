"use server";

import { redirect } from "next/navigation";

import { clientIpFromHeaders, rateLimit } from "@/lib/rate-limit";
import {
  completeDemoPasswordReset,
  requestPasswordReset,
} from "@/lib/password-reset";

export type PasswordResetState = {
  error?: string;
  ok?: boolean;
  message?: string;
};

const GENERIC_SENT =
  "If an account exists for that email, we sent password reset instructions.";

export async function requestForgotPasswordAction(
  _prev: PasswordResetState,
  formData: FormData,
): Promise<PasswordResetState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();

  if (!email) {
    return { error: "Enter the email for your account." };
  }

  const limited = await rateLimit({
    key: `forgot-password:${email}`,
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many reset requests. Try again later." };
  }

  try {
    await requestPasswordReset(email);
  } catch (error) {
    console.error("[forgot-password]", error);
    // Still show generic success to avoid account enumeration,
    // except when demo reset cannot run due to missing Redis/email in dev.
    if (
      error instanceof Error &&
      (error.message.includes("Upstash") ||
        error.message.includes("Email is not configured"))
    ) {
      return { error: error.message };
    }
  }

  return { ok: true, message: GENERIC_SENT };
}

export async function completeForgotPasswordAction(
  _prev: PasswordResetState,
  formData: FormData,
): Promise<PasswordResetState> {
  const token = String(formData.get("token") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!token) {
    return { error: "Missing reset token." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirm) {
    return { error: "Passwords do not match." };
  }

  const limited = await rateLimit({
    key: `reset-password:${token.slice(0, 16)}`,
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many attempts. Request a new reset link." };
  }

  try {
    await completeDemoPasswordReset({ token, password });
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not reset password. Request a new link.",
    };
  }

  redirect("/sign-in?reset=success");
}

/** Unused helper kept for potential API route IP limiting. */
export async function rateLimitForgotByIp(headers: Headers) {
  const ip = clientIpFromHeaders(headers);
  return rateLimit({
    key: `forgot-password-ip:${ip}`,
    limit: 20,
    windowMs: 15 * 60_000,
  });
}
