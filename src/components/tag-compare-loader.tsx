"use client";

import { cn } from "@/lib/utils";
import styles from "@/components/tag-compare-loader.module.css";

type TagCompareLoaderProps = {
  base?: string;
  head?: string;
  className?: string;
};

/**
 * Branded loader for tag-to-tag compare — animates the Gitwork git-graph mark.
 */
export function TagCompareLoader({
  base,
  head,
  className,
}: TagCompareLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Comparing tags"
      className={cn(
        "overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white",
        className,
      )}
    >
      <div className="relative flex flex-col items-center justify-center px-6 py-12 sm:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(207,69,0,0.07),_transparent_55%)]"
        />

        <div className="relative">
          <span className="absolute inset-0 animate-ping rounded-[14px] bg-[#141413]/10 [animation-duration:1.8s]" />
          <svg
            width={56}
            height={56}
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden
            className="relative drop-shadow-sm"
          >
            <rect width="40" height="40" rx="10" fill="#141413" />
            <path
              d="M14 10v12.5c0 2.485 2.015 4.5 4.5 4.5H26"
              stroke="#FCFBFA"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.92"
              className={styles.draw}
            />
            <path
              d="M14 18h8.5c2.485 0 4.5 2.015 4.5 4.5V30"
              stroke="#CF4500"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={cn(styles.draw, styles.drawDelay)}
            />
            <circle
              cx="14"
              cy="10"
              r="2.75"
              fill="#FCFBFA"
              className={styles.node}
            />
            <circle
              cx="14"
              cy="18"
              r="2.75"
              fill="#CF4500"
              className={cn(styles.node, styles.nodeDelay1)}
            />
            <circle
              cx="26"
              cy="22.5"
              r="2.75"
              fill="#FCFBFA"
              className={cn(styles.node, styles.nodeDelay2)}
            />
            <circle
              cx="26"
              cy="30"
              r="2.75"
              fill="#CF4500"
              className={cn(styles.node, styles.nodeDelay3)}
            />
          </svg>
        </div>

        <p className="relative mt-5 text-[11px] font-semibold tracking-[0.12em] text-[#696969] uppercase">
          Comparing tags
        </p>
        <p className="relative mt-1.5 font-display text-lg tracking-[-0.02em] text-[#141413]">
          Walking the commit graph…
        </p>

        {base && head ? (
          <p className="relative mt-3 font-mono text-xs text-[#696969]">
            <span className="rounded-full bg-[#f3f0ee] px-2 py-0.5 text-[#141413]">
              {base}
            </span>
            <span className="mx-2 text-[#cf4500]">→</span>
            <span className="rounded-full bg-[#f3f0ee] px-2 py-0.5 text-[#141413]">
              {head}
            </span>
          </p>
        ) : null}

        <div
          aria-hidden
          className="relative mt-6 h-1 w-40 overflow-hidden rounded-full bg-[#e6e2dc]"
        >
          <span className={styles.bar} />
        </div>
      </div>
    </div>
  );
}
