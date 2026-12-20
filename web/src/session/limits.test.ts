import { describe, expect, it } from "vitest";
import { decideSession, numberSetting } from "./limits";

const base = { todayMinutes: 0, monthCostCents: 0, dailyLimitMin: 60, monthlyCapUsd: 40 };

describe("decideSession", () => {
  it("allows a session under both limits", () => {
    expect(decideSession({ ...base, todayMinutes: 55, monthCostCents: 3999 })).toEqual({
      ok: true,
    });
  });

  it("refuses at the daily limit", () => {
    expect(decideSession({ ...base, todayMinutes: 60 })).toEqual({
      ok: false,
      reason: "daily_limit",
    });
  });

  it("refuses when fewer than 5 minutes are left today", () => {
    expect(decideSession({ ...base, todayMinutes: 56 })).toEqual({
      ok: false,
      reason: "daily_limit",
    });
    expect(decideSession({ ...base, todayMinutes: 55 }).ok).toBe(true);
  });

  it("still lets a tiny daily limit through while nothing is used", () => {
    expect(decideSession({ ...base, dailyLimitMin: 3 }).ok).toBe(true);
  });

  it("refuses at the monthly cap, and says so before the daily limit", () => {
    expect(decideSession({ ...base, monthCostCents: 4000 })).toEqual({
      ok: false,
      reason: "monthly_cap",
    });
    expect(decideSession({ ...base, todayMinutes: 90, monthCostCents: 5000 })).toEqual({
      ok: false,
      reason: "monthly_cap",
    });
  });

  it("handles a cap with cents", () => {
    expect(decideSession({ ...base, monthlyCapUsd: 12.5, monthCostCents: 1250 }).ok).toBe(false);
    expect(decideSession({ ...base, monthlyCapUsd: 12.5, monthCostCents: 1249 }).ok).toBe(true);
  });
});

describe("numberSetting", () => {
  it("falls back when missing or invalid", () => {
    expect(numberSetting(undefined, 60)).toBe(60);
    expect(numberSetting("", 60)).toBe(60);
    expect(numberSetting("abc", 60)).toBe(60);
    expect(numberSetting("-5", 60)).toBe(60);
    expect(numberSetting("45", 60)).toBe(45);
  });
});
