import { describe, expect, it } from "vitest";
import { alertText, REMIND_MS, shouldAlert } from "../src/hedera/monitor.js";

describe("monitor.shouldAlert", () => {
  it("first reading: only if not ok", () => {
    expect(shouldAlert(null, "ok", 0)).toBe(false);
    expect(shouldAlert(null, "warn", 0)).toBe(true);
    expect(shouldAlert(null, "fail", 0)).toBe(true);
  });
  it("any change alerts, including recovery to ok", () => {
    expect(shouldAlert({ level: "ok", lastAlertAt: null }, "warn", 1)).toBe(true);
    expect(shouldAlert({ level: "warn", lastAlertAt: 1 }, "fail", 2)).toBe(true);
    expect(shouldAlert({ level: "fail", lastAlertAt: 1 }, "ok", 2)).toBe(true);
  });
  it("steady ok never alerts; steady bad reminds after REMIND_MS", () => {
    expect(shouldAlert({ level: "ok", lastAlertAt: 0 }, "ok", REMIND_MS * 10)).toBe(false);
    expect(shouldAlert({ level: "warn", lastAlertAt: 0 }, "warn", REMIND_MS - 1)).toBe(false);
    expect(shouldAlert({ level: "warn", lastAlertAt: 0 }, "warn", REMIND_MS)).toBe(true);
    expect(shouldAlert({ level: "fail", lastAlertAt: null }, "fail", 5)).toBe(true);
  });
});

describe("monitor.alertText", () => {
  it("lists only the bad checks and counts the ok ones", () => {
    const t = alertText("warn", [
      { name: "hbar:agent", level: "warn", detail: "20.00 HBAR" },
      { name: "docket agent", level: "ok", detail: "fine" },
    ], "local");
    expect(t).toContain("WARN");
    expect(t).toContain("hbar:agent");
    expect(t).not.toContain("docket agent");
    expect(t).toContain("1 of 2 checks ok");
  });
  it("stays under Discord's 2000-char limit", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `c${i}`, level: "fail" as const, detail: "x".repeat(50) }));
    expect(alertText("fail", many, "local").length).toBeLessThanOrEqual(2000);
  });
});
