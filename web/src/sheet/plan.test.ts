import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlan, parsePlanReply } from "./plan";

const good = {
  ok: true,
  plan: {
    weekOf: "2026-12-14",
    focusSkillId: "M-add-20",
    focusSkillName: "Adding to 20",
    subject: "math",
    decision: "advance",
    activities: "number line",
    winsToMention: "made ten",
  },
};

describe("parsePlanReply", () => {
  it("keeps only the subject and skill name", () => {
    expect(parsePlanReply(good)).toEqual({ subject: "math", skillName: "Adding to 20" });
  });

  it("rejects an error reply, an unknown subject and junk", () => {
    expect(() => parsePlanReply({ ok: false, error: "no plan" })).toThrow();
    expect(() => parsePlanReply({ ok: true, plan: { ...good.plan, subject: "art" } })).toThrow();
    expect(() => parsePlanReply({ ok: true })).toThrow();
    expect(() => parsePlanReply(null)).toThrow();
  });
});

describe("fetchPlan", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts the getPlan action with the secret", async () => {
    const fetchMock = vi.fn(async () => Response.json(good));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPlan("https://sheet.test", "s3")).resolves.toEqual({
      subject: "math",
      skillName: "Adding to 20",
    });
    const call = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(call[1].body)).toEqual({ secret: "s3", action: "getPlan" });
  });

  it("throws when the Sheet answers with an error status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 500 })),
    );
    await expect(fetchPlan("https://sheet.test", "s3")).rejects.toThrow();
  });
});
