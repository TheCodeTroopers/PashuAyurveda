interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): RateLimitResult {
  const now = params.nowMs ?? Date.now();
  const cutoff = now - params.windowMs;
  const existing = buckets.get(params.key) ?? { timestamps: [] };
  const active = existing.timestamps.filter((t) => t > cutoff);

  if (active.length >= params.maxRequests) {
    const oldest = active[0];
    const retryAfterMs = Math.max(1000, oldest + params.windowMs - now);
    buckets.set(params.key, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  active.push(now);
  buckets.set(params.key, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, params.maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
