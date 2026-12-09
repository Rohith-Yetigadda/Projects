/**
 * Centralized Nutrition & Macro Calculator for Recompass
 * Single source of truth across Profile, Home, DailyLog, and Progress.
 */

export type FitnessGoal = "fat_loss" | "muscle_gain" | "recomp" | "maintain";

export interface UserVitals {
  weight?: number | string;
  height?: number | string;
  age?: number | string;
  bodyFat?: number | string | null;
  gender?: "male" | "female" | string;
  activity?: "sedentary" | "light" | "moderate" | "very_active" | string;
  goal?: FitnessGoal | string;
  targetOverrides?: {
    enabled?: boolean | string;
    calories?: number | string;
    protein?: number | string;
    carbs?: number | string;
    fats?: number | string;
  };
}

export interface CalculatedTargets {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  bmr: number;
  tdee: number;
  isCustom: boolean;
  formula: "katch_mcardle" | "mifflin_st_jeor";
}

function parseFiniteNum(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function calculateMacroTargets(profile: UserVitals | null | undefined): CalculatedTargets {
  // 1. If manual override is explicitly enabled
  const isCustomEnabled =
    profile?.targetOverrides?.enabled === true ||
    String(profile?.targetOverrides?.enabled).toLowerCase().trim() === "true";
  if (isCustomEnabled) {
    const calories = parseFiniteNum(profile?.targetOverrides?.calories, 2000);
    const protein = parseFiniteNum(profile?.targetOverrides?.protein, 120);
    const carbs = parseFiniteNum(profile?.targetOverrides?.carbs, 200);
    const fats = parseFiniteNum(profile?.targetOverrides?.fats, 60);

    return {
      calories: Math.max(800, Math.round(calories)),
      protein: Math.max(30, Math.round(protein)),
      carbs: Math.max(20, Math.round(carbs)),
      fats: Math.max(15, Math.round(fats)),
      bmr: 1600,
      tdee: Math.max(800, Math.round(calories)),
      isCustom: true,
      formula: "mifflin_st_jeor",
    };
  }

  // 2. Parse biometric parameters with safe fallbacks
  const weight = Math.min(300, Math.max(35, parseFiniteNum(profile?.weight, 70)));
  const height = Math.min(250, Math.max(120, parseFiniteNum(profile?.height, 170)));
  const age = Math.min(120, Math.max(14, parseFiniteNum(profile?.age, 21)));
  const isFemale = String(profile?.gender || "").toLowerCase().trim() === "female";

  // Body Fat is OPTIONAL:
  // Check if valid body fat percentage is supplied (between 5% and 55%)
  const rawBf = profile?.bodyFat;
  const parsedBfNum =
    rawBf !== undefined && rawBf !== null && String(rawBf).trim() !== ""
      ? parseFloat(String(rawBf))
      : NaN;
  const parsedBf = Number.isFinite(parsedBfNum) ? parsedBfNum : null;

  let bmr: number;
  let formula: "katch_mcardle" | "mifflin_st_jeor";

  if (parsedBf !== null && parsedBf >= 5 && parsedBf <= 55) {
    // Katch-McArdle Formula (Lean Body Mass based)
    const lbm = weight * (1 - parsedBf / 100);
    bmr = 370 + 21.6 * lbm;
    formula = "katch_mcardle";
  } else {
    // Mifflin-St Jeor Equation (Standard when body fat % is unknown/omitted)
    bmr = isFemale
      ? 10 * weight + 6.25 * height - 5 * age - 161
      : 10 * weight + 6.25 * height - 5 * age + 5;
    formula = "mifflin_st_jeor";
  }

  // Activity Multiplier (case-insensitive)
  const act = String(profile?.activity || "").toLowerCase().trim();
  let activityMultiplier = 1.45; // Default active student (walking campus, hostel life)
  if (act === "sedentary") activityMultiplier = 1.2;
  else if (act === "light") activityMultiplier = 1.375;
  else if (act === "moderate") activityMultiplier = 1.55;
  else if (act === "very_active") activityMultiplier = 1.725;

  const tdee = bmr * activityMultiplier;
  const rawGoal = String(profile?.goal || "maintain").toLowerCase().trim();

  let targetCals = tdee;
  let targetProtein = weight * 1.6;

  if (rawGoal.includes("muscle")) {
    // Hypertrophy surplus: +300 kcal, 2.2g/kg protein
    targetCals = Math.max(800, tdee + 300);
    targetProtein = weight * 2.2;
  } else if (rawGoal.includes("recomp")) {
    // Body Recomposition: -175 kcal deficit, 2.0g/kg protein for simultaneous fat loss & muscle synthesis
    targetCals = Math.max(1200, tdee - 175);
    targetProtein = weight * 2.0;
  } else if (rawGoal.includes("fat") || rawGoal.includes("lose")) {
    // Fat Loss deficit: -350 kcal deficit, 2.0g/kg protein (prevent muscle loss during deficit)
    targetCals = Math.max(1200, tdee - 350);
    targetProtein = weight * 2.0;
  } else {
    // Maintenance: 100% TDEE, 1.6g/kg protein
    targetCals = Math.max(800, tdee);
    targetProtein = weight * 1.6;
  }

  const finalCalories = Math.round(targetCals);
  const finalProtein = Math.round(targetProtein);
  const finalFats = Math.max(25, Math.round((finalCalories * 0.25) / 9));
  const remainingMacroCalories = Math.max(0, finalCalories - (finalProtein * 4) - (finalFats * 9));
  const finalCarbs = Math.max(30, Math.round(remainingMacroCalories / 4));

  return {
    calories: finalCalories,
    protein: finalProtein,
    carbs: finalCarbs,
    fats: finalFats,
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    isCustom: false,
    formula,
  };
}
