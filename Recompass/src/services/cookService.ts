import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import type { Recipe } from "@/types/pantry";
import { postCompassApi } from "./apiClient";
import { getDemoState, isDemoUserId } from "./demoStore";

export interface CookPreferencesState {
  savedRecipes: Recipe[];
  customGear: string[];
}

const DEMO_RECIPES_SESSION_KEY = "recompass_demo_generated_recipes";

export function readLocalCookPreferences(uid: string): CookPreferencesState {
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    return {
      savedRecipes: structuredClone(state.savedRecipes),
      customGear: [...state.customGear],
    };
  }
  let localSaved: Recipe[] = [];
  let localGear: string[] = [];
  try {
    const rawSaved = localStorage.getItem(`recompass_saved_recipes_${uid}`);
    if (rawSaved) {
      const parsed = JSON.parse(rawSaved);
      if (Array.isArray(parsed)) {
        localSaved = parsed.filter(r => r && typeof r === "object" && typeof r.id === "string").slice(0, 100);
      }
    }
    const rawGear =
      localStorage.getItem(`recompass_custom_gear_${uid}`) ||
      localStorage.getItem("recompass_custom_gear");
    if (rawGear) {
      const parsedGear = JSON.parse(rawGear);
      if (Array.isArray(parsedGear)) {
        localGear = parsedGear.map(x => String(x || "").trim()).filter(Boolean).slice(0, 50);
      }
    }
  } catch {
    // Ignore local storage errors
  }
  return { savedRecipes: localSaved, customGear: localGear };
}

export async function getCookPreferences(uid: string): Promise<CookPreferencesState> {
  if (isDemoUserId(uid)) {
    return readLocalCookPreferences(uid);
  }

  const { savedRecipes: localSaved0, customGear: localGear0 } = readLocalCookPreferences(uid);
  let localSaved = localSaved0;
  let localGear = localGear0;

  try {
    const snap = await getDoc(doc(db, "users", uid, "cook", "preferences"));
    if (snap.exists()) {
      const d = snap.data();
      const cloudSaved = Array.isArray(d.savedRecipes)
        ? (d.savedRecipes as Recipe[]).filter(r => r && typeof r === "object").slice(0, 100)
        : localSaved;
      const cloudGear = Array.isArray(d.customGear)
        ? Array.from(
            new Set([...localGear, ...(d.customGear as string[]).map(x => String(x || "").trim()).filter(Boolean)])
          ).slice(0, 50)
        : localGear;

      if (!(cloudSaved.length === 0 && localSaved.length > 0)) {
        try {
          localStorage.setItem(`recompass_saved_recipes_${uid}`, JSON.stringify(cloudSaved));
        } catch {
          // Ignore quota errors
        }
        localSaved = cloudSaved;
      }
      try {
        localStorage.setItem(`recompass_custom_gear_${uid}`, JSON.stringify(cloudGear));
      } catch {
        // Ignore quota errors
      }
      localGear = cloudGear;
    }
  } catch {
    // Fall back gracefully to local values if offline
  }

  return { savedRecipes: localSaved, customGear: localGear };
}

export async function saveCookPreferences(
  uid: string,
  updates: Partial<CookPreferencesState>
): Promise<void> {
  const sanitizedUpdates: Partial<CookPreferencesState> = {};
  if (updates.savedRecipes !== undefined) {
    sanitizedUpdates.savedRecipes = updates.savedRecipes.slice(0, 100);
  }
  if (updates.customGear !== undefined) {
    sanitizedUpdates.customGear = updates.customGear.map(x => String(x || "").trim()).filter(Boolean).slice(0, 50);
  }

  if (isDemoUserId(uid)) {
    if (sanitizedUpdates.savedRecipes !== undefined) {
      getDemoState().savedRecipes = structuredClone(sanitizedUpdates.savedRecipes);
    }
    if (sanitizedUpdates.customGear !== undefined) {
      getDemoState().customGear = [...sanitizedUpdates.customGear];
    }
    return;
  }

  if (sanitizedUpdates.savedRecipes !== undefined) {
    try {
      localStorage.setItem(`recompass_saved_recipes_${uid}`, JSON.stringify(sanitizedUpdates.savedRecipes));
    } catch {
      // Ignore quota errors
    }
  }
  if (sanitizedUpdates.customGear !== undefined) {
    try {
      localStorage.setItem(`recompass_custom_gear_${uid}`, JSON.stringify(sanitizedUpdates.customGear));
    } catch {
      // Ignore quota errors
    }
  }

  await setDoc(
    doc(db, "users", uid, "cook", "preferences"),
    {
      ...sanitizedUpdates,
      lastUpdated: new Date().toISOString(),
    },
    { merge: true }
  );
}

export function readCachedGeneratedRecipes(uid: string): Recipe[] {
  try {
    if (isDemoUserId(uid)) {
      const raw = sessionStorage.getItem(DEMO_RECIPES_SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed.slice(0, 20) as Recipe[]) : [];
    }
    const raw = localStorage.getItem(`recompass_generated_recipes_${uid}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed.slice(0, 20) as Recipe[]) : [];
  } catch {
    return [];
  }
}

export function writeCachedGeneratedRecipes(uid: string, recipes: Recipe[]): void {
  const capped = Array.isArray(recipes) ? recipes.slice(0, 20) : [];
  try {
    if (isDemoUserId(uid)) {
      sessionStorage.setItem(DEMO_RECIPES_SESSION_KEY, JSON.stringify(capped));
      return;
    }
    localStorage.setItem(`recompass_generated_recipes_${uid}`, JSON.stringify(capped));
  } catch {
    // Ignore quota errors
  }
}

export function clearCachedGeneratedRecipes(uid: string): void {
  try {
    if (isDemoUserId(uid)) {
      sessionStorage.removeItem(DEMO_RECIPES_SESSION_KEY);
      return;
    }
    localStorage.removeItem(`recompass_generated_recipes_${uid}`);
    localStorage.removeItem("recompass_generated_recipes");
  } catch {
    // Ignore errors
  }
}

export async function generateCookRecipesAI(payload: {
  pantryItems: Array<{ id?: string; name: string; quantity: number; unit: string; category?: string }>;
  diet: string;
  goal: string;
  methods: string[];
  skillLevel: string;
}): Promise<Recipe[]> {
  const data = await postCompassApi<Recipe[]>("generate_recipes", payload);
  if (!Array.isArray(data)) {
    throw new Error("Could not generate structured recipes. Please retry.");
  }
  return data;
}
