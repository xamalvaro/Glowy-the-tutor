import { afterEach, describe, expect, it, vi } from "vitest";
import { isOtherTabLesson, lessonOpenInAnotherTab } from "./otherTab";

describe("lessonOpenInAnotherTab", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const ask = async (stillBeating: boolean) => {
    vi.useFakeTimers();
    let beat = `tab-b:${Date.now()}`;
    vi.stubGlobal("window", { localStorage: { getItem: () => beat } });
    if (stillBeating) setTimeout(() => (beat = `tab-b:${Date.now()}`), 2_000);
    const answer = lessonOpenInAnotherTab();
    await vi.advanceTimersByTimeAsync(3_000);
    return answer;
  };
  it("is true for a tab that is still beating", async () => {
    expect(await ask(true)).toBe(true);
  });
  it("is false for a tab she just closed, though its last beat is fresh", async () => {
    expect(await ask(false)).toBe(false);
  });
});

describe("isOtherTabLesson", () => {
  it("is true for a fresh beat from a different tab", () => {
    expect(isOtherTabLesson("tab-b:100000", "tab-a", 101_000)).toBe(true);
  });
  it("is false for my own beat", () => {
    expect(isOtherTabLesson("tab-a:100000", "tab-a", 101_000)).toBe(false);
  });
  it("is false when the other tab went quiet", () => {
    expect(isOtherTabLesson("tab-b:100000", "tab-a", 107_000)).toBe(false);
  });
  it("is false for nothing or junk", () => {
    expect(isOtherTabLesson(null, "tab-a", 1)).toBe(false);
    expect(isOtherTabLesson("junk", "tab-a", 1)).toBe(false);
    expect(isOtherTabLesson("tab-b:NaN", "tab-a", 1)).toBe(false);
  });
});
