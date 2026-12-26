"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Outfit } from "@/glowy/glowy";
import {
  askForMic,
  closeSound,
  connectLesson,
  loadTonight,
  openSound,
  releaseMic,
  requestSession,
  type LessonConnection,
  type LessonHandlers,
  type StartFailure,
  type Tonight,
} from "@/lesson/room";
import { crowdSize, initialLesson, lessonReducer, litSticks } from "@/lesson/state";
import { isDoneToday, markDoneToday } from "@/lesson/doneToday";
import { hearsHer, mouthScale } from "@/lesson/mouth";
import { lessonOpenInAnotherTab, markLessonOpen } from "@/lesson/otherTab";
import type { Trial } from "@/session/token";
import { ConnectionLost, type LostKind } from "./ConnectionLost";
import { EndScreen } from "./EndScreen";
import { LessonScreen } from "./LessonScreen";
import { SoundCheckStart } from "./SoundCheckStart";
import { StartScreen, type Subject } from "./Start";

type Phase = "start" | "lesson";

/** After End, how long to wait for Glowy's own `end` (with the win) before leaving (QA3). */
const END_WAIT_MS = 5000;
/** "Glowy is packing up": try again by itself this often, and this many times (QA6). */
const RETRY_MS = 10_000;
const MAX_RETRIES = 8;
/** Glowy leaving this soon after the signal dropped is the connection's fault, not his. */
const DROP_BLAME_MS = 60_000;

