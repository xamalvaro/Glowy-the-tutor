import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchAgent } from "./agentWatch";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("watchAgent", () => {
  it("says Glowy never joined when nobody arrives within 15 seconds", () => {
    const gone = vi.fn();
    watchAgent(gone);
    vi.advanceTimersByTime(14_999);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(gone).toHaveBeenCalledExactlyOnceWith("never_joined");
  });

  it("stays quiet when he joins in time", () => {
    const gone = vi.fn();
    const watch = watchAgent(gone);
    vi.advanceTimersByTime(5_000);
    watch.present(1);
    vi.advanceTimersByTime(60_000);
    expect(gone).not.toHaveBeenCalled();
  });

  it("says he left when the room empties mid-show, after a short grace", () => {
    const gone = vi.fn();
    const watch = watchAgent(gone);
    watch.present(1);
    watch.present(0);
    vi.advanceTimersByTime(1_000);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(gone).toHaveBeenCalledExactlyOnceWith("left");
  });

  it("does nothing once stopped, for example after the show ended", () => {
    const gone = vi.fn();
    const watch = watchAgent(gone);
    watch.present(1);
    watch.present(0);
    watch.stop();
    vi.advanceTimersByTime(60_000);
    expect(gone).not.toHaveBeenCalled();
  });
});
