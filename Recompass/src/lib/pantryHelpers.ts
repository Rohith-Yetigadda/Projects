import type { PantryItem, StockStatus } from "../types/pantry.js";

/**
 * Pure, unit-aware stock status evaluator shared across UI, deduction engine, and API handlers.
 */
export function getStockStatus(item: PantryItem): StockStatus {
  const rawQty = Number(item.quantity);
  const qty = Number.isFinite(rawQty) ? rawQty : 0;
  if (qty <= 0) return "depleted";

  const unit = (item.unit || "").toLowerCase().trim();
  const category = (item.category || "").toLowerCase().trim();

  const hasExplicitThreshold =
    item.lowStockThreshold !== undefined &&
    item.lowStockThreshold !== null &&
    Number.isFinite(Number(item.lowStockThreshold));

  if (hasExplicitThreshold) {
    const threshold = Number(item.lowStockThreshold);
    return threshold > 0 && qty <= threshold ? "low_stock" : "in_stock";
  }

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
    return Math.round(qty * 1000) / 1000 <= 0.2 ? "low_stock" : "in_stock";
  }

  if (category === "spreads") {
    if (unit === "kg") return Math.round(qty * 1000) / 1000 <= 0.05 ? "low_stock" : "in_stock";
    if (unit === "g") return qty <= 50 ? "low_stock" : "in_stock";
    if (unit === "tbsp") return qty <= 2 ? "low_stock" : "in_stock";
    return qty <= 1 ? "low_stock" : "in_stock";
  }

  if (category === "spices") {
    if (unit === "g") return qty <= 15 ? "low_stock" : "in_stock";
    if (unit === "kg") return Math.round(qty * 1000) / 1000 <= 0.015 ? "low_stock" : "in_stock";
    return qty <= 1 ? "low_stock" : "in_stock";
  }

  if (unit === "g") return qty <= 50 ? "low_stock" : "in_stock";
  if (unit === "kg" || unit === "l") return Math.round(qty * 1000) / 1000 < 0.2 ? "low_stock" : "in_stock";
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
