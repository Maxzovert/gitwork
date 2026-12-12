"use client";

import Link from "next/link";
import { ArrowRight, Award, Check, Clock3, Gift, Users } from "lucide-react";

import { PromoCountdown } from "@/components/promo-countdown";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";

const CLAIM_RETURN = "/projects?promo=claim";

function PromoTitle({ title }: { title: string }) {
  const freeIdx = title.toUpperCase().lastIndexOf("FREE");
  if (freeIdx === -1) {
    return <>{title}</>;
  }
  const before = title.slice(0, freeIdx);
  const freeWord = title.slice(freeIdx, freeIdx + 4);
  const after = title.slice(freeIdx + 4);
  return (
    <>
      {before}
      <span className="relative inline-block">
        <span
          aria-hidden
          className="absolute inset-x-[-0.12em] inset-y-[-0.08em] rounded-md bg-[#ff8a3d]/35 blur-[2px]"
        />
        <span className="relative text-[#cf4500]">{freeWord}</span>
      </span>
      {after}
    </>
  );
}

export function LandingPromoSection({ className }: { className?: string }) {
  const status = api.promo.getPublicStatus.useQuery(undefined, {
    refetchInterval: 15_000,
    staleTime: 10_000,
    retry: 1,
  });

  const data = status.data;
  // Hide only when the campaign is intentionally closed; keep trying while loading.
  if (status.isError || !data?.showLanding) return null;

  const remainingPct = Math.min(
    100,
    Math.round((data.remaining / Math.max(1, data.maxClaims)) * 100),
  );
  const allAvailable = data.remaining >= data.maxClaims;

  return (
    <section
      id="promo"
      className={cn(
        "relative mx-auto max-w-[1280px] overflow-hidden px-6 py-8 sm:px-10 lg:px-12",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-[28px] border border-[#f0d5cc] bg-gradient-to-br from-[#fff6f1] via-[#fff9f6] to-[#f7f0eb] px-6 py-8 shadow-[0_24px_60px_-40px_rgba(207,69,0,0.45)] sm:px-9 sm:py-10 lg:px-11">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-[#ff8a3d]/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/3 -right-8 size-48 rounded-full bg-[#cf4500]/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 -left-16 size-64 rounded-full bg-[#f37338]/15 blur-3xl"
        />

        <div className="relative grid items-center gap-8 lg:grid-cols-[1.35fr_0.85fr] lg:gap-10">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-[#f3cfc9] bg-white/90 px-3 py-1 text-[11px] font-semibold tracking-[0.1em] text-[#cf4500] uppercase shadow-sm">
              <Gift className="size-3.5" />
              Launch offer
            </p>

            <h2 className="font-display mt-5 max-w-xl text-[30px] leading-[1.12] tracking-[-0.02em] text-[#141413] sm:text-[40px] lg:text-[44px]">
              <PromoTitle title={data.title} />
            </h2>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-[#696969]">
              {data.description}
            </p>

            <div className="mt-5 space-y-2.5">
              <p className="flex items-start gap-2.5 text-sm font-medium text-[#5c4033]">
                <Users className="mt-0.5 size-4 shrink-0 text-[#cf4500]" />
                <span>
                  Only {data.remaining} of {data.maxClaims} free Pro memberships
                  remaining
                </span>
              </p>
              {data.expiresAt ? (
                <p className="flex flex-wrap items-center gap-2 text-sm text-[#696969]">
                  <Clock3 className="size-4 shrink-0 text-[#cf4500]" />
                  <span>Ends in</span>
                  <PromoCountdown
                    endsAt={data.expiresAt}
                    className="inline-flex rounded-md bg-[#ffe8dc] px-2 py-0.5 font-semibold tabular-nums text-[#cf4500]"
                  />
                </p>
              ) : null}
            </div>

            <div className="mt-7">
              <Link
                href={`/sign-up?redirect_url=${encodeURIComponent(CLAIM_RETURN)}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#cf4500] px-6 py-3 text-base font-semibold tracking-[-0.01em] text-white shadow-[0_10px_24px_-12px_rgba(207,69,0,0.8)] transition hover:bg-[#b33c00]"
              >
                Claim Your Free Month
                <ArrowRight className="size-4" />
              </Link>
              <p className="mt-3 text-sm text-[#696969]">
                Create an account to activate ·{" "}
                <Link
                  href={`/sign-in?redirect_url=${encodeURIComponent(CLAIM_RETURN)}`}
                  className="font-medium text-[#141413] underline-offset-2 hover:underline"
                >
                  Sign in
                </Link>{" "}
                if you already have one ·{" "}
                <span className="font-semibold text-[#141413]">
                  Cancel anytime.
                </span>
              </p>
            </div>
          </div>

          <div className="relative rounded-2xl border border-[#ebe4dc] bg-white p-6 shadow-[0_16px_40px_-28px_rgba(20,20,19,0.35)]">
            <div className="absolute top-5 right-5 flex size-10 items-center justify-center rounded-full bg-[#cf4500] text-white shadow-[0_8px_18px_-8px_rgba(207,69,0,0.9)]">
              <Award className="size-5" />
            </div>

            <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8a8580] uppercase">
              Availability
            </p>
            <p className="font-display mt-3 text-5xl tracking-[-0.03em] text-[#141413] sm:text-[52px]">
              {data.remaining}
              <span className="text-2xl font-medium text-[#9a9590]">
                {" "}
                / {data.maxClaims}
              </span>
            </p>

            <div className="mt-6 h-3 overflow-hidden rounded-full bg-[#f0ebe6]">
              <div
                className="h-full rounded-full bg-[#cf4500] transition-all duration-500"
                style={{ width: `${remainingPct}%` }}
              />
            </div>

            <div className="mt-5">
              {allAvailable ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f6ee] px-3 py-1.5 text-xs font-semibold text-[#1f7a45]">
                  <Check className="size-3.5" strokeWidth={2.5} />
                  All slots available
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1e8] px-3 py-1.5 text-xs font-semibold text-[#cf4500]">
                  {data.remaining} spot{data.remaining === 1 ? "" : "s"} left
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
