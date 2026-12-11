"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  verifyMfaChallenge,
  type MfaActionState,
} from "@/app/(auth)/mfa-actions";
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
      {pending ? "Verifying…" : "Verify and continue"}
    </Button>
  );
}

export function MfaChallengeForm({ returnTo }: { returnTo: string }) {
  const [state, formAction] = useActionState<MfaActionState, FormData>(
    verifyMfaChallenge,
    {},
  );

  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-2xl border border-[#d1cdc7] bg-[#fcfbfa] p-6 shadow-[0_20px_50px_-28px_rgba(20,20,19,0.35)] sm:p-8"
    >
      <input type="hidden" name="returnTo" value={returnTo} />
      {state.error ? (
        <p className="rounded-lg bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
          {state.error}
        </p>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">
          Authenticator or backup code
        </span>
        <Input
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          required
          className="h-11 rounded-xl border-[#d1cdc7] bg-white tracking-[0.2em]"
        />
      </label>
      <SubmitButton />
    </form>
  );
}
