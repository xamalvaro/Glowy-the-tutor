export type LimitReason = "daily_limit" | "monthly_cap";

export type SessionDecision = { ok: true } | { ok: false; reason: LimitReason };

export type LimitInput = {
  todayMinutes: number;
  monthCostCents: number;
  dailyLimitMin: number;
  monthlyCapUsd: number;
};

/** A show shorter than this isn't worth starting (QA13). */
export const MIN_SHOW_MINUTES = 5;

/** Decide whether a new session may start. The monthly cap is checked first. */
export function decideSession(input: LimitInput): SessionDecision {
  const capCents = Math.round(input.monthlyCapUsd * 100);
  if (input.monthCostCents >= capCents) return { ok: false, reason: "monthly_cap" };
  const needed = Math.min(MIN_SHOW_MINUTES, input.dailyLimitMin);
  if (input.dailyLimitMin - input.todayMinutes < needed)
    return { ok: false, reason: "daily_limit" };
  return { ok: true };
}

/** Read a positive number setting, falling back to its default when missing or invalid. */
export function numberSetting(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
