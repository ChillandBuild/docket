// readHoldings: freeze status + balance per account from the mirror node, offline with a fake mirror.
import { describe, expect, it } from "vitest";
import { readHoldings, type MirrorGet } from "../src/brain/judge.js";

const USDX = "0.0.11726428";
const A = "0.0.11726217";
const B = "0.0.11726218";

/** Fake mirror: answers per account; a function value throws. */
const fake = (byAccount: Record<string, unknown>) => {
  const paths: string[] = [];
  const get = (async (path: string) => {
    paths.push(path);
    const acct = /\/accounts\/([^/]+)\/tokens/.exec(path)?.[1] ?? "";
    const v = byAccount[decodeURIComponent(acct)];
    if (typeof v === "function") throw new Error("mirror down");
    return v ?? { tokens: [] };
  }) as MirrorGet;
  return { get, paths };
};
const rel = (freeze_status: string, balance: unknown, token_id = USDX) => ({ tokens: [{ token_id, freeze_status, balance }] });

describe("readHoldings", () => {
  it("reads freeze status and balance for each account, in order", async () => {
    const f = fake({ [A]: rel("FROZEN", 0), [B]: rel("UNFROZEN", 2000000000000) });
    expect(await readHoldings(f.get, [A, B], USDX)).toEqual([
      { account: A, token: USDX, frozen: true, balance: "0" },
      { account: B, token: USDX, frozen: false, balance: "2000000000000" },
    ]);
    expect(f.paths).toEqual([`/accounts/${A}/tokens?token.id=${USDX}`, `/accounts/${B}/tokens?token.id=${USDX}`]);
  });

  it("leaves out accounts it can't read or that can't be frozen, never guessing", async () => {
    const f = fake({
      [A]: () => { throw new Error(); },        // mirror error
      [B]: rel("NOT_APPLICABLE", 5),            // token has no freeze key: no claim either way
      "0.0.3": { tokens: [] },                  // not associated
      "0.0.4": rel("UNFROZEN", 5, "0.0.999"),   // a different token's row
    });
    expect(await readHoldings(f.get, [A, B, "0.0.3", "0.0.4"], USDX)).toEqual([]);
  });

  it("keeps the freeze status but drops a balance that isn't a clean whole number", async () => {
    for (const bad of [-1, 1.5, "12abc", "", null, Number.MAX_SAFE_INTEGER + 2]) {
      const out = await readHoldings(fake({ [B]: rel("UNFROZEN", bad) }).get, [B], USDX);
      expect(out, JSON.stringify(bad)).toEqual([{ account: B, token: USDX, frozen: false }]);
    }
    const big = await readHoldings(fake({ [B]: rel("UNFROZEN", "9223372036854775807") }).get, [B], USDX);
    expect(big[0]!.balance).toBe("9223372036854775807");
  });

  it("encodes the account and token in the path", async () => {
    const f = fake({});
    await readHoldings(f.get, ["0.0.1/../x"], "0.0.5?y=1");
    expect(f.paths[0]).toBe("/accounts/0.0.1%2F..%2Fx/tokens?token.id=0.0.5%3Fy%3D1");
  });
});
