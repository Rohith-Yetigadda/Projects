import { doc, getDoc, setDoc } from "firebase/firestore";
import { clearCachedMatching, setCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import {
  cleanFoodName,
  cleanLoggedMealTitle,
  getCachedMacroEstimate,
  getCachedPortionProfile,
  inferFoodPortionDefaults,
  sanitizeMacros,
  setCachedMacroEstimate,
  setCachedPortionProfile,
} from "@/lib/portionClassifier";
import type { DayLog, FoodPortionProfile, MacroEntry, MacroTotals, MealType } from "@/types/nutrition";
import { postCompassApi } from "./apiClient";
import { getDemoState, isDemoUserId } from "./demoStore";

export const EMPTY_DAY_LOG: DayLog = {
  breakfast: [],
  lunch: [],
  dinner: [],
  snacks: [],
  totals: { calories: 0, protein: 0, carbs: 0, fats: 0 },
};

export function recalculateDayTotals(log: Partial<DayLog>): MacroTotals {
  const all: MacroEntry[] = [
    ...(log.breakfast || []),
    ...(log.lunch || []),
    ...(log.dinner || []),
    ...(log.snacks || []),
  ];
  return all.reduce(
    (acc, item) => ({
      calories: Math.round(acc.calories + (Number(item?.calories) || 0)),
      protein: Math.round((acc.protein + (Number(item?.protein) || 0)) * 10) / 10,
      carbs: Math.round((acc.carbs + (Number(item?.carbs) || 0)) * 10) / 10,
      fats: Math.round((acc.fats + (Number(item?.fats) || 0)) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );
}

export async function getDailyLog(uid: string, dateStr: string): Promise<DayLog> {
  if (isDemoUserId(uid)) {
    const found = getDemoState().logs[dateStr];
    return found ? structuredClone(found) : { ...EMPTY_DAY_LOG, date: dateStr };
  }

  const snap = await getDoc(doc(db, "users", uid, "logs", dateStr));
  if (snap.exists()) {
    const raw = snap.data() as DayLog;
    const normalized: DayLog = {
      date: dateStr,
      breakfast: raw.breakfast || [],
      lunch: raw.lunch || [],
      dinner: raw.dinner || [],
      snacks: raw.snacks || [],
      totals: raw.totals || recalculateDayTotals(raw),
    };
    setCachedData("daily_log_" + dateStr, normalized);
    return normalized;
  }

  const fresh: DayLog = { ...EMPTY_DAY_LOG, date: dateStr };
  setCachedData("daily_log_" + dateStr, fresh);
  return fresh;
}

export async function saveDailyLog(
  uid: string,
  dateStr: string,
  dayLog: DayLog
): Promise<DayLog> {
  const totals = recalculateDayTotals(dayLog);
  const payload: DayLog = {
    date: dateStr,
    breakfast: (dayLog.breakfast || []).slice(-100),
    lunch: (dayLog.lunch || []).slice(-100),
    dinner: (dayLog.dinner || []).slice(-100),
    snacks: (dayLog.snacks || []).slice(-100),
    totals,
  };

  if (isDemoUserId(uid)) {
    getDemoState().logs[dateStr] = structuredClone(payload);
    return payload;
  }

  setCachedData("daily_log_" + dateStr, payload);
  clearCachedMatching("progress_w_");
  await setDoc(doc(db, "users", uid, "logs", dateStr), payload);
  return payload;
}

export async function getFoodPortionProfileAI(foodName: string): Promise<FoodPortionProfile> {
  const cleaned = cleanFoodName(foodName);
  const cached = getCachedPortionProfile(cleaned);
  if (cached) return cached;

  const defaults = inferFoodPortionDefaults(cleaned);
  const data = await postCompassApi<any>("classify_food_portion", { foodName: cleaned });
  if (!data || data.error) {
    throw new Error(data?.error || "PORTION_PROFILE_FAILED");
  }

  const rawPresets = Array.isArray(data.presets) ? data.presets : [];
  const cleanedPresets = rawPresets
    .filter((p: string) => !/bowl|katori/i.test(p))
    .map((p: string) => p.replace(/\bbowl\b/gi, "serving"));

  const finalPresets = cleanedPresets.length > 0 ? cleanedPresets : defaults.presets;
  const finalCategory = data.category === "bowl" ? defaults.category : data.category || defaults.category;
  const finalDefault =
    !data.defaultQuantity || /bowl/i.test(data.defaultQuantity)
      ? defaults.defaultQuantity
      : data.defaultQuantity;

  const rawMacros = data.estimatedMacros ?? data.estimatedmacros;
  if (!rawMacros) {
    throw new Error("MISSING_ESTIMATED_MACROS");
  }

  const macros = sanitizeMacros(rawMacros);
  const profile: FoodPortionProfile = {
    cleanName: data.cleanName || data.cleanname || cleaned,
    category: finalCategory,
    defaultQuantity: finalDefault,
    presets: finalPresets,
    estimatedMacros: macros,
  };

  setCachedPortionProfile(cleaned, profile);
  return profile;
}

export async function estimateFoodMacrosAI(
  foodName: string,
  quantity: string,
  isCustom = false
): Promise<{ name: string; calories: number; protein: number; carbs: number; fats: number }> {
  const cleanedName = cleanFoodName(foodName);
  const queryStr = (quantity ? `${quantity} ${cleanedName}` : cleanedName).trim();
  const hasSeparateQty = Boolean(quantity.trim());

  if (isCustom && cleanedName.length > 0 && !/[\p{L}]{2,}/u.test(cleanedName)) {
    throw new Error("INVALID_FOOD");
  }

  const resolveDisplayTitle = (candidateName: unknown) => {
    const cleanedCandidate = cleanLoggedMealTitle(String(candidateName || ""), hasSeparateQty);
    const cleanedInput = cleanLoggedMealTitle(cleanedName || foodName, hasSeparateQty);
    const isCompoundInput = /\b(?:and|with|plus|from)\b|[&+,]/i.test(cleanedName);
    if (hasSeparateQty && !isCompoundInput && cleanedInput) {
      return cleanedInput.toUpperCase();
    }
    return (cleanedCandidate || cleanedInput || "MEAL").toUpperCase();
  };

  const memHit = getCachedMacroEstimate(queryStr);
  if (memHit) {
    return {
      name: resolveDisplayTitle(memHit.name || cleanedName),
      calories: memHit.calories,
      protein: memHit.protein,
      carbs: memHit.carbs,
      fats: memHit.fats,
    };
  }

  const data = await postCompassApi<any>("estimate_macros", { foodName: queryStr });
  if (data?.error === "INVALID_FOOD") {
    throw new Error("INVALID_FOOD");
  }

  if (
    data &&
    !data.error &&
    (data.calories !== undefined ||
      data.kcal !== undefined ||
      data.macronutrients ||
      data.energy_kcal !== undefined)
  ) {
    const rawCals = Number(data.calories ?? data.kcal ?? data.energy_kcal ?? data.macronutrients?.calories ?? 0);
    const rawProt = Number(data.protein ?? data.protein_g ?? data.macronutrients?.protein_g ?? data.macronutrients?.protein ?? 0);
    const rawCarb = Number(data.carbs ?? data.carbohydrates ?? data.carbohydrates_g ?? data.carbs_g ?? data.macronutrients?.carbohydrates_g ?? 0);
    const rawFat = Number(data.fats ?? data.fat ?? data.total_fat_g ?? data.fat_g ?? data.macronutrients?.total_fat_g ?? 0);

    const sanitized = sanitizeMacros({
      calories: rawCals,
      protein: rawProt,
      carbs: rawCarb,
      fats: rawFat,
    });

    const result = {
      ...sanitized,
      name: resolveDisplayTitle(data.name),
    };
    setCachedMacroEstimate(queryStr, result);
    return result;
  }

  throw new Error("AI_ESTIMATION_FAILED");
}

export async function analyzePlatePhotoAI(
  base64: string,
  mimeType: string,
  context?: { mealType: MealType; dayName: string; menuItems: string[] }
): Promise<{ items: any[]; error?: string }> {
  try {
    const data = await postCompassApi<any>("analyze_plate", {
      image: base64,
      mimeType,
      mealType: context?.mealType,
      dayName: context?.dayName,
      menuItems: context?.menuItems || [],
    });
    if (data?.error === "NO_FOOD_DETECTED") {
      return { items: [], error: "NO_FOOD_DETECTED" };
    }
    if (Array.isArray(data)) return { items: data };
    if (Array.isArray(data?.items)) return { items: data.items };
    return { items: [] };
  } catch (err) {
    console.error("[analyzePlatePhotoAI] Error:", err);
    return { items: [], error: "NETWORK_ERROR" };
  }
}

export async function getDailyGuidanceAI(payload: {
  currentMeal: MealType;
  menuItems: string[];
  remaining: MacroTotals;
  goal: string;
  diet: string;
  pantryItems: string[];
}) {
  return postCompassApi<{ headline: string; advice: string; suggestedCombo?: any[] }>(
    "get_daily_guidance",
    payload
  );
}
