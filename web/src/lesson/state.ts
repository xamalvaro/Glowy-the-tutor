import type { Face, Outfit } from "@/glowy/glowy";
import type { AgentMessage, EndReason, ScreenCard } from "./messages";

export type LessonState = {
  face: Face;
  /** The outfit shown now (may be the short encore). */
  outfit: Outfit;
  /** Glowy teaches this, not what her ticket said. Null when they agree. */
  night: "reading" | "math" | null;
  /** The outfit to go back to when encore ends. */
  baseOutfit: Outfit;
  caption: string;
  /** What Glowy heard her say, until Glowy speaks again (ticket 22). */
  heard: string;
  card: ScreenCard | null;
  right: number;
  total: number;
  minutesLeft: number | null;
  serious: boolean;
  /** True once a serious moment has happened, so the end screen stays gentle. */
  hadSerious: boolean;
  paused: boolean;
  end: { reason: EndReason; win: string } | null;
};

export const ENCORE_MS = 4000;
/** Crowd size: how many lightsticks can be lit. */
export const CROWD_SIZE = 8;

export function initialLesson(outfit: Outfit): LessonState {
  return {
    face: "happy",
    outfit,
    night: null,
    baseOutfit: outfit,
    caption: "",
    heard: "",
    card: null,
    right: 0,
    total: 0,
    minutesLeft: null,
    serious: false,
    hadSerious: false,
    paused: false,
    end: null,
  };
}

export type LessonAction =
  | { type: "agent"; message: AgentMessage }
  | { type: "reset"; outfit: Outfit }
  | { type: "encoreOver" }
  | { type: "paused"; on: boolean }
  | { type: "leave"; reason: EndReason };

export function lessonReducer(state: LessonState, action: LessonAction): LessonState {
  switch (action.type) {
    case "reset":
      return initialLesson(action.outfit);
    case "encoreOver":
      return state.outfit === "encore" ? { ...state, outfit: state.baseOutfit } : state;
    case "paused":
      return { ...state, paused: action.on };
    case "leave":
      return state.end ? state : { ...state, end: { reason: action.reason, win: "" } };
    case "agent":
      return applyAgentMessage(state, action.message);
  }
}

function applyAgentMessage(state: LessonState, m: AgentMessage): LessonState {
  switch (m.type) {
    case "face":
      return { ...state, face: m.face };
    case "outfit":
      return m.outfit === "encore"
        ? { ...state, outfit: "encore" }
        : { ...state, outfit: m.outfit, baseOutfit: m.outfit };
    case "caption":
      return { ...state, caption: m.text, heard: "" };
    case "heard":
      return { ...state, heard: m.text.trim() };
    case "card":
      return { ...state, card: m.card };
    case "progress":
      return { ...state, right: m.right, total: m.total };
    case "night":
      return { ...state, night: m.subject };
    case "warning":
      return { ...state, minutesLeft: m.minutesLeft };
    case "serious":
      return { ...state, serious: m.on, hadSerious: state.hadSerious || m.on };
    case "end":
      // A "leave" the learner chose has an empty win; the agent's own end carries the win.
      return { ...state, end: { reason: m.reason, win: m.win } };
  }
}

/** The biggest crowd. */
const CROWD_MAX = 10;

/** How many fans are in the crowd. It only ever grows, so nobody leaves while she's answering. */
export function crowdSize(total: number): number {
  return Math.min(CROWD_MAX, Math.max(CROWD_SIZE, total));
}

/** How many lightsticks are lit: one per right answer. */
export function litSticks(right: number, total: number): number {
  return Math.min(Math.max(0, right), crowdSize(total));
}

/** A show lasts at most this long; the "Show time" bar fills over the part before the warning. */
export const SHOW_MINUTES = 20;
/** The agent warns this many minutes before the end. */
export const WARNING_MINUTES = 2;

/** How full the "Show time" bar is (0 to 1), from how long the show has run. No numbers shown. */
export function showTimeFill(elapsedMs: number): number {
  const total = (SHOW_MINUTES - WARNING_MINUTES) * 60_000;
  return Math.min(1, Math.max(0, elapsedMs / total));
}

/** Minutes left after the warning, counting down from what the agent said (QA11). */
export function minutesRemaining(minutesLeft: number, sinceWarningMs: number): number {
  return Math.max(0, minutesLeft - sinceWarningMs / 60_000);
}

/** The words for the status pill. Thinking only counts while it isn't paused. */
export function statusWords(
  paused: boolean,
  thinking: boolean,
  talking: boolean,
  hearing = false,
  signalLost = false,
): string {
  if (paused) return "Paused";
  if (signalLost) return "Lost the signal, hang on…";
  if (hearing && !talking) return "I hear you";
  if (thinking) return "Glowy is thinking";
  return talking ? "Glowy is talking" : "Your turn, I'm listening";
}

/**
 * The crowd line. In a lesson it is a plain count, never "3 of 8", which reads like a bad score.
 * In the sound check they light for answering, so it shows how far along she is and never says "right".
 */
export function sticksLine(lit: number, size: number, forRight = true): string {
  if (!forRight) {
    return lit === 0 ? "Your answers light up the Glowsticks" : `${lit} of ${size} Glowsticks lit`;
  }
  if (lit === 0) return "Get one right to light a Glowstick";
  if (lit === CROWD_MAX) return "Every Glowstick is lit!";
  return lit === 1 ? "1 Glowstick lit" : `${lit} Glowsticks lit`;
}
