"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  completeForgotPasswordAction,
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
      {pending ? "Saving…" : "Update password"}
    </Button>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState<PasswordResetState, FormData>(
    completeForgotPasswordAction,
    {},
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">New password</span>
        <Input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          className="h-11 rounded-xl border-[#d1cdc7] bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">
          Confirm password
        </span>
        <Input
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Repeat password"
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
