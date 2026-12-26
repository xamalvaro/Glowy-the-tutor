import type { StartFailure } from "@/lesson/room";
import { GlowyView } from "@/stage/GlowyView";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { useMusic } from "@/stage/music";
import { MusicSwitch } from "@/stage/MusicSwitch";
import { Rig } from "@/stage/Rig";
import { StageSet } from "@/stage/StageSet";
import { rememberFirstVisit } from "./FirstVisit";
import { HelpButton } from "./HelpDialog";
import { FAILURE_TEXT, micSteps } from "./Start";
import "@/app/flow.css";
import "@/app/layout.css";
import "@/app/soundcheck.css";

/**
 * What she sees the first time she opens the site, instead of the start screen: nothing to choose,
 * one button. The tap is needed: browsers allow the microphone and Glowy's voice only after one.
 */
export function SoundCheckStart({
  busy,
  failure,
  resuming,
  quiet = false,
  onStart,
}: {
  busy: boolean;
  failure: StartFailure | null;
  /** She did part of it on an earlier visit. */
  resuming: boolean;
  /** No music: Glowy is about to talk. */
  quiet?: boolean;
  onStart: () => void;
}) {
  useMusic(!quiet);
  return (
    <main className="show start soundcheck">
      <Rig />
      <header className="topbar">
        <span className="chip">Sound check</span>
        <MotionSwitch />
        <MusicSwitch />
        <HelpButton />
      </header>
      <section className="marquee led" aria-label="Show name">
        <div className="marquee-title">GLOW UP TOUR</div>
        <div className="marquee-sub">Sound check</div>
      </section>
      <section className="startstage">
        <StageSet night="reading" />
        <GlowyView face={resuming ? "happy" : "excited"} outfit="stage" className="hero" />
      </section>
      <section className="ticket firstvisit" aria-labelledby="soundcheck-title">
        <div className="tour">Backstage pass</div>
        <h1 id="soundcheck-title">{resuming ? "Let's finish the sound check" : "Hi! I'm Glowy"}</h1>
        <p className="lead">
          {resuming
            ? "We'll pick up right where you stopped."
            : "First, a quick sound check. It shows me where to start."}
        </p>
        <p className="lead">
          I ask, you say your answer. Not sure? Just say <b>skip</b>.
        </p>
        <p className="micnote">Your browser will ask to use your microphone. Tap Allow.</p>
        <button
          type="button"
          className="btn go"
          disabled={busy}
          onClick={() => {
            rememberFirstVisit(); // this explains turns and the mic, so the next show needn't
            onStart();
          }}
        >
          {busy ? "Getting ready…" : "Let's go"}
        </button>
        <div role="alert" className={failure === "packing_up" ? "problem waiting" : "problem"}>
          {failure ? FAILURE_TEXT[failure] : ""}
          {failure === "mic_blocked" ? (
            <ol className="micsteps">
              {micSteps().map((step) => (
                <li key={step}>{step}</li>
              ))}
              <li>Come back here and tap Let&apos;s go.</li>
            </ol>
          ) : null}
        </div>
        <p className="ai-note">Glowy is an AI character Alvaro made for you.</p>
      </section>
    </main>
  );
}