/** Start screen, then the live lesson, then the end screen. */
export function Show() {
  const [phase, setPhase] = useState<Phase>("start");
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [failure, setFailure] = useState<StartFailure | null>(null);
  const [subject, setSubject] = useState<Subject>("reading");
  const [tonight, setTonight] = useState<Tonight | null>(null);
  const [soundCheck, setSoundCheck] = useState(false);
  const [planLoading, setPlanLoading] = useState(true);
  const [lost, setLost] = useState<LostKind | null>(null);
  const [state, dispatch] = useReducer(lessonReducer, "lyric" satisfies Outfit, initialLesson);
  const connection = useRef<LessonConnection | null>(null);
  const [link, setLink] = useState<LessonConnection | null>(null);
  const mouthRef = useRef<HTMLDivElement>(null);
  const talkingRef = useRef(false);
  const [talking, setTalking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const micRef = useRef<HTMLDivElement>(null);
  const hearingRef = useRef(false);
  const [hearing, setHearing] = useState(false);
  const [signalLost, setSignalLost] = useState(false);
  const droppedAt = useRef(-Infinity);
  const [doneToday, setDoneToday] = useState(false);
  // A lesson, not the sound check or the guardian trying something: only that finishes her day.
  const isLesson = useRef(false);

  // True once the show is over for any reason, so a hang-up after it is not "lost".
  const finished = useRef(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const releaseTab = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  // Opened by the tap and kept through retries, which have no tap of their own.
  const sound = useRef<AudioContext | null>(null);
  // The retry timer calls the latest `start` through here.
  const startAgain = useRef<
    ((s: Subject, o: Outfit, trial: Trial | undefined, attempt: number) => Promise<void>) | null
  >(null);

  const dropConnection = useCallback(() => {
    connection.current?.disconnect();
    connection.current = null;
    releaseTab.current?.();
    releaseTab.current = null;
  }, []);
  const closeConnection = useCallback(() => {
    dropConnection();
    setLink(null);
  }, [dropConnection]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(endTimer.current);
      clearTimeout(retryTimer.current);
      closeSound(sound.current);
      dropConnection();
    };
  }, [dropConnection]);

  // The plan decides the subject. Hide the picker until it answers, and ask again after a show.
  const refreshPlan = useCallback(() => {
    setPlanLoading(true);
    void loadTonight().then((found) => {
      if (!mounted.current) return;
      setTonight(found);
      setDoneToday(isDoneToday());
      setPlanLoading(false);
    });
  }, []);
  useEffect(() => {
    let live = true;
    void loadTonight().then((found) => {
      if (!live) return;
      setTonight(found);
      setDoneToday(isDoneToday());
      setPlanLoading(false);
    });
    return () => {
      live = false;
    };
  }, []);

  const start = useCallback(
    async (chosen: Subject, outfit: Outfit, trial?: Trial, attempt = 0) => {
      // First, while this is still her tap: Safari allows sound only then.
      if (attempt === 0) {
        closeSound(sound.current);
        sound.current = openSound();
      }
      const audioContext = sound.current ?? openSound();
      const giveUp = (reason: StartFailure) => {
        closeSound(audioContext);
        setFailure(reason);
        setBusy(false);
      };
      clearTimeout(retryTimer.current);
      setBusy(true);
      if (attempt === 0) setFailure(null); // a retry keeps "packing up" on the screen
      // Ask for the mic first: if she says no, nothing is booked or joined (QA1).
      const mic = await askForMic();
      if (!mic) return giveUp("mic_blocked");
      const session = await requestSession(chosen, outfit, trial);
      if (!session.ok) {
        releaseMic(mic);
        let reason = session.reason;
        if (reason === "session_open" && !(await lessonOpenInAnotherTab())) {
          // Her last show is still packing up. Say so, and try again by itself (QA6).
          reason = "packing_up";
          if (attempt < MAX_RETRIES) {
            setFailure(reason);
            retryTimer.current = setTimeout(() => {
              if (mounted.current) void startAgain.current?.(chosen, outfit, trial, attempt + 1);
            }, RETRY_MS);
            return; // stay busy while we wait
          }
          reason = "still_packing";
        }
        return giveUp(reason);
      }
      setFailure(null);
      try {
        finished.current = false;
        droppedAt.current = -Infinity;
        setSignalLost(false);
        const handlers: LessonHandlers = {
          onMessage: (message) => {
            if (message.type === "end") {
              finished.current = true;
              clearTimeout(endTimer.current);
            }
            dispatch({ type: "agent", message });
          },
          onAgentGone: () => {
            if (finished.current) return;
            finished.current = true;
            closeConnection();
            const dropped = Date.now() - droppedAt.current < DROP_BLAME_MS;
            setLost(dropped ? "connection" : "no_glowy");
          },
          onSignal: (ok) => {
            droppedAt.current = Date.now();
            setSignalLost(!ok);
          },
          onThinking: setThinking,
          onMicLevel: (level) => {
            // The pill's bars follow her voice through a CSS variable, like the mouth does.
            micRef.current?.style.setProperty("--mic", String(level));
            const next = hearsHer(hearingRef.current, level);
            if (next !== hearingRef.current) {
              hearingRef.current = next;
              setHearing(next);
            }
          },
          onMouthLevel: (level) => {
            // The mouth follows the voice through a CSS variable: no React render per frame.
            mouthRef.current?.style.setProperty("--mouth", String(mouthScale(level)));
            const next = talkingRef.current ? level > 0.04 : level > 0.1;
            if (next !== talkingRef.current) {
              talkingRef.current = next;
              setTalking(next);
            }
          },
          onDisconnected: () => {
            if (finished.current) return;
            finished.current = true;
            closeConnection();
            setLost("connection");
          },
        };
        setJoining(true); // the music fades before the room can hear it
        const conn = await connectLesson(session.grant, handlers, audioContext);
        connection.current = conn;
        releaseTab.current = markLessonOpen();
        setLink(conn);
        setLost(null);
        setSubject(chosen);
        setSoundCheck(session.grant.soundCheck === true);
        isLesson.current = !trial && session.grant.soundCheck !== true;
        dispatch({ type: "reset", outfit });
        setPhase("lesson");
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        setFailure(
          name === "NotAllowedError" || name === "NotFoundError" ? "mic_blocked" : "network",
        );
      } finally {
        releaseMic(mic); // the room has its own by now
      }
      setJoining(false);
      setBusy(false);
    },
    [closeConnection],
  );

  // Once the show has ended, let go of the room and microphone.
  useEffect(() => {
    if (state.end) {
      finished.current = true;
      clearTimeout(endTimer.current);
      dropConnection();
      const full = state.end.reason !== "silence" && state.end.reason !== "guardian";
      if (isLesson.current && full && state.right > 0) markDoneToday();
    }
  }, [state.end, state.right, dropConnection]);

  useEffect(() => {
    startAgain.current = start;
  }, [start]);

  // After End: tell Glowy, then give his `end` (with the real win) up to 5 s to arrive (QA3).
  const leave = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    if (!link) {
      dispatch({ type: "leave", reason: "done" });
      return;
    }
    link.send({ type: "end" });
    endTimer.current = setTimeout(() => dispatch({ type: "leave", reason: "done" }), END_WAIT_MS);
  }, [link]);

  const backToStart = () => {
    setLost(null);
    setFailure(null);
    setPhase("start");
    refreshPlan();
  };

  if (phase === "start") {
    const quiet = joining || state.hadSerious;
    if (tonight?.soundCheck && !planLoading) {
      return (
        <SoundCheckStart
          busy={busy}
          quiet={quiet}
          failure={failure}
          resuming={tonight.soundCheck === "resume"}
          onStart={() => void start("reading", "stage")}
        />
      );
    }
    return (
      <StartScreen
        busy={busy}
        quiet={quiet}
        failure={failure}
        plan={tonight?.plan ?? null}
        planLoading={planLoading}
        doneToday={doneToday}
        onStart={(chosen, outfit) => void start(chosen, outfit)}
        onTry={tonight?.guardian ? (trial) => void start("reading", "stage", trial) : undefined}
      />
    );
  }
  if (lost) return <ConnectionLost kind={lost} onRetry={backToStart} />;
  if (state.end) {
    const total = crowdSize(state.total);
    return (
      <EndScreen
        reason={state.end.reason}
        win={state.end.win}
        lit={litSticks(state.right, state.total)}
        total={total}
        soundCheck={soundCheck}
        gentle={state.hadSerious}
        onDone={backToStart}
      />
    );
  }
  const lesson = (
    <LessonScreen
      state={state}
      dispatch={dispatch}
      link={link}
      mouthRef={mouthRef}
      talking={talking}
      thinking={thinking}
      hearing={hearing}
      micRef={micRef}
      signalLost={signalLost}
      night={state.night ?? subject}
      title={soundCheck ? "Sound check" : undefined}
      cheers={!soundCheck}
      onLeave={leave}
    />
  );
  return soundCheck ? <div className="soundcheck-show">{lesson}</div> : lesson;
}
