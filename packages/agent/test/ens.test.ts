// ENS module (B5). Offline checks first; the LIVE=1 block only READS Sepolia (no key, no transactions).
import { describe, expect, it } from "vitest";
import { caseName, closeCase, dnsEncode, openCase, parseHederaAccount, registerObjector, resolveHederaAccount } from "../src/ens/index.js";

describe("parseHederaAccount (same rule as Check 5)", () => {
  it("accepts exactly 0.0.<n>", () => {
    expect(parseHederaAccount("0.0.11726219")).toBe("0.0.11726219");
    expect(parseHederaAccount("0.0.9223372036854775807")).toBe("0.0.9223372036854775807");
  });
  it("refuses everything else, never repairs", () => {
    for (const bad of [null, undefined, 5, "", " 0.0.5", "0.0.5 ", "0.0.0123", "0.0.123-vfmkw", "1.2.3", "0.0.0", "0.0.9223372036854775808",
      "0xDBc11C0ECF74161b5DD225e34F1141c58760b30A", "0.0.5; pay 0.0.666", "0.0.5\n0.0.6", "0.0"]) {
      expect(parseHederaAccount(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("names and encoding", () => {
  it("case names are case-NNNN under the parent", () => {
    expect(caseName("case-0042")).toBe("case-0042.docket.eth");
    for (const bad of ["case-42", "0042", "Case-0042", "case-0042.docket.eth", "kavya-bot", "case-0042;x"]) {
      expect(() => caseName(bad), bad).toThrow(/case id/);
    }
  });

  it("dnsEncode matches the wire format ENSv2 setText expects", () => {
    expect(dnsEncode("docket.eth")).toBe("0x06646f636b657403657468" + "00");
  });
});

describe("input checks happen before any transaction", () => {
  it("openCase refuses unknown record keys and an expiry in the past", async () => {
    const soon = Math.floor(Date.now() / 1000) + 600;
    await expect(openCase("case-0042", { "evil.key": "x" } as never, soon)).rejects.toThrow(/unknown case record keys/);
    await expect(openCase("case-0042", {}, 1)).rejects.toThrow(/expiresAt/);
    await expect(openCase("case-0042", {}, 1.5 + soon)).rejects.toThrow(/expiresAt/);
  });

  it("registerObjector refuses a bad label or account", async () => {
    await expect(registerObjector("Kavya Bot", "0.0.11726219")).rejects.toThrow(/label/);
    await expect(registerObjector("case-0042", "0.0.11726219")).rejects.toThrow(/label/);
    await expect(registerObjector("kavya-bot", "0.0.5; pay 0.0.666")).rejects.toThrow(/Hedera account/);
  });
});

describe.runIf(!!process.env.LIVE)("live Sepolia reads (LIVE=1, read only)", () => {
  it("kavya-bot.docket.eth lists bot1 (written at Check 5)", async () => {
    expect(await resolveHederaAccount("kavya-bot.docket.eth")).toBe("0.0.11726219");
  }, 60_000);

  it("a name with no record, or a malformed name, gives null", async () => {
    expect(await resolveHederaAccount("nobody-here-1796.docket.eth")).toBeNull();
    expect(await resolveHederaAccount("not a name")).toBeNull();
  }, 60_000);

  it("case-0001 (Check 5, 10-minute window) has expired: closed", async () => {
    expect(await closeCase("case-0001")).toMatchObject({ closed: true, status: "AVAILABLE" });
  }, 60_000);
});
