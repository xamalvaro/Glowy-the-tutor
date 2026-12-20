import { describe, expect, it } from "vitest";
import { parseUsageReply } from "./usage";

describe("parseUsageReply", () => {
  it("accepts a good reply", () => {
    expect(parseUsageReply({ ok: true, todayMinutes: 12, monthCostCents: 340 })).toEqual({
      todayMinutes: 12,
      monthCostCents: 340,
    });
  });

  it("rejects an error reply, missing fields and wrong types", () => {
    expect(() => parseUsageReply({ ok: false, error: "bad secret" })).toThrow();
    expect(() => parseUsageReply({ ok: true, todayMinutes: 1 })).toThrow();
    expect(() => parseUsageReply({ ok: true, todayMinutes: "1", monthCostCents: 0 })).toThrow();
    expect(() => parseUsageReply(null)).toThrow();
  });
});
