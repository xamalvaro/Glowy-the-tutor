"use client";

import { useSyncExternalStore } from "react";
import { musicIsOn, onMusicChange, setMusic } from "./music";
import { TopbarSwitch } from "./TopbarSwitch";

/** Turns the music on or off on this device. */
export function MusicSwitch() {
  const on = useSyncExternalStore(onMusicChange, musicIsOn, () => true);
  return <TopbarSwitch name="Music" on={on} onChange={setMusic} />;
}
