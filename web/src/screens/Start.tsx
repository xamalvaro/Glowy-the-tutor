"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { Outfit } from "@/glowy/glowy";
import type { StartFailure } from "@/lesson/room";
import type { Trial } from "@/session/token";
import { GlowyView } from "@/stage/GlowyView";
import { Rig } from "@/stage/Rig";
import { Crowd } from "@/stage/Crowd";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { useMusic } from "@/stage/music";
import { MusicSwitch } from "@/stage/MusicSwitch";
import { StageSet } from "@/stage/StageSet";
import { CROWD_SIZE } from "@/lesson/state";
import { HelpButton } from "./HelpDialog";
import { FirstVisit, firstVisitSeen } from "./FirstVisit";
import "@/app/flow.css";
import "@/app/layout.css";
import "@/app/soundcheck.css";

export type Subject = "reading" | "math";

const SUBJECTS: Record<Subject, { night: string; blurb: string; outfits: [Outfit, string][] }> = {
  reading: {
    night: "Reading night",
    blurb: "short words like ship and chop",
    outfits: [
      ["lyric", "Lyric writer"],
      ["story", "Story mode"],
    ],
  },
  math: {
    night: "Math night",
    blurb: "adding and making ten",
    outfits: [
      ["dance", "Dance numbers"],
      ["producer", "Producer"],
    ],
  },
};

