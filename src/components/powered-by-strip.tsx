const brands = [
  { name: "Stripe", src: "/brands/stripe.svg", named: false },
  { name: "Claude", src: "/brands/claude.svg", named: true },
  { name: "Gemini", src: "/brands/gemini.svg", named: true },
  { name: "GitHub", src: "/brands/github.svg", named: true },
  { name: "AssemblyAI", src: "/brands/assemblyai.svg", named: false },
  { name: "Aceternity UI", src: "/brands/aceternity.png", named: true },
  { name: "Neon", src: "/brands/neon.svg", named: true },
  { name: "Vercel", src: "/brands/vercel.svg", named: true },
  { name: "Voyage", src: "/brands/voyage.svg", named: true },
];

export function PoweredByStrip() {
  return (
    <section
      aria-label="Powered by Stripe, Claude, Gemini, GitHub, AssemblyAI, Aceternity UI, Neon, Vercel, and Voyage"
      className="relative py-14"
    >
      <p className="eyebrow inline-flex w-full items-center justify-center gap-2 text-center text-[#141413]">
        <span className="size-1.5 shrink-0 rounded-full bg-[#cf4500]" aria-hidden />
        Powered by
      </p>
      <div className="mt-10 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
        <div className="powered-by-track flex w-max items-center hover:[animation-play-state:paused]">
          {[0, 1].map((copy) => (
            <ul
              key={copy}
              data-copy={copy}
              className="powered-by-copy flex shrink-0 items-center gap-20 pr-20"
              aria-hidden={copy === 1}
            >
              {brands.map((brand) => (
                <li
                  key={`${copy}-${brand.name}`}
                  className="flex shrink-0 items-center gap-3"
                >
                  <span
                    className={
                      brand.named
                        ? "flex size-14 shrink-0 items-center justify-center sm:size-16"
                        : "flex h-8 shrink-0 items-center justify-center sm:h-10"
                    }
                  >
                    <img
                      src={brand.src}
                      alt={copy === 0 ? brand.name : ""}
                      className={
                        brand.named
                          ? "size-full object-contain"
                          : "h-full w-auto max-w-none object-contain"
                      }
                    />
                  </span>
                  {brand.named ? (
                    <span className="font-display text-[26px] tracking-[-0.03em] whitespace-nowrap text-[#141413] sm:text-[34px]">
                      {brand.name}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
