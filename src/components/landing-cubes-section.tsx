"use client";

import { useRef } from "react";
import Image from "next/image";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { BackgroundCubesGrid } from "@/components/ui/background-cubes-grid";
import { prefersReducedMotion } from "@/components/landing/use-landing-motion";

gsap.registerPlugin(ScrollTrigger);

function Mark({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex size-[0.9em] shrink-0 items-center justify-center">
      {children}
    </span>
  );
}

function GithubMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" aria-hidden className="size-[0.9em]">
        <path
          fill="currentColor"
          d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
        />
      </svg>
    </Mark>
  );
}

function GeminiMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" aria-hidden className="size-[1em]">
        <defs>
          <linearGradient id="cubes-gemini-mark" x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1a73e8" />
            <stop offset="0.5" stopColor="#9b72cb" />
            <stop offset="1" stopColor="#d96570" />
          </linearGradient>
        </defs>
        <path
          fill="url(#cubes-gemini-mark)"
          d="M12 1.4c.55 4.6 2.1 7.2 6.6 9-4.5 1.7-6.05 4.3-6.6 8.9-.55-4.6-2.1-7.2-6.6-9 4.5-1.8 6.05-4.4 6.6-8.9Z"
        />
      </svg>
    </Mark>
  );
}

function MeetMark() {
  return (
    <Mark>
      <Image
        src="/onboarding/meet-logo.png"
        alt=""
        width={18}
        height={18}
        className="size-[1.15em] object-contain"
      />
    </Mark>
  );
}

function TeamsMark() {
  return (
    <Mark>
      <Image
        src="/onboarding/teams-logo.png"
        alt=""
        width={17}
        height={17}
        className="size-[1.05em] object-contain"
      />
    </Mark>
  );
}

function ZoomMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" aria-hidden className="size-[0.9em] text-[#0b5cff]">
        <path
          fill="currentColor"
          d="M3.2 7.4A2.4 2.4 0 0 1 5.6 5h7.2a2.4 2.4 0 0 1 2.4 2.4v9.2A2.4 2.4 0 0 1 12.8 19H5.6a2.4 2.4 0 0 1-2.4-2.4V7.4Zm13.2 2.15 3.7-2.2A1 1 0 0 1 21.6 8.2v7.6a1 1 0 0 1-1.5.85l-3.7-2.2V9.55Z"
        />
      </svg>
    </Mark>
  );
}

function VercelMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" aria-hidden className="size-[0.78em]">
        <path fill="currentColor" d="M12 4.2 21.2 19.8H2.8L12 4.2Z" />
      </svg>
    </Mark>
  );
}

const brands = [
  { name: "GitHub", Mark: GithubMark },
  { name: "Gemini", Mark: GeminiMark },
  { name: "Meet", Mark: MeetMark },
  { name: "Teams", Mark: TeamsMark },
  { name: "Zoom", Mark: ZoomMark },
  { name: "Vercel", Mark: VercelMark },
];

function BrandWord({
  name,
  Mark,
  suffix,
}: {
  name: string;
  Mark: () => React.JSX.Element;
  suffix: string;
}) {
  return (
    <span className="inline-flex translate-y-[-0.06em] items-center gap-[0.22em] align-middle whitespace-nowrap">
      <Mark />
      <span>
        {name}
        {suffix}
      </span>
    </span>
  );
}

export function LandingCubesSection() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;

      const trigger = root.current;
      if (!trigger) return;

      const enter = {
        start: "top 78%",
        toggleActions: "play none none none" as const,
      };

      gsap.from("[data-cubes-kicker]", {
        y: 16,
        opacity: 0,
        duration: 0.7,
        ease: "power3.out",
        scrollTrigger: { trigger, ...enter },
      });
      gsap.from("[data-brand-word]", {
        y: 18,
        opacity: 0,
        duration: 0.7,
        stagger: 0.06,
        ease: "power3.out",
        scrollTrigger: { trigger, ...enter },
      });
      gsap.from("[data-cubes-sub]", {
        y: 16,
        opacity: 0,
        duration: 0.7,
        delay: 0.12,
        ease: "power3.out",
        scrollTrigger: { trigger, ...enter },
      });
    },
    { scope: root },
  );

  return (
    <section
      ref={root}
      aria-label="GitHub, Gemini, Meet, Teams, Zoom, and Vercel in one workspace"
      className="relative min-h-[520px] overflow-hidden"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent,black_28%,black_100%)] [-webkit-mask-image:linear-gradient(to_bottom,transparent,black_28%,black_100%)]"
      >
        <BackgroundCubesGrid
          cellSize={132}
          amplitude={0.5}
          topColor="#f3f0ee"
          leftColor="#e6e1dc"
          rightColor="#d4cfc8"
          glowColor="#cf4500"
          glow={0.75}
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(243,240,238,0.94)_0%,rgba(243,240,238,0.72)_36%,transparent_68%)]" />
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-[28%] bg-gradient-to-b from-[#f3f0ee] to-transparent"
      />

      <div className="relative z-10 mx-auto flex min-h-[520px] max-w-4xl flex-col items-center justify-center px-6 py-16 text-center sm:px-10">
        <p
          data-cubes-kicker
          className="eyebrow inline-flex items-center gap-2 text-[#141413]"
        >
          <span className="size-1.5 shrink-0 rounded-full bg-[#cf4500]" aria-hidden />
          One workspace
        </p>
        <h2 className="font-display mt-5 text-[32px] leading-[1.35] tracking-[-0.02em] text-balance text-[#141413] sm:text-[44px]">
          Same workspace as{" "}
          {brands.map(({ name, Mark }, index) => {
            const last = index === brands.length - 1;
            const beforeLast = index === brands.length - 2;
            return (
              <span
                key={name}
                data-brand-word
                className="inline-block align-middle"
              >
                <BrandWord name={name} Mark={Mark} suffix={last ? "." : ","} />
                {last ? null : beforeLast ? " and " : " "}
              </span>
            );
          })}
        </h2>
        <p
          data-cubes-sub
          className="mx-auto mt-6 max-w-xl text-base leading-[1.5] font-[450] text-[#696969]"
        >
          The repo and the meeting stay beside the answers you save.
        </p>
      </div>
    </section>
  );
}
