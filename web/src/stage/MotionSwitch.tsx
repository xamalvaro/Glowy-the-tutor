"use client";

import { useSyncExternalStore } from "react";
import { motionIsOn, onMotionChange, setMotion } from "./motion";

/** Turns the moving arena on or off on this device. */
export function MotionSwitch() {
  const on = useSyncExternalStore(onMotionChange, motionIsOn, () => true);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Motion"
      title={on ? "Turn motion off" : "Turn motion on"}
      className="motionswitch"
      onClick={() => setMotion(!on)}
    >
      <span aria-hidden="true">Motion</span>
      <i aria-hidden="true">{on ? "On" : "Off"}</i>
    </button>
  );
}
