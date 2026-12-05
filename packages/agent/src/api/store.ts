// Case views for the API, rebuilt from the public HCS log (the lifecycle writes every step there).
// Nothing is kept only in memory: a restart loses nothing, and the page shows exactly the public record.
// Entries are data written by our own agent, but parsing stays defensive: unknown shapes are skipped.
import type { MirrorGet } from "../brain/judge.js";
import { MAX_UPHELD_PAYOUTS } from "../brain/lifecycle.js";
import type { LogEntry, Mode, Plan, Ruling } from "../shared/types.js";

export type CaseStatus = "open" | "closed" | "scheduled" | "done";

export interface CaseSummary {
  id: string;
  mode: Mode;
  ensName: string;
  status: CaseStatus;
  expiresAt: number;
}

export interface ObjectionView {
  seq: number;
  payer: string;
  ensName: string;
  txId: string;
  link: string;
  ruling: Ruling | null;
  payout: { paid: boolean; txId?: string; link?: string; reason?: string } | null;
  changeBlocked: string | null;
  /** What the objector wrote, from the objection topic. Untrusted: show as plain text only. Null if not read. */
  text: string | null;
}

export interface CheckpointView {
  revision: number; // which booking of the case (0 first; a re-plan books 1, 2…)
  index: number;
  kind: "passed" | "failed";
  codeName?: string;
  amountIn?: string;
  amountOut?: string;
  poolPriceUsd?: number; // refused: the pool's price at that moment (what the buy would have paid)
  link: string;
}

export interface Schedule {
  revision: number;
  link: string;
  booked: { index: number; fireAt: number }[];
  ok: boolean;
  replacesRevision: number | null;
  conditions: Plan["conditions"] | null; // as booked (null in logs from before Dec 6)
}

export interface CaseDetail extends CaseSummary {
  plan: Plan | null; // as opened (null for cases logged before the plan was)
  /** Who wrote the plan: the planner model (bounded by code) or the code baseline; null in logs before Dec 6. */
  planner: { source: "model" | "baseline"; model: string | null; reasons: string[]; adjustments: string[] } | null;
  finalConditions: Plan["conditions"] | null; // after every upheld ruling, as booked
  audits: Plan["audits"];
  objections: ObjectionView[];
  payoutsLeft: number;
  schedule: Schedule | null; // the latest booking
  schedules: Schedule[]; // every booking, oldest first (a re-plan cancels one revision and books the next)
  checkpoints: CheckpointView[];
  links: { ensRegistration: string[]; logTopic: string; objectionTopic: string | null };
  objectionTopicId: string | null;
  logSeqs: number[]; // HCS log sequence numbers this view was built from
}

/** A log entry plus where it sits on the log topic. */
export interface LoggedEntry extends LogEntry {
  logSeq: number;
  consensusAt: string;
}

