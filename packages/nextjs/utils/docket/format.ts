// Display helpers. Pure functions, no network.

/** A token price: $0.419. */
export const fmtUsd = (x: number | null) => (x === null ? "no price" : `$${x.toFixed(3)}`);

/** An amount of money: $322, $365,757. */
export const fmtMoney = (x: number) => (x >= 1 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`);

/** 500000000 → "5 HBAR". Tinybar strings from the API. */
export const fmtHbar = (tinybar: string | undefined) => {
  if (!tinybar || !/^\d+$/.test(tinybar)) return "?";
  const h = Number(tinybar) / 1e8;
  return `${Number.isInteger(h) ? h : h.toFixed(2)} HBAR`;
};

/** USDX has 6 decimals: "2000000" → "2 USDX". */
export const fmtUsdx = (base: string | undefined) => {
  if (!base || !/^\d+$/.test(base)) return "?";
  const u = Number(base) / 1e6;
  return `${Number.isInteger(u) ? u : u.toFixed(2)} USDX`;
};

/** 431 → "7:11"; 3725 → "1:02:05". */
export function fmtCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Unix seconds → "17:39 IST, 5 Dec" in the viewer's own time zone. */
export const fmtWhen = (unix: number) =>
  new Date(unix * 1000).toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });

export const STATUS_LABEL: Record<string, string> = {
  open: "Open for objections",
  closed: "Closed, booking",
  scheduled: "Booked on-chain",
  done: "Done",
};
export const STATUS_BADGE: Record<string, string> = {
  open: "badge-success",
  closed: "badge-warning",
  scheduled: "badge-info",
  done: "badge-neutral",
};
