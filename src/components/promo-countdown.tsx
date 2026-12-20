"use client";

import { useEffect, useMemo, useState } from "react";

function partsUntil(target: Date) {
  const ms = Math.max(0, target.getTime() - Date.now());
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, done: ms <= 0 };
}

export function PromoCountdown({
  endsAt,
  className,
}: {
  endsAt: Date | string;
  className?: string;
}) {
  const targetMs =
    endsAt instanceof Date ? endsAt.getTime() : new Date(endsAt).getTime();
  const target = useMemo(() => new Date(targetMs), [targetMs]);
  const [nowParts, setNowParts] = useState(() => partsUntil(target));

  useEffect(() => {
    const id = window.setInterval(() => setNowParts(partsUntil(target)), 1000);
    return () => window.clearInterval(id);
  }, [target]);

  if (nowParts.done) {
    return <span className={className}>Offer ended</span>;
  }

  return (
    <span className={className}>
      {nowParts.days > 0 ? `${nowParts.days}d ` : ""}
      {String(nowParts.hours).padStart(2, "0")}:
      {String(nowParts.minutes).padStart(2, "0")}:
      {String(nowParts.seconds).padStart(2, "0")} left
    </span>
  );
}
