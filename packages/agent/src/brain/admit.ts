// Admission (PRD §9 rule 3, CLAUDE.md rule 4): may this objection be judged at all?
// Plain code, before any model sees the text. A refused objection is not ruled and never paid.
import type { ObjectionRead } from "../hedera/types.js";

/** Live ENS lookup: name → the Hedera account its `hedera.account` record lists, or null (ens/index.ts). */
export type ResolveAccount = (ensName: string) => Promise<string | null>;

/**
 * @param o         the objection as read from the topic (payer and fee come from the chain, not the body)
 * @param resolve   live ENS lookup through the Universal Resolver
 * @param minFeeTinybar the topic's fee: less than this (e.g. a fee-exempt key) is refused
 * @returns null to admit, or the reason it is refused unread
 */
export async function admit(o: ObjectionRead, resolve: ResolveAccount, minFeeTinybar: bigint): Promise<string | null> {
  if (o.malformed) return "not the agreed JSON body";
  if (!/^\d+$/.test(o.feePaidTinybar) || BigInt(o.feePaidTinybar) < minFeeTinybar) return "the objection fee was not paid";
  const listed = await resolve(o.ensName); // null on any error: refused, never guessed
  if (listed === null) return "the objector's ENS name lists no valid hedera.account";
  if (listed !== o.payer) return "the payer is not the account the objector's ENS name lists";
  return null;
}
