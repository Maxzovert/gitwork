"use client";

import { CreditSpendChart } from "@/components/credit-spend-chart";
import { cn } from "@/lib/utils";

type SpendDay = { date: string; spent: number };

type CostDashboard = {
  spentToday: number;
  requestsToday: number;
  spentThisMonth: number;
  requestsThisMonth: number;
  spentLast14Days: number;
  requestsLast14Days: number;
  avgCreditsPerRequest: number;
  spendByOperation: Array<{
    reason: string;
    requests: number;
    credits: number;
    avgCredits: number;
  }>;
};

type AiCostDashboardProps = {
  spendByDay: SpendDay[];
  dashboard?: CostDashboard | null;
  className?: string;
};

function reasonLabel(reason: string) {
  return reason
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-3 py-3">
      <p className="text-[11px] font-semibold tracking-[0.06em] text-[#696969] uppercase">
        {label}
      </p>
      <p className="font-display mt-1 text-xl tabular-nums tracking-[-0.02em] text-[#141413]">
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-[#696969]">{hint}</p> : null}
    </div>
  );
}

export function AiCostDashboard({
  spendByDay,
  dashboard,
  className,
}: AiCostDashboardProps) {
  const ops = dashboard?.spendByOperation ?? [];
  const maxOpCredits = Math.max(1, ...ops.map((row) => row.credits));

  return (
    <div className={cn("space-y-4", className)}>
      <div>
        <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#141413]">
          AI cost dashboard
        </h3>
        <p className="mt-0.5 text-xs text-[#696969]">
          Credits charged per operation from your ledger (capacity units, not
          provider $ invoices).
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today"
          value={(dashboard?.spentToday ?? 0).toLocaleString()}
          hint={`${dashboard?.requestsToday ?? 0} requests`}
        />
        <StatCard
          label="This month"
          value={(dashboard?.spentThisMonth ?? 0).toLocaleString()}
          hint={`${dashboard?.requestsThisMonth ?? 0} requests`}
        />
        <StatCard
          label="Last 14 days"
          value={(dashboard?.spentLast14Days ?? 0).toLocaleString()}
          hint={`${dashboard?.requestsLast14Days ?? 0} requests`}
        />
        <StatCard
          label="Avg / request"
          value={(dashboard?.avgCreditsPerRequest ?? 0).toLocaleString()}
          hint="credits charged"
        />
      </div>

      <div className="rounded-xl border border-[#e6e2dc] bg-white p-4">
        <CreditSpendChart data={spendByDay} />
      </div>

      <div className="overflow-hidden rounded-xl border border-[#e6e2dc] bg-white">
        <div className="border-b border-[#e6e2dc] px-4 py-3">
          <h4 className="text-sm font-semibold tracking-[-0.02em] text-[#141413]">
            Cost per operation
          </h4>
          <p className="text-xs text-[#696969]">
            Last 14 days · requests, total credits, average
          </p>
        </div>
        {ops.length === 0 ? (
          <p className="px-4 py-5 text-sm text-[#696969]">
            No AI spend yet in this window.
          </p>
        ) : (
          <ul className="divide-y divide-[#f0ece7]">
            {ops.map((row) => (
              <li
                key={row.reason}
                className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#141413]">
                    {reasonLabel(row.reason)}
                  </p>
                  <p className="text-xs text-[#696969]">
                    {row.requests.toLocaleString()} request
                    {row.requests === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="min-w-0">
                  <div className="h-2 overflow-hidden rounded-full bg-[#f3f0ee]">
                    <div
                      className="h-full rounded-full bg-[#141413]"
                      style={{
                        width: `${Math.max(6, (row.credits / maxOpCredits) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="text-right text-sm tabular-nums">
                  <p className="font-medium text-[#141413]">
                    {row.credits.toLocaleString()}
                  </p>
                  <p className="text-xs text-[#696969]">
                    ~{row.avgCredits.toLocaleString()} avg
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
