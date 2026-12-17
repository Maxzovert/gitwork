"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Menu, X } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DotPattern } from "@/components/ui/dot-pattern";
import { HeroVideoDialog } from "@/components/ui/hero-video-dialog";
import { GitworkLogo } from "@/components/gitwork-logo";
import { LandingCubesSection } from "@/components/landing-cubes-section";
import { LandingPromoSection } from "@/components/landing-promo-section";
import { PoweredByStrip } from "@/components/powered-by-strip";
import {
  onceReveal,
  prefersReducedMotion,
} from "@/components/landing/use-landing-motion";
import { PlanComparisonTable } from "@/components/plan-comparison-table";
import { Skiper104 } from "@/components/ui/skiper-ui/skiper104";
import GhostFibers from "@/components/ui/ghost-fibers";
import TextLoop from "@/components/ui/text-loop";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const LandingGlobe = dynamic(() => import("@/components/landing-globe"), {
  ssr: false,
});

const HERO_DEMO_VIDEO = "/landing/final-saas.mp4";

/** Outer-gutter placements only (2xl+). Sparse, one accent per side max. */
function LandingFloat({
  src,
  kind,
  className,
  width,
  height,
}: {
  src: string;
  kind: "svg" | "logo";
  className: string;
  width: number;
  height: number;
}) {
  const scale = kind === "svg" ? 1.35 : 1;
  const renderWidth = Math.round(width * scale);
  const renderHeight = Math.round(height * scale);

  return (
    <div
      data-landing-float
      className={`pointer-events-none absolute z-0 hidden 2xl:block ${className}`}
    >
      {kind === "logo" ? (
        <div className="rounded-xl bg-white p-2 shadow-[0_8px_20px_rgba(20,20,19,0.08)] ring-1 ring-[#d1cdc7]/70">
          <Image
            src={src}
            alt=""
            width={renderWidth}
            height={renderHeight}
            className="object-contain select-none"
          />
        </div>
      ) : (
        <Image
          src={src}
          alt=""
          width={renderWidth}
          height={renderHeight}
          className="select-none"
        />
      )}
    </div>
  );
}

const services = [
  {
    id: "qa",
    eyebrow: "Q&A",
    title: "Ask your codebase",
    href: "/sign-up",
    tone: "from-[#c4a484] to-[#8b6914]",
    place: "lg:left-[0%] lg:top-[0%]",
  },
  {
    id: "meetings",
    eyebrow: "Meetings",
    title: "Turn audio into issues",
    href: "/sign-up",
    tone: "from-[#9a3a0a] to-[#cf4500]",
    place: "lg:right-[0%] lg:top-[26%]",
  },
  {
    id: "commits",
    eyebrow: "Commits",
    title: "Read history clearly",
    href: "/sign-up",
    tone: "from-[#3860be] to-[#262627]",
    place: "lg:left-[36%] lg:top-[56%]",
  },
];

const capabilities = [
  {
    id: "overview",
    chip: "Overview",
    title: "A beginner map for every repository",
    body: "See what the project does, how to run it, and which files to open first.",
    href: "/sign-up",
  },
  {
    id: "releases",
    chip: "Releases",
    title: "Draft release notes from Git tags",
    body: "Turn the commits between two tags into an editable changelog and a draft GitHub Release.",
    href: "/sign-up",
  },
  {
    id: "digests",
    chip: "Reviews",
    title: "PR digests with risk callouts",
    body: "A live summary of open pull requests and the changes that need a closer look.",
    href: "/sign-up",
  },
  {
    id: "team",
    chip: "Teams",
    title: "Invite your team into one workspace",
    body: "Share the same code Q&A, meeting history, and repository context.",
    href: "/sign-up",
  },
];

const steps = [
  {
    n: "01",
    title: "Create your workspace",
    body: "Sign up and land in a calm project space ready for your first repository.",
  },
  {
    n: "02",
    title: "Link a GitHub repo",
    body: "Authorize GitHub, choose a repository and branch, and let Gitwork build searchable project context.",
  },
  {
    n: "03",
    title: "Ask, upload, review",
    body: "Query the codebase, generate an overview, drop meeting audio, and scan commit or pull request summaries.",
  },
  {
    n: "04",
    title: "Keep what matters",
    body: "Save answers, open meeting issues, invite teammates, and draft release notes without losing project context.",
  },
];

