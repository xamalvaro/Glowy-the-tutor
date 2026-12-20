/** A lesson never runs longer than this, so the start chip never promises more (S13). */
export const SHOW_MINUTES = 20;

/** The minutes she can still play today: the smaller of a full show and what's left of the daily limit. */
export function minutesLeftToday(dailyLimitMin: number, todayMinutes: number): number {
  const left = Math.max(0, Math.floor(dailyLimitMin - todayMinutes));
  return Math.min(SHOW_MINUTES, left);
}
