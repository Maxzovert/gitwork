"use client";

import { useRef } from "react";
import { useScroll } from "framer-motion";

import { CharacterV2 } from "@/components/ui/skiper-ui/skiper31";

const brands = [
  { name: "Stripe", src: "/brands/Stripe.png" },
  { name: "Claude", src: "/brands/Claude.png" },
  { name: "Gemini", src: "/brands/Gemini%20Ai.png" },
  { name: "GitHub", src: "/brands/github.svg" },
  { name: "AssemblyAI", src: "/brands/assemblyai-icon.svg" },
  { name: "Neon", src: "/brands/neon.svg" },
  { name: "Vercel", src: "/brands/vercel.svg" },
  { name: "Voyage", src: "/brands/voyage.svg" },
];

export function PoweredByStrip() {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: rowRef,
    offset: ["start end", "center center"],
  });
  const centerIndex = Math.floor(brands.length / 2);

  return (
    <section
      aria-label="Powered by Stripe, Claude, Gemini, GitHub, AssemblyAI, Neon, Vercel, and Voyage"
      className="relative py-14"
    >
      <p className="eyebrow inline-flex w-full items-center justify-center gap-2 text-center text-[#141413]">
        <span className="size-1.5 shrink-0 rounded-full bg-[#cf4500]" aria-hidden />
        Powered by
      </p>
      <div ref={rowRef} className="mt-10">
        <ul className="mx-auto flex w-[12.875rem] flex-wrap items-center justify-center gap-2.5 md:w-auto md:flex-nowrap md:gap-5 md:px-6">
          {brands.map((brand, index) => (
            <li key={brand.name} className="flex shrink-0 items-center justify-center">
              <CharacterV2
                char={brand.src}
                alt={brand.name}
                index={index}
                centerIndex={centerIndex}
                scrollYProgress={scrollYProgress}
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
