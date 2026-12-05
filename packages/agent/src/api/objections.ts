// POST /api/cases/:id/objections (PRD §8.2): a judge objects from the page with no wallet. The server signs from a
// funded STAGED guest account (as: "guest"), or from a guest account the claimed name doesn't list (as: "unlisted"),
// so the judge sees the ENS refusal live. Guests' HBAR is real, so code limits who can spend it and how fast.
import { HttpError, RateLimiter } from "./http.js";

/** Longest objection text accepted from the page (the judge reads it as data either way). */
export const MAX_TEXT_CHARS = 500;
/** Per IP: objections allowed per window. */
export const IP_LIMIT = 3;
export const IP_WINDOW_MS = 10 * 60 * 1000;
/** Per case: objections the API will pay fees for (each guest holds ~8 HBAR, each objection costs ~3). */
export const CASE_LIMIT = 12;

export type ObjectAs = "guest" | "unlisted";

export interface ObjectionRequest {
  text: string;
  as: ObjectAs;
}

/** Posts one objection signed by guest `guest` (1..n) claiming `ensName`. Real version: submitObjection. */
export type SubmitAsGuest = (guest: number, ensName: string, text: string) => Promise<{ ok: boolean; seq: number | null; txId: string; status: string }>;

/** Strict body check. Control and text-direction characters are removed (newlines kept); the result is never empty. */
export function parseObjectionRequest(body: unknown): ObjectionRequest {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (!b) throw new HttpError(400, "body must be { text, as }");
  if (b.as !== "guest" && b.as !== "unlisted") throw new HttpError(400, 'as must be "guest" or "unlisted"');
  if (typeof b.text !== "string") throw new HttpError(400, "text must be a string");
  // eslint-disable-next-line no-control-regex
  const text = b.text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim();
  if (!text) throw new HttpError(400, "text is empty");
  if ([...text].length > MAX_TEXT_CHARS) throw new HttpError(400, `text over ${MAX_TEXT_CHARS} characters`);
  return { text, as: b.as };
}

export class ObjectionDesk {
  private readonly perIp: RateLimiter;
  private readonly perCase = new Map<string, number>();
  private next = 0;

  constructor(
    private readonly submit: SubmitAsGuest,
    private readonly guests: number, // how many guest accounts exist (guest-1 … guest-n)
    parent = "docket.eth",
    now: () => number = Date.now,
    private readonly nameFor = (n: number) => `guest-${n}.${parent}`,
  ) {
    if (guests < 2) throw new Error("need at least 2 guest accounts (unlisted signs from one, claims another)");
    this.perIp = new RateLimiter(IP_LIMIT, IP_WINDOW_MS, now);
  }

  /**
   * @param caseOpen whether the case is still taking objections (from the store: status "open")
   * @returns the topic sequence number and transaction of the posted objection
   */
  async object(caseId: string, caseOpen: boolean, ip: string, req: ObjectionRequest): Promise<{ seq: number; txId: string; ensName: string }> {
    if (!caseOpen) throw new HttpError(409, `${caseId} is not open for objections`);
    if ((this.perCase.get(caseId) ?? 0) >= CASE_LIMIT) throw new HttpError(429, `${caseId} has taken its ${CASE_LIMIT} page objections`);
    if (!this.perIp.take(ip)) throw new HttpError(429, `at most ${IP_LIMIT} objections per ${IP_WINDOW_MS / 60000} minutes; try again in ${this.perIp.retryAfter(ip)} s`);

    const signer = (this.next++ % this.guests) + 1;
    // unlisted: sign from `signer` but claim the next guest's name, which lists a different account → refused unread.
    const claimed = req.as === "guest" ? signer : (signer % this.guests) + 1;
    const ensName = this.nameFor(claimed);
    const r = await this.submit(signer, ensName, req.text);
    if (!r.ok || r.seq === null) throw new HttpError(502, `the objection did not land (${r.status})`);
    this.perCase.set(caseId, (this.perCase.get(caseId) ?? 0) + 1);
    return { seq: r.seq, txId: r.txId, ensName };
  }
}
