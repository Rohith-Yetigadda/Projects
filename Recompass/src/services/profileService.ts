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

function sanitizeProfilePayload(raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!ALLOWED_PROFILE_KEYS.has(key) || val === undefined) continue;
    if (key === "age" || key === "weight" || key === "height") {
      const n = Number(val);
      if (Number.isFinite(n)) out[key] = n;
    } else if (key === "bodyFat") {
      if (val === null || String(val).trim() === "") {
        out.bodyFat = null;
      } else {
        const n = Number(val);
        if (Number.isFinite(n)) out.bodyFat = n;
      }
    } else if (key === "targetOverrides" && val && typeof val === "object") {
      const cleanOverrides: Record<string, any> = {
        enabled: Boolean(val.enabled),
      };
      if (val.calories !== undefined) cleanOverrides.calories = Math.max(0, Number(val.calories) || 0);
      if (val.protein !== undefined) cleanOverrides.protein = Math.max(0, Number(val.protein) || 0);
      if (val.carbs !== undefined) cleanOverrides.carbs = Math.max(0, Number(val.carbs) || 0);
      if (val.fats !== undefined) cleanOverrides.fats = Math.max(0, Number(val.fats) || 0);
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
  const initial: UserProfile = {
    name: defaults.name || "Student",
    email: defaults.email || "",
    onboardingComplete: false,
    createdAt: new Date().toISOString(),
  };
  if (!isDemoUserId(uid)) {
    await setDoc(doc(db, "users", uid, "profile", "main"), initial);
  }
  return { profile: initial, onboardingComplete: false };
}
