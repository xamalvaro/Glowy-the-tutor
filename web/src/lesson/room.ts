import {
  ConnectionQuality,
  ConnectionState,
  LocalAudioTrack,
  RemoteAudioTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import type { Trial } from "@/session/token";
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
  | "still_packing"
  | "backstage"
  | "network";

/** Joining may take this long before we say it didn't work, so she is never left waiting. */
const JOIN_TIMEOUT_MS = 30_000;

/**
 * Turn sound on. Call it straight from the tap, before any `await`: Safari only allows it there,
 * and later `resume()` never settles, so nothing may wait for it.
 */
export function openSound(): AudioContext {
  const context = new AudioContext();
  void context.resume().catch(() => undefined);
  return context;
}

export function closeSound(context: AudioContext | null): void {
  if (context && context.state !== "closed") void context.close().catch(() => undefined);
}

/**
 * Ask for the microphone before anything is booked or joined (QA1). Null means she said no.
 * Keep it on until the room has its own: Safari may ask again, or mute Glowy, without a live mic.
 */
export async function askForMic(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null;
  }
}

export function releaseMic(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** Ask the server for a session and a LiveKit token. Reasons follow POST /api/session. */
export async function requestSession(
  subject: "reading" | "math",
  outfit: string,
  trial?: Trial,
): Promise<{ ok: true; grant: SessionGrant } | { ok: false; reason: StartFailure }> {
  try {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subject, outfit, trial }),
      signal: AbortSignal.timeout(JOIN_TIMEOUT_MS),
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
  /** The signal went away or came back while the show is still on. */
  onSignal?: (ok: boolean) => void;
  /** The connection dropped by itself (not because she or the show ended it). */
  onDisconnected: () => void;
  /** Glowy never joined, or left mid-show. */
  onAgentGone: (why: AgentGone) => void;
};

/**
 * Join the room, publish the mic, play Glowy's voice and report his loudness.
 * `audioContext` comes from `openSound`, and is closed when the lesson disconnects.
 */
export async function connectLesson(
  grant: SessionGrant,
  handlers: LessonHandlers,
  audioContext: AudioContext,
): Promise<LessonConnection> {
  const room = new Room({ adaptiveStream: false, dynacast: false });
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

  // LiveKit takes a while to notice a dead line, so the browser's own "offline" counts too.
  let signalOk = true;
  const checkSignal = () => {
    const ok =
      navigator.onLine &&
      room.state === ConnectionState.Connected &&
      room.localParticipant.connectionQuality !== ConnectionQuality.Lost;
    if (stopped || ok === signalOk) return;
    signalOk = ok;
    handlers.onSignal?.(ok);
  };
  const watchSignal = () => {
    room.on(RoomEvent.ConnectionStateChanged, checkSignal);
    room.on(RoomEvent.ConnectionQualityChanged, checkSignal);
    window.addEventListener("offline", checkSignal);
    window.addEventListener("online", checkSignal);
    checkSignal();
  };

  // If the browser still holds the sound back, her next tap lets it through.
  const unblockSound = () => {
    if (audioContext.state !== "running") void audioContext.resume().catch(() => undefined);
    if (!room.canPlaybackAudio) void room.startAudio().catch(() => undefined);
  };
  document.addEventListener("click", unblockSound);

  let joinTimer: ReturnType<typeof setTimeout> | undefined;
  const disconnect = () => {
    stopped = true;
    clearTimeout(joinTimer);
    document.removeEventListener("click", unblockSound);
    window.removeEventListener("offline", checkSignal);
    window.removeEventListener("online", checkSignal);
    watch.stop();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(micFrame);
    for (const el of elements) el.remove();
    closeSound(audioContext);
    void room.disconnect();
  };

  const join = async () => {
    await room.connect(grant.url, grant.token);
    watch.present(room.remoteParticipants.size);
    await room.localParticipant.setMicrophoneEnabled(true);
  };
  const tooSlow = new Promise<never>((_resolve, reject) => {
    joinTimer = setTimeout(() => reject(new Error("joining took too long")), JOIN_TIMEOUT_MS);
  });
  try {
    await Promise.race([join(), tooSlow]);
    clearTimeout(joinTimer);
    watchSignal();
    // Not waited for: blocked sound must not keep her on the start screen.
    void room.startAudio().catch(() => undefined);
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
