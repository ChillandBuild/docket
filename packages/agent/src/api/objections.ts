// POST /api/cases/:id/objections (PRD §8.2): a judge objects from the page with no wallet. The server signs from a
// funded STAGED guest account (as: "guest"), or from a guest account the claimed name doesn't list (as: "unlisted"),
// so the judge sees the ENS refusal live. Guests' HBAR is real, so code limits who can spend it and how fast.
import { HttpError, RateLimiter } from "./http.js";

/** Longest objection text accepted from the page (the judge reads it as data either way). */
export const MAX_TEXT_CHARS = 500;
/** One HCS chunk is 1024 bytes and every chunk pays the 2 HBAR fee, so the whole body must fit one chunk. */
export const MAX_BODY_BYTES = 900;
/** Per IP: objections allowed per window. */
export const IP_LIMIT = 3;
export const IP_WINDOW_MS = 10 * 60 * 1000;
/** Per case and across all cases per hour: the guests hold ~8 HBAR each and an objection costs ~3.1. */
export const CASE_LIMIT = 4;
export const GLOBAL_LIMIT = 6;
export const GLOBAL_WINDOW_MS = 60 * 60 * 1000;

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
  // The posted body is {"ensName":"guest-N.docket.eth","text":…,"evidence":[]}; check its size as JSON, in bytes.
  if (Buffer.byteLength(JSON.stringify({ ensName: "guest-99.docket.eth", text, evidence: [] })) > MAX_BODY_BYTES) {
    throw new HttpError(400, "text too long once encoded (non-Latin characters take more bytes); shorten it");
  }
  return { text, as: b.as };
}

/** Whether guest n can pay for one more objection (real version: its balance, cached). Unknown → true. */
export type CanPay = (guest: number) => Promise<boolean>;

export class ObjectionDesk {
  private readonly perIp: RateLimiter;
  private readonly global: RateLimiter;
  private readonly perCase = new Map<string, number>(); // reserved or landed, per case
  private next = 0;
  private queue: Promise<unknown> = Promise.resolve(); // one submit at a time: no burst of parallel SDK clients

  constructor(
    private readonly submit: SubmitAsGuest,
    private readonly guests: number, // how many guest accounts exist (guest-1 … guest-n)
    parent = "docket.eth",
    now: () => number = Date.now,
    private readonly canPay: CanPay = async () => true,
    private readonly nameFor = (n: number) => `guest-${n}.${parent}`,
  ) {
    if (guests < 2) throw new Error("need at least 2 guest accounts (unlisted signs from one, claims another)");
    this.perIp = new RateLimiter(IP_LIMIT, IP_WINDOW_MS, now);
    this.global = new RateLimiter(GLOBAL_LIMIT, GLOBAL_WINDOW_MS, now);
  }

  /**
   * @param caseOpen whether the case is still taking objections (from the store: status "open")
   * @returns the topic sequence number and transaction of the posted objection
   */
  async object(caseId: string, caseOpen: boolean, ip: string, req: ObjectionRequest): Promise<{ seq: number; txId: string; ensName: string }> {
    if (!caseOpen) throw new HttpError(409, `${caseId} is not open for objections`);
    // Reserve the case slot BEFORE any await, so parallel requests can't all pass the check; give it back on failure.
    const used = this.perCase.get(caseId) ?? 0;
    if (used >= CASE_LIMIT) throw new HttpError(429, `${caseId} has taken its ${CASE_LIMIT} page objections`);
    this.perCase.set(caseId, used + 1);
    const release = () => this.perCase.set(caseId, Math.max(0, (this.perCase.get(caseId) ?? 1) - 1));

    if (!this.perIp.take(ip)) {
      release();
      throw new HttpError(429, `at most ${IP_LIMIT} objections per ${IP_WINDOW_MS / 60000} minutes; try again in ${this.perIp.retryAfter(ip)} s`);
    }
    if (!this.global.take("all")) {
      release();
      this.perIp.refund(ip);
      throw new HttpError(429, `the demo takes at most ${GLOBAL_LIMIT} page objections an hour; try again in ${this.global.retryAfter("all")} s`);
    }

    const run = this.queue.then(async () => {
      // The next guest in rotation that can still pay; none → nothing is sent.
      let signer = 0;
      for (let i = 0; i < this.guests && !signer; i++) {
        const g = (this.next++ % this.guests) + 1;
        if (await this.canPay(g)) signer = g;
      }
      if (!signer) throw new HttpError(503, "the demo's guest accounts are out of HBAR for now; the team has been alerted");
      // unlisted: sign from `signer` but claim the next guest's name, which lists a different account → refused unread.
      const claimed = req.as === "guest" ? signer : (signer % this.guests) + 1;
      const ensName = this.nameFor(claimed);
      const r = await this.submit(signer, ensName, req.text);
      if (!r.ok || r.seq === null) {
        const code = /^[A-Z_]{3,64}$/.test(r.status) ? r.status : "unknown error"; // a Hedera status code, never raw SDK text
        throw new HttpError(502, `the objection did not land (${code})`);
      }
      return { seq: r.seq, txId: r.txId, ensName };
    });
    this.queue = run.catch(() => undefined);
    try {
      return await run;
    } catch (e) {
      release(); // nothing landed: the slot goes back (the IP and hourly hits stay, so failures can't be hammered)
      throw e;
    }
  }
}
