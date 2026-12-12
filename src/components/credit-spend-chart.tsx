"use client";

import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";

type SpendDay = {
  date: string;
  spent: number;
};

type CreditSpendChartProps = {
  data: SpendDay[];
  className?: string;
};

function shortLabel(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function CreditSpendChart({ data, className }: CreditSpendChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const { maxSpent, totalSpent } = useMemo(() => {
    const max = Math.max(0, ...data.map((d) => d.spent));
    const total = data.reduce((sum, d) => sum + d.spent, 0);
    return { maxSpent: max || 1, totalSpent: total };
  }, [data]);

  const active = hoverIndex !== null ? data[hoverIndex] : null;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold tracking-[-0.02em] text-[#141413]">
            Credit spend
          </p>
          <p className="text-xs text-[#696969]">Last {data.length} days</p>
        </div>
        <div className="text-right">
          <p className="font-display text-lg tabular-nums tracking-[-0.02em] text-[#141413]">
            {active
              ? active.spent.toLocaleString()
              : totalSpent.toLocaleString()}
          </p>
          <p className="text-xs text-[#696969]">
            {active ? shortLabel(active.date) : "total spent"}
          </p>
        </div>
      </div>

      <div
        className="flex h-36 items-end gap-1 sm:gap-1.5"
        onMouseLeave={() => setHoverIndex(null)}
      >
        {data.map((day, index) => {
          const heightPct = Math.max(
            day.spent > 0 ? 8 : 0,
            (day.spent / maxSpent) * 100,
          );
          const isActive = hoverIndex === index;
          return (
            <button
              key={day.date}
              type="button"
              title={`${shortLabel(day.date)}: ${day.spent.toLocaleString()} credits`}
              className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              onMouseEnter={() => setHoverIndex(index)}
              onFocus={() => setHoverIndex(index)}
              onBlur={() => setHoverIndex(null)}
            >
              <span
                className={cn(
                  "w-full max-w-6 rounded-t-sm transition-colors",
                  day.spent > 0
                    ? isActive
                      ? "bg-[#cf4500]"
                      : "bg-[#141413]"
                    : "bg-[#e6e2dc]",
                )}
                style={{ height: `${heightPct}%`, minHeight: day.spent > 0 ? 4 : 2 }}
              />
            </button>
          );
        })}
      </div>

      <div className="flex justify-between text-[10px] text-[#696969]">
        <span>{data[0] ? shortLabel(data[0].date) : ""}</span>
        <span>
          {data.length ? shortLabel(data[data.length - 1]!.date) : ""}
        </span>
      </div>
    </div>
  );
}
