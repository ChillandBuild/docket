"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, docketApi, hashscanTx } from "~~/utils/docket/api";
import type { ObjectAs, ObjectionPosted } from "~~/utils/docket/types";

const MAX_CHARS = 500;
const MAX_BODY_BYTES = 900; // same check as the API: the whole body must fit one HCS chunk
const bodyBytes = (text: string) => new TextEncoder().encode(JSON.stringify({ ensName: "guest-99.docket.eth", text, evidence: [] })).length;

/** A judge objects from the page with no wallet: the agent signs from a STAGED guest account that pays the fee. */
export const ObjectionForm = ({ caseId, open }: { caseId: string; open: boolean }) => {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const send = useMutation<ObjectionPosted, ApiError, ObjectAs>({
    mutationFn: as => docketApi.object(caseId, text.trim(), as),
    onSuccess: () => {
      setText("");
      void qc.invalidateQueries({ queryKey: ["docket", "case", caseId] });
    },
    onError: e => {
      if (e.status === 429 && e.retryAfter) setRetryAt(Date.now() + e.retryAfter * 1000);
    },
  });

  useEffect(() => {
    if (!retryAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [retryAt]);
  const wait = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;

  if (!open) {
    return <p className="text-sm text-base-content/70">Objections are closed for this case.</p>;
  }

  const chars = [...text.trim()].length;
  const tooLong = chars > MAX_CHARS || bodyBytes(text.trim()) > MAX_BODY_BYTES;
  const blocked = send.isPending || chars === 0 || tooLong || wait > 0;
  const e = send.error;
  const okLink = send.data ? hashscanTx(send.data.txId) : null;

  return (
    <section className="card bg-base-100 border border-primary/40" aria-labelledby="object">
      <div className="card-body gap-3">
        <h2 id="object" className="card-title text-base">
          File an objection yourself
        </h2>
        <p className="text-sm text-base-content/70">
          Say what the plan misses. A true objection changes the plan and earns its sender 2 + 3 HBAR. This posts a real
          Hedera testnet message; the 2 HBAR fee is paid by one of our STAGED guest accounts, so you need no wallet.
        </p>
        <label className="form-control">
          <textarea
            className={`textarea textarea-bordered w-full min-h-24 ${tooLong ? "textarea-error" : ""}`}
            placeholder="e.g. 0.0.11726218 still holds USDX and isn't frozen."
            value={text}
            maxLength={MAX_CHARS * 2}
            onChange={ev => setText(ev.target.value)}
            aria-describedby="object-count"
          />
          <span id="object-count" className={`text-xs mt-1 ${tooLong ? "text-error" : "text-base-content/50"}`}>
            {chars}/{MAX_CHARS}
            {tooLong && chars <= MAX_CHARS && " (too long once encoded; shorten it)"}
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={blocked} onClick={() => send.mutate("guest")}>
            {send.isPending && send.variables === "guest" ? <span className="loading loading-spinner loading-sm" /> : null}
            Object as guest
          </button>
          <button className="btn btn-outline" disabled={blocked} onClick={() => send.mutate("unlisted")}>
            {send.isPending && send.variables === "unlisted" ? <span className="loading loading-spinner loading-sm" /> : null}
            Object from an unlisted account
          </button>
        </div>
        <p className="text-xs text-base-content/60">
          &ldquo;Unlisted&rdquo; signs from one guest account but claims another guest&apos;s ENS name, so the agent refuses it unread:
          that is the ENS check, live.
        </p>

        <div aria-live="polite">
          {send.isPending && <div className="alert">Posting to the objection topic…</div>}
          {send.isSuccess && send.data && (
            <div className="alert alert-success text-sm">
              <span>
                Posted as objection #{send.data.seq}.{" "}
                {okLink && (
                  <a href={okLink} target="_blank" rel="noopener noreferrer" className="link">
                    See it on HashScan
                  </a>
                )}{" "}
                The ruling appears below in about a minute.
              </span>
            </div>
          )}
          {e && (
            <div className={`alert text-sm ${e.status === 429 || e.status === 503 ? "alert-warning" : "alert-error"}`}>
              <span>
                {e.status === 409 && "This case just closed: objections are no longer taken."}
                {e.status === 429 &&
                  (e.retryAfter === null
                    ? e.message
                    : wait > 0
                      ? `${e.message.split(";")[0]}. Try again in ${wait} s.`
                      : "You can try again now.")}
                {e.status === 503 && "The demo's guest accounts are out of testnet HBAR right now. We've been alerted; try later."}
                {e.status === 502 && `The objection didn't land on Hedera (${e.message.replace(/^.*\(|\).*$/g, "")}). Nothing was charged; try again.`}
                {e.status === 400 && e.message}
                {e.status === 0 &&
                  "No answer from the agent: your objection may still have landed. Check the list below before trying again."}
                {![0, 400, 409, 429, 502, 503].includes(e.status) && "Something went wrong. Try again in a moment."}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
