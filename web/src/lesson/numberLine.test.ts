import { describe, expect, it } from "vitest";
import type { ScreenCard } from "./messages";
import { numberLineGeometry } from "./numberLine";

const card: Extract<ScreenCard, { kind: "numberLine" }> = {
  kind: "numberLine",
  from: 0,
  to: 20,
  start: 8,
  hops: [2, 3],
  question: "8 + 5 = ?",
};

describe("numberLineGeometry", () => {
  it("chains the hops from the start: 8 to 10, then 10 to 13", () => {
    const g = numberLineGeometry(card);
    const at = (v: number) => g.ticks.find((t) => t.value === v)?.x;
    expect(g.hops).toHaveLength(2);
    expect(g.hops[0]).toMatchObject({ x1: at(8), x2: at(10), label: "+2" });
    expect(g.hops[1]).toMatchObject({ x1: at(10), x2: at(13), label: "+3" });
    expect(g.startX).toBe(at(8));
  });

  it("labels the ends, every 5 and the stops, and nothing else", () => {
    const labelled = numberLineGeometry(card)
      .ticks.filter((t) => t.label)
      .map((t) => t.value);
    expect(labelled).toEqual([0, 5, 8, 10, 13, 15, 20]);
  });

  it("writes a step back with a minus sign", () => {
    const g = numberLineGeometry({ ...card, start: 13, hops: [-3] });
    expect(g.hops[0]?.label).toBe("−3");
  });

  it("never prints two numbers on top of each other, and keeps where she is now", () => {
    const shown = (c: typeof card) =>
      numberLineGeometry(c)
        .ticks.filter((t) => t.label)
        .map((t) => t.value);
    expect(shown({ ...card, start: 5, hops: [4] })).toEqual([0, 5, 9, 15, 20]); // no 10 under the 9
    const byOnes = shown({ ...card, start: 11, hops: [1, 1, 1] });
    expect(byOnes).toContain(14);
    expect(byOnes).not.toContain(13);
    expect(byOnes).not.toContain(15);
  });

  it("leaves the +? in the air: the same reach whatever the answer, and −? for taking away", () => {
    expect(numberLineGeometry(card).pending?.label).toBe("+?");
    const away = numberLineGeometry({ ...card, start: 13, hops: [], question: "13 − 5 = ?" });
    expect(away.pending?.label).toBe("−?");
    expect(away.pending && away.pending.x2 < away.pending.x1).toBe(true);
  });

  it("adds a dashed +? hop from the last stop, unless the card says working is false", () => {
    const g = numberLineGeometry(card);
    const at = (v: number) => g.ticks.find((t) => t.value === v)?.x;
    expect(g.pending?.x1).toBe(at(13));
    expect(g.pending?.x2).toBeGreaterThan(at(13) ?? 0);
    expect(numberLineGeometry({ ...card, working: false }).pending).toBeNull();
  });

  it("turns the +? hop back when there is no room to the right", () => {
    const g = numberLineGeometry({ ...card, start: 20, hops: [] });
    expect(g.pending && g.pending.x2 < g.pending.x1).toBe(true);
  });
});