/** Roving tabindex: only the chosen option is a tab stop, and arrow keys move and choose. */
function RadioGroup({
  label,
  labelledBy,
  options,
  value,
  onChange,
}: {
  label?: string;
  labelledBy?: string;
  options: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent, i: number) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    const opt = options[next];
    if (!opt) return;
    onChange(opt[0]);
    refs.current[next]?.focus();
  };
  return (
    <div className="pick" role="radiogroup" aria-label={label} aria-labelledby={labelledBy}>
      {options.map(([v, name], i) => (
        <button
          key={v}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={v === value}
          tabIndex={v === value ? 0 : -1}
          className={v === value ? "on" : ""}
          onClick={() => onChange(v)}
          onKeyDown={(e) => move(e, i)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Plain steps for allowing the microphone, shown under the mic_blocked line (so never on the server). */
export function micSteps(): string[] {
  const safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(
    navigator.userAgent,
  );
  return safari
    ? [
        "Click Safari at the top of the screen, then Settings for this website.",
        "Next to Microphone, pick Allow.",
      ]
    : ["Tap the lock icon next to the address.", "Tap Permissions, then switch Microphone on."];
}

export const FAILURE_TEXT: Record<StartFailure, string> = {
  not_signed_in: "Please sign in again, then start the show.",
  not_allowed: "This account can't come to the show.",
  daily_limit: "You've had lots of show time today. Glowy will be back tomorrow!",
  monthly_cap: "The show is taking a little break this month. Ask Alvaro about it.",
  session_open: "A show is already on in another tab. Close it, wait a minute, and try again.",
  mic_blocked: "Glowy can't hear you yet. Let's turn your microphone on:",
  packing_up: "Glowy is on his way back to the stage. Your show starts by itself in a minute.",
  still_packing: "Glowy isn't back on stage yet. Wait a minute, then tap the button again.",
  backstage: "Something's wrong backstage. Alvaro's been told",
  network: "The show can't connect right now. Check the internet and try again.",
};

/** Today's planned subject. While it is null (loading, or no plan) she can pick the subject. */
export type PlanChoice = { subject: Subject; skillName: string; minutesLeft?: number } | null;

export function StartScreen({
  busy,
  failure,
  plan,
  planLoading = false,
  doneToday = false,
  quiet = false,
  onStart,
  onTry,
}: {
  busy: boolean;
  failure: StartFailure | null;
  plan: PlanChoice;
  /** True until /api/plan has answered: no subject picker yet, so a fast tap can't pick wrong. */
  planLoading?: boolean;
  /** She finished a show today on this device. */
  doneToday?: boolean;
  /** No music: Glowy is about to talk, or the last show had a serious moment. */
  quiet?: boolean;
  onStart: (subject: Subject, outfit: Outfit) => void;
  /** Only given when the guardian is signed in. */
  onTry?: (trial: Trial) => void;
}) {
  useMusic(!quiet);
  const [picked, setPicked] = useState<Subject>("reading");
  // A plan decides the subject, so the outfit and the lesson can't disagree.
  const subject = plan ? plan.subject : picked;
  const [outfits, setOutfits] = useState<Record<Subject, Outfit>>({
    reading: "lyric",
    math: "dance",
  });
  const [explaining, setExplaining] = useState(false);
  // A failure (like a blocked mic) goes back to the main ticket, where its steps are shown.
  const showFirstVisit = explaining && !failure;
  const info = SUBJECTS[subject];
  const outfit = outfits[subject];

  return (
    <main className="show start">
      <Rig />
      <header className="topbar">
        <span className="chip">
          {doneToday ? "Done for today" : <>Tonight&nbsp;· {plan?.minutesLeft ?? 20}&nbsp;min</>}
        </span>
        <MotionSwitch />
        <MusicSwitch />
        <HelpButton />
      </header>
      <section className="marquee led" aria-label="Show name">
        <div className="marquee-title">GLOW UP TOUR</div>
        <div className="marquee-sub">
          {planLoading ? "\u00a0" : doneToday ? "See you next time" : info.night}
        </div>
      </section>
      <section className="startstage">
        <StageSet night={planLoading ? undefined : subject} />
        <GlowyView face="happy" outfit={planLoading ? "stage" : outfit} className="hero" />
      </section>
      {showFirstVisit ? <FirstVisit busy={busy} onGo={() => onStart(subject, outfit)} /> : null}
      <section className="ticket" aria-labelledby="ticket-title" hidden={showFirstVisit}>
        <div className="tour">Admit one · Glowsticks fan seat</div>
        <h1 id="ticket-title">
          {doneToday ? "Today's show is done!" : "Ready for tonight's show?"}
        </h1>
        {doneToday ? <p className="lead">You can stop here, or do one more.</p> : null}
        {planLoading ? (
          <p className="tonight loading" role="status">
            Getting tonight&apos;s show ready…
          </p>
        ) : (
          <p className="tonight">
            {doneToday ? "Next up" : "Tonight"}: <b>{plan ? plan.skillName : info.blurb}</b>
          </p>
        )}
        {plan || planLoading ? null : (
          <RadioGroup
            label="Tonight's lesson"
            options={[
              ["reading", "Reading"],
              ["math", "Math"],
            ]}
            value={subject}
            onChange={(v) => setPicked(v as Subject)}
          />
        )}
        <div className="perf" />
        {planLoading ? null : (
          <>
            <div className="ticket-label" id="outfit-label">
              Glowy&apos;s outfit
            </div>
            <RadioGroup
              labelledBy="outfit-label"
              options={info.outfits}
              value={outfit}
              onChange={(o) => setOutfits((prev) => ({ ...prev, [subject]: o as Outfit }))}
            />
          </>
        )}
        <button
          type="button"
          className="btn go"
          disabled={busy || planLoading}
          onClick={() => {
            // First time on this device: explain turns and the mic before the browser asks.
            if (firstVisitSeen()) onStart(subject, outfit);
            else setExplaining(true);
          }}
        >
          {busy ? "Getting the show ready…" : doneToday ? "Do another show" : "Start the show"}
        </button>
        <div role="alert" className={failure === "packing_up" ? "problem waiting" : "problem"}>
          {failure ? FAILURE_TEXT[failure] : ""}
          {failure === "mic_blocked" ? (
            <ol className="micsteps">
              {micSteps().map((step) => (
                <li key={step}>{step}</li>
              ))}
              <li>Come back here and tap Start the show.</li>
            </ol>
          ) : null}
        </div>
        <p className="ai-note">Glowy is an AI character Alvaro made for you.</p>
        {onTry ? (
          <div className="trysoundcheck">
            <button type="button" disabled={busy} onClick={() => onTry("sound_check")}>
              Try her first-visit sound check
            </button>
            <button type="button" disabled={busy} onClick={() => onTry("letter")}>
              Test how well Glowy hears letter sounds
            </button>
            <span>Only you see this. Nothing is saved to her plan.</span>
          </div>
        ) : null}
      </section>
      <Crowd lit={0} total={CROWD_SIZE} />
    </main>
  );
}
