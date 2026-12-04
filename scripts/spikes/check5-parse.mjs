// parseHederaAccount: the one function Check 5 asks Person B to decide.
// Kept in its own file so it can be tested offline (`node --test check5-parse.test.mjs`) without sending
// Sepolia transactions. check5-ensv2.mjs imports it; later packages/agent/src/ens reuses the same rule.

/**
 * Turn the raw `hedera.account` text record into a canonical Hedera account ID ("0.0.12345"),
 * or null if it is not a usable account. Docket's refusal rule depends on this: an objection whose
 * payer doesn't equal this account is refused unread, and payouts go only to this account.
 * The text is UNTRUSTED (anyone who controls the name writes it): never "fix up" something suspicious.
 * @param {string | null} text  the record exactly as the Universal Resolver returned it
 * @returns {string | null}
 */
// Decisions (each pinned by a test): refuse, never repair. No trimming, no leading zeros (so one account
// has exactly one spelling), no checksum suffix, shard and realm must be 0, account 0.0.0 is not an account,
// and the number must fit Hedera's int64 account number.
const ACCOUNT_RE = /^0\.0\.([1-9]\d{0,18})$/;
const MAX_ACCOUNT_NUM = 2n ** 63n - 1n;

export function parseHederaAccount(text) {
  if (typeof text !== "string") return null;
  const m = ACCOUNT_RE.exec(text);
  if (!m || BigInt(m[1]) > MAX_ACCOUNT_NUM) return null;
  return text;
}
