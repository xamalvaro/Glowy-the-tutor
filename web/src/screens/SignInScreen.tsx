import { signIn } from "@/auth";
import { GlowyView } from "@/stage/GlowyView";
import { Rig } from "@/stage/Rig";
import { HelpButton } from "./HelpDialog";

export function SignInScreen() {
  return (
    <main className="show start signin">
      <Rig />
      <header className="topbar">
        <span className="chip">Sign in</span>
        <HelpButton />
      </header>
      <section className="marquee led" aria-label="Show name">
        <div className="marquee-title">GLOW UP TOUR</div>
        <div className="marquee-sub">Glowy is getting ready</div>
      </section>
      <section className="startstage">
        <div className="floor" aria-hidden="true" />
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
    </main>
  );
}