const CASE_RE = /^case-\d{4,8}$/;
/** HashScan link for an SDK-form transaction id ("0.0.n@seconds.nanos"); anything else gets no link. */
const hashscanTx = (id: string) => (/^0\.0\.\d+@\d+\.\d+$/.test(id) ? `https://hashscan.io/testnet/transaction/${id}` : "");
/** Only links to the two explorers we use are passed on; anything else (a log field is a string we didn't check) is dropped. */
const safeLink = (v: unknown) => {
  const s = typeof v === "string" ? v : "";
  return /^https:\/\/(hashscan\.io\/testnet|sepolia\.etherscan\.io)\/[\w./@%:?=&-]*$/.test(s) ? s : undefined;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

interface MirrorMessage {
  sequence_number: number;
  consensus_timestamp: string;
  message: string;
  chunk_info?: { initial_transaction_id?: { account_id?: string; transaction_valid_start?: string }; number?: number; total?: number } | null;
}

/** Decode a page of topic messages into log entries, joining chunked messages. Incomplete chunk sets wait. */
export function decodeLog(messages: MirrorMessage[]): LoggedEntry[] {
  const out: LoggedEntry[] = [];
  const parts = new Map<string, MirrorMessage[]>();
  const push = (text: string, first: MirrorMessage) => {
    try {
      const e = obj(JSON.parse(text));
      if (typeof e.kind === "string" && typeof e.caseId === "string") {
        out.push({ kind: e.kind as LogEntry["kind"], caseId: e.caseId, at: str(e.at) ?? "", data: e.data, logSeq: first.sequence_number, consensusAt: first.consensus_timestamp });
      }
    } catch { /* not ours or not JSON: skipped */ }
  };
  for (const m of [...messages].sort((a, b) => a.sequence_number - b.sequence_number)) {
    const total = m.chunk_info?.total ?? 1;
    if (total <= 1) {
      push(Buffer.from(m.message, "base64").toString("utf8"), m);
      continue;
    }
    const id = `${m.chunk_info?.initial_transaction_id?.account_id}@${m.chunk_info?.initial_transaction_id?.transaction_valid_start}`;
    const set = [...(parts.get(id) ?? []), m];
    parts.set(id, set);
    if (set.length === total) {
      const ordered = set.sort((a, b) => (a.chunk_info?.number ?? 0) - (b.chunk_info?.number ?? 0));
      push(Buffer.concat(ordered.map((c) => Buffer.from(c.message, "base64"))).toString("utf8"), ordered[0]!);
      parts.delete(id);
    }
  }
  return out.sort((a, b) => a.logSeq - b.logSeq);
}

/** Fold one case's entries (oldest first) into its detail view. `nowS` decides open vs closed. */
export function buildCase(caseId: string, entries: LoggedEntry[], nowS: number, logTopic: string): CaseDetail | null {
  const mine = entries.filter((e) => e.caseId === caseId);
  // A case re-opened under the same id (a re-run) starts over from its latest CASE_OPENED.
  const lastOpen = mine.map((e) => e.kind).lastIndexOf("CASE_OPENED");
  if (lastOpen < 0) return null;
  const run = mine.slice(lastOpen);
  const opened = obj(run[0]!.data);
  const plan = (opened.plan && typeof opened.plan === "object" ? opened.plan : null) as Plan | null;
  const expiresAt = num(opened.expiry) ?? 0;

  const objections = new Map<number, ObjectionView>();
  const view = (seq: number): ObjectionView => {
    let v = objections.get(seq);
    if (!v) objections.set(seq, (v = { seq, payer: "", ensName: "", txId: "", link: "", ruling: null, payout: null, changeBlocked: null, text: null }));
    return v;
  };
  let closed: Record<string, unknown> | null = null;
  const schedules: Schedule[] = [];
  const checkpoints: CheckpointView[] = [];

  for (const e of run) {
    const d = obj(e.data);
    const seq = num(d.seq);
    switch (e.kind) {
      case "OBJECTION":
        if (seq === undefined) break;
        Object.assign(view(seq), { payer: str(d.payer) ?? "", ensName: str(d.ensName) ?? "", txId: str(d.txId) ?? "" });
        view(seq).link = view(seq).txId ? hashscanTx(view(seq).txId) : "";
        break;
      case "RULING":
      case "REFUSED":
        if (seq !== undefined && typeof d.verdict === "string") view(seq).ruling = d as unknown as Ruling;
        break;
      case "PAYOUT":
        if (seq !== undefined) view(seq).payout = { paid: d.paid === true, txId: str(d.txId), link: safeLink(d.link), reason: str(d.reason) };
        break;
      case "CHANGE_BLOCKED":
        if (seq !== undefined) view(seq).changeBlocked = str(d.reason) ?? "blocked";
        break;
      case "CASE_CLOSED":
        closed = d;
        break;
      case "PLAN_SCHEDULED": {
        const booked = Array.isArray(d.scheduled) ? d.scheduled : Array.isArray(d.bookedOnChain) ? d.bookedOnChain : [];
        schedules.push({
          revision: num(d.revision) ?? 0,
          ok: d.ok !== false,
          link: safeLink(d.link) ?? "",
          booked: booked.map((b) => obj(b)).filter((b) => num(b.index) !== undefined).map((b) => ({ index: num(b.index)!, fireAt: num(b.fireAt) ?? 0 })),
          replacesRevision: num(d.replacesRevision) ?? null,
          conditions: d.conditions && typeof d.conditions === "object" ? (d.conditions as Plan["conditions"]) : null,
        });
        break;
      }
      case "CHECKPOINT":
        if (num(d.index) !== undefined && (d.kind === "passed" || d.kind === "failed")) {
          checkpoints.push({ revision: num(d.revision) ?? 0, index: num(d.index)!, kind: d.kind, codeName: str(d.codeName), amountIn: str(d.amountIn), amountOut: str(d.amountOut), poolPriceUsd: num(d.poolPriceUsd), link: safeLink(d.link) ?? "" });
        }
        break;
    }
  }

  const sched = schedules.at(-1) ?? null;
  const status: CaseStatus =
    sched && sched.booked.length > 0 && sched.booked.every((b) => checkpoints.some((c) => c.revision === sched.revision && c.index === b.index)) ? "done"
      : sched && sched.booked.length > 0 ? "scheduled"
        : closed || nowS >= expiresAt ? "closed" : "open";
  const paid = [...objections.values()].filter((o) => o.payout?.paid).length;
  const closedData = closed as Record<string, unknown> | null;

  return {
    id: caseId,
    mode: plan?.mode ?? "crisis",
    ensName: str(opened.name) ?? `${caseId}.docket.eth`,
    status,
    expiresAt,
    plan,
    planner: plannerNote(opened.planner),
    finalConditions: sched?.conditions ?? (closedData?.conditions as Plan["conditions"] | undefined) ?? null,
    audits: plan?.audits ?? [],
    objections: [...objections.values()].sort((a, b) => a.seq - b.seq),
    payoutsLeft: Math.max(0, MAX_UPHELD_PAYOUTS - paid),
    schedule: sched,
    schedules,
    checkpoints,
    links: {
      ensRegistration: Array.isArray(opened.txs) ? opened.txs.map(safeLink).filter((t): t is string => t !== undefined) : [],
      logTopic: `https://hashscan.io/testnet/topic/${logTopic}`,
      objectionTopic: /^0\.0\.\d+$/.test(str(opened.topic) ?? "") ? `https://hashscan.io/testnet/topic/${str(opened.topic)}` : null,
    },
    objectionTopicId: /^0\.0\.\d+$/.test(str(opened.topic) ?? "") ? str(opened.topic)! : null,
    logSeqs: run.map((e) => e.logSeq),
  };
}

/** Longest objection text shown (the API accepts at most 500 characters; bots and others may post more). */
export const MAX_SHOWN_TEXT = 500;

/** An objection message's text: the JSON body's `text`, else the raw message. Control and direction characters removed. */
export function objectionText(messageBase64: string): string {
  const raw = Buffer.from(messageBase64, "base64").toString("utf8");
  let text = raw;
  try {
    const b = JSON.parse(raw) as unknown;
    if (b && typeof b === "object" && typeof (b as { text?: unknown }).text === "string") text = (b as { text: string }).text;
  } catch { /* not JSON: show the raw message */ }
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim();
  const chars = [...clean];
  return chars.length > MAX_SHOWN_TEXT ? `${chars.slice(0, MAX_SHOWN_TEXT - 1).join("")}…` : clean;
}

function plannerNote(v: unknown): CaseDetail["planner"] {
  const p = obj(v);
  if (p.source !== "model" && p.source !== "baseline") return null;
  const strings = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 280)).slice(0, 6) : []);
  return { source: p.source, model: str(p.model) ?? null, reasons: strings(p.reasons), adjustments: strings(p.adjustments) };
}

