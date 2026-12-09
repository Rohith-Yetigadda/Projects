import { doc, getDoc, setDoc } from "firebase/firestore";
import { setCachedData } from "@/lib/dataCache";
import { fastClassifyFood, migrateFoodCategory } from "@/lib/foodClassifier";
import { batchClassifyForPantryWithAI } from "@/lib/geminiClassifier";
import { db } from "@/lib/firebase/config";
import type { GroceryItem, PantryItem } from "@/types/pantry";
import { getDemoState, isDemoUserId } from "./demoStore";
import { getPantryItems, savePantryItems } from "./pantryService";

function normalizeGroceries(raw: any[]): GroceryItem[] {
  return raw.map(item => ({
    ...item,
    category: migrateFoodCategory(item.name, item.category || "Other"),
  }));
}

export async function getGroceryItems(uid: string): Promise<GroceryItem[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().groceries);
  }

  const snap = await getDoc(doc(db, "users", uid, "groceries", "current"));
  if (!snap.exists()) {
    setCachedData("grocery_items", []);
    return [];
  }

  const raw = Array.isArray(snap.data().items) ? snap.data().items : [];
  const migrated = normalizeGroceries(raw);
  setCachedData("grocery_items", migrated);
  return migrated;
}

export async function saveGroceryItems(uid: string, items: GroceryItem[]): Promise<void> {
  const capped = (Array.isArray(items) ? items : []).slice(0, 300);
  if (isDemoUserId(uid)) {
    getDemoState().groceries = structuredClone(capped);
    return;
  }
  await setDoc(
    doc(db, "users", uid, "groceries", "current"),
    { items: capped, lastUpdated: new Date().toISOString() },
    { merge: true }
  );
  setCachedData("grocery_items", capped);
}

export async function addRestockItemsToGroceries(
  uid: string,
  restockItems: Array<{ name: string; category?: string }>
): Promise<number> {
  const existing = await getGroceryItems(uid);
  const activeLower = new Set(
    existing.filter(g => !g.purchased).map(g => g.name.toLowerCase())
  );
  const newOnes: GroceryItem[] = restockItems
    .filter(item => !activeLower.has(item.name.toLowerCase()))
    .map(item => ({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      name: item.name,
      category: item.category || "Produce",
      purchased: false,
    }));

  if (newOnes.length === 0) return 0;
  await saveGroceryItems(uid, [...existing, ...newOnes].slice(0, 300));
  return newOnes.length;
}

function convertMetricQuantity(qty: number, fromUnitRaw: string, toUnitRaw: string): number | null {
  const norm = (u: string) => {
    const low = (u || "").toLowerCase().trim();
    if (low === "l" || low === "ltr" || low === "litre" || low === "litres") return "l";
    if (low === "gm" || low === "gms" || low === "gram" || low === "grams") return "g";
    if (low === "kgs") return "kg";
    return low;
  };
  const from = norm(fromUnitRaw);
  const to = norm(toUnitRaw);
  if (from === to) return qty;
  if (from === "kg" && to === "g") return qty * 1000;
  if (from === "g" && to === "kg") return qty / 1000;
  if (from === "l" && to === "ml") return qty * 1000;
  if (from === "ml" && to === "l") return qty / 1000;
  return null;
}

export async function transferGroceriesToPantry(
  uid: string,
  purchased: GroceryItem[],
  remaining: GroceryItem[],
  useAIBatch = true
): Promise<{ transferredCount: number; updatedPantry: PantryItem[] }> {
  const [pantryItems, aiMap] = await Promise.all([
    getPantryItems(uid),
    useAIBatch
      ? batchClassifyForPantryWithAI(purchased.map(i => i.name))
      : Promise.resolve({} as Record<string, ReturnType<typeof fastClassifyFood>>),
  ]);

  const updated = [...pantryItems];
  for (const item of purchased) {
    const classified = Object.hasOwn(aiMap, item.name)
      ? aiMap[item.name]
      : fastClassifyFood(item.name, 1, "pcs", false);
    const addQty = Number.isFinite(classified.quantity) && classified.quantity > 0 ? classified.quantity : 1;
    const addUnit = classified.unit === "L" ? "l" : classified.unit || "pcs";
    const resolvedName = (classified.name || item.name).trim().slice(0, 120) || item.name;
    const resolvedCat =
      item.category && item.category !== "Other" ? item.category : classified.category;

    const idx = updated.findIndex(
      p =>
        p.name.toLowerCase().trim() === resolvedName.toLowerCase() ||
        p.name.toLowerCase().trim() === item.name.toLowerCase().trim()
    );
    if (idx >= 0) {
      const existingUnit = updated[idx].unit === "L" ? "l" : updated[idx].unit || addUnit;
      const converted = convertMetricQuantity(addQty, addUnit, existingUnit);
      const delta = converted !== null ? converted : addQty;
      updated[idx] = {
        ...updated[idx],
        quantity: Math.round(((updated[idx].quantity || 0) + delta) * 1000) / 1000,
        unit: existingUnit,
        updatedAt: new Date().toISOString(),
      };
    } else {
      updated.unshift({
        id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
        name: resolvedName,
        category: resolvedCat,
        quantity: Math.round(addQty * 1000) / 1000,
        unit: addUnit,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  const cappedPantry = updated.slice(0, 300);
  await Promise.all([savePantryItems(uid, cappedPantry), saveGroceryItems(uid, remaining.slice(0, 300))]);
  return { transferredCount: purchased.length, updatedPantry: cappedPantry };
}
