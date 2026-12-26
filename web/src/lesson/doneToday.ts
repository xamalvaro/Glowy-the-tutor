const KEY = "glowy.doneOn";

/** Her own calendar day, like "2026-12-26". */
export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Remember on this device that she finished a show today. */
export function markDoneToday(): void {
  try {
    window.localStorage.setItem(KEY, dayOf(new Date()));
  } catch {
    // Storage blocked: the ticket just won't say today is done.
  }
}

export function isDoneToday(): boolean {
  try {
    return window.localStorage.getItem(KEY) === dayOf(new Date());
  } catch {
    return false;
  }
}
