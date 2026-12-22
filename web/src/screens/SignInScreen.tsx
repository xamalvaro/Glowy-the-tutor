import { signIn } from "@/auth";
import { GlowyView } from "@/stage/GlowyView";
import { Crowd } from "@/stage/Crowd";
import { MotionSwitch } from "@/stage/MotionSwitch";
import { StageSet } from "@/stage/StageSet";
import { CROWD_SIZE } from "@/lesson/state";
import { Rig } from "@/stage/Rig";
import { HelpButton } from "./HelpDialog";

export function SignInScreen() {
  return (
    <main className="show start signin">
      <Rig />
      <header className="topbar">
        <span className="chip">Sign in</span>
        <MotionSwitch />
        <HelpButton />
      </header>
      <section className="marquee led" aria-label="Show name">
        <div className="marquee-title">GLOW UP TOUR</div>
        <div className="marquee-sub">Glowy is getting ready</div>
      </section>
      <section className="startstage">
        <StageSet night="reading" />
        <GlowyView face="happy" outfit="stage" className="hero" />
      </section>
      <section className="ticket">
        <div className="tour">Admit one · Glowsticks fan seat</div>
        <h1>Show your ticket</h1>
        <p className="tonight">Sign in with Google to come in.</p>
        <form
          action={async () => {
            "use server";
            await signIn("google");
          }}
        >
          <button type="submit" className="btn go">
            Sign in with Google
          </button>
        </form>
        <p className="ai-note">Glowy is an AI character Alvaro made for you.</p>
      </section>
      <Crowd lit={0} total={CROWD_SIZE} />
    </main>
  );
}
