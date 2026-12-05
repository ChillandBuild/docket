// A10: when to raise a health alert, and what it says. Pure, so it is unit-tested; scripts/monitor.ts runs it
// on a timer and posts to Discord. Messages carry only check names and public details (account IDs, HBAR).
import type { Check, Level } from "./health.js";

export interface AlertState {
  level: Level;
  /** ms epoch of the last alert sent, or null if none yet. */
  lastAlertAt: number | null;
}

/** While health stays bad, remind at most this often. */
export const REMIND_MS = 6 * 60 * 60 * 1000;

/**
 * Post when the worst level changes (including back to ok, so the channel knows it recovered), and remind every
 * REMIND_MS while it stays warn or fail. The first reading posts only if it is not ok.
 */
export function shouldAlert(prev: AlertState | null, level: Level, now: number): boolean {
  if (!prev) return level !== "ok";
  if (level !== prev.level) return true;
  if (level === "ok") return false;
  return prev.lastAlertAt === null || now - prev.lastAlertAt >= REMIND_MS;
}

const ICON: Record<Level, string> = { ok: "✅", warn: "⚠️", fail: "🛑" };

/** One Discord message (≤ 2000 chars): the bad checks first, then a count of the ok ones. */
export function alertText(level: Level, checks: Check[], where: string): string {
  const bad = checks.filter((c) => c.level !== "ok");
  const head = `${ICON[level]} Docket testnet health: **${level.toUpperCase()}** (${where})`;
  const lines = bad.map((c) => `${ICON[c.level]} \`${c.name}\` ${c.detail}`);
  const tail = `${checks.length - bad.length} of ${checks.length} checks ok`;
  let text = [head, ...lines, tail].join("\n");
  if (text.length > 1900) text = `${text.slice(0, 1900)}\n…`;
  return text;
}
