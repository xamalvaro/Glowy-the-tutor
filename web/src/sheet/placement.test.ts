import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlacement, parsePlacementReply, soundCheckFor } from "./placement";

const half = (checked: string[] = [], startSkillId: string | null = null) => ({
  checked,
  startSkillId,
});
const reply = (reading = half(), math = half(), guardianEmail = "Guardian@Example.com") => ({
  ok: true,
  reading,
  math,
  guardianEmail,
});
const her = "learner@example.com";

describe("soundCheckFor", () => {
  it("is new on her first visit, resume half way, and gone once both halves are settled", () => {
    const at = (body: unknown) => soundCheckFor(her, parsePlacementReply(body));
    expect(at(reply())).toBe("new");
    expect(at(reply(half(["R-cvc"], "R-cvc")))).toBe("resume");
    expect(at(reply(half(["R-cvc"], "R-cvc"), half(["M-add-10"], "M-add-10")))).toBeNull();
  });

  it("never starts for the guardian, however the address is typed", () => {
    expect(soundCheckFor("guardian@example.com", parsePlacementReply(reply()))).toBeNull();
  });
});

describe("fetchPlacement", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("means a normal show when the Sheet is old, broken or down", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: false, error: "unknown action" }));
    expect(await fetchPlacement("https://sheet.test", "s3")).toBeNull();
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 200 }));
    expect(await fetchPlacement("https://sheet.test", "s3")).toBeNull();
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await fetchPlacement("https://sheet.test", "s3")).toBeNull();
  });
});
