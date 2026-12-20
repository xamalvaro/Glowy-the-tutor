/** Dice patterns for the groups card (UI8): each group reads at a glance, no counting one by one.
 * Cells are numbered 0..8 across a 3 by 3 grid. A group of 7 to 12 is two dice stacked. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** The dice a group of `n` (1..12) is drawn as, each a list of lit cells. */
export function dicePatterns(n: number): number[][] {
  if (n <= 6) return [PIPS[Math.max(1, n)] ?? []];
  const top = Math.ceil(n / 2);
  return [PIPS[top] ?? [], PIPS[n - top] ?? []];
}
