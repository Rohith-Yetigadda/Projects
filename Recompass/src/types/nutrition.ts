export type MealType = "breakfast" | "lunch" | "dinner" | "snacks";

export interface MacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface MacroEntry extends MacroTotals {
  id: string;
  name: string;
  quantity: string;
  loggedAt: string;
  updatedAt?: string;
}

export interface DayLog {
  date?: string;
  breakfast: MacroEntry[];
  lunch: MacroEntry[];
  dinner: MacroEntry[];
  snacks: MacroEntry[];
  totals?: MacroTotals;
}

export interface StapleMeal extends MacroTotals {
  id: string;
  name: string;
  recipe: string;
  portionSize?: string;
  mealType: MealType | "any";
  createdAt: string;
}

export interface FoodPortionProfile {
  cleanName: string;
  category: string;
  defaultQuantity: string;
  presets: string[];
  estimatedMacros?: MacroTotals;
}

export interface WeightEntry {
  date: string;
  label?: string;
  weight: number;
}

export interface TargetOverrides {
  enabled?: boolean | string;
  calories?: number | string;
  protein?: number | string;
  carbs?: number | string;
  fats?: number | string;
}

export interface UserProfile {
  name?: string;
  email?: string;
  onboardingComplete?: boolean;
  goal?: string;
  age?: number | string;
  weight?: number | string;
  height?: number | string;
  bodyFat?: number | string | null;
  gender?: string;
  activity?: string;
  diet?: string;
  cookingSkill?: string;
  budget?: string;
  targetOverrides?: TargetOverrides;
  createdAt?: string;
  updatedAt?: string;
}
