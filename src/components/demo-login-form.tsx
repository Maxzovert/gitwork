"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function DemoLoginForm({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("demoEmail") ?? "");
    const password = String(form.get("demoPassword") ?? "");

    try {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnTo }),
      });
      const data = (await res.json()) as { error?: string; returnTo?: string };
      if (!res.ok) {
        setError(data.error ?? "Demo sign-in failed.");
        setPending(false);
        return;
      }
      router.push(data.returnTo || returnTo || "/projects");
      router.refresh();
    } catch {
      setError("Demo sign-in failed. Please try again.");
      setPending(false);
    }
  }

  return (
    <div className="rounded-xl border border-dashed border-[#d1cdc7] bg-white/70 p-4">
      <p className="text-[11px] font-bold tracking-[0.08em] text-[#696969] uppercase">
        <span className="mr-2 inline-block size-1.5 rounded-full bg-[#cf4500]" />
        Demo account
      </p>
      <p className="mt-1 text-xs text-[#696969]">
        Sign in with a password issued by Gitwork admin.
      </p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#696969]">Email</span>
          <Input
            name="demoEmail"
            type="email"
            required
            autoComplete="username"
            placeholder="demo@company.com"
            className="h-10 rounded-xl border-[#d1cdc7] bg-white"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#696969]">Password</span>
          <Input
            name="demoPassword"
            type="password"
            required
            autoComplete="current-password"
            placeholder="Demo password"
            className="h-10 rounded-xl border-[#d1cdc7] bg-white"
          />
        </label>
        {error ? (
          <p className="rounded-lg bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={pending}
          className="h-10 w-full rounded-xl border border-[#d1cdc7] bg-[#f3f0ee] text-[#141413] hover:bg-white"
        >
          {pending ? "Signing in…" : "Sign in with demo"}
        </Button>
        <p className="text-center text-xs text-[#696969]">
          <Link
            href="/forgot-password"
            className="underline-offset-2 hover:underline"
          >
            Forgot demo password?
          </Link>
        </p>
      </form>
    </div>
  );
}
