"use client";

// Live ENS reads from the browser (CLAUDE.md rule 6: ENS is read live through the Universal Resolver, never
// hard-coded). Same call the agent uses: viem's getEnsText on Sepolia, whose Universal Resolver is built in (≥2.35).
import { useQuery } from "@tanstack/react-query";
import { http, createPublicClient } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { SEPOLIA_RPC_URL } from "~~/utils/docket/config";

let client: ReturnType<typeof createPublicClient> | undefined;
const ens = () => (client ??= createPublicClient({ chain: sepolia, transport: http(SEPOLIA_RPC_URL) }));

/**
 * null when the name has no such record (or no longer resolves: an expired case name; viem returns null for a
 * resolver that isn't there). An RPC or network failure THROWS, so react-query retries it and the page can say
 * "couldn't read ENS" instead of showing a failure as a fact.
 */
async function text(name: string, key: string): Promise<string | null> {
  let n: string;
  try {
    n = normalize(name);
  } catch {
    return null; // not a valid ENS name at all: it lists nothing
  }
  return ens().getEnsText({ name: n, key });
}

export interface EnsCase {
  windowClose: number | null; // unix seconds, from the docket.window-close record
  status: string | null;
  thesis: string | null;
  resolves: boolean; // false: the name no longer resolves (expired) or was never set
}

/** The case name's own records, read live. While a case is open this is the trial clock. */
export function useEnsCase(ensName: string | undefined, open: boolean) {
  return useQuery({
    queryKey: ["ens", "case", ensName],
    enabled: !!ensName,
    retry: 2,
    refetchInterval: open ? 30_000 : false,
    queryFn: async (): Promise<EnsCase> => {
      const [close, status, thesis] = await Promise.all([
        text(ensName!, "docket.window-close"),
        text(ensName!, "docket.status"),
        text(ensName!, "docket.thesis"),
      ]);
      const n = close !== null && /^\d{9,11}$/.test(close) ? Number(close) : null;
      return { windowClose: n, status, thesis, resolves: close !== null || status !== null || thesis !== null };
    },
  });
}

/** The Hedera account an objector's name lists: exactly "0.0.<n>" or null (same strict rule as the agent). */
export function useEnsHederaAccount(ensName: string | undefined) {
  return useQuery({
    queryKey: ["ens", "hedera.account", ensName],
    enabled: !!ensName,
    retry: 2,
    staleTime: 60_000,
    queryFn: async () => {
      const v = await text(ensName!, "hedera.account");
      return v !== null && /^0\.0\.\d+$/.test(v) ? v : null;
    },
  });
}
