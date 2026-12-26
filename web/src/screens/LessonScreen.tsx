"use client";

import { useEffect, useRef, useState, type Dispatch, type RefObject } from "react";
import {
  type LessonState,
  type LessonAction,
  ENCORE_MS,
  crowdSize,
  litSticks,
  minutesRemaining,
  showTimeFill,
  statusWords,
  sticksLine,
} from "@/lesson/state";
import type { BrowserMessage } from "@/lesson/messages";
import { GlowyView } from "@/stage/GlowyView";
import { Rig } from "@/stage/Rig";
import { Crowd } from "@/stage/Crowd";
import { CardView } from "@/stage/Cards";
import { Curtain } from "@/stage/Curtain";
import { Burst } from "@/stage/Extras";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { StageSet, type Night } from "@/stage/StageSet";
import { HelpButton } from "./HelpDialog";

export type LessonLink = {
  send: (m: BrowserMessage) => void;
  setMicOn: (on: boolean) => Promise<void>;
};

/** Milliseconds since this component appeared, updated every few seconds. */
function useElapsedMs(everyMs: number): number {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMs((v) => v + everyMs), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return ms;
}

/** Before the warning: a bar that fills up, with no numbers (UI12). */
function ShowTimeChip() {
  const ms = useElapsedMs(5000);
  return (
    <span className="chip showtime" role="status">
      <span>Show time</span>
      <span className="timebar" aria-hidden="true">
        <i style={{ width: `${Math.round(showTimeFill(ms) * 100)}%` }} />
      </span>
    </span>
  );
}

/** After the warning: counts down from what the agent said (QA11). Remounts on a new warning. */
function CountdownChip({ minutes }: { minutes: number }) {
  const ms = useElapsedMs(5000);
  return (
    <span className="chip warn" role="status">
      {Math.ceil(minutesRemaining(minutes, ms))} min left
    </span>
  );
}

/** What the LED wall shows while the show is paused (R2-4). */
function PausedCard() {
  return (
    <div className="card paused-card">
      <h2>Paused. Take your time.</h2>
      <p>Glowy will wait. Your mic is off.</p>
    </div>
  );
}

/** What the LED wall shows in serious mode: a calm card with the two ways to reach a person. */
function SeriousCard() {
  return (
    <div className="card serious-card">
      <h2>You can talk to me, or to a person right now.</h2>
      <a className="btn help-link" href="tel:988">
        Call 988
      </a>
      <a className="btn help-link" href="sms:741741?&body=HOME">
        Text HOME to 741741
      </a>
      <p>Or tell a grown-up you trust.</p>
    </div>
  );
}

