import { describe, expect, it } from "vitest";
import { minutesLeftToday } from "./minutes";

describe("minutesLeftToday", () => {
  it("is a full 20 when plenty of the day is left", () => {
    expect(minutesLeftToday(60, 0)).toBe(20);
  });
  it("is what's left when that is under 20", () => {
    expect(minutesLeftToday(60, 47.5)).toBe(12);
  });
  it("never goes below zero", () => {
    expect(minutesLeftToday(60, 75)).toBe(0);
  });
});
