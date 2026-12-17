"use client";

import { motion, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useEffect, useRef, useState } from "react";

export type ScrollRevealCard = {
  n: string;
  title: string;
  body: string;
};

type Skiper104Props = {
  items: ScrollRevealCard[];
};

/**
 * Scroll-reveal grid: each card fades in from above, its number scales up,
 * and the copy rises from below. A line draws across the row as you scroll,
 * then the motion stops on the last card.
 */
export function Skiper104({ items }: Skiper104Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [reduce, setReduce] = useState(false);
  const { scrollYProgress } = useScroll({
    target: stage,
    offset: ["start 0.95", "start 0.12"],
  });
  const progress = useSpring(scrollYProgress, {
    stiffness: 320,
    damping: 40,
    mass: 0.2,
  });

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduce(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  if (reduce) {
    return <StaticSteps items={items} />;
  }

  return (
    <>
      <StaticSteps items={items} className="lg:hidden" />
      <div ref={stage} className="relative hidden h-[min(62vh,560px)] lg:block">
      <div className="sticky top-24">
        <div className="relative mx-auto w-full max-w-6xl px-1">
          <motion.div
            style={{ scaleX: progress }}
            className="absolute top-[212px] right-0 left-8 hidden h-px origin-left bg-[#cf4500] lg:block"
          />
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-8">
            {items.map((item, index) => (
              <RevealColumn
                key={item.n}
                item={item}
                index={index}
                count={items.length}
                progress={progress}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

function StaticSteps({
  items,
  className = "",
}: {
  items: ScrollRevealCard[];
  className?: string;
}) {
  return (
    <div className={`mx-auto grid max-w-6xl gap-8 sm:grid-cols-2 sm:gap-10 lg:grid-cols-4 ${className}`}>
      {items.map((item) => (
        <article key={item.n}>
          <StepPanel item={item} />
          <p className="mt-5 inline-flex size-8 items-center justify-center bg-[#cf4500] text-sm font-semibold text-white">
            {Number(item.n)}
          </p>
          <h3 className="font-display mt-4 text-xl leading-[1.2] tracking-[-0.03em] sm:text-2xl">
            {item.title}
          </h3>
          <p className="mt-3 text-sm leading-[1.5] text-[#696969]">{item.body}</p>
        </article>
      ))}
    </div>
  );
}

function RevealColumn({
  item,
  index,
  count,
  progress,
}: {
  item: ScrollRevealCard;
  index: number;
  count: number;
  progress: MotionValue<number>;
}) {
  const slot = 1 / count;
  const start = Math.max(0, index * slot - slot * 0.35);
  const end = Math.min(1, (index + 1) * slot);
  const local = useTransform(progress, [start, end], [0, 1], {
    ease: (t: number) => 1 - (1 - t) ** 3,
  });
  const panelY = useTransform(local, [0, 1], [-50, 0]);
  const textY = useTransform(local, [0, 1], [36, 0]);
  const badgeScale = useTransform(local, [0, 1], [0.35, 1]);

  return (
    <article className="flex flex-col gap-6">
      <motion.div style={{ opacity: local, y: panelY }}>
        <StepPanel item={item} />
      </motion.div>
      <motion.p
        style={{ scale: badgeScale }}
        className="relative z-10 inline-flex size-8 items-center justify-center bg-[#cf4500] text-sm font-semibold text-white"
      >
        {Number(item.n)}
      </motion.p>
      <motion.div style={{ opacity: local, y: textY }} className="space-y-3">
        <h3 className="font-display text-2xl leading-[1.15] font-semibold tracking-[-0.03em] text-[#141413]">
          {item.title}
        </h3>
        <p className="text-sm leading-[1.5] text-[#696969]">{item.body}</p>
      </motion.div>
    </article>
  );
}

function StepPanel({ item }: { item: ScrollRevealCard }) {
  return (
    <div className="relative flex h-28 items-end overflow-hidden rounded-2xl bg-white p-4 sm:h-36 lg:h-44 lg:p-5">
      <span className="font-display text-[64px] leading-none tracking-[-0.04em] text-[#e4dfd9]">
        {item.n}
      </span>
    </div>
  );
}
