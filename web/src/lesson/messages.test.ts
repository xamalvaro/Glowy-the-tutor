import { describe, expect, it } from "vitest";
import { parseAgentMessage } from "./messages";

const bytes = (v: unknown) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

describe("parseAgentMessage", () => {
  it("accepts every card kind in the contract", () => {
    const cards = [
      { kind: "word", text: "ship", sounds: ["sh", "i", "p"], lit: 1 },
      { kind: "sentence", text: "The ship is big." },
      { kind: "numberLine", from: 0, to: 20, start: 8, hops: [2, 3], question: "8 + 5 = ?" },
      { kind: "groups", groups: 3, each: 4, question: "How many in all?" },
    ];
    for (const card of cards) {
      expect(parseAgentMessage(bytes({ type: "card", card }))?.type).toBe("card");
    }
  });

  it("accepts the subject Glowy really teaches, and nothing but reading or math", () => {
    const night = (subject: string) => parseAgentMessage(bytes({ type: "night", subject }));
    expect(night("math")).toEqual({ type: "night", subject: "math" });
    expect(night("cooking")).toBeNull();
  });

  it("drops anything that is not a valid message instead of throwing", () => {
    expect(parseAgentMessage(bytes("not json"))).toBeNull();
    expect(parseAgentMessage(bytes({ type: "face", face: "angry" }))).toBeNull();
    expect(parseAgentMessage(bytes({ type: "mystery" }))).toBeNull();
    expect(
      parseAgentMessage(bytes({ type: "card", card: { kind: "word", text: "x" } })),
    ).toBeNull();
  });

  it("drops a number line too long to draw", () => {
    const line = (from: number, to: number) =>
      parseAgentMessage(
        bytes({
          type: "card",
          card: { kind: "numberLine", from, to, start: from, hops: [], question: "?" },
        }),
      );
    expect(line(0, 200)?.type).toBe("card");
    expect(line(0, 1e9)).toBeNull();
    expect(line(0, 201)).toBeNull();
  });

  it("drops a number line whose hops leave the line, and groups of 0 or 13", () => {
    const card = (c: object) => parseAgentMessage(bytes({ type: "card", card: c }));
    const line = { kind: "numberLine", from: 0, to: 10, start: 8, question: "?" };
    expect(card({ ...line, hops: [2] })?.type).toBe("card");
    expect(card({ ...line, hops: [3] })).toBeNull();
    expect(card({ ...line, hops: [-9] })).toBeNull();
    expect(card({ ...line, start: 11, hops: [] })).toBeNull();
    const groups = { kind: "groups", question: "?" };
    expect(card({ ...groups, groups: 0, each: 2 })).toBeNull();
    expect(card({ ...groups, groups: 2, each: 0 })).toBeNull();
    expect(card({ ...groups, groups: 12, each: 12 })?.type).toBe("card");
    expect(card({ ...groups, groups: 13, each: 2 })).toBeNull();
  });

  it("accepts a heard message of at most 80 characters and drops a longer one", () => {
    expect(parseAgentMessage(bytes({ type: "heard", text: "three" }))).toEqual({
      type: "heard",
      text: "three",
    });
    expect(parseAgentMessage(bytes({ type: "heard", text: "x".repeat(81) }))).toBeNull();
  });
});
