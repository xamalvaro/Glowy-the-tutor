import { z } from "zod";

const planReply = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    plan: z.object({
      subject: z.enum(["reading", "math"]),
      focusSkillName: z.string().min(1).max(200),
    }),
  }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** The part of today's Plan the browser needs. Nothing about the learner. */
export type TodaysPlan = { subject: "reading" | "math"; skillName: string };

/** Parse an Apps Script `getPlan` reply. Throws a short message on anything unexpected. */
export function parsePlanReply(body: unknown): TodaysPlan {
  const parsed = planReply.safeParse(body);
  if (!parsed.success) throw new Error("Sheet reply was not understood");
  if (!parsed.data.ok) throw new Error("Sheet has no plan");
  return { subject: parsed.data.plan.subject, skillName: parsed.data.plan.focusSkillName };
}

/** Call the Apps Script `getPlan` action. */
export async function fetchPlan(url: string, secret: string): Promise<TodaysPlan> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret, action: "getPlan" }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Sheet returned status ${res.status}`);
  return parsePlanReply(await res.json());
}
