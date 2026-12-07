import type { MacroTotals } from "./nutrition.ts";

export const FOOD_CATEGORIES = [
  "Protein",
  "Dairy",
  "Produce",
  "Grains",
  "Spreads",
  "Snacks",
  "Supplements",
  "Spices",
  "Oils",
  "Other",
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export type StockStatus = "in_stock" | "low_stock" | "depleted";

export interface PantryItem {
  id: string;
  name: string;
  category: FoodCategory | string;
  quantity: number;
  unit: string;
  lowStockThreshold?: number;
  updatedAt?: string;
}

export interface GroceryItem {
  id: string;
  name: string;
  category: FoodCategory | string;
  purchased: boolean;
}

export interface ClassifiedFood {
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
}

export interface RecipeDeduction {
  ingredientStr: string;
  pantryItemName: string;
  deductQuantity: number;
  unit: string;
}

export interface Recipe {
  id: string;
  title: string;
  tag: string;
  time: string;
  method: string;
  difficulty: string;
  ingredients: string[];
  pantryDeductions?: RecipeDeduction[];
  instructions: string[];
  hostelHack: string;
  macros: MacroTotals;
}
