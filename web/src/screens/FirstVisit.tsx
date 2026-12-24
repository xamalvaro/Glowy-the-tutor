"use client";

const SEEN_KEY = "glowy.firstVisitSeen";

/** Has she seen "How the show works" on this device? Storage can be blocked, so any failure means "not yet". */
export function firstVisitSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberFirstVisit(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Private mode or blocked storage: she may see it again next time, which is fine.
  }
}

/** The one-time ticket that explains turns and the microphone before the browser asks (R2-2). */
export function FirstVisit({ busy, onGo }: { busy: boolean; onGo: () => void }) {
  return (
    <section className="ticket firstvisit" aria-labelledby="firstvisit-title">
      <div className="tour">Admit one · Glowsticks fan seat</div>
      <h1 id="firstvisit-title">How the show works</h1>
      <ul className="howlist">
        <li>
          <span className="status talking" aria-hidden="true">
            Glowy is talking
          </span>
          <span>Listen to Glowy.</span>
        </li>
        <li>
          <span className="status" aria-hidden="true">
            Your turn
          </span>
          <span>Just say it out loud.</span>
        </li>
        <li>
          <span className="status paused" aria-hidden="true">
            Paused
          </span>
          <span>Say it again, or Pause any time.</span>
        </li>
      </ul>
      <p className="micnote">Your browser will ask to use your microphone. Tap Allow.</p>
      <button
        type="button"
        className="btn go"
        disabled={busy}
        onClick={() => {
          rememberFirstVisit();
          onGo();
        }}
      >
        {busy ? "Getting the show ready…" : "Got it, start the show"}
      </button>
    </section>
  );
}
