import { z } from "zod";
import { FACES, OUTFITS } from "@/glowy/glowy";

const text = z.string().max(400);
const lineNumber = z.number().int().min(-1000).max(1000);

/** `start` and every running total of `hops` stay within `from`..`to` (docs/contracts.md). */
function hopsStayOnTheLine(card: { from: number; to: number; start: number; hops: number[] }) {
  let at = card.start;
  if (at < card.from || at > card.to) return false;
  for (const hop of card.hops) {
    at += hop;
    if (at < card.from || at > card.to) return false;
  }
  return true;
}

/** Screen card the tutor puts on the LED wall. Shapes follow docs/contracts.md. Bounds keep a
 * model mistake (say a number line to a billion) from freezing the tab. */
export const screenCard = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    text,
    sounds: z.array(z.string().max(20)).max(20),
    lit: z.number().int().min(0),
  }),
  z.object({ kind: z.literal("sentence"), text }),
  z
    .object({
      kind: z.literal("numberLine"),
      from: lineNumber,
      to: lineNumber,
      start: lineNumber,
      hops: z.array(lineNumber).max(20),
      /** Draw a dashed "+?" hop for the one she is working on. Default true. */
      working: z.boolean().optional(),
      question: text,
    })
    .refine((card) => card.to > card.from && card.to - card.from <= 200)
    .refine((card) => hopsStayOnTheLine(card)),
  z.object({
    kind: z.literal("groups"),
    groups: z.number().int().min(1).max(12),
    each: z.number().int().min(1).max(12),
    question: text,
  }),
]);
export type ScreenCard = z.infer<typeof screenCard>;

export const endReason = z.enum(["done", "time", "silence", "daily_limit", "guardian"]);
export type EndReason = z.infer<typeof endReason>;

/** Data messages from the agent to the browser (topic "glowy"). */
export const agentMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("face"), face: z.enum(FACES) }),
  z.object({ type: z.literal("outfit"), outfit: z.enum(OUTFITS) }),
  z.object({ type: z.literal("caption"), text }),
  /** Her final transcript of one turn, for the "You said" chip (ticket 22). */
  z.object({ type: z.literal("heard"), text: z.string().max(80) }),
  z.object({ type: z.literal("card"), card: screenCard }),
  z.object({
    type: z.literal("progress"),
    right: z.number().int().min(0),
    total: z.number().int().min(0),
  }),
  /** What Glowy really teaches, when it isn't the subject on her ticket. */
  z.object({ type: z.literal("night"), subject: z.enum(["reading", "math"]) }),
  z.object({ type: z.literal("warning"), minutesLeft: z.number() }),
  z.object({ type: z.literal("serious"), on: z.boolean() }),
  z.object({ type: z.literal("end"), reason: endReason, win: text }),
]);
export type AgentMessage = z.infer<typeof agentMessage>;

export const GLOWY_TOPIC = "glowy";

/** Parse raw data-channel bytes. Anything that is not a valid message is dropped (null). */
export function parseAgentMessage(bytes: Uint8Array): AgentMessage | null {
  try {
    const parsed = agentMessage.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Browser to agent messages. */
export type BrowserMessage = { type: "repeat" } | { type: "pause"; on: boolean } | { type: "end" };

export function encodeBrowserMessage(message: BrowserMessage): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(message));
}
