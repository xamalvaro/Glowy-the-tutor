import type { EndReason } from "@/lesson/messages";
import { sticksLine } from "@/lesson/state";
import { GlowyView } from "@/stage/GlowyView";
import { StageSet } from "@/stage/StageSet";
import { Rig } from "@/stage/Rig";
import { Crowd } from "@/stage/Crowd";
import { Confetti, Sparkler } from "@/stage/Extras";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { useMusic } from "@/stage/music";
import { MusicSwitch } from "@/stage/MusicSwitch";
import { HelpButton } from "./HelpDialog";
import "@/app/endings.css";

type Lines = { chip: string; head: string; body: string; button: string };

const LINES: Record<EndReason, Lines> = {
  done: {
    chip: "Show complete",
    head: "That's a wrap!",
    body: "Great job tonight.",
    button: "See you tomorrow",
  },
  time: {
    chip: "Show complete",
    head: "That's a wrap!",
    body: "That was a full show, so it's time to rest.",
    button: "See you tomorrow",
  },
  silence: {
    chip: "Show paused",
    head: "We took a bow",
    body: "It got quiet, so we stopped for now. Come back any time.",
    button: "Back to the start",
  },
  daily_limit: {
    chip: "Show complete",
    head: "That's a wrap!",
    body: "You did so much today. Glowy will be back tomorrow.",
    button: "See you tomorrow",
  },
  guardian: {
    chip: "Show paused",
    head: "Glowy needs a break",
    body: "See you soon.",
    button: "OK",
  },
};

/** After a serious moment, every reason gets the same calm ending. */
const GENTLE: Lines = {
  chip: "Show over",
  head: "Thank you for tonight",
  body: "Telling someone how you feel takes courage. You can talk to Alvaro or another grown-up you trust any time.",
  button: "Close for now",
};

export function EndScreen({
  reason,
  win,
  lit,
  total,
  soundCheck = false,
  gentle,
  onDone,
}: {
  reason: EndReason;
  win: string;
  lit: number;
  total: number;
  /** There was nothing to get wrong, so everyone is lit and nothing is counted. */
  soundCheck?: boolean;
  gentle: boolean;
  onDone: () => void;
}) {
  const t = gentle ? GENTLE : LINES[reason];
  const celebrate = !gentle && (reason === "done" || reason === "time" || reason === "daily_limit");
  useMusic(celebrate);
  const shown = soundCheck ? total : Math.min(lit, total);
  return (
    <main className={`show end${gentle ? " serious" : ""}${celebrate ? " cheer" : ""}`}>
      <Rig />
      {celebrate && <Confetti />}
      <header className="topbar">
        <span className="chip">{t.chip}</span>
        <MotionSwitch />
        <MusicSwitch />
        <HelpButton forward={gentle} />
      </header>
      {celebrate && (
        <section className="led marquee" aria-label="Encore">
          <div className="marquee-title big">ENCORE!</div>
        </section>
      )}
      <section className="endstage">
        {celebrate && <StageSet />}
        {celebrate && <Sparkler />}
        <GlowyView
          face={gentle ? "gentle" : celebrate ? "proud" : "happy"}
          outfit={gentle ? "stage" : celebrate ? "encore" : "stage"}
          className="hero"
        />
        {celebrate && <Sparkler />}
      </section>
      <section className="wrapup">
        <h1>{t.head}</h1>
        <p>{gentle ? t.body : win ? win : t.body}</p>
      </section>
      {!gentle && (
        <div className="crowdbox">
          <Crowd
            lit={shown}
            total={total}
            label={`${shown} of ${total} fans holding a lit lightstick`}
          />
          {soundCheck || shown === 0 ? null : (
            <p className="endcount">{sticksLine(shown, total)}</p>
          )}
        </div>
      )}
      <div className="controls center">
        <button type="button" className="btn go" onClick={onDone}>
          {soundCheck && !gentle ? "Back to the start" : t.button}
        </button>
      </div>
    </main>
  );
}
