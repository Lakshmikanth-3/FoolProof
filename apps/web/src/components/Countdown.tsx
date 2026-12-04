"use client";
import { useEffect, useState } from "react";

/** Time left until an ISO instant, ticking every second in the browser. */
export function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span>…</span>;
  const s = Math.floor((new Date(until).getTime() - now) / 1000);
  if (s <= 0) return <span>round ended</span>;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return <span>{d > 0 ? `${d}d ` : ""}{h}h {m}m {s % 60}s left</span>;
}
