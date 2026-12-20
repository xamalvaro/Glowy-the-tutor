import { auth } from "@/auth";
import { isAllowedEmail, parseAllowedEmails } from "@/auth/allowlist";
import { fetchPlan } from "@/sheet/plan";
import { fetchUsage } from "@/sheet/usage";
import { numberSetting } from "@/session/limits";
import { minutesLeftToday, SHOW_MINUTES } from "./minutes";

function fail(status: number, reason: string): Response {
  return Response.json({ ok: false, reason }, { status });
}

/** Today's subject and skill name, so the start screen and the lesson agree. */
export async function GET(): Promise<Response> {
  // Signed in and allowed, before anything else.
  const session = await auth();
  if (!session?.user?.email) return fail(401, "not_signed_in");
  if (!isAllowedEmail(session.user.email, parseAllowedEmails(process.env.ALLOWED_EMAILS))) {
    return fail(403, "not_allowed");
  }

  const { SHEET_URL, SHEET_SECRET } = process.env;
  if (!SHEET_URL || !SHEET_SECRET) {
    console.error("plan route: missing settings");
    return fail(500, "not_configured");
  }

  try {
    const plan = await fetchPlan(SHEET_URL, SHEET_SECRET);
    // Real minutes for the start chip. If the Usage tab can't be read, promise a normal show.
    const minutesLeft = await fetchUsage(SHEET_URL, SHEET_SECRET).then(
      (usage) =>
        minutesLeftToday(numberSetting(process.env.DAILY_LIMIT_MIN, 60), usage.todayMinutes),
      () => SHOW_MINUTES,
    );
    return Response.json({ ok: true, ...plan, minutesLeft });
  } catch (error) {
    console.error("plan route: plan failed", error instanceof Error ? error.message : "unknown");
    return fail(502, "plan_unavailable");
  }
}
