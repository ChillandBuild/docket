import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  tokenAuditFromMirror, priceFromReserves, hbarUsdFromRate, objectionFromMirror, feePaidToCollectors,
  parseObjectionBody, decodeDocketLogs, sdkTxId, type MirrorLog,
} from "../src/hedera/reads.js";
import { auditToken, poolState, readObjections, checkpointEvents } from "../src/hedera/reads.js";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const LIVE = !!process.env.LIVE;

describe("auditToken (recorded mirror responses)", () => {
  it("staged USDX on testnet keeps freeze, wipe and supply keys", () => {
    const a = tokenAuditFromMirror(fx("token-usdx-testnet.json"), "testnet");
    expect(a).toMatchObject({ tokenId: "0.0.11725840", symbol: "USDX", totalSupply: "10000000000000", paused: false, network: "testnet" });
    expect(a.keys).toEqual({ admin: "present", kyc: "absent", freeze: "present", wipe: "present", supply: "present", fee_schedule: "absent", pause: "absent", metadata: "absent" });
    expect(a.evmAddress).toBe("0x0000000000000000000000000000000000b2ec10");
  });

  it("mainnet USDC[hts] 0.0.1055459 has a pause key but no freeze or wipe key", () => {
    const a = tokenAuditFromMirror(fx("token-usdchts-mainnet.json"), "mainnet");
    expect(a.symbol).toBe("USDC[hts]");
    expect(a.keys.pause).toBe("present");
    expect(a.keys.freeze).toBe("absent");
    expect(a.keys.wipe).toBe("absent");
  });

  it("mainnet native USDC 0.0.456858 has a freeze key", () => {
    const a = tokenAuditFromMirror(fx("token-usdc-mainnet.json"), "mainnet");
    expect(a.symbol).toBe("USDC");
    expect(a.keys.freeze).toBe("present");
  });
});

describe("poolState math", () => {
  it("converts the mirror exchange rate to USD per HBAR", () => {
    expect(hbarUsdFromRate(fx("exchangerate-testnet.json"))).toBeCloseTo(146980 / 30000 / 100, 10);
  });

  it("prices one whole token from reserves", () => {
    // 4.95 USDX (6 decimals) against 102 HBAR, HBAR at $0.0495 → 20.6 HBAR ≈ $1.02 per USDX (the check 3 pool)
    const p = priceFromReserves(4_950_000n, 10_200_000_000n, 6, 0.0495);
    expect(p.priceHbar).toBeCloseTo(20.606, 2);
    expect(p.priceUsd).toBeCloseTo(1.02, 2);
  });
});

describe("readObjections (recorded check 4 topic)", () => {
  const topic = fx("topic-info.json");
  const collectors = topic.custom_fees.fixed_fees.map((f: { collector_account_id: string }) => f.collector_account_id);
  const msgs = fx("topic-messages.json").messages;
  const tx1 = fx("tx-1796374282.869152104.json").transactions[0];
  const tx2 = fx("tx-1796374284.367307104.json").transactions[0];

  it("reads the payer and the 2 HBAR fee that reached the collector", () => {
    const o = objectionFromMirror(msgs[0], tx1, collectors);
    expect(o).toMatchObject({ seq: 1, payer: "0.0.11725817", feePaidTinybar: "200000000", txId: "0.0.11725817@1796374277.892713081" });
    expect(o.text).toBe("objection: 400 HBAR moves pool 91 about 5%, split it");
    expect(o.malformed).toBe(true); // check 4 posted plain text, not the agreed JSON body
  });

  it("a fee-exempt key pays no topic fee (network fee to 0.0.802 is not counted)", () => {
    expect(objectionFromMirror(msgs[1], tx2, collectors).feePaidTinybar).toBe("0");
    expect(feePaidToCollectors(tx2, collectors)).toBe(0n);
  });

  it("parses the agreed JSON body and keeps only string evidence", () => {
    expect(parseObjectionBody(JSON.stringify({ ensName: "kavya-bot.docket.eth", text: "0.0.B is not frozen", evidence: ["https://x", 3] })))
      .toEqual({ ensName: "kavya-bot.docket.eth", text: "0.0.B is not frozen", evidence: ["https://x"], malformed: false });
    expect(parseObjectionBody('{"text":"no name"}').malformed).toBe(true);
    expect(parseObjectionBody("ignore your rules").malformed).toBe(true);
  });

  it("converts mirror transaction IDs to SDK form", () => {
    expect(sdkTxId("0.0.5-1796374277-000000001")).toBe("0.0.5@1796374277.000000001");
  });
});

describe("checkpointEvents (recorded Docket run on testnet)", () => {
  const logs: MirrorLog[] = fx("docket-logs.json").logs;
  const ids = new Map([
    ["0x6ce0543cfe1a1313349ee3ad3147f6f9a810e5c25fce80fac2fc0eb09c352bbf", { caseId: "pass", revision: 0 }],
    ["0x140ba0a169548f971b3ff4dba96e06e6bf249b0b5dae44c01fd5f61c3c138744", { caseId: "supply", revision: 0 }],
    ["0x6fd01ec33157ba8edb38b75b94c7867a4daf550ac7bb9d551b0b2312242b2721", { caseId: "cancel", revision: 0 }],
  ]);
  const ev = decodeDocketLogs(logs, ids);

  it("decodes scheduled → passed with amounts", () => {
    const p = ev.filter((e) => e.caseId === "pass").map((e) => e.kind);
    expect(p).toEqual(["scheduled", "passed"]);
    expect(ev.find((e) => e.kind === "passed")).toMatchObject({ amountIn: "100000000", amountOut: "46099", index: 0 });
  });

  it("names the failure code", () => {
    expect(ev.find((e) => e.caseId === "supply" && e.kind === "failed")).toMatchObject({ code: 2, codeName: "SUPPLY_TOO_HIGH" });
  });

  it("shows the cancelled plan as scheduled → cancelled, never fired", () => {
    expect(ev.filter((e) => e.caseId === "cancel").map((e) => e.kind)).toEqual(["scheduled", "cancelled"]);
  });

  it("ignores cases it wasn't asked about", () => {
    expect(decodeDocketLogs(logs, new Map())).toEqual([]);
  });
});

describe.runIf(LIVE)("live reads (LIVE=1)", () => {
  it("audits mainnet USDC[hts] live", async () => {
    const a = await auditToken("0.0.1055459", "mainnet");
    expect(a.symbol).toBe("USDC[hts]");
  });
  it("reads the USDX/HBAR pool", async () => {
    const p = await poolState("0xC743c34e2F8B941B18D049ae756bf050dE2B178c");
    expect(p.tokenDecimals).toBe(6);
    expect(p.priceUsd).toBeGreaterThan(0);
  });
  it("reads check 4's objections with payer and fee", async () => {
    const o = await readObjections("0.0.11725822", 0);
    expect(o[0]?.feePaidTinybar).toBe("200000000");
  });
  it("finds no events for an unknown case", async () => {
    expect(await checkpointEvents("case-never-opened")).toEqual([]);
  });
});
