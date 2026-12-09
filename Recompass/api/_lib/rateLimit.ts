export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const BUCKETS = new Map<string, number[]>();
const MAX_BUCKETS = 5000;
let lastPruneAt = Date.now();

function pruneStaleBuckets(now: number, maxWindowMs: number) {
  if (BUCKETS.size < MAX_BUCKETS && now - lastPruneAt < 60_000) return;
  lastPruneAt = now;
  const cutoff = now - maxWindowMs;
  for (const [k, stamps] of BUCKETS.entries()) {
    const active = stamps.filter(t => t > cutoff);
    if (active.length === 0) {
      BUCKETS.delete(k);
    } else {
      BUCKETS.set(k, active);
    }
  }
  while (BUCKETS.size >= MAX_BUCKETS) {
    const oldestKey = BUCKETS.keys().next().value;
    if (oldestKey === undefined) break;
    BUCKETS.delete(oldestKey);
  }
}

export function checkSlidingWindowLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now()
): RateLimitResult {
  pruneStaleBuckets(now, windowMs);
  const cutoff = now - windowMs;
  const stamps = (BUCKETS.get(key) || []).filter(t => t > cutoff);

  if (stamps.length >= maxRequests) {
    const oldest = stamps[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    BUCKETS.set(key, stamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  stamps.push(now);
  BUCKETS.set(key, stamps);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - stamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitsForTests() {
  BUCKETS.clear();
}
