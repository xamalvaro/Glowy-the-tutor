import { z } from "zod";

const usageReply = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    todayMinutes: z.number().finite().nonnegative(),
    monthCostCents: z.number().finite().nonnegative(),
  }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

export type Usage = { todayMinutes: number; monthCostCents: number };

/** Parse an Apps Script `getUsage` reply. Throws a short message on anything unexpected. */
export function parseUsageReply(body: unknown): Usage {
  const parsed = usageReply.safeParse(body);
  if (!parsed.success) throw new Error("Sheet reply was not understood");
  if (!parsed.data.ok) throw new Error("Sheet refused the request");
  return { todayMinutes: parsed.data.todayMinutes, monthCostCents: parsed.data.monthCostCents };
}

/** Call the Apps Script `getUsage` action. */
export async function fetchUsage(url: string, secret: string): Promise<Usage> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret, action: "getUsage" }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Sheet returned status ${res.status}`);
  return parseUsageReply(await res.json());
}
