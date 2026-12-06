import { TRPCError } from "@trpc/server";

/**
 * Per-user limits for write endpoints that registration's limiter does not
 * cover. Same fixed-window approach as RegistrationRateLimiter. Limits are
 * generous: they stop scripted floods, not normal use.
 *
 * The counter is in process memory. On Vercel each serverless instance keeps
 * its own counter, so the effective limit can be higher under load; a shared
 * store (e.g. Postgres or Redis) would be needed for a hard global cap.
 */
export const ACTION_LIMITS = {
  message: { limit: 30, windowMs: 60_000 },
  supportTicket: { limit: 10, windowMs: 60 * 60_000 },
  supportReply: { limit: 30, windowMs: 60_000 },
  qrReport: { limit: 10, windowMs: 60 * 60_000 },
  upload: { limit: 30, windowMs: 10 * 60_000 },
} as const;

export type RateLimitedAction = keyof typeof ACTION_LIMITS;

export class ActionRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`Too many requests. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} and try again.`);
    this.name = "ActionRateLimitError";
  }
}

export class ActionRateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  consume(action: RateLimitedAction, userId: number) {
    const now = this.now();
    const { limit, windowMs } = ACTION_LIMITS[action];
    const key = `${action}:${userId}`;
    const current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + windowMs });
      this.prune(now);
      return;
    }
    if (current.count >= limit) {
      throw new ActionRateLimitError(Math.max(1, Math.ceil((current.resetAt - now) / 1000)));
    }
    current.count += 1;
  }

  private prune(now: number) {
    if (this.windows.size < 5_000) return;
    this.windows.forEach((entry, key) => {
      if (entry.resetAt <= now) this.windows.delete(key);
    });
  }
}

export const actionRateLimiter = new ActionRateLimiter();

/** Throws a TRPC TOO_MANY_REQUESTS error when the user is over the limit. */
export function enforceActionRateLimit(action: RateLimitedAction, userId: number, limiter: ActionRateLimiter = actionRateLimiter) {
  try {
    limiter.consume(action, userId);
  } catch (error) {
    if (error instanceof ActionRateLimitError) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: error.message });
    }
    throw error;
  }
}