export function LessonScreen({
  state,
  dispatch,
  link,
  mouthRef,
  talking,
  thinking = false,
  hearing = false,
  micRef,
  signalLost = false,
  night,
  title = night === "math" ? "Math night" : "Reading night",
  cheers = true,
  onLeave,
}: {
  state: LessonState;
  dispatch: Dispatch<LessonAction>;
  link: LessonLink | null;
  /** The stage carries `--mouth`, so Glowy and the speakers move with his voice. */
  mouthRef: RefObject<HTMLDivElement | null>;
  talking: boolean;
  /** Glowy is thinking, from the LiveKit agent state. */
  thinking?: boolean;
  /** Her mic is picking up her voice (ticket 22). */
  hearing?: boolean;
  /** The pill carries `--mic`, her mic level, for the bars. */
  micRef?: RefObject<HTMLDivElement | null>;
  /** The connection is down and trying to come back. */
  signalLost?: boolean;
  night: Night;
  /** What the LED wall calls tonight, when it isn't just reading or math night. */
  title?: string;
  /** False when progress counts answers rather than right answers, so nobody cheers for it. */
  cheers?: boolean;
  onLeave: () => void;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [cheer, setCheer] = useState(false);
  // True while Need help now? is open and it was the help button that paused the show.
  const [helpOpen, setHelpOpen] = useState(false);
  const pausedByHelp = useRef(false);

  // Encore lasts four seconds.
  useEffect(() => {
    if (state.outfit !== "encore") return;
    const t = setTimeout(() => dispatch({ type: "encoreOver" }), ENCORE_MS);
    return () => clearTimeout(t);
  }, [state.outfit, dispatch]);

  // Beams sweep for a moment when a new fan lights up.
  useEffect(() => {
    if (!cheers || state.right === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a short visual pulse after a right answer
    setCheer(true);
    const t = setTimeout(() => setCheer(false), 2500);
    return () => clearTimeout(t);
  }, [state.right, cheers]);

  const size = crowdSize(state.total);
  const lit = litSticks(state.right, state.total);
  const status = statusWords(state.paused, thinking, talking, hearing, signalLost);

  // What Glowy's body does. The arena goes quiet while there is a card and it is her turn.
  const doing =
    state.paused || state.serious || signalLost
      ? "resting"
      : talking && !thinking
        ? "talking"
        : hearing
          ? "hearing"
          : thinking
            ? "thinking"
            : "listening";
  const hush = state.card !== null && !cheer && (doing === "listening" || doing === "hearing");

  const setPaused = (on: boolean) => {
    dispatch({ type: "paused", on });
    link?.send({ type: "pause", on });
    void link?.setMicOn(!on);
  };
  const togglePause = () => setPaused(!state.paused);

  // Help uses the same pause as the Pause button, and puts things back when it closes.
  const helpOpened = () => {
    setHelpOpen(true);
    if (!state.paused) {
      pausedByHelp.current = true;
      setPaused(true);
    }
  };
  const helpClosed = () => {
    setHelpOpen(false);
    if (pausedByHelp.current) {
      pausedByHelp.current = false;
      setPaused(false);
    }
  };

  return (
    <main
      className={`show lesson${state.paused ? " is-paused" : ""}${state.serious ? " serious" : ""}${cheer ? " cheer" : ""}${hush ? " hush" : ""}`}
    >
      <Rig />
      <h1 className="sr-only">{title}</h1>
      <header className="topbar">
        {state.minutesLeft !== null ? (
          <CountdownChip key={state.minutesLeft} minutes={state.minutesLeft} />
        ) : (
          <ShowTimeChip />
        )}
        <MotionSwitch />
        <HelpButton
          forward={state.serious}
          pausedNote={helpOpen}
          onOpen={helpOpened}
          onClose={helpClosed}
        />
      </header>

      <section className="led wall" aria-label="LED wall">
        <div className="ledbar">
          <span>Glow up tour</span>
          <span>{title}</span>
        </div>
        {state.serious ? (
          <SeriousCard />
        ) : state.paused ? (
          <PausedCard />
        ) : (
          <div className="board">
            <CardView card={state.card} />
            <Curtain open={state.card !== null} />
          </div>
        )}
        {/* No live region: Glowy's voice already says the caption, so a screen reader would say it twice. */}
        <p className="sub">{state.caption || "\u00a0"}</p>
        {state.heard && !state.paused && !state.serious && (
          <p className="heard">You said: {state.heard}</p>
        )}
      </section>

      <div ref={mouthRef} className={`onstage is-${doing}`}>
        <StageSet night={night} />
        <GlowyView face={state.face} outfit={state.outfit} className="performer" />
        <div
          ref={micRef}
          role="status"
          className={`status${state.paused ? " paused" : signalLost ? " lost" : thinking ? " thinking" : talking ? " talking" : hearing ? " hearing" : ""}`}
        >
          <span className="wave" aria-hidden="true">
            <b />
            <b />
            <b />
            <b />
          </span>
          <span>{status}</span>
        </div>
        {cheer && !state.serious && <Burst />}
      </div>

      {!state.serious && (
        <div className="crowdbox">
          <Crowd lit={lit} total={size} label={`${lit} of ${size} fans holding a lit lightstick`} />
          <div className="sticks">{sticksLine(lit, size, cheers)}</div>
        </div>
      )}

      <div className="controls">
        {confirmEnd ? (
          <>
            <span className="ask-end">End the show?</span>
            <button type="button" className="btn ghost" onClick={() => setConfirmEnd(false)}>
              Keep going
            </button>
            <button type="button" className="btn ghost danger" onClick={onLeave}>
              Yes, end it
            </button>
          </>
        ) : (
          <>
            {!state.paused && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => link?.send({ type: "repeat" })}
              >
                Say it again
              </button>
            )}
            <button
              type="button"
              className={state.paused ? "btn go resume" : "btn ghost"}
              aria-pressed={state.paused}
              onClick={togglePause}
            >
              {state.paused ? "Resume" : "Pause"}
            </button>
            <button type="button" className="btn ghost" onClick={() => setConfirmEnd(true)}>
              End
            </button>
          </>
        )}
      </div>
    </main>
  );
}
