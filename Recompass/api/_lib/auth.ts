import { createRemoteJWKSet, jwtVerify } from "jose";
import fsSync from "fs";
import path from "path";

export interface VerifiedUser {
  uid: string;
  email?: string;
  idToken: string;
  projectId: string;
}

const FIREBASE_JWKS_URL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
);

const remoteJWKS = createRemoteJWKSet(FIREBASE_JWKS_URL);

function readEnvFallback(key: string): string {
  const val = process.env[key];
  if (val) return val.trim().replace(/^["']|["']$/g, "");
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fsSync.existsSync(envPath)) {
      const raw = fsSync.readFileSync(envPath, "utf8");
      const m = raw.match(new RegExp(`^${key}=(.+)$`, "m"));
      if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    // Ignore .env fallback errors in serverless runtimes
  }
  return "";
}

export function resolveFirebaseProjectId(): string {
  return (
    readEnvFallback("FIREBASE_PROJECT_ID") ||
    readEnvFallback("VITE_FIREBASE_PROJECT_ID") ||
    ""
  );
}

export type TokenVerifierFn = (idToken: string) => Promise<VerifiedUser>;

let customVerifierForTests: TokenVerifierFn | null = null;

export function __setTokenVerifierForTests(fn: TokenVerifierFn | null) {
  customVerifierForTests = fn;
}

export async function verifyFirebaseBearerToken(req: any): Promise<VerifiedUser> {
  const authHeader = String(
    req?.headers?.authorization || req?.headers?.Authorization || ""
  ).trim();

  if (!/^Bearer\s+/i.test(authHeader)) {
    throw new AuthError("Missing Authorization Bearer token", 401);
  }

  const idToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!idToken || idToken.length > 8192) {
    throw new AuthError("Malformed Bearer token", 401);
  }

  if (customVerifierForTests) {
    return customVerifierForTests(idToken);
  }

  const configuredProjectId = resolveFirebaseProjectId();
  if (!configuredProjectId) {
    throw new AuthError("Server Firebase Project ID not configured", 500);
  }

  try {
    const { payload } = await jwtVerify(idToken, remoteJWKS, {
      issuer: `https://securetoken.google.com/${configuredProjectId}`,
      audience: configuredProjectId,
      algorithms: ["RS256"],
      clockTolerance: 15,
      requiredClaims: ["sub", "exp", "iat"],
    });

    const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
    if (!uid || uid.length > 128) {
      throw new AuthError("Invalid token subject claim", 401);
    }

    return {
      uid,
      email: typeof payload.email === "string" ? payload.email : undefined,
      idToken,
      projectId: configuredProjectId,
    };
  } catch (err: any) {
    if (err instanceof AuthError) throw err;
    const code = String(err?.code || "");
    if (code === "ERR_JOSE_GENERIC" || /timeout|network|fetch/i.test(String(err?.message || ""))) {
      throw new AuthError("Authentication service temporarily unavailable", 503);
    }
    throw new AuthError("Invalid or expired Firebase ID token", 401);
  }
}

export function getClientIp(req: any): string {
  const realIp = req?.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  const fwd = req?.headers?.["x-forwarded-for"];
  if (Array.isArray(fwd) && fwd.length > 0) {
    return String(fwd[0]).split(",")[0].trim() || "unknown";
  }
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return String(req?.socket?.remoteAddress || "unknown");
}

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}
