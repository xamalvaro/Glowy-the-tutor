"use client";

import { useEffect } from "react";

/**
 * Backstage, the music on the start and end screens (ADR 0010). It never plays during a show,
 * where it could get into the microphone and make close letter sounds harder to hear.
 * It has its own AudioContext, so nothing here can hold up Glowy's voice.
 */
const KEY = "glowy.music";
const CHANGED = "glowy:music";

/** The file is one loop with its first second repeated at the end, so these points join cleanly. */
const LOOP_START = 0.5;
const LOOP_SECONDS = (16 * 4 * 60) / 78;
const VOLUME = 0.5;
/** Time constants: the music is all but gone after three of them. */
const FADE_IN = 0.6;
const FADE_OUT = 0.15;

let on: boolean | null = null;
let wanted = false;
let hushed = false;
let player: { context: AudioContext; gain: GainNode } | null = null;

export function musicIsOn(): boolean {
  if (on === null) {
    try {
      on = window.localStorage.getItem(KEY) !== "off";
    } catch {
      on = true;
    }
  }
  return on;
}

export function setMusic(next: boolean): void {
  on = next;
  try {
    window.localStorage.setItem(KEY, next ? "on" : "off");
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event(CHANGED));
  update();
}

export function onMusicChange(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

/** Quiet while the crisis lines are open. */
export function hushMusic(next: boolean): void {
  hushed = next;
  update();
}

/** Plays Backstage while the screen that calls this is showing and `play` is true. */
export function useMusic(play: boolean): void {
  useEffect(() => {
    wanted = play;
    update();
    // Browsers may refuse sound until her first tap, so every tap tries again.
    window.addEventListener("click", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("click", update);
      document.removeEventListener("visibilitychange", update);
      wanted = false;
      update();
    };
  }, [play]);
}

function update(): void {
  const play = wanted && !hushed && !document.hidden && musicIsOn();
  if (play) {
    player ??= open();
    // Never waited for: in Safari this doesn't settle outside a tap.
    if (player.context.state !== "running") void player.context.resume().catch(() => undefined);
  }
  if (!player) return;
  const { context, gain } = player;
  gain.gain.cancelScheduledValues(context.currentTime);
  gain.gain.setTargetAtTime(play ? VOLUME : 0, context.currentTime, play ? FADE_IN : FADE_OUT);
}

function open(): { context: AudioContext; gain: GainNode } {
  const context = new AudioContext();
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(context.destination);
  void load(context, gain).catch(() => {
    // No music is fine; the next tap tries again.
    player = null;
    void context.close().catch(() => undefined);
  });
  return { context, gain };
}

async function load(context: AudioContext, gain: GainNode): Promise<void> {
  const response = await fetch("/backstage.mp3");
  if (!response.ok) throw new Error(`music ${response.status}`);
  const source = context.createBufferSource();
  source.buffer = await context.decodeAudioData(await response.arrayBuffer());
  source.loop = true;
  source.loopStart = LOOP_START;
  source.loopEnd = LOOP_START + LOOP_SECONDS;
  source.connect(gain);
  source.start(0, LOOP_START);
}
