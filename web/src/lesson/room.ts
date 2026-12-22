import { LocalAudioTrack, RemoteAudioTrack, Room, RoomEvent, Track } from "livekit-client";
import { mouthLevel, smoothLevel } from "./mouth";
import { watchAgent, type AgentGone } from "./agentWatch";
import {
  GLOWY_TOPIC,
  encodeBrowserMessage,
  parseAgentMessage,
  type AgentMessage,
  type BrowserMessage,
} from "./messages";

export type SessionGrant = {
  sessionId: string;
  roomName: string;
  url: string;
  token: string;
  /** Glowy will run the sound check, not a lesson. */
  soundCheck?: boolean;
};

export type StartFailure =
  | "not_signed_in"
  | "not_allowed"
  | "daily_limit"
  | "monthly_cap"
  | "session_open"
  | "mic_blocked"
  | "packing_up"
  | "backstage"
  | "network";

/**
 * Ask for the microphone before anything is booked or joined (QA1). The stream is let go at
 * once; the room asks for it again, and the browser remembers the answer.
 */
export async function askForMic(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    return false;
  }
}

/** Ask the server for a session and a LiveKit token. Reasons follow POST /api/session. */
export async function requestSession(
  subject: "reading" | "math",
  outfit: string,
  trySoundCheck = false,
): Promise<{ ok: true; grant: SessionGrant } | { ok: false; reason: StartFailure }> {
  try {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subject, outfit, ...(trySoundCheck ? { trySoundCheck } : {}) }),
    });
    const body: unknown = await res.json().catch(() => null);
    if (res.ok && isGrant(body)) return { ok: true, grant: body };
    const reason = (body as { reason?: unknown } | null)?.reason;
    if (
      reason === "not_signed_in" ||
      reason === "not_allowed" ||
      reason === "daily_limit" ||
      reason === "monthly_cap" ||
      reason === "session_open"
    ) {
      return { ok: false, reason };
    }
    // Trouble on our side, not hers: Alvaro's settings, the Sheet or LiveKit (QA14).
    if (
      reason === "not_configured" ||
      reason === "usage_unavailable" ||
      reason === "livekit_unavailable"
    ) {
      return { ok: false, reason: "backstage" };
    }
    return { ok: false, reason: "network" };
  } catch {
    return { ok: false, reason: "network" };
  }
}

function isGrant(v: unknown): v is SessionGrant {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  return (
    typeof g.sessionId === "string" &&
    typeof g.roomName === "string" &&
    typeof g.url === "string" &&
    typeof g.token === "string"
  );
}

export type LessonConnection = {
  send: (message: BrowserMessage) => void;
  setMicOn: (on: boolean) => Promise<void>;
  disconnect: () => void;
};

export type LessonHandlers = {
  onMessage: (message: AgentMessage) => void;
  /** Called about 60 times a second while Glowy's voice plays: smoothed mouth level 0 to 1. */
  onMouthLevel: (level: number) => void;
  /** Called about 60 times a second: smoothed level 0 to 1 of HER mic, for "I hear you" (ticket 22). */
  onMicLevel?: (level: number) => void;
  /** Glowy's own state from LiveKit: true while he is thinking (UI6). */
  onThinking?: (thinking: boolean) => void;
  /** The connection dropped by itself (not because she or the show ended it). */
  onDisconnected: () => void;
  /** Glowy never joined, or left mid-show. */
  onAgentGone: (why: AgentGone) => void;
};

/**
 * Join the room, publish the mic, play Glowy's voice and report his loudness.
 * Must be called from a tap, so the browser lets the audio play.
 */
