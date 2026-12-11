import Link from "next/link";
import type { ReactNode } from "react";

import { GitworkLogo } from "@/components/gitwork-logo";

export const SUPPORT_EMAIL = "gitwork@veriencestudio.com";

const NAV = [
  { href: "/about", label: "About" },
  { href: "/pricing", label: "Pricing" },
  { href: "/contact", label: "Contact" },
] as const;

const LEGAL = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/refund", label: "Refund Policy" },
] as const;

export function PublicHeader() {
  return (
    <header className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-4 px-6 py-6 sm:px-10 lg:px-12">
      <Link href="/" className="flex items-center">
        <GitworkLogo size={28} withWordmark />
      </Link>
      <nav className="order-3 flex w-full items-center gap-6 text-sm font-medium tracking-[-0.02em] sm:order-none sm:w-auto">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} className="hover:underline">
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <Link
          href="/sign-in"
          className="text-sm font-medium tracking-[-0.02em] text-[#141413]"
        >
          Sign in
        </Link>
        <Link
          href="/sign-up"
          className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#141413] bg-[#141413] px-5 py-1.5 text-sm font-medium text-[#f3f0ee]"
        >
          Get started
        </Link>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-auto border-t border-[#d1cdc7] bg-[#141413] text-white">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-8 px-6 py-10 sm:px-10 lg:px-12">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-display text-lg text-[#f3f0ee]">Gitwork</p>
            <p className="mt-3 max-w-xs text-sm leading-[1.45] font-[450] text-[#d1cdc7]">
              AI workspace for GitHub teams. Built by Verience Studio.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-sm font-[450] sm:grid-cols-3">
            <div>
              <p className="eyebrow text-[#696969]">Product</p>
              <ul className="mt-3 space-y-2">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="hover:underline">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="eyebrow text-[#696969]">Legal</p>
              <ul className="mt-3 space-y-2">
                {LEGAL.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="hover:underline">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="eyebrow text-[#696969]">Help</p>
              <ul className="mt-3 space-y-2">
                <li>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </li>
                <li>
                  <Link href="/sign-up" className="hover:underline">
                    Start free
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <p className="border-t border-white/15 pt-6 text-sm font-[450] text-[#d1cdc7]">
          © {new Date().getFullYear()} Gitwork · Verience Studio
        </p>
      </div>
    </footer>
  );
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f3f0ee] text-[#141413]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 pb-20 sm:px-10 lg:px-12">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}

export function PageIntro({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="max-w-2xl">
      <p className="eyebrow inline-flex items-center gap-2 text-[#141413]">
        <span className="size-1.5 shrink-0 rounded-full bg-[#cf4500]" aria-hidden />
        {eyebrow}
      </p>
      <h1 className="font-display mt-4 text-[40px] leading-[1.05] tracking-[-0.02em] sm:text-[52px]">
        {title}
      </h1>
      {children ? (
        <div className="mt-4 max-w-xl space-y-3 text-base leading-[1.5] font-[450] text-[#696969]">
          {children}
        </div>
      ) : null}
    </header>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl tracking-[-0.02em]">{title}</h2>
      <div className="space-y-3 text-base leading-[1.6] font-[450] text-[#3a3938] [&_a]:text-[#141413] [&_a]:underline [&_li]:leading-[1.5] [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function LegalLinks() {
  return (
    <p className="text-sm font-[450] text-[#696969]">
      <Link href="/privacy" className="underline">
        Privacy Policy
      </Link>
      {" · "}
      <Link href="/terms" className="underline">
        Terms & Conditions
      </Link>
      {" · "}
      <Link href="/refund" className="underline">
        Refund Policy
      </Link>
      {" · "}
      <Link href="/contact" className="underline">
        Contact
      </Link>
    </p>
  );
}
