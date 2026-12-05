"use client";

// Data hooks for the demo page. Open cases poll every POLL_MS. If the agent can't be reached at all, the page
// falls back to a RECORDED SNAPSHOT (real responses captured from the agent on Dec 5) and says so on screen.
import { useQuery } from "@tanstack/react-query";
import { ApiError, docketApi } from "~~/utils/docket/api";
import { POLL_MS } from "~~/utils/docket/config";
import snapshotCase0003 from "~~/utils/docket/fixtures/case-0003.json";
import snapshotCases from "~~/utils/docket/fixtures/cases.json";
import snapshotReplays from "~~/utils/docket/fixtures/replays.json";
import snapshotVerdict from "~~/utils/docket/fixtures/verdict-live.json";
import type { CaseDetail, CaseSummary, LiveVerdict, Replay } from "~~/utils/docket/types";

export const SNAPSHOT_NOTE = "Recorded snapshot from Dec 5: the live agent can't be reached right now.";

export interface Loaded<T> {
  data: T | undefined;
  isLoading: boolean;
  error: ApiError | null;
  fromSnapshot: boolean; // true: showing recorded data, not live
  stale: boolean; // true: showing the last live data, but the agent stopped answering since
}

const unreachable = (e: unknown) => e instanceof ApiError && e.status === 0;

function withSnapshot<T>(q: { data: T | undefined; isLoading: boolean; error: unknown }, snapshot: T | undefined): Loaded<T> {
  const error = q.error instanceof ApiError ? q.error : q.error ? new ApiError(0, "Something went wrong.") : null;
  if (!q.data && unreachable(q.error) && snapshot !== undefined) {
    return { data: snapshot, isLoading: false, error, fromSnapshot: true, stale: false };
  }
  return { data: q.data, isLoading: q.isLoading, error, fromSnapshot: false, stale: !!q.data && unreachable(q.error) };
}

/** 4xx: never retry. Unreachable: retry once, so the snapshot shows within ~15 s, not ~40. 5xx: twice. */
const retryPolicy = (n: number, e: unknown) => {
  if (e instanceof ApiError && e.status >= 400 && e.status < 500) return false;
  return n < (unreachable(e) ? 1 : 2);
};

export function useCases(): Loaded<CaseSummary[]> {
  const q = useQuery({ queryKey: ["docket", "cases"], queryFn: docketApi.cases, refetchInterval: POLL_MS * 2, retry: retryPolicy });
  return withSnapshot(q, snapshotCases as CaseSummary[]);
}

export function useCase(id: string): Loaded<CaseDetail> {
  const q = useQuery({
    queryKey: ["docket", "case", id],
    queryFn: () => docketApi.case(id),
    // Poll while anything can still change; a finished case is final.
    refetchInterval: query => {
      const e = query.state.error;
      if (query.state.data?.status === "done") return false; // final
      if (e instanceof ApiError && e.status === 404) return false; // no such case: stop asking
      return POLL_MS;
    },
    retry: retryPolicy,
  });
  return withSnapshot(q, id === "case-0003" ? (snapshotCase0003 as unknown as CaseDetail) : undefined);
}

export function useLiveVerdict(): Loaded<LiveVerdict> {
  const q = useQuery({ queryKey: ["docket", "verdict"], queryFn: docketApi.liveVerdict, refetchInterval: 60_000, retry: retryPolicy });
  return withSnapshot(q, snapshotVerdict as LiveVerdict);
}

/** Recorded incidents never change, so one read is enough; the fixture shows if the agent can't be reached. */
export function useReplays(): Loaded<Replay[]> {
  const q = useQuery({ queryKey: ["docket", "replays"], queryFn: docketApi.replays, staleTime: 5 * 60_000, retry: retryPolicy });
  return withSnapshot(q, snapshotReplays as Replay[]);
}
