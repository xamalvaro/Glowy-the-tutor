import type { ScreenCard } from "./messages";

type NumberLineCard = Extract<ScreenCard, { kind: "numberLine" }>;

export const NL_WIDTH = 700;
const LEFT = 20;
const RIGHT = 680;

export type NumberLineGeometry = {
  ticks: { x: number; value: number; big: boolean; label: boolean; mark: boolean }[];
  hops: { x1: number; x2: number; label: string }[];
  /**
   * The dashed "+?" she is working on: it leaves the last stop and ends in the air at x2, because
   * landing on a number would look like the answer. Null when the card says it is done.
   */
  pending: { x1: number; x2: number; label: string } | null;
  /** Type size of the stops' numbers: smaller when two stops are close together. */
  markSize: number;
  startX: number;
};

const PENDING_WIDTH = 70;
const LABEL_SIZE = 34;
const MARK_SIZE = 42;
/** About how wide one digit is, as a share of the type size. */
const DIGIT = 0.56;
/** Space to keep between two numbers. */
const LABEL_GAP = 8;
const TAKING_AWAY = /\d\s*[-−–]\s*\d|minus|take away/i;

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
    ticks.push({ x: xOf(v), value: v, big, label: false, mark: marks.has(v) });
  }
  // A mark that falls between ticks (not whole steps) still gets a tick.
  for (const v of marks) {
    if (v >= card.from && v <= card.to && !ticks.some((t) => t.value === v)) {
      ticks.push({ x: xOf(v), value: v, big: false, label: false, mark: true });
    }
  }
  const markSize = labelTicks(ticks, stops);
  const hops = card.hops.map((hop, i) => ({
    x1: xOf(stops[i] ?? card.start),
    x2: xOf(stops[i + 1] ?? card.start),
    label: hop >= 0 ? `+${hop}` : `${hop}`.replace("-", "−"),
  }));
  const x1 = xOf(stops[stops.length - 1] ?? card.start);
  const takingAway = TAKING_AWAY.test(card.question);
  const fitsRight = x1 + PENDING_WIDTH <= RIGHT;
  const fitsLeft = x1 - PENDING_WIDTH >= LEFT;
  const goesRight = takingAway ? !fitsLeft : fitsRight;
  const pending =
    card.working === false
      ? null
      : {
          x1,
          x2: x1 + (goesRight ? PENDING_WIDTH : -PENDING_WIDTH),
          label: takingAway ? "−?" : "+?",
        };
  return { ticks, hops, pending, markSize, startX: xOf(card.start) };
}

/**
 * Choose which ticks get a number, so no two numbers touch: first where she is now, then the start,
 * the other stops, the ends and every 5. Returns the type size for the stops.
 */
function labelTicks(ticks: NumberLineGeometry["ticks"], stops: number[]): number {
  const width = (t: { value: number }, size: number) => String(t.value).length * size * DIGIT;
  const marked = ticks.filter((t) => t.mark).sort((a, b) => a.x - b.x);
  const crowded = marked.some((t, i) => {
    const next = marked[i + 1];
    return next && next.x - t.x < (width(t, MARK_SIZE) + width(next, MARK_SIZE)) / 2 + LABEL_GAP;
  });
  const markSize = crowded ? LABEL_SIZE : MARK_SIZE;
  const [start, ...later] = stops;
  const order = [later.at(-1), start, ...later.reverse(), ticks[0]?.value, ticks.at(-1)?.value];
  const rank = (t: { value: number }) => {
    const at = order.indexOf(t.value);
    return at < 0 ? order.length : at;
  };
  const shown: { x: number; half: number }[] = [];
  for (const t of [...ticks].sort((a, b) => rank(a) - rank(b))) {
    if (!t.big && !t.mark) continue;
    const half = width(t, t.mark ? markSize : LABEL_SIZE) / 2;
    if (shown.some((s) => Math.abs(s.x - t.x) < s.half + half + LABEL_GAP)) continue;
    t.label = true;
    shown.push({ x: t.x, half });
  }
  return markSize;
}
