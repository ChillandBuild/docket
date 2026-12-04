// Objector name → Hedera account. Same rule as Check 5 (scripts/spikes/check5-parse.mjs, decided Dec 5):
// the `hedera.account` text record must be exactly 0.0.<n>; anything else is refused, never repaired.
// The record is written by whoever controls the name, so it is untrusted input.

const ACCOUNT_RE = /^0\.0\.([1-9]\d{0,18})$/;
const MAX_ACCOUNT_NUM = 2n ** 63n - 1n;

export function parseHederaAccount(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const m = ACCOUNT_RE.exec(text);
  if (!m || BigInt(m[1]!) > MAX_ACCOUNT_NUM) return null;
  return text;
}
