import { describe, expect, it } from "vitest";
import { dicePatterns } from "./dice";

describe("dicePatterns", () => {
  it("draws every group size from 1 to 12 with exactly that many dots", () => {
    for (let n = 1; n <= 12; n++) {
      const total = dicePatterns(n).reduce((sum, die) => sum + die.length, 0);
      expect(total).toBe(n);
    }
  });
  it("draws 4 as a 2 by 2 square and 6 as 3 by 2", () => {
    expect(dicePatterns(4)).toEqual([[0, 2, 6, 8]]);
    expect(dicePatterns(6)).toEqual([[0, 2, 3, 5, 6, 8]]);
  });
  it("stacks two dice from 7 up", () => {
    expect(dicePatterns(7)).toHaveLength(2);
  });
});
