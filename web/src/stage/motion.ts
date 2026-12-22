/**
 * Motion is on unless it was switched off here, whatever the device setting says (ADR 0006).
 * `<html data-motion="off">` is what the CSS reads.
 */
const KEY = "glowy.motion";
const CHANGED = "glowy:motion";

/** Runs before the first paint, so a show with motion off never starts moving. */
export const MOTION_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="off")document.documentElement.dataset.motion="off"}catch{}`;

export function motionIsOn(): boolean {
  return document.documentElement.dataset.motion !== "off";
}

export function setMotion(on: boolean): void {
  if (on) delete document.documentElement.dataset.motion;
  else document.documentElement.dataset.motion = "off";
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function onMotionChange(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}