export function summarize(c: CaseDetail): CaseSummary {
  return { id: c.id, mode: c.mode, ensName: c.ensName, status: c.status, expiresAt: c.expiresAt };
}

/** Most mirror pages read per refresh (100 messages each). Past this, newer cases would be hidden: we say so. */
export const MAX_LOG_PAGES = 50;
/** On a failed refresh, the last good read keeps being served for this long. */
export const STALE_OK_MS = 60_000;

/** Reads the whole log topic through the mirror node (paged), cached for `ttlMs`, one refresh at a time. */
export class CaseStore {
  private cache: { at: number; entries: LoggedEntry[] } | null = null;
  private inFlight: Promise<LoggedEntry[]> | null = null;
  constructor(
    private readonly mirrorGet: MirrorGet,
    readonly logTopic: string,
    private readonly ttlMs = 5000,
    private readonly now: () => number = Date.now,
    private readonly warn: (line: string) => void = () => {},
  ) {}

  async entries(): Promise<LoggedEntry[]> {
    if (this.cache && this.now() - this.cache.at < this.ttlMs) return this.cache.entries;
    // Every request after the cache expires shares ONE mirror read instead of each starting its own paging run.
    this.inFlight ??= this.refresh().finally(() => { this.inFlight = null; });
    try {
      return await this.inFlight;
    } catch (e) {
      if (this.cache && this.now() - this.cache.at < STALE_OK_MS) return this.cache.entries; // mirror hiccup: stale is fine
      throw e;
    }
  }

