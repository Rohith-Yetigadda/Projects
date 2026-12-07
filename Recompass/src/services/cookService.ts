import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import type { Recipe } from "@/types/pantry";
import { postCompassApi } from "./apiClient";
import { getDemoState, isDemoUserId } from "./demoStore";

export interface CookPreferencesState {
  savedRecipes: Recipe[];
  customGear: string[];
}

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
    if (rawSaved) localSaved = JSON.parse(rawSaved);
    const rawGear =
      localStorage.getItem(`recompass_custom_gear_${uid}`) ||
      localStorage.getItem("recompass_custom_gear");
    if (rawGear) localGear = JSON.parse(rawGear);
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
      const cloudSaved = Array.isArray(d.savedRecipes) ? (d.savedRecipes as Recipe[]) : localSaved;
      const cloudGear = Array.isArray(d.customGear)
        ? Array.from(new Set([...localGear, ...(d.customGear as string[])]))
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
  if (isDemoUserId(uid)) {
    if (updates.savedRecipes !== undefined) {
      getDemoState().savedRecipes = structuredClone(updates.savedRecipes);
    }
    if (updates.customGear !== undefined) {
      getDemoState().customGear = [...updates.customGear];
    }
    return;
  }

  if (updates.savedRecipes !== undefined) {
    try {
      localStorage.setItem(`recompass_saved_recipes_${uid}`, JSON.stringify(updates.savedRecipes));
    } catch {
      // Ignore quota errors
    }
  }
  if (updates.customGear !== undefined) {
    try {
      localStorage.setItem(`recompass_custom_gear_${uid}`, JSON.stringify(updates.customGear));
    } catch {
      // Ignore quota errors
    }
  }

  await setDoc(
    doc(db, "users", uid, "cook", "preferences"),
    {
      ...updates,
      lastUpdated: new Date().toISOString(),
    },
    { merge: true }
  );
}

export function readCachedGeneratedRecipes(uid: string): Recipe[] {
  if (isDemoUserId(uid)) return [];
  try {
    const raw = localStorage.getItem(`recompass_generated_recipes_${uid}`);
    return raw ? (JSON.parse(raw) as Recipe[]) : [];
  } catch {
    return [];
  }
}

export function writeCachedGeneratedRecipes(uid: string, recipes: Recipe[]): void {
  if (isDemoUserId(uid)) return;
  try {
    localStorage.setItem(`recompass_generated_recipes_${uid}`, JSON.stringify(recipes));
  } catch {
    // Ignore quota errors
  }
}

export function clearCachedGeneratedRecipes(uid: string): void {
  if (isDemoUserId(uid)) return;
  try {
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
