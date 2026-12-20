import { decodeJwt } from "jose";
import { describe, expect, it } from "vitest";
import { mintToken, openLessonRoom, sessionRequest, START_LOCK, type LessonRooms } from "./token";

const settings = {
  url: "wss://example.livekit.test",
  apiKey: "fakekey",
  apiSecret: "fakesecret-fakesecret-fakesecret",
};

describe("mintToken", () => {
  it("puts the contract metadata and room in the token, with no email", async () => {
    const grant = await mintToken(settings, { subject: "math", outfit: "producer" }, "abc");
    expect(grant.roomName).toBe("lesson-abc");
    const claims = decodeJwt(grant.token) as {
      metadata?: string;
      video?: { room?: string };
      exp?: number;
      iat?: number;
    };
    expect(claims.video?.room).toBe("lesson-abc");
    expect((claims.video as { canPublishSources?: string[] }).canPublishSources).toEqual([
      "microphone",
    ]);
    expect((claims.exp ?? 0) - Date.now() / 1000).toBeLessThanOrEqual(120);
    expect(JSON.parse(claims.metadata ?? "{}")).toEqual({
      sessionId: "abc",
      subject: "math",
      outfit: "producer",
    });
  });
});

describe("sessionRequest", () => {
  it("rejects unknown subjects and outfits", () => {
    expect(sessionRequest.safeParse({ subject: "art", outfit: "stage" }).success).toBe(false);
    expect(sessionRequest.safeParse({ subject: "math", outfit: "hat" }).success).toBe(false);
    expect(sessionRequest.safeParse({ subject: "reading", outfit: "story" }).success).toBe(true);
  });
});

describe("openLessonRoom", () => {
  /** A fake LiveKit that, like the real one, hands back the existing room on a repeated name. */
  function fakeRooms(open: string[] = []) {
    const made = new Map<string, { metadata?: string }>(open.map((name) => [name, {}]));
    const created: Parameters<LessonRooms["createRoom"]>[0][] = [];
    const rooms: LessonRooms = {
      listRooms: async () => {
        await Promise.resolve();
        return [...made.keys()].map((name) => ({ name }));
      },
      createRoom: async (options) => {
        await Promise.resolve();
        const existing = made.get(options.name);
        if (existing) return existing;
        const room = options.metadata === undefined ? {} : { metadata: options.metadata };
        made.set(options.name, room);
        created.push(options);
        return room;
      },
      deleteRoom: async (name) => {
        await Promise.resolve();
        made.delete(name);
      },
    };
    return { rooms, created, made };
  }

  it("creates the room with Glowy dispatched when no lesson is open", async () => {
    const { rooms, created } = fakeRooms(["something-else"]);
    expect(await openLessonRoom(rooms, "abc")).toBe(true);
    const lesson = created.find((o) => o.name === "lesson-abc");
    expect(lesson?.agents.map((a) => a.agentName)).toEqual(["glowy"]);
  });

  it("refuses a second lesson while one is open, and frees the guard", async () => {
    const { rooms, created, made } = fakeRooms(["lesson-old"]);
    expect(await openLessonRoom(rooms, "abc")).toBe(false);
    expect(created.some((o) => o.name.startsWith("lesson-"))).toBe(false);
    expect(made.has(START_LOCK)).toBe(false);
  });

  it("two Starts at the same moment make exactly one lesson", async () => {
    const { rooms, created } = fakeRooms();
    const results = await Promise.all([openLessonRoom(rooms, "one"), openLessonRoom(rooms, "two")]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(created.filter((o) => o.name.startsWith("lesson-"))).toHaveLength(1);
  });

  it("lets a later Start through once the first lesson room has gone", async () => {
    const { rooms, made } = fakeRooms();
    expect(await openLessonRoom(rooms, "one")).toBe(true);
    made.delete("lesson-one");
    expect(await openLessonRoom(rooms, "two")).toBe(true);
  });
});
