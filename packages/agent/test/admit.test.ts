// admit(): refused unread unless the body is well-formed, the fee was paid, and the ENS name lists the payer.
import { describe, expect, it } from "vitest";
import { admit } from "../src/brain/admit.js";
import type { ObjectionRead } from "../src/hedera/types.js";

const FEE = 200000000n;
const o = (over: Partial<ObjectionRead> = {}): ObjectionRead => ({
  seq: 7, consensusAt: "1796470859.261901976", payer: "0.0.11726219", ensName: "kavya-bot.docket.eth",
  text: "B holds USDX", txId: "0.0.11726219@1796470859.261901976", feePaidTinybar: "200000000", malformed: false, ...over,
});
const lists = (account: string | null) => async () => account;

describe("admit", () => {
  it("admits when the ENS name lists the payer and the fee was paid", async () => {
    expect(await admit(o(), lists("0.0.11726219"), FEE)).toBeNull();
  });

  it("refuses a malformed body before any lookup", async () => {
    let looked = false;
    const r = await admit(o({ malformed: true }), async () => { looked = true; return "0.0.11726219"; }, FEE);
    expect(r).toMatch(/JSON/);
    expect(looked).toBe(false);
  });

  it("refuses an unpaid or underpaid fee (a fee-exempt key pays 0)", async () => {
    for (const fee of ["0", "199999999", "", "2e8"]) {
      expect(await admit(o({ feePaidTinybar: fee }), lists("0.0.11726219"), FEE), fee).toMatch(/fee/);
    }
  });

  it("refuses a name that lists nothing, and a payer the name doesn't list (anon)", async () => {
    expect(await admit(o(), lists(null), FEE)).toMatch(/lists no valid/);
    expect(await admit(o({ payer: "0.0.11726221", ensName: "anon.docket.eth" }), lists("0.0.11725851"), FEE)).toMatch(/payer is not/);
  });
});
