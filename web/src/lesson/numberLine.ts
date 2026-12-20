import type { ScreenCard } from "./messages";

type NumberLineCard = Extract<ScreenCard, { kind: "numberLine" }>;

export const NL_WIDTH = 700;
const LEFT = 20;
const RIGHT = 680;

export type NumberLineGeometry = {
  ticks: { x: number; value: number; big: boolean; label: boolean; mark: boolean }[];
  hops: { x1: number; x2: number; label: string }[];
  /** The dashed "+?" hop she is working on, from the last stop; null when the card says it is done. */
  pending: { x1: number; x2: number } | null;
  startX: number;
};

const PENDING_WIDTH = 70;

/** Where everything on a number line goes, in a 700-unit-wide drawing. */
export function numberLineGeometry(card: NumberLineCard): NumberLineGeometry {
  const span = Math.max(1, card.to - card.from);
  const xOf = (v: number): number => LEFT + ((v - card.from) / span) * (RIGHT - LEFT);
  const stops = [card.start];
  for (const hop of card.hops) stops.push((stops[stops.length - 1] ?? card.start) + hop);
  const marks = new Set(stops);
  const every = span > 40 ? 5 : 1;
  const ticks: NumberLineGeometry["ticks"] = [];
  for (let v = card.from; v <= card.to; v += every) {
    const big = v === card.from || v === card.to || v % 5 === 0;
    const mark = marks.has(v);
    ticks.push({ x: xOf(v), value: v, big, label: big || mark, mark });
  }
  // A mark that falls between ticks (not whole steps) still gets a tick.
  for (const v of marks) {
    if (v >= card.from && v <= card.to && !ticks.some((t) => t.value === v)) {
      ticks.push({ x: xOf(v), value: v, big: false, label: true, mark: true });
    }
  }
  const hops = card.hops.map((hop, i) => ({
    x1: xOf(stops[i] ?? card.start),
    x2: xOf(stops[i + 1] ?? card.start),
    label: hop >= 0 ? `+${hop}` : `${hop}`.replace("-", "−"),
  }));
  const lastX = xOf(stops[stops.length - 1] ?? card.start);
  const pending =
    card.working === false
      ? null
      : lastX + PENDING_WIDTH <= RIGHT
        ? { x1: lastX, x2: lastX + PENDING_WIDTH }
        : { x1: lastX, x2: Math.max(LEFT, lastX - PENDING_WIDTH) };
  return { ticks, hops, pending, startX: xOf(card.start) };
}
