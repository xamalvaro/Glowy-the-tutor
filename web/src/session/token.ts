import { AccessToken, RoomAgentDispatch, TrackSource } from "livekit-server-sdk";
import { z } from "zod";
import { OUTFITS } from "@/glowy/glowy";

/** Her first-visit sound check, or how well Glowy tells letter sounds apart (ADR 0009). */
export const TRIALS = ["sound_check", "letter"] as const;
export type Trial = (typeof TRIALS)[number];

export const sessionRequest = z.object({
  subject: z.enum(["reading", "math"]),
  outfit: z.enum(OUTFITS),
  /** The guardian trying something out, with nothing saved. Ignored for anyone else. */
  trial: z.enum(TRIALS).optional(),
});
export type SessionRequest = z.infer<typeof sessionRequest>;

/** What Glowy does in the room. The server decides; the browser can't ask for a real sound check. */
export type SessionMode = "lesson" | "sound_check" | `${Trial}_trial`;

export type LiveKitSettings = { url: string; apiKey: string; apiSecret: string };

export type SessionGrant = { sessionId: string; roomName: string; url: string; token: string };

/** The agent name the worker registers with (agent/src/glowy_agent/tutor.py). */
export const AGENT_NAME = "glowy";
export const ROOM_PREFIX = "lesson-";

/** Just the two RoomServiceClient calls the route needs, so tests can fake them. */
export type LessonRooms = {
  listRooms: () => Promise<{ name: string }[]>;
  createRoom: (options: {
    name: string;
    emptyTimeout: number;
    departureTimeout: number;
    maxParticipants: number;
    agents: RoomAgentDispatch[];
    metadata?: string;
  }) => Promise<{ metadata?: string }>;
  deleteRoom: (name: string) => Promise<unknown>;
};

/** A short-lived guard room: LiveKit creates a room name once, so only one Start can hold it. */
export const START_LOCK = "start-lock";

/**
 * One lesson at a time, even when two devices press Start together. Each request first tries to
 * create the guard room `start-lock` with its own sessionId as metadata; LiveKit hands the
 * second creator the existing room, so only the request that sees its own sessionId carries on.
 * The winner then refuses if any `lesson-` room is open, creates the lesson room with Glowy
 * dispatched into it, and frees the guard. The lesson room closes itself if nobody joins within
 * a minute, and so does a guard left behind by a crash.
 */
export async function openLessonRoom(rooms: LessonRooms, sessionId: string): Promise<boolean> {
  const guard = await rooms.createRoom({
    name: START_LOCK,
    emptyTimeout: 60,
    departureTimeout: 20,
    maxParticipants: 1,
    agents: [],
    metadata: sessionId,
  });
  if (guard.metadata !== sessionId) return false;
  try {
    const open = await rooms.listRooms();
    if (open.some((room) => room.name.startsWith(ROOM_PREFIX))) return false;
    await rooms.createRoom({
      name: `${ROOM_PREFIX}${sessionId}`,
      emptyTimeout: 60,
      departureTimeout: 20,
      maxParticipants: 2,
      agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
    });
    return true;
  } finally {
    await rooms.deleteRoom(START_LOCK).catch(() => undefined);
  }
}

/** Mint a short-lived LiveKit token for room `lesson-<sessionId>`. Metadata never holds the email. */
export async function mintToken(
  settings: LiveKitSettings,
  request: SessionRequest,
  sessionId: string,
  mode: SessionMode = "lesson",
): Promise<SessionGrant> {
  const roomName = `${ROOM_PREFIX}${sessionId}`;
  const token = new AccessToken(settings.apiKey, settings.apiSecret, {
    identity: `learner-${sessionId}`,
    ttl: "2m",
    metadata: JSON.stringify({
      sessionId,
      subject: request.subject,
      outfit: request.outfit,
      ...(mode === "lesson" ? {} : { mode }),
    }),
  });
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE],
    canSubscribe: true,
    canPublishData: true,
  });
  return { sessionId, roomName, url: settings.url, token: await token.toJwt() };
}
