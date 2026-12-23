import { auth } from "@/auth";
import { isAllowedEmail, parseAllowedEmails } from "@/auth/allowlist";
import { fetchUsage } from "@/sheet/usage";
import { fetchPlacement, isGuardian, soundCheckFor } from "@/sheet/placement";
import { decideSession, numberSetting } from "@/session/limits";
import { RoomServiceClient } from "livekit-server-sdk";
import { mintToken, openLessonRoom, sessionRequest, type SessionMode } from "@/session/token";

function fail(status: number, reason: string): Response {
  return Response.json({ ok: false, reason }, { status });
}

export async function POST(request: Request): Promise<Response> {
  // 1. Signed in and allowed, before anything else.
  const session = await auth();
  if (!session?.user?.email) return fail(401, "not_signed_in");
  if (!isAllowedEmail(session.user.email, parseAllowedEmails(process.env.ALLOWED_EMAILS))) {
    return fail(403, "not_allowed");
  }

  // 2. Valid request body.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request");
  }
  const parsed = sessionRequest.safeParse(body);
  if (!parsed.success) return fail(400, "bad_request");

  const { SHEET_URL, SHEET_SECRET, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!SHEET_URL || !SHEET_SECRET || !LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    console.error("session route: missing settings");
    return fail(500, "not_configured");
  }

  // 3. Daily limit and monthly cap. The sound check is looked up at the same time.
  const placementLookup = fetchPlacement(SHEET_URL, SHEET_SECRET);
  let usage;
  try {
    usage = await fetchUsage(SHEET_URL, SHEET_SECRET);
  } catch (error) {
    console.error(
      "session route: usage check failed",
      error instanceof Error ? error.message : "unknown",
    );
    return fail(502, "usage_unavailable");
  }
  const decision = decideSession({
    ...usage,
    dailyLimitMin: numberSetting(process.env.DAILY_LIMIT_MIN, 60),
    monthlyCapUsd: numberSetting(process.env.MONTHLY_CAP_USD, 40),
  });
  if (!decision.ok) return fail(429, decision.reason);

  // 4. One lesson at a time, with Glowy dispatched into the room.
  const sessionId = crypto.randomUUID();
  const rooms = new RoomServiceClient(
    LIVEKIT_URL.replace(/^ws/, "http"),
    LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET,
  );
  let opened: boolean;
  try {
    opened = await openLessonRoom(rooms, sessionId);
  } catch (error) {
    console.error(
      "session route: LiveKit room failed",
      error instanceof Error ? error.message : "unknown",
    );
    return fail(502, "livekit_unavailable");
  }
  if (!opened) return fail(409, "session_open");

  // 5. Token. On her first visit the lesson is the sound check, whatever the browser asked for.
  const placement = await placementLookup;
  let mode: SessionMode = "lesson";
  if (soundCheckFor(session.user.email, placement)) mode = "sound_check";
  else if (parsed.data.trial && isGuardian(session.user.email, placement))
    mode = `${parsed.data.trial}_trial`;
  const grant = await mintToken(
    { url: LIVEKIT_URL, apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET },
    parsed.data,
    sessionId,
    mode,
  );
  return Response.json({ ok: true, ...grant, soundCheck: mode !== "lesson" });
}
