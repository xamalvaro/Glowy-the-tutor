import { describe, expect, it } from "vitest";
import { hearsHer, mouthLevel, mouthScale, smoothLevel } from "./mouth";

const frame = (amp: number) =>
  Uint8Array.from({ length: 256 }, (_, i) => 128 + (i % 2 ? amp : -amp));

describe("mouth level", () => {
  it("is 0 for silence and grows with loudness, capped at 1", () => {
    expect(mouthLevel(frame(0))).toBe(0);
    expect(mouthLevel(frame(10))).toBeLessThan(mouthLevel(frame(40)));
    expect(mouthLevel(frame(127))).toBe(1);
    expect(mouthLevel(new Uint8Array())).toBe(0);
  });

  it("opens faster than it closes", () => {
    const up = smoothLevel(0, 1);
    const down = 1 - smoothLevel(1, 0);
    expect(up).toBeGreaterThan(down);
  });

  it("stretches the mouth from a thin line to wide open, and stays in range", () => {
    expect(mouthScale(0)).toBeLessThan(0.3);
    expect(mouthScale(1)).toBeGreaterThan(1);
    expect(mouthScale(-5)).toBe(mouthScale(0));
    expect(mouthScale(9)).toBe(mouthScale(1));
  });
});

describe("hearsHer", () => {
  it("switches on above 0.12 and stays on until under 0.06", () => {
    expect(hearsHer(false, 0.1)).toBe(false);
    expect(hearsHer(false, 0.2)).toBe(true);
    expect(hearsHer(true, 0.08)).toBe(true);
    expect(hearsHer(true, 0.03)).toBe(false);
  });
});
