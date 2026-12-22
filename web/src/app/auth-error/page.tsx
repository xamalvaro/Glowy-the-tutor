import { signIn, signOut } from "@/auth";
import { GlowyView } from "@/stage/GlowyView";
import { StageSet } from "@/stage/StageSet";
import { Rig } from "@/stage/Rig";
import "../flow.css";

/** Where Auth.js sends a sign-in that was refused (usually the wrong Google account). */
export default function AuthError() {
  return (
    <main className="show start signin autherror">
      <Rig />
      <section className="marquee led" aria-label="Show name">
        <div className="marquee-title">GLOW UP TOUR</div>
        <div className="marquee-sub">Glowy is getting ready</div>
      </section>
      <section className="startstage">
        <StageSet night="reading" />
        <GlowyView face="gentle" outfit="stage" className="hero" />
      </section>
      <section className="ticket">
        <h1>That Google account can&apos;t come in</h1>
        <p className="tonight">Sign out and use your own account.</p>
        <form
          action={async () => {
            "use server";
            await signOut({ redirect: false });
            await signIn("google", { redirectTo: "/" }, { prompt: "select_account" });
          }}
        >
          <button type="submit" className="btn go">
            Sign out and try again
          </button>
        </form>
        <p className="ai-note">Glowy is an AI character Alvaro made for you.</p>
      </section>
    </main>
  );
}
