"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  requestForgotPasswordAction,
  type PasswordResetState,
} from "@/app/(auth)/password-reset-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      className="h-11 w-full rounded-xl bg-[#141413] text-[#f3f0ee] hover:bg-[#2a2928]"
    >
      {pending ? "Sending…" : "Send reset link"}
    </Button>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState<PasswordResetState, FormData>(
    requestForgotPasswordAction,
    {},
  );

  if (state.ok) {
    return (
      <p className="rounded-lg bg-[#eef6ee] px-3 py-3 text-sm text-[#1b5e20]">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">Email</span>
        <Input
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          className="h-11 rounded-xl border-[#d1cdc7] bg-white"
        />
      </label>
      {state.error ? (
        <p className="rounded-lg bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
          {state.error}
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}
