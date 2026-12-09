import { auth } from "@/lib/firebase/config";
import type { CompassActionName } from "@/shared/schemas";
import { isDemoModeActive, simulateDemoCompassResponse } from "./demoStore";

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  details?: unknown;

  constructor(message: string, status: number, options?: { retryAfterSeconds?: number; details?: unknown }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.details = options?.details;
  }
}

export async function postCompassApi<T = any>(
  action: CompassActionName,
  payload: Record<string, any>
): Promise<T> {
  if (isDemoModeActive()) {
    return simulateDemoCompassResponse(action, payload) as T;
  }

  const user = auth.currentUser;
  if (!user) {
    throw new ApiError("Authentication required. Please sign in to continue.", 401);
  }

  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 50_000);
  let res: Response;
  try {
    res = await fetch("/api/compass", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, payload }),
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new ApiError("Compass AI timed out waiting for a response. Please retry.", 408);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${res.status}`,
      res.status,
      {
        retryAfterSeconds: data?.retryAfterSeconds,
        details: data?.issues || data?.details,
      }
    );
  }

  return data as T;
}