export async function connectLesson(
  grant: SessionGrant,
  handlers: LessonHandlers,
): Promise<LessonConnection> {
  const room = new Room({ adaptiveStream: false, dynacast: false });
  const audioContext = new AudioContext();
  let frame = 0;
  let level = 0;
  let stopped = false;
  const elements: HTMLMediaElement[] = [];

  room.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
    if (topic !== GLOWY_TOPIC) return;
    const message = parseAgentMessage(payload);
    if (message) handlers.onMessage(message);
  });

  room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind !== Track.Kind.Audio || !(track instanceof RemoteAudioTrack)) return;
    const element = track.attach();
    document.body.appendChild(element);
    elements.push(element);

    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    audioContext
      .createMediaStreamSource(new MediaStream([track.mediaStreamTrack]))
      .connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(samples);
      level = smoothLevel(level, mouthLevel(samples));
      handlers.onMouthLevel(level);
      frame = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  });

  // Her own mic gets an analyser too, so the turn pill can show that Glowy hears her.
  let micFrame = 0;
  let micLevel = 0;
  room.on(RoomEvent.LocalTrackPublished, (publication) => {
    const track = publication.track;
    if (track?.source !== Track.Source.Microphone || !(track instanceof LocalAudioTrack)) return;
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    // Not connected to the speakers: it only measures, so she never hears herself.
    audioContext
      .createMediaStreamSource(new MediaStream([track.mediaStreamTrack]))
      .connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(samples);
      micLevel = smoothLevel(micLevel, mouthLevel(samples));
      handlers.onMicLevel?.(micLevel);
      micFrame = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(micFrame);
    micFrame = requestAnimationFrame(tick);
  });

  const watch = watchAgent((why) => {
    if (!stopped) handlers.onAgentGone(why);
  });
  room.on(RoomEvent.ParticipantAttributesChanged, (changed, participant) => {
    if (participant.isLocal || !("lk.agent.state" in changed)) return;
    handlers.onThinking?.(changed["lk.agent.state"] === "thinking");
  });
  room.on(RoomEvent.ParticipantConnected, () => watch.present(room.remoteParticipants.size));
  room.on(RoomEvent.ParticipantDisconnected, () => watch.present(room.remoteParticipants.size));
  room.on(RoomEvent.Disconnected, () => {
    if (!stopped) handlers.onDisconnected();
  });

  const disconnect = () => {
    stopped = true;
    watch.stop();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(micFrame);
    for (const el of elements) el.remove();
    void audioContext.close().catch(() => undefined);
    void room.disconnect();
  };

  try {
    await audioContext.resume();
    await room.connect(grant.url, grant.token);
    watch.present(room.remoteParticipants.size);
    await room.startAudio();
    await room.localParticipant.setMicrophoneEnabled(true);
  } catch (error) {
    // A half-joined room would stay open and block the next try (QA1).
    disconnect();
    throw error;
  }

  return {
    send: (message) => {
      void room.localParticipant
        .publishData(encodeBrowserMessage(message), { reliable: true, topic: GLOWY_TOPIC })
        .catch((error: unknown) =>
          console.error("send failed", error instanceof Error ? error.name : "unknown"),
        );
    },
    setMicOn: async (on) => {
      await room.localParticipant.setMicrophoneEnabled(on);
    },
    disconnect,
  };
}

export type Tonight = {
  /** Today's planned subject, or null when it can't be had (no plan yet, Sheet down): she picks. */
  plan: { subject: "reading" | "math"; skillName: string; minutesLeft?: number } | null;
  /** The sound check comes first: "new" on her first visit, "resume" when she left it half way. */
  soundCheck: "new" | "resume" | null;
  /** The guardian is signed in, so he can try the sound check. */
  guardian: boolean;
};

const NOTHING_KNOWN: Tonight = { plan: null, soundCheck: null, guardian: false };

/** What GET /api/plan says about tonight. Anything unexpected counts as nothing known. */
export async function loadTonight(): Promise<Tonight> {
  try {
    const res = await fetch("/api/plan", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return NOTHING_KNOWN;
    const body: unknown = await res.json().catch(() => null);
    if (typeof body !== "object" || body === null) return NOTHING_KNOWN;
    const b = body as Record<string, unknown>;
    if (b.ok !== true) return NOTHING_KNOWN;
    const soundCheck = b.soundCheck === "new" || b.soundCheck === "resume" ? b.soundCheck : null;
    const guardian = b.guardian === true;
    if ((b.subject === "reading" || b.subject === "math") && typeof b.skillName === "string") {
      const minutesLeft =
        typeof b.minutesLeft === "number" && Number.isFinite(b.minutesLeft)
          ? Math.max(0, Math.round(b.minutesLeft))
          : undefined;
      return {
        plan: { subject: b.subject, skillName: b.skillName, minutesLeft },
        soundCheck,
        guardian,
      };
    }
    return { plan: null, soundCheck, guardian };
  } catch {
    return NOTHING_KNOWN;
  }
}
