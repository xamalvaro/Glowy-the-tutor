import { z } from "zod";
import { isAllowedEmail, parseAllowedEmails } from "@/auth/allowlist";

const half = z.object({
  checked: z.array(z.string()),
  startSkillId: z.string().nullable(),
});
const placementReply = z.object({
  ok: z.literal(true),
  reading: half,
  math: half,
  guardianEmail: z.string(),
});

/** How far her sound check has got, and whose visits don't count. Stays on the server. */
export type PlacementStatus = {
  state: "new" | "resume" | "done";
  guardianEmail: string;
};

/** Parse an Apps Script `getPlacement` reply. Null for anything else, such as a Sheet without it. */
export function parsePlacementReply(body: unknown): PlacementStatus | null {
  const parsed = placementReply.safeParse(body);
  if (!parsed.success) return null;
  const { reading, math, guardianEmail } = parsed.data;
  const done = reading.startSkillId !== null && math.startSkillId !== null;
  const begun = reading.checked.length > 0 || math.checked.length > 0;
  return { state: done ? "done" : begun ? "resume" : "new", guardianEmail };
}

/** Call the Apps Script `getPlacement` action. Never throws: with no answer she gets a normal show. */
export async function fetchPlacement(url: string, secret: string): Promise<PlacementStatus | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret, action: "getPlacement" }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? parsePlacementReply(await res.json()) : null;
  } catch {
    console.error("sound check lookup failed");
    return null;
  }
}

/** Is this the guardian? His visits never start her sound check, so testing can't use it up. */
export function isGuardian(email: string, placement: PlacementStatus | null): boolean {
  return placement !== null && isAllowedEmail(email, parseAllowedEmails(placement.guardianEmail));
}

/** The sound check this visitor should start with, or null for a normal show. */
export function soundCheckFor(
  email: string,
  placement: PlacementStatus | null,
): "new" | "resume" | null {
  if (placement === null || placement.state === "done") return null;
  return isGuardian(email, placement) ? null : placement.state;
}
