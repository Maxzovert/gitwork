import { cn } from "@/lib/utils";

/**
 * Aceternity grid background, tinted to the Gitwork canvas.
 * Fixed to the viewport so the fade stays centered while the page scrolls.
 */
export default function GridBackgroundDemo({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none fixed inset-0", className)}
    >
      <div className="absolute inset-0 bg-[#f3f0ee]" />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, #d1cdc7 1px, transparent 1px), linear-gradient(to bottom, #d1cdc7 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <div
        className="absolute inset-0 bg-[#f3f0ee]"
        style={{
          maskImage:
            "radial-gradient(ellipse at center, transparent 16%, black 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, transparent 16%, black 70%)",
        }}
      />
    </div>
  );
}
