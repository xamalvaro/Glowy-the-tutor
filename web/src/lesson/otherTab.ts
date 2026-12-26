const KEY = "glowy.lesson";
const BEAT_MS = 2_000;
/** A lesson tab that hasn't beaten for this long is gone (closed, asleep or crashed). */
const STALE_MS = 6_000;

/** True when `value` (written by `markLessonOpen`) is a fresh heartbeat from a different tab. */
export function isOtherTabLesson(value: string | null, myId: string, now: number): boolean {
  if (!value) return false;
  const at = value.lastIndexOf(":");
  if (at < 1) return false;
  const id = value.slice(0, at);
  const time = Number(value.slice(at + 1));
  return id !== myId && Number.isFinite(time) && now - time < STALE_MS;
}

const tabId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Math.random());

function read(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Is a lesson open in another tab of this browser right now? A tab she just closed leaves a fresh
 * beat behind, so it only counts when it beats again.
 */
export async function lessonOpenInAnotherTab(): Promise<boolean> {
  const before = read();
  if (!isOtherTabLesson(before, tabId, Date.now())) return false;
  await new Promise((resolve) => setTimeout(resolve, BEAT_MS * 1.5));
  const now = read();
  return now !== before && isOtherTabLesson(now, tabId, Date.now());
}

/** Say "a lesson is open in this tab" until the returned function is called. */
export function markLessonOpen(): () => void {
  const beat = () => {
    try {
      window.localStorage.setItem(KEY, `${tabId}:${Date.now()}`);
    } catch {
      // Storage blocked: the "another tab" message just won't show, which is the safe side.
    }
  };
  beat();
  const timer = setInterval(beat, BEAT_MS);
  return () => {
    clearInterval(timer);
    try {
      if (read()?.startsWith(`${tabId}:`)) window.localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
  };
}
