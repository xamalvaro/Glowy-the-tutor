"use client";

import { useSyncExternalStore } from "react";
import { motionIsOn, onMotionChange, setMotion } from "./motion";
import { TopbarSwitch } from "./TopbarSwitch";

/** Turns the moving arena on or off on this device. */
export function MotionSwitch() {
  const on = useSyncExternalStore(onMotionChange, motionIsOn, () => true);
  return <TopbarSwitch name="Motion" on={on} onChange={setMotion} />;
}
