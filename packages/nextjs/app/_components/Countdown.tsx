"use client";

import { useEffect, useState } from "react";
import { fmtCountdown } from "~~/utils/docket/format";

/** Ticks every second until `expiresAt` (unix seconds); then shows `doneLabel`. */
export const Countdown = ({ expiresAt, doneLabel = "expired" }: { expiresAt: number; doneLabel?: string }) => {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  const left = expiresAt - now;
  if (left <= 0) return <span>{doneLabel}</span>;
  return (
    <span className="font-mono tabular-nums" aria-label={`${Math.ceil(left)} seconds left`}>
      {fmtCountdown(left)}
    </span>
  );
};