function Eyebrow({
  children,
  light = false,
}: {
  children: React.ReactNode;
  light?: boolean;
}) {
  return (
    <p
      className={`eyebrow inline-flex items-center gap-2 ${light ? "text-[#d1cdc7]" : "text-[#141413]"}`}
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ background: light ? "#f37338" : "#cf4500" }}
        aria-hidden
      />
      {children}
    </p>
  );
}

function InkButton({
  href,
  children,
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#141413] bg-[#141413] px-6 py-1.5 text-base font-medium tracking-[-0.02em] text-[#f3f0ee] transition-transform active:scale-[0.98]",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;

      const nav = root.current?.querySelector<HTMLElement>("[data-nav]");

      gsap.set("[data-hero-line]", { yPercent: 110 });
      gsap.set("[data-nav]", { opacity: 0, y: -16 });
      gsap.set("[data-hero-kicker]", { opacity: 0, y: 12 });
      gsap.set("[data-hero-copy]", { opacity: 0, y: 20 });
      gsap.set("[data-landing-float]", { opacity: 0, scale: 0.92 });

      gsap
        .timeline({ defaults: { ease: "expo.out" } })
        .to("[data-nav]", { opacity: 1, y: 0, duration: 0.7 })
        .to("[data-hero-kicker]", { opacity: 1, y: 0, duration: 0.6 }, "-=0.4")
        .to(
          "[data-hero-line]",
          { yPercent: 0, duration: 0.9, stagger: 0.08 },
          "-=0.35",
        )
        .to(
          "[data-hero-copy]",
          { opacity: 1, y: 0, duration: 0.75, stagger: 0.08, ease: "power3.out" },
          "-=0.6",
        )
        .to(
          "[data-landing-float]",
          {
            opacity: 1,
            scale: 1,
            duration: 0.7,
            stagger: 0.05,
            ease: "power3.out",
          },
          "-=0.8",
        );

      gsap.utils
        .toArray<HTMLElement>("[data-landing-float]")
        .forEach((el, i) => {
          gsap.to(el, {
            y: i % 2 === 0 ? -6 : 5,
            x: i % 3 === 0 ? 2 : -2,
            rotation: `+=${i % 2 === 0 ? 1.2 : -1.2}`,
            repeat: -1,
            yoyo: true,
            duration: 4 + (i % 5) * 0.35,
            ease: "sine.inOut",
            delay: i * 0.08,
          });
        });

      if (nav) {
        const styles = getComputedStyle(nav);
        const restTop = Number.parseFloat(styles.paddingTop) || 12;
        const restBottom = Number.parseFloat(styles.paddingBottom) || 12;
        const restShadow = styles.boxShadow;
        const tighten = (active: boolean) => {
          gsap.to(nav, {
            paddingTop: active ? Math.max(8, restTop - 6) : restTop,
            paddingBottom: active ? Math.max(8, restBottom - 6) : restBottom,
            boxShadow: active
              ? "rgba(0, 0, 0, 0.08) 0px 10px 32px"
              : restShadow,
            duration: 0.35,
            ease: "power2.out",
          });
        };

        ScrollTrigger.create({
          start: 80,
          end: "max",
          onToggle: (self) => tighten(self.isActive),
        });
      }

      const orbitPaths =
        gsap.utils.toArray<SVGPathElement>("[data-orbit-path]");
      orbitPaths.forEach((path) => {
        const len = path.getTotalLength();
        gsap.set(path, {
          strokeDasharray: len,
          strokeDashoffset: len,
        });
      });

      if (orbitPaths.length > 0) {
        gsap.fromTo(
          orbitPaths,
          {
            strokeDashoffset: (_i, el) =>
              (el as SVGPathElement).getTotalLength(),
          },
          {
            strokeDashoffset: 0,
            ease: "none",
            stagger: 0.08,
            scrollTrigger: {
              trigger: "[data-constellation]",
              start: "top 70%",
              end: "center 40%",
              scrub: 1.2,
            },
          },
        );
      }

      onceReveal("[data-demo-frame]", "[data-demo]", {
        start: "top 92%",
        y: 32,
        duration: 0.9,
        from: { scale: 0.97 },
      });
      onceReveal("[data-portrait]", "[data-stage]", {
        start: "top 80%",
        stagger: 0.15,
        duration: 0.85,
        from: { scale: 0.84, y: 40 },
      });
      onceReveal("[data-svc-head]", "[data-constellation]", {
        start: "top 80%",
        y: 28,
      });
      onceReveal("[data-capability]", "[data-capabilities]", {
        stagger: 0.08,
        y: 24,
      });
      onceReveal("[data-cta-block] > *", "[data-cta-block]", {
        stagger: 0.1,
        y: 28,
      });

      const planGrid = root.current?.querySelector<HTMLElement>("[data-plan-grid]");
      if (planGrid) {
        gsap.utils
          .toArray<HTMLElement>("[data-plan-card]", planGrid)
          .forEach((card) => {
            const id = card.dataset.planCard;
            gsap.fromTo(
              card,
              {
                x: id === "FREE" ? -72 : id === "PRO" ? 72 : 0,
                y: id === "BASIC" ? 72 : 0,
                opacity: 0,
              },
              {
                x: 0,
                y: 0,
                opacity: 1,
                ease: "none",
                scrollTrigger: {
                  trigger: planGrid,
                  start: "top 88%",
                  end: "top 52%",
                  scrub: 0.6,
                },
              },
            );
          });
      }

      gsap.fromTo(
        "[data-footer-mark]",
        { opacity: 0.04 },
        {
          opacity: 0.18,
          duration: 1.8,
          ease: "power1.inOut",
          scrollTrigger: {
            trigger: "[data-footer-mark]",
            start: "top 90%",
            toggleActions: "play none none none",
          },
        },
      );
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      className="relative overflow-x-clip bg-[#f3f0ee] text-[#141413]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 55% 45% at 88% 82%, rgba(56,96,190,0.06), transparent 50%)",
        }}
      />

      {/* Floating nav pill */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-6">
        <header
          data-nav
          className="shadow-nav pointer-events-auto flex w-full max-w-5xl items-center justify-between gap-4 rounded-full bg-white/95 px-5 py-3 backdrop-blur-md sm:px-8 sm:py-4"
        >
          <Link href="/" className="flex shrink-0 items-center">
            <GitworkLogo size={28} withWordmark />
          </Link>

          <nav className="hidden items-center gap-10 md:flex">
            <a
              href="#services"
              className="text-base font-medium tracking-[-0.03em] text-[#141413]"
            >
              Product
            </a>
            <a
              href="#how"
              className="text-base font-medium tracking-[-0.03em] text-[#141413]"
            >
              How it works
            </a>
            <a
              href="#pricing"
              className="text-base font-medium tracking-[-0.03em] text-[#141413]"
            >
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/sign-in"
              className="hidden text-base font-medium tracking-[-0.03em] text-[#141413] sm:inline"
            >
              Sign in
            </Link>
            <InkButton href="/sign-up" className="hidden sm:inline-flex">
              Get started
            </InkButton>
            <button
              type="button"
              className="flex size-12 items-center justify-center rounded-full border border-[#141413]/20 md:hidden"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menu"
            >
              {menuOpen ? (
                <X className="size-5" />
              ) : (
                <Menu className="size-5" />
              )}
            </button>
          </div>
        </header>
      </div>

      {menuOpen ? (
        <div className="fixed inset-0 z-40 bg-[#f3f0ee] px-6 pt-28 md:hidden">
          <nav className="flex flex-col gap-6 text-2xl font-medium tracking-[-0.02em]">
            <a href="#services" onClick={() => setMenuOpen(false)}>
              Product
            </a>
            <a href="#how" onClick={() => setMenuOpen(false)}>
              How it works
            </a>
            <a href="#pricing" onClick={() => setMenuOpen(false)}>
              Pricing
            </a>
            <Link href="/sign-in" onClick={() => setMenuOpen(false)}>
              Sign in
            </Link>
            <InkButton href="/sign-up">Get started</InkButton>
          </nav>
        </div>
      ) : null}

      {/* Hero and demo share one dot field. It fades out into Powered by. */}
      <div className="relative">
        <DotPattern
          width={22}
          height={22}
          cr={1.15}
          className="text-[#141413]/[0.28] [mask-image:linear-gradient(to_bottom,transparent,rgba(0,0,0,0.42)_18%,rgba(0,0,0,0.42)_36%,black_52%,black_92%,transparent)]"
        />

      {/* Hero */}
      <section
        data-hero
        className="relative z-10 mx-auto max-w-[880px] px-6 pt-32 pb-8 text-center sm:px-10 sm:pt-40 sm:pb-12"
      >
        <div data-hero-kicker className="flex justify-center">
          <Eyebrow>For builders</Eyebrow>
        </div>
        <h1 className="font-display mt-5 text-[44px] leading-[0.98] tracking-[-0.03em] sm:text-[60px] lg:text-[72px]">
          <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
            <span data-hero-line className="block">
              Understand your GitHub
              <br />
              <span className="sm:whitespace-nowrap">repos with clarity</span>
            </span>
          </span>
        </h1>
        <p
          data-hero-copy
          className="mx-auto mt-6 max-w-xl text-base leading-[1.5] font-[450] text-[#3d3a37] sm:text-lg"
        >
          Ask the codebase, capture meetings, and read commit history in plain
          language, from the same workspace.
        </p>
        <div
          data-hero-copy
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          <InkButton href="/sign-up">Get started</InkButton>
          <Link
            href="#demo"
            className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#141413]/20 px-6 py-1.5 text-base font-medium tracking-[-0.02em] text-[#141413] transition-colors hover:border-[#141413]"
          >
            See product
          </Link>
        </div>
      </section>

      <section
        id="demo"
        data-demo
        className="relative z-10 mx-auto max-w-[1280px] scroll-mt-28 px-6 pb-8 sm:px-10 lg:px-12"
      >
        <div data-demo-frame className="relative origin-center">
          <HeroVideoDialog
            animationStyle="from-center"
            videoSrc={HERO_DEMO_VIDEO}
            thumbnailSrc={HERO_DEMO_VIDEO}
            thumbnailAlt="Gitwork product demo"
          />
        </div>
      </section>

      </div>

      <div className="relative">
        <DotPattern
          width={22}
          height={22}
          cr={1.15}
          className="text-[#141413]/[0.2] [mask-image:linear-gradient(to_bottom,rgba(0,0,0,0.55),rgba(0,0,0,0.22)_48%,transparent)]"
        />
        <div className="relative z-10">
          <PoweredByStrip />
        </div>
      </div>

      <div className="relative z-20 overflow-hidden">
        <TextLoop
          text="gitwork"
          shape="wave"
          speed={90}
          direction="forward"
          separator="✦"
          curviness={26}
          tilt={0}
          fontSize={46}
          fontWeight={800}
          letterSpacing={2}
          uppercase
          color="#f3f0ee"
          ribbon
          ribbonColor="#ffd0b5"
          ribbonWidth={86}
          edgeFade={0}
          cross={false}
          crossAngle={16}
          draggable={false}
          scrollBoost={0}
          outline={false}
          pauseOnHover
          className="font-display relative z-20 -my-[calc(100%*(520-176)/2400)]"
        />
      </div>

      <LandingPromoSection />

      {/* Constellation services. SVG lives only in the stage, under portraits */}
      <section
        id="services"
        data-constellation
        className="relative scroll-mt-28 overflow-hidden bg-[#f3f0ee] pt-2 pb-28 sm:pt-4 sm:pb-36"
      >
        <div className="pointer-events-none absolute inset-0 z-0">
          <GhostFibers
            glowColor="#ffc4a8"
            layers={3}
            twist={1.2}
            threads={72}
            fiberStyle="dots"
            depthOfField={0.85}
            hoverEffect="focus"
            intro
            mouseInteraction
            lineColor="#f0a57a"
            secondaryColor="#ffd4c2"
            lightMode
          />
        </div>
        <LandingFloat
          src="/decorative/code-braces.svg"
          kind="svg"
          className="top-32 left-8 rotate-[-5deg] xl:left-14"
          width={48}
          height={48}
        />
        <LandingFloat
          src="/onboarding/teams-logo.png"
          kind="logo"
          className="right-8 bottom-24 rotate-[4deg] xl:right-14"
          width={40}
          height={40}
        />

        <div className="relative z-10 mx-auto max-w-[1280px] px-6 sm:px-10 lg:px-12">
          <p
            aria-hidden
            className="font-display pointer-events-none mb-2 text-[64px] leading-none tracking-[-0.02em] text-[#e8e2da] select-none sm:text-[80px] lg:text-[112px]"
          >
            Product
          </p>
          <div data-svc-head className="relative z-20 max-w-xl">
            <Eyebrow>
              <span>What Gitwork offers</span>
            </Eyebrow>
            <h2 className="font-display mt-4 text-[36px] leading-[44px] tracking-[-0.02em]">
              Three daily ways to stay close to your repository
            </h2>
          </div>

          <div
            data-stage
            className="relative mt-16 flex flex-col items-center gap-16 sm:mt-24 sm:gap-20 lg:mt-20 lg:block lg:min-h-[900px] lg:gap-28"
          >
            {/* Orbits: z-0 under portraits; drawn on scroll */}
            <svg
              aria-hidden
              className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full lg:block"
              viewBox="0 0 1200 900"
              fill="none"
              preserveAspectRatio="xMidYMid meet"
            >
              <path
                data-orbit-path
                d="M170 160 C 400 30, 740 110, 1000 300"
                stroke="#F37338"
                strokeWidth="1.25"
                strokeLinecap="round"
                opacity="0.85"
              />
              <path
                data-orbit-path
                d="M1000 300 C 1120 420, 760 610, 560 740"
                stroke="#F37338"
                strokeWidth="1"
                strokeLinecap="round"
                opacity="0.5"
              />
            </svg>

            {services.map((service) => (
              <article
                key={service.id}
                data-portrait
                className={`relative z-10 flex w-full max-w-[280px] flex-col items-center text-center will-change-transform lg:absolute lg:max-w-[300px] ${service.place}`}
              >
                <div className="relative">
                  <div
                    className={`size-[240px] overflow-hidden rounded-full bg-gradient-to-br shadow-[rgba(0,0,0,0.08)_0px_24px_48px] sm:size-[280px] lg:size-[300px] ${service.tone}`}
                  >
                    <div className="flex h-full items-end justify-center pb-10">
                      <Image
                        src="/create-page-image.png"
                        alt=""
                        width={200}
                        height={160}
                        className="h-auto w-[68%] opacity-90"
                      />
                    </div>
                  </div>
                  <Link
                    href={service.href}
                    className="absolute -right-1 bottom-3 flex size-14 items-center justify-center rounded-full bg-white transition-transform hover:scale-105 active:scale-95 sm:bottom-4"
                    aria-label={`Explore ${service.title}`}
                  >
                    <ArrowRight className="size-5 text-[#141413]" />
                  </Link>
                </div>
                <div className="mt-7">
                  <Eyebrow>
                    <span>{service.eyebrow}</span>
                  </Eyebrow>
                  <h3 className="font-display mt-2 text-2xl leading-[1.2] tracking-[-0.02em]">
                    {service.title}
                  </h3>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <LandingCubesSection />

      <section
        data-capabilities
        className="relative mx-auto max-w-[1280px] px-6 py-20 sm:px-10 lg:px-12"
      >
        <div className="max-w-2xl">
          <Eyebrow>Also in the workspace</Eyebrow>
          <h2 className="font-display mt-4 text-[32px] leading-[1.1] tracking-[-0.02em] sm:text-[40px]">
            From first look to release day
          </h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {capabilities.map((feature) => (
            <article
              key={feature.id}
              data-capability
              className="group relative overflow-hidden rounded-[28px] border border-[#d1cdc7] bg-white p-6 text-left"
            >
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-[#cf4500] transition-transform duration-500 ease-out group-hover:scale-x-100"
              />
              <span className="inline-flex rounded-full bg-[#f3f0ee] px-3 py-1.5 text-sm font-medium tracking-[-0.02em] text-[#141413]">
                {feature.chip}
              </span>
              <h3 className="font-display mt-4 text-[22px] leading-[1.2] tracking-[-0.02em] text-[#141413]">
                {feature.title}
              </h3>
              <p className="mt-3 text-sm leading-[1.5] font-[450] text-[#696969]">
                {feature.body}
              </p>
              <Link
                href={feature.href}
                className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#141413] transition-transform group-hover:translate-x-1"
              >
                Explore
                <ArrowRight className="size-4" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section
        id="how"
        data-steps
        className="relative scroll-mt-28 bg-[#fcfbfa] px-6 pt-16 pb-8 sm:px-10 lg:px-12 lg:pt-20 lg:pb-10"
      >
        <div className="relative z-10 mx-auto max-w-[1280px]">
          <Eyebrow>
            <span data-step>Get started</span>
          </Eyebrow>
          <h2 className="font-display mt-4 max-w-2xl text-[36px] leading-[44px] tracking-[-0.02em]">
            Four steps from signup to a useful workspace
          </h2>
          <div className="mt-6">
            <Skiper104 items={steps} />
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section
        id="pricing"
        className="relative mx-auto max-w-[1280px] overflow-visible px-6 py-16 sm:px-10 lg:px-12"
      >
        <div className="max-w-2xl">
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="font-display mt-4 text-[36px] leading-[44px] tracking-[-0.02em] sm:text-[48px] sm:leading-[1.05]">
            Plans unlock depth. Credits meter AI.
          </h2>
          <p className="mt-4 text-base leading-[1.4] font-[450] text-[#696969]">
            Unlimited projects on every plan. Feature limits and AI capacity
            stay separate. When credits hit zero, your repos and saved answers
            stay.
          </p>
        </div>
        <div className="mt-10">
          <PlanComparisonTable variant="public" layout="cards" preview />
        </div>
      </section>

      {/* CTA band */}
      <section className="relative overflow-visible px-6 pb-8 sm:px-10 lg:px-12">
        <LandingFloat
          src="/decorative/timeline.svg"
          kind="svg"
          className="top-10 left-4 rotate-[-6deg] xl:left-10"
          width={48}
          height={48}
        />
        <LandingFloat
          src="/onboarding/github-logo.png"
          kind="logo"
          className="right-4 bottom-8 rotate-[5deg] xl:right-10"
          width={40}
          height={40}
        />

        <div
          data-cta-block
          className="shadow-lift relative z-10 mx-auto grid max-w-[1280px] items-center gap-4 overflow-hidden rounded-[40px] bg-[#141413] px-8 py-12 text-[#f3f0ee] sm:px-14 sm:py-16 lg:grid-cols-2 lg:py-8"
        >
          <div>
            <Eyebrow light>Anywhere</Eyebrow>
            <h2 className="font-display mt-4 max-w-xl text-[36px] leading-[44px] tracking-[-0.02em] sm:text-[48px] sm:leading-[1.05]">
              We&apos;re ready when your next repo is
            </h2>
            <p className="mt-5 max-w-lg text-base leading-[1.4] font-[450] text-[#d1cdc7]">
              Create an account, link a GitHub project, and start asking
              questions in a few minutes. The same workspace holds a solo
              builder or a team spread across time zones.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/sign-up"
                className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#f3f0ee] bg-[#f3f0ee] px-6 py-1.5 text-base font-medium tracking-[-0.02em] text-[#141413]"
              >
                Get started
              </Link>
              <Link
                href="/sign-in"
                className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-white/40 px-6 py-1.5 text-base font-[450] text-[#f3f0ee]"
              >
                Sign in
              </Link>
            </div>
          </div>
          <div
            aria-hidden
            className="pointer-events-none relative lg:pointer-events-auto"
            style={{ height: "clamp(280px, 42vw, 460px)" }}
          >
            <div
              className="absolute inset-0"
              style={{
                maskImage:
                  "radial-gradient(ellipse at center, black 48%, transparent 76%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse at center, black 48%, transparent 76%)",
              }}
            >
              <LandingGlobe />
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-8 bg-[#141413] text-white">
        <div className="mx-auto max-w-[1280px] px-6 pt-16 sm:px-10 lg:px-12">
          <h2 className="font-display max-w-xl text-[36px] leading-[44px] tracking-[-0.02em]">
            We&apos;re always here when you need us
          </h2>

          <div className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="eyebrow text-[#696969]">Product</p>
              <ul className="mt-4 space-y-3 text-sm font-[450]">
                <li>
                  <a href="#services" className="hover:underline">
                    Q&A
                  </a>
                </li>
                <li>
                  <a href="#services" className="hover:underline">
                    Meetings
                  </a>
                </li>
                <li>
                  <a href="#services" className="hover:underline">
                    Commits
                  </a>
                </li>
                <li>
                  <Link href="/sign-up" className="hover:underline">
                    Repository overviews
                  </Link>
                </li>
                <li>
                  <Link href="/sign-up" className="hover:underline">
                    PR digests &amp; releases
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="eyebrow text-[#696969]">Get started</p>
              <ul className="mt-4 space-y-3 text-sm font-[450]">
                <li>
                  <Link href="/sign-up" className="hover:underline">
                    Create account ↗
                  </Link>
                </li>
                <li>
                  <Link href="/sign-in" className="hover:underline">
                    Sign in ↗
                  </Link>
                </li>
                <li>
                  <a href="#how" className="hover:underline">
                    How it works
                  </a>
                </li>
                <li>
                  <Link href="/pricing" className="hover:underline">
                    Pricing
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="eyebrow text-[#696969]">Pages</p>
              <ul className="mt-4 space-y-3 text-sm font-[450]">
                <li>
                  <Link href="/about" className="hover:underline">
                    About
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="hover:underline">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="hover:underline">
                    Contact
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="hover:underline">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:underline">
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link href="/refund" className="hover:underline">
                    Refund Policy
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="eyebrow text-[#696969]">Need help?</p>
              <ul className="mt-4 space-y-3 text-sm font-[450]">
                <li>
                  <a
                    href="mailto:gitwork@veriencestudio.com"
                    className="hover:underline"
                  >
                    gitwork@veriencestudio.com
                  </a>
                </li>
                <li>
                  <Link href="/contact" className="hover:underline">
                    Contact page
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:underline">
                    Dashboard
                  </Link>
                </li>
                <li>
                  <Link href="/create" className="hover:underline">
                    Create project
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-16 flex flex-col gap-4 border-t border-white/30 pt-8 text-sm text-[#d1cdc7] sm:flex-row sm:items-center sm:justify-between">
            <p className="font-[450]">
              © {new Date().getFullYear()} Gitwork · Built by Verience Studio
            </p>
            <a
              href="mailto:gitwork@veriencestudio.com"
              className="font-[450] text-[#696969] hover:text-[#d1cdc7] hover:underline"
            >
              gitwork@veriencestudio.com
            </a>
          </div>
        </div>

        <div
          aria-hidden
          className="flex items-center justify-center px-5 pt-12 pb-8 sm:px-8 sm:pt-16 sm:pb-12"
        >
          <p
            data-footer-mark
            className="max-w-full text-center whitespace-nowrap text-[#f3f0ee] select-none"
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "clamp(4.75rem, 27vw, 30rem)",
              lineHeight: 1,
              letterSpacing: "-0.06em",
              opacity: 0.18,
            }}
          >
            Gitwork
          </p>
        </div>
      </footer>
    </div>
  );
}
