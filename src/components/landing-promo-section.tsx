"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import Link from "next/link";
import { useRef } from "react";
import {
  ArrowRight,
  Award,
  Check,
  Clock3,
  Gift,
  Users,
} from "lucide-react";

import { prefersReducedMotion } from "@/components/landing/use-landing-motion";
import { PromoCountdown } from "@/components/promo-countdown";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";

const CLAIM_RETURN = "/projects?promo=claim";

function TitleWithFreeHighlight({ title }: { title: string }) {
  const parts = title.split(/(FREE)/i);
  if (parts.length === 1) {
    return <>{title}</>;
  }
  return (
    <>
      {parts.map((part, i) =>
        /^FREE$/i.test(part) ? (
          <span
            key={i}
            className="relative inline-block px-1 text-[#cf4500]"
          >
            <span
              aria-hidden
              className="absolute inset-x-0 bottom-1 -z-10 h-[0.55em] rounded-sm bg-[#ffd4c2]/80 blur-[1px]"
            />
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function availabilityLabel(remaining: number, maxClaims: number) {
  if (remaining <= 0) return "Sold out";
  if (remaining >= maxClaims) return "All slots available";
  return `${remaining} spots left`;
}

export function LandingPromoSection({ className }: { className?: string }) {
  const status = api.promo.getPublicStatus.useQuery(undefined, {
    refetchInterval: 15_000,
    staleTime: 10_000,
    retry: 1,
  });

  const data = status.data;
  const sectionRef = useRef<HTMLElement>(null);
  const visible = Boolean(data?.showLanding) && !status.isError;

  useGSAP(
    () => {
      const el = sectionRef.current;
      if (!el || prefersReducedMotion()) return;
      gsap.from(el, {
        y: 24,
        opacity: 0,
        duration: 0.8,
        ease: "power3.out",
      });
    },
    { dependencies: [visible] },
  );

  // Hide only when the campaign is intentionally closed; keep trying while loading.
  if (!visible || !data) return null;

  const remainingPct = Math.min(
    100,
    Math.round((data.remaining / Math.max(1, data.maxClaims)) * 100),
  );
  const statusText = availabilityLabel(data.remaining, data.maxClaims);
  const soldOut = data.remaining <= 0;

  return (
    <section
      ref={sectionRef}
      id="promo"
      className={cn(
        "relative mx-auto max-w-[1280px] overflow-hidden px-6 py-8 sm:px-10 lg:px-12",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-[28px] border border-[#f0d5cc] bg-gradient-to-br from-[#fff9f6] via-[#fff7f2] to-[#f7f1ec] px-6 py-8 shadow-[0_24px_60px_-40px_rgba(207,69,0,0.45)] sm:px-9 sm:py-10 lg:px-11">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-0 size-72 rounded-full bg-[#ff8a4c]/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 -left-16 size-64 rounded-full bg-[#cf4500]/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-[28%] size-40 -translate-y-1/2 rounded-full bg-[#ffc4a8]/25 blur-2xl"
        />

        <div className="relative grid items-center gap-8 lg:grid-cols-[1.35fr_0.75fr] lg:gap-10">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-[#f3cfc9] bg-white/90 px-3 py-1 text-[11px] font-semibold tracking-[0.1em] text-[#cf4500] uppercase shadow-sm">
              <Gift className="size-3.5" strokeWidth={2.25} />
              Launch offer
            </p>

            <h2 className="font-display mt-4 max-w-xl text-[30px] leading-[1.12] tracking-[-0.03em] text-[#141413] sm:text-[40px] lg:text-[44px]">
              <TitleWithFreeHighlight title={data.title} />
            </h2>

            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[#6b6560] sm:text-base">
              {data.description}
            </p>

            <ul className="mt-5 space-y-2.5 text-sm text-[#3d3a37]">
              <li className="flex items-start gap-2.5">
                <Users
                  className="mt-0.5 size-4 shrink-0 text-[#cf4500]"
                  strokeWidth={2.25}
                />
                <span>
                  Only{" "}
                  <strong className="font-semibold text-[#141413]">
                    {data.remaining}
                  </strong>{" "}
                  of {data.maxClaims} free Pro memberships remaining
                </span>
              </li>
              {data.expiresAt ? (
                <li className="flex flex-wrap items-center gap-2">
                  <Clock3
                    className="size-4 shrink-0 text-[#cf4500]"
                    strokeWidth={2.25}
                  />
                  <span className="text-[#6b6560]">Ends in</span>
                  <span className="inline-flex items-center rounded-md bg-[#ffe8dc] px-2 py-0.5 font-semibold tabular-nums text-[#cf4500]">
                    <PromoCountdown endsAt={data.expiresAt} />
                  </span>
                </li>
              ) : null}
            </ul>

            <div className="mt-7">
              <Link
                href={`/sign-up?redirect_url=${encodeURIComponent(CLAIM_RETURN)}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#cf4500] px-6 py-3 text-[15px] font-semibold tracking-[-0.01em] text-white shadow-[0_10px_24px_-12px_rgba(207,69,0,0.9)] transition hover:bg-[#b33c00]"
              >
                Claim Your Free Month
                <ArrowRight className="size-4" strokeWidth={2.5} />
              </Link>
              <p className="mt-3 text-sm text-[#6b6560]">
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

          <div className="relative rounded-2xl border border-[#ebe4de] bg-white p-5 shadow-[0_16px_40px_-28px_rgba(20,20,19,0.45)] sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8a847c] uppercase">
                  Availability
                </p>
                <p className="font-display mt-2 text-[40px] leading-none tracking-[-0.04em] text-[#141413] sm:text-[44px]">
                  {data.remaining}
                  <span className="text-[22px] font-medium tracking-[-0.02em] text-[#8a847c]">
                    {" "}
                    / {data.maxClaims}
                  </span>
                </p>
              </div>
              <div
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#cf4500] text-white shadow-[0_8px_18px_-8px_rgba(207,69,0,0.9)]"
              >
                <Award className="size-5" strokeWidth={2.25} />
              </div>
            </div>

            <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-[#efe8e1]">
              <div
                className="h-full rounded-full bg-[#cf4500] transition-all duration-500"
                style={{ width: `${remainingPct}%` }}
              />
            </div>

            <p
              className={cn(
                "mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                soldOut
                  ? "bg-[#f3f0ee] text-[#696969]"
                  : "bg-[#e7f6ec] text-[#1f7a3f]",
              )}
            >
              {!soldOut ? (
                <Check className="size-3.5" strokeWidth={2.75} />
              ) : null}
              {statusText}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
