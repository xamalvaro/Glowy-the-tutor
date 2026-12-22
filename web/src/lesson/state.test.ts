import { describe, expect, it } from "vitest";
import {
  crowdSize,
  initialLesson,
  lessonReducer,
  litSticks,
  minutesRemaining,
  showTimeFill,
  statusWords,
  sticksLine,
} from "./state";

const start = initialLesson("lyric");

describe("lessonReducer", () => {
  it("shows encore for a moment, then goes back to the outfit before it", () => {
    let s = lessonReducer(start, { type: "agent", message: { type: "outfit", outfit: "story" } });
    s = lessonReducer(s, { type: "agent", message: { type: "outfit", outfit: "encore" } });
    expect(s.outfit).toBe("encore");
    s = lessonReducer(s, { type: "encoreOver" });
    expect(s.outfit).toBe("story");
  });

  it("keeps stage as the outfit after a flag, even if encore ends later", () => {
    let s = lessonReducer(start, { type: "agent", message: { type: "outfit", outfit: "encore" } });
    s = lessonReducer(s, { type: "agent", message: { type: "outfit", outfit: "stage" } });
    s = lessonReducer(s, { type: "encoreOver" });
    expect(s.outfit).toBe("stage");
  });

  it("the agent end message fills in the win after the learner leaves", () => {
    let s = lessonReducer(start, { type: "leave", reason: "guardian" });
    expect(s.end?.reason).toBe("guardian");
    s = lessonReducer(s, {
      type: "agent",
      message: { type: "end", reason: "done", win: "You read chop." },
    });
    expect(s.end).toEqual({ reason: "done", win: "You read chop." });
  });

  it("lights one stick per right answer, never more than the crowd", () => {
    expect(litSticks(3, 8)).toBe(3);
    expect(litSticks(9, 5)).toBe(5);
    expect(litSticks(0, 0)).toBe(0);
    expect(crowdSize(0)).toBe(8);
    expect(crowdSize(20)).toBe(10);
  });
});

describe("status bar words", () => {
  it("counts down after the warning and never goes below zero", () => {
    expect(minutesRemaining(2, 0)).toBe(2);
    expect(minutesRemaining(2, 60_000)).toBe(1);
    expect(minutesRemaining(2, 500_000)).toBe(0);
  });
  it("fills the show-time bar from nothing to full", () => {
    expect(showTimeFill(0)).toBe(0);
    expect(showTimeFill(9 * 60_000)).toBeCloseTo(0.5);
    expect(showTimeFill(99 * 60_000)).toBe(1);
  });
  it("says thinking in the gap, but paused wins", () => {
    expect(statusWords(false, true, false)).toBe("Glowy is thinking");
    expect(statusWords(true, true, false)).toBe("Paused");
    expect(statusWords(false, false, true)).toBe("Glowy is talking");
    expect(statusWords(false, false, false)).toBe("Your turn, I'm listening");
  });
  it("does not show 0 of 8 before the first lightstick", () => {
    expect(sticksLine(0, 8)).toBe("Get one right to light a Glowstick");
    expect(sticksLine(0, 10, false)).not.toContain("right");
    expect(sticksLine(3, 8)).toBe("3 of 8 Glowsticks lit");
  });
});

describe("heard (ticket 22)", () => {
  it("shows what she said until Glowy speaks again", () => {
    let s = lessonReducer(initialLesson("lyric"), {
      type: "agent",
      message: { type: "heard", text: " three " },
    });
    expect(s.heard).toBe("three");
    s = lessonReducer(s, { type: "agent", message: { type: "caption", text: "Nice!" } });
    expect(s.heard).toBe("");
  });

  it("says I hear you while she speaks, but not over Glowy or a pause", () => {
    expect(statusWords(false, false, false, true)).toBe("I hear you");
    expect(statusWords(false, false, true, true)).toBe("Glowy is talking");
    expect(statusWords(true, false, false, true)).toBe("Paused");
  });
});
