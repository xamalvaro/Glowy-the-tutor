import { describe, expect, it } from "vitest";
import { isOtherTabLesson } from "./otherTab";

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
