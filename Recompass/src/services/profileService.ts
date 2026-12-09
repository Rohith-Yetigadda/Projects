import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import type { UserProfile } from "@/types/nutrition";
import { getDemoState, isDemoUserId } from "./demoStore";

const ALLOWED_PROFILE_KEYS = new Set([
  "name",
  "email",
  "onboardingComplete",
  "createdAt",
  "updatedAt",
  "goal",
  "age",
  "weight",
  "height",
  "bodyFat",
  "gender",
  "activity",
  "diet",
  "cookingSkill",
  "budget",
  "targetOverrides",
]);

function clampNum(val: any, min: number, max: number): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function sanitizeProfilePayload(raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!ALLOWED_PROFILE_KEYS.has(key) || val === undefined || key === "createdAt") continue;
    if (key === "name") {
      out.name = String(val || "Student").trim().slice(0, 120) || "Student";
    } else if (key === "email") {
      const trimmed = String(val || "").trim().slice(0, 320);
      out.email = trimmed;
    } else if (key === "age") {
      const clamped = clampNum(val, 0, 150);
      if (clamped !== null) out.age = Math.round(clamped);
    } else if (key === "weight") {
      const clamped = clampNum(val, 0, 500);
      if (clamped !== null) out.weight = Math.round(clamped * 10) / 10;
    } else if (key === "height") {
      const clamped = clampNum(val, 0, 300);
      if (clamped !== null) out.height = Math.round(clamped * 10) / 10;
    } else if (key === "bodyFat") {
      if (val === null || String(val).trim() === "") {
        out.bodyFat = null;
      } else {
        const clamped = clampNum(val, 0, 100);
        if (clamped !== null) out.bodyFat = Math.round(clamped * 10) / 10;
      }
    } else if (key === "goal") {
      const g = String(val || "").trim().slice(0, 40);
      if (g) out.goal = g;
    } else if (key === "gender" || key === "activity" || key === "diet" || key === "cookingSkill" || key === "budget") {
      const s = String(val || "").trim().slice(0, 32);
      if (s) out[key] = s;
    } else if (key === "targetOverrides" && val && typeof val === "object" && !Array.isArray(val)) {
      const cleanOverrides: Record<string, any> = {
        enabled: Boolean(val.enabled),
      };
      if (cleanOverrides.enabled) {
        if (val.calories !== undefined) {
          cleanOverrides.calories = clampNum(val.calories, 0, 20_000) ?? 0;
        }
        if (val.protein !== undefined) {
          cleanOverrides.protein = clampNum(val.protein, 0, 2_000) ?? 0;
        }
        if (val.carbs !== undefined) {
          cleanOverrides.carbs = clampNum(val.carbs, 0, 3_000) ?? 0;
        }
        if (val.fats !== undefined) {
          cleanOverrides.fats = clampNum(val.fats, 0, 1_000) ?? 0;
        }
      }
      out.targetOverrides = cleanOverrides;
    } else {
      out[key] = val;
    }
  }
  return out;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().profile);
  }
  const snap = await getDoc(doc(db, "users", uid, "profile", "main"));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<UserProfile> & Record<string, any>
): Promise<void> {
  const sanitized = sanitizeProfilePayload(updates);
  if (Object.keys(sanitized).length === 0) return;
  if (isDemoUserId(uid)) {
    getDemoState().profile = { ...getDemoState().profile, ...sanitized };
    return;
  }
  await setDoc(doc(db, "users", uid, "profile", "main"), sanitized, { merge: true });
}

export async function ensureUserProfile(
  uid: string,
  defaults: { name: string; email: string }
): Promise<{ profile: UserProfile | null; onboardingComplete: boolean }> {
  const existing = await getUserProfile(uid);
  if (existing) {
    return {
      profile: existing,
      onboardingComplete: Boolean(existing.onboardingComplete),
    };
  }
  const safeName = String(defaults.name || "Student").trim().slice(0, 120) || "Student";
  const safeEmail = String(defaults.email || "").trim().slice(0, 320);
  const initial: UserProfile = {
    name: safeName,
    email: safeEmail,
    onboardingComplete: false,
    createdAt: new Date().toISOString(),
  };
  if (!isDemoUserId(uid)) {
    await setDoc(doc(db, "users", uid, "profile", "main"), initial);
  }
  return { profile: initial, onboardingComplete: false };
}
