import { AuthError, getClientIp, verifyFirebaseBearerToken } from "./_lib/auth.js";
import { executeCompassAction } from "./_lib/compassHandlers.js";
import { GeminiUpstreamAuthError } from "./_lib/geminiClient.js";
import { checkSlidingWindowLimit } from "./_lib/rateLimit.js";
import { CompassRequestSchema } from "../src/shared/schemas.js";

export const maxDuration = 60;

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "15mb",
    },
  },
};

const USER_RATE_LIMIT_MAX = 30;
const IP_RATE_LIMIT_MAX = 60;
const RATE_WINDOW_MS = 60_000;
const MAX_SERIALIZED_BODY_BYTES = 16 * 1024 * 1024;

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader?.("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // 1. Authenticate caller via verified Firebase Bearer ID token
    const user = await verifyFirebaseBearerToken(req);

    // 2. Enforce sliding-window rate limits per authenticated user & client IP
    const ip = getClientIp(req);
    const userLimit = checkSlidingWindowLimit(`uid:${user.uid}`, USER_RATE_LIMIT_MAX, RATE_WINDOW_MS);
    const ipLimit = checkSlidingWindowLimit(`ip:${ip}`, IP_RATE_LIMIT_MAX, RATE_WINDOW_MS);

    if (!userLimit.allowed || !ipLimit.allowed) {
      const retryAfter = Math.max(userLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 1);
      res.setHeader?.("Retry-After", String(retryAfter));
      return res.status(429).json({
        error: "Rate limit exceeded. Please pause briefly before sending more AI requests.",
        retryAfterSeconds: retryAfter,
      });
    }

    // 3. Enforce serialized body size guard
    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    if (Buffer.byteLength(JSON.stringify(rawBody), "utf8") > MAX_SERIALIZED_BODY_BYTES) {
      return res.status(413).json({ error: "Request payload exceeds 16 MB limit" });
    }

    // 4. Validate request contract strictly with Zod
    const parsed = CompassRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid request payload",
        issues: parsed.error.issues.slice(0, 6).map(i => `${i.path.join(".") || "body"}: ${i.message}`),
      });
    }

    // 5. Execute AI inference & verified server-side DB mutations
    const result = await executeCompassAction(parsed.data, user);
    return res.status(result.status).json(result.body);
  } catch (error: any) {
    if (error instanceof AuthError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    if (error instanceof GeminiUpstreamAuthError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("[api/compass] Unhandled error:", error);
    return res.status(500).json({
      error: "Failed to process AI request",
      details: error?.message || String(error),
    });
  }
}
