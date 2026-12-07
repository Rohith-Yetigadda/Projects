import type { PantryItem, StockStatus } from "../types/pantry.js";

/**
 * Pure, unit-aware stock status evaluator shared across UI, deduction engine, and API handlers.
 */
export function getStockStatus(item: PantryItem): StockStatus {
  const qty = Number(item.quantity) || 0;
  if (qty <= 0) return "depleted";

  const unit = (item.unit || "").toLowerCase().trim();
  const category = (item.category || "").toLowerCase().trim();

  const isContainer = [
    "jar",
    "jars",
    "bottle",
    "bottles",
    "pack",
    "packs",
    "box",
    "boxes",
    "tub",
    "tubs",
    "can",
    "cans",
    "carton",
    "cartons",
  ].includes(unit);

  if (isContainer) {
    if (item.lowStockThreshold !== undefined && item.lowStockThreshold < 1) {
      return qty <= item.lowStockThreshold ? "low_stock" : "in_stock";
    }
    return qty <= 0.2 ? "low_stock" : "in_stock";
  }

  if (item.lowStockThreshold && item.lowStockThreshold > 0) {
    return qty <= item.lowStockThreshold ? "low_stock" : "in_stock";
  }

  if (category === "spreads") {
    if (unit === "g") return qty <= 50 ? "low_stock" : "in_stock";
    if (unit === "tbsp") return qty <= 2 ? "low_stock" : "in_stock";
    return qty <= 1 ? "low_stock" : "in_stock";
  }

  if (category === "spices") {
    if (unit === "g") return qty <= 15 ? "low_stock" : "in_stock";
    if (unit === "kg") return qty <= 0.015 ? "low_stock" : "in_stock";
    return qty <= 1 ? "low_stock" : "in_stock";
  }

  if (unit === "g") return qty <= 50 ? "low_stock" : "in_stock";
  if (unit === "kg" || unit === "l") return qty < 0.2 ? "low_stock" : "in_stock";
  if (unit === "ml") return qty <= 100 ? "low_stock" : "in_stock";

  if (["scoop", "scoops", "serving", "servings", "slice", "slices"].includes(unit)) {
    return qty <= 2 ? "low_stock" : "in_stock";
  }

  return qty <= 1 ? "low_stock" : "in_stock";
}

/**
 * Smart, unit-aware stepper increment for pantry +/- adjustments.
 */
export function getSmartStep(unit: string, category?: string): number {
  const u = (unit || "").toLowerCase().trim();
  const c = (category || "").toLowerCase().trim();
  if (c === "spices" && u === "g") return 10;
  if (c === "spreads" && u === "g") return 25;
  if (u === "g") return 50;
  if (u === "ml") return 100;
  if (u === "kg" || u === "l") return 0.25;
  return 1;
}
