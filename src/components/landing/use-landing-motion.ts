"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Play once when the trigger enters. Sections stay visible if the user scrolls back. */
export function onceReveal(
  targets: gsap.TweenTarget,
  trigger: Element | string,
  options: {
    start?: string;
    stagger?: number | gsap.StaggerVars;
    duration?: number;
    y?: number;
    from?: gsap.TweenVars;
  } = {},
) {
  const list = gsap.utils.toArray(targets);
  if (list.length === 0) return;

  const { start, stagger, duration, y, from } = options;

  gsap.from(list, {
    y: y ?? 24,
    opacity: 0,
    duration: duration ?? 0.8,
    ease: "power3.out",
    stagger,
    immediateRender: true,
    ...from,
    scrollTrigger: {
      trigger,
      start: start ?? "top 82%",
      toggleActions: "play none none none",
    },
  });
}
