"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import type { AgentMessage } from "@/lesson/messages";
import { initialLesson, lessonReducer, type LessonAction, type LessonState } from "@/lesson/state";
import { EndScreen } from "./EndScreen";
import { LessonScreen } from "./LessonScreen";
import { SoundCheckStart } from "./SoundCheckStart";
import { StartScreen } from "./Start";

const SCENES: Record<string, AgentMessage[]> = {
  "lesson-reading": [
    { type: "face", face: "listening" },
    { type: "card", card: { kind: "word", text: "ship", sounds: ["sh", "i", "p"], lit: 2 } },
    { type: "caption", text: "Tap each sound with me. What's the next sound?" },
    { type: "progress", right: 3, total: 8 },
  ],
  "lesson-math": [
    { type: "face", face: "happy" },
    { type: "outfit", outfit: "dance" },
    {
      type: "card",
      card: { kind: "numberLine", from: 0, to: 20, start: 8, hops: [2, 3], question: "8 + 5 = ?" },
    },
    { type: "caption", text: "Eight needs two to make ten. So we hop two, then how many more?" },
    { type: "progress", right: 5, total: 8 },
    { type: "warning", minutesLeft: 2 },
  ],
  "lesson-groups": [
    { type: "card", card: { kind: "groups", groups: 3, each: 4, question: "How many in all?" } },
    { type: "caption", text: "Count by fours with me." },
  ],
  "lesson-sentence": [
    { type: "card", card: { kind: "sentence", text: "The big ship has a chip." } },
    { type: "caption", text: "Read it with me." },
    { type: "face", face: "excited" },
  ],
  "lesson-lost": [{ type: "card", card: { kind: "sentence", text: "The big ship has a chip." } }],
  "lesson-live": [{ type: "card", card: { kind: "sentence", text: "The big ship has a chip." } }],
  "lesson-soundcheck": [
    { type: "card", card: { kind: "sentence", text: "1\u2002ship\n2\u2002chip\n3\u2002chop" } },
    { type: "caption", text: "Which one says chip? Like a potato chip." },
    { type: "progress", right: 3, total: 10 },
  ],
  "lesson-serious": [
    { type: "face", face: "gentle" },
    { type: "outfit", outfit: "stage" },
    { type: "serious", on: true },
    { type: "caption", text: "I'm right here. Thank you for telling me." },
  ],
};

/** `lesson-live`: he answers, listens and thinks in turn, so the changes between them can be seen. */
const TURNS = [
  { face: "happy", talking: true, thinking: false },
  { face: "listening", talking: false, thinking: false },
  { face: "thinking", talking: false, thinking: true },
  { face: "excited", talking: true, thinking: false },
] as const;
const TURN_MS = 1700;

function useTurns(on: boolean, dispatch: (action: LessonAction) => void) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setTurn((n) => (n + 1) % TURNS.length), TURN_MS);
    return () => clearInterval(t);
  }, [on]);
  const now = TURNS[turn] ?? TURNS[0];
  useEffect(() => {
    if (on) dispatch({ type: "agent", message: { type: "face", face: now.face } });
  }, [on, now, dispatch]);
  return on ? now : null;
}

function build(screen: string): LessonState {
  const base = initialLesson(screen === "lesson-math" ? "producer" : "lyric");
  const messages = SCENES[screen] ?? [];
  return messages.reduce((s, message) => lessonReducer(s, { type: "agent", message }), base);
}

export function Preview({ screen }: { screen: string }) {
  const [state, dispatch] = useReducer(lessonReducer, screen, build);
  const mouthRef = useRef<HTMLDivElement>(null);
  const live = useTurns(screen === "lesson-live", dispatch);
  if (screen === "start") {
    return <StartScreen busy={false} failure={null} plan={null} onStart={() => {}} />;
  }
  if (screen.startsWith("soundcheck")) {
    return (
      <SoundCheckStart
        busy={false}
        failure={screen === "soundcheck-mic" ? "mic_blocked" : null}
        resuming={screen === "soundcheck-resume"}
        onStart={() => {}}
      />
    );
  }
  if (screen === "start-done" || screen === "start-packing") {
    return (
      <StartScreen
        busy={screen === "start-packing"}
        failure={screen === "start-packing" ? "packing_up" : null}
        plan={{ subject: "math", skillName: "adding to 20" }}
        doneToday
        onStart={() => {}}
      />
    );
  }
  if (screen === "start-guardian") {
    return (
      <StartScreen
        busy={false}
        failure={null}
        plan={{ subject: "reading", skillName: "CVC words" }}
        onStart={() => {}}
        onTry={() => {}}
      />
    );
  }
  if (screen === "start-plan-math") {
    return (
      <StartScreen
        busy={false}
        failure={null}
        plan={{ subject: "math", skillName: "Adding to 20" }}
        onStart={() => {}}
      />
    );
  }
  if (screen.startsWith("end")) {
    return (
      <EndScreen
        reason={screen === "end-silence" ? "silence" : "done"}
        win={
          screen === "end" ? "You read 7 of 8 words, and you sounded out chop all by yourself." : ""
        }
        lit={7}
        total={8}
        gentle={screen === "end-gentle"}
        onDone={() => {}}
      />
    );
  }
  if (state.end) {
    return (
      <EndScreen
        reason={state.end.reason}
        win={state.end.win}
        lit={state.right}
        total={8}
        gentle={state.hadSerious}
        onDone={() => {}}
      />
    );
  }
  const lesson = (
    <LessonScreen
      state={state}
      dispatch={dispatch}
      link={null}
      mouthRef={mouthRef}
      talking={live?.talking ?? screen === "lesson-math"}
      thinking={live?.thinking ?? screen === "lesson-groups"}
      signalLost={screen === "lesson-lost"}
      night={screen === "lesson-math" ? "math" : "reading"}
      title={screen === "lesson-soundcheck" ? "Sound check" : undefined}
      cheers={screen !== "lesson-soundcheck"}
      onLeave={() => dispatch({ type: "leave", reason: "done" })}
    />
  );
  return screen === "lesson-soundcheck" ? <div className="soundcheck-show">{lesson}</div> : lesson;
}
