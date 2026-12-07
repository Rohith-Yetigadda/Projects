import { postCompassApi } from "@/services/apiClient";
import { FOOD_CATEGORIES, type ClassifiedFood } from "@/types/pantry";
import { cacheFoodClassification, fastClassifyFood, migrateFoodCategory } from "./foodClassifier";

export { FOOD_CATEGORIES, fastClassifyFood, migrateFoodCategory };
export type { ClassifiedFood, FoodCategory } from "@/types/pantry";

/**
 * Classifies food inputs dynamically via authenticated /api/compass with instant local fast-path fallback.
 */
export async function classifyFoodWithAI(
  input: string,
  fallbackQty = 1,
  defaultUnit = "pcs",
  options?: { inferRealisticStock?: boolean }
): Promise<ClassifiedFood> {
  const trimmed = input.trim();
  if (!trimmed) {
    return { name: "", category: "Other", quantity: fallbackQty, unit: defaultUnit };
  }

  const inferRealisticStock = Boolean(options?.inferRealisticStock);
  const hasExplicitLeadingQty = /^\d+(?:\.\d+)?\s*[a-zA-Z]+/.test(trimmed);

  const instant = fastClassifyFood(trimmed, fallbackQty, defaultUnit);
  const hasCompoundWords = /\b(and|with|&|\+|masala|curry|bowl|sandwich|wrap)\b/i.test(trimmed);
  if (
    instant.category !== "Other" &&
    !hasCompoundWords &&
    (!inferRealisticStock || hasExplicitLeadingQty)
  ) {
    return instant;
  }

  try {
    const data = await postCompassApi<any>("parse_and_classify_food", {
      input: trimmed,
      fallbackQty,
      defaultUnit,
      inferRealisticStock,
    });

    if (data && data.name) {
      const catStr = String(data.category || "").trim();
      const matchedCat =
        FOOD_CATEGORIES.find(c => c.toLowerCase() === catStr.toLowerCase()) || "Other";

      const parsedQty =
        typeof data.quantity === "number" ? data.quantity : parseFloat(data.quantity) || fallbackQty;
      const unitNorm =
        String(data.unit || defaultUnit).trim() === "L"
          ? "l"
          : String(data.unit || defaultUnit).trim();

      const result: ClassifiedFood = {
        name: data.name,
        category: matchedCat,
        quantity: Math.max(0, parsedQty),
        unit: unitNorm || defaultUnit,
      };

      if (!inferRealisticStock) {
        cacheFoodClassification(trimmed, result);
      }
      return result;
    }
  } catch (err) {
    console.warn("API /api/compass unavailable:", err);
  }

  return instant;
}

/**
 * Batch-classifies grocery item names into pantry stock entries via authenticated /api/compass.
 */
export async function batchClassifyForPantryWithAI(
  rawNames: string[]
): Promise<Record<string, ClassifiedFood>> {
  const unique = Array.from(new Set(rawNames.map(n => n.trim()).filter(Boolean)));
  const fallbackMap: Record<string, ClassifiedFood> = {};
  for (const name of unique) {
    fallbackMap[name] = fastClassifyFood(name, 1, "pcs");
  }
  if (unique.length === 0) return fallbackMap;

  try {
    const data = await postCompassApi<Record<string, any>>("batch_classify_grocery_pantry", {
      items: unique,
    });
    if (data && typeof data === "object" && !("error" in data)) {
      const result: Record<string, ClassifiedFood> = { ...fallbackMap };
      for (const origName of unique) {
        const entry = data[origName] || data[origName.toLowerCase()];
        if (entry && entry.name) {
          const catStr = String(entry.category || "").trim();
          const matchedCat =
            FOOD_CATEGORIES.find(c => c.toLowerCase() === catStr.toLowerCase()) ||
            fallbackMap[origName].category;
          const qty = Number(entry.quantity) > 0 ? Number(entry.quantity) : fallbackMap[origName].quantity;
          const rawUnit = String(entry.unit || fallbackMap[origName].unit).trim();
          result[origName] = {
            name: String(entry.name),
            category: matchedCat,
            quantity: qty,
            unit: rawUnit === "L" ? "l" : rawUnit,
          };
        }
      }
      return result;
    }
  } catch (err) {
    console.warn("batchClassifyForPantryWithAI fallback:", err);
  }
  return fallbackMap;
}
