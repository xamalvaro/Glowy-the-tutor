/** How long Glowy has to join the room before we give up on him (QA2). */
export const AGENT_JOIN_MS = 15_000;
/** Grace after he leaves, so a goodbye `end` message that is still on its way can land first. */
export const AGENT_LEAVE_GRACE_MS = 1_500;

export type AgentGone = "never_joined" | "left";

export type AgentWatch = {
  /** Tell the watch how many other people are in the room now (Glowy is the only one). */
  present: (others: number) => void;
  stop: () => void;
};

/**
 * Watches for Glowy not arriving, or leaving mid-show. Calls `onGone` once, then goes quiet.
 * `others` is the number of remote participants; the agent is the only one that should be there.
 */
export function watchAgent(
  onGone: (why: AgentGone) => void,
  timers: { joinMs?: number; leaveMs?: number } = {},
): AgentWatch {
  const joinMs = timers.joinMs ?? AGENT_JOIN_MS;
  const leaveMs = timers.leaveMs ?? AGENT_LEAVE_GRACE_MS;
  let seen = false;
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const fire = (why: AgentGone) => {
    if (done) return;
    done = true;
    onGone(why);
  };
  const arm = (ms: number, why: AgentGone) => {
    clearTimeout(timer);
    timer = setTimeout(() => fire(why), ms);
  };

  arm(joinMs, "never_joined");
  return {
    present: (others) => {
      if (done) return;
      if (others > 0) {
        seen = true;
        clearTimeout(timer);
      } else if (seen) {
        arm(leaveMs, "left");
      }
    },
    stop: () => {
      done = true;
      clearTimeout(timer);
    },
  };
}
