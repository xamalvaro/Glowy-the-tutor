import { GlowyView } from "@/stage/GlowyView";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { Rig } from "@/stage/Rig";
import { HelpButton } from "./HelpDialog";
import "@/app/flow.css";

export type LostKind = "connection" | "no_glowy";

const LINES: Record<LostKind, { chip: string; head: string; body: string; button: string }> = {
  connection: {
    chip: "Show interrupted",
    head: "We lost the connection",
    body: "It's not your fault. Check the Wi-Fi, then start the show again.",
    button: "Back to the ticket",
  },
  no_glowy: {
    chip: "Show delayed",
    head: "Glowy can't make it right now",
    body: "He couldn't get on stage. Try again in a minute, and tell Alvaro if it keeps happening.",
    button: "Try again",
  },
};

/** Calm screen for a show that stopped for a reason that isn't hers. Never celebrates. */
export function ConnectionLost({ kind, onRetry }: { kind: LostKind; onRetry: () => void }) {
  const t = LINES[kind];
  return (
    <main className="show end lost">
      <Rig />
      <header className="topbar">
        <span className="chip">{t.chip}</span>
        <MotionSwitch />
        <HelpButton />
      </header>
      <section className="endstage">
        <GlowyView face="gentle" outfit="stage" className="hero" />
      </section>
      <section className="wrapup">
        <h1>{t.head}</h1>
        <p>{t.body}</p>
      </section>
      <div className="controls center">
        <button type="button" className="btn go" onClick={onRetry}>
          {t.button}
        </button>
      </div>
    </main>
  );
}