  private async refresh(): Promise<LoggedEntry[]> {
    const messages: MirrorMessage[] = [];
    let path: string | null = `/topics/${encodeURIComponent(this.logTopic)}/messages?order=asc&limit=100`;
    let page = 0;
    for (; path && page < MAX_LOG_PAGES; page++) {
      const r: { messages?: MirrorMessage[]; links?: { next?: string | null } } = await this.mirrorGet(path);
      messages.push(...(r.messages ?? []));
      path = r.links?.next ? r.links.next.replace(/^\/api\/v1/, "") : null;
    }
    if (path) this.warn(`log topic ${this.logTopic} has more than ${MAX_LOG_PAGES * 100} messages; newer cases are not shown`);
    const entries = decodeLog(messages);
    this.cache = { at: this.now(), entries };
    return entries;
  }

  async list(): Promise<CaseSummary[]> {
    const entries = await this.entries();
    const ids = [...new Set(entries.filter((e) => e.kind === "CASE_OPENED" && CASE_RE.test(e.caseId)).map((e) => e.caseId))];
    const nowS = Math.floor(this.now() / 1000);
    return ids
      .map((id) => buildCase(id, entries, nowS, this.logTopic))
      .filter((c): c is CaseDetail => c !== null)
      .map(summarize)
      .sort((a, b) => b.expiresAt - a.expiresAt);
  }

  async get(caseId: string): Promise<CaseDetail | null> {
    if (!CASE_RE.test(caseId)) return null;
    const c = buildCase(caseId, await this.entries(), Math.floor(this.now() / 1000), this.logTopic);
    if (c) await this.fillTexts(c);
    return c;
  }

  /** Topic messages never change, so each text is read once and kept. A failed read leaves `text` null. */
  private texts = new Map<string, string>();
  private async fillTexts(c: CaseDetail): Promise<void> {
    const topic = c.objectionTopicId;
    if (!topic || c.objections.length === 0) return;
    const missing = c.objections.filter((o) => !this.texts.has(`${topic}#${o.seq}`)).map((o) => o.seq);
    if (missing.length > 0) {
      const lo = Math.min(...missing);
      const hi = Math.max(...missing);
      try {
        const r: { messages?: { sequence_number: number; message: string }[] } = await this.mirrorGet(
          `/topics/${encodeURIComponent(topic)}/messages?sequencenumber=gte:${lo}&sequencenumber=lte:${hi}&limit=100`);
        for (const m of r.messages ?? []) this.texts.set(`${topic}#${m.sequence_number}`, objectionText(m.message));
      } catch (e) {
        this.warn(`objection texts ${topic} ${lo}-${hi}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    for (const o of c.objections) o.text = this.texts.get(`${topic}#${o.seq}`) ?? null;
  }
}
