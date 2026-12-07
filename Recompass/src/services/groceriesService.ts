import { doc, getDoc, setDoc } from "firebase/firestore";
import { getCachedData, setCachedData } from "@/lib/dataCache";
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
  const cached = getCachedData<GroceryItem[]>("grocery_items");
  if (cached) return normalizeGroceries(cached);

  const snap = await getDoc(doc(db, "users", uid, "groceries", "current"));
  if (!snap.exists()) return [];

  const raw = Array.isArray(snap.data().items) ? snap.data().items : [];
  const migrated = normalizeGroceries(raw);
  setCachedData("grocery_items", migrated);
  return migrated;
}

export async function saveGroceryItems(uid: string, items: GroceryItem[]): Promise<void> {
  if (isDemoUserId(uid)) {
    getDemoState().groceries = structuredClone(items);
    return;
  }
  await setDoc(
    doc(db, "users", uid, "groceries", "current"),
    { items, lastUpdated: new Date().toISOString() },
    { merge: true }
  );
  setCachedData("grocery_items", items);
}

export async function addRestockItemsToGroceries(
  uid: string,
  restockItems: Array<{ name: string; category?: string }>
): Promise<number> {
  const existing = await getGroceryItems(uid);
  const existingLower = new Set(existing.map(g => g.name.toLowerCase()));
  const newOnes: GroceryItem[] = restockItems
    .filter(item => !existingLower.has(item.name.toLowerCase()))
    .map(item => ({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      name: item.name,
      category: item.category || "Produce",
      purchased: false,
    }));

  if (newOnes.length === 0) return 0;
  await saveGroceryItems(uid, [...existing, ...newOnes]);
  return newOnes.length;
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
    const classified = aiMap[item.name] || fastClassifyFood(item.name, 1, "pcs");
    const addQty = classified.quantity || 1;
    const addUnit = classified.unit || "pcs";
    const resolvedName = classified.name || item.name;
    const resolvedCat =
      item.category && item.category !== "Other" ? item.category : classified.category;

    const idx = updated.findIndex(
      p =>
        p.name.toLowerCase() === resolvedName.toLowerCase() ||
        p.name.toLowerCase() === item.name.toLowerCase()
    );
    if (idx >= 0) {
      updated[idx] = {
        ...updated[idx],
        quantity: (updated[idx].quantity || 0) + addQty,
        updatedAt: new Date().toISOString(),
      };
    } else {
      updated.push({
        id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
        name: resolvedName,
        category: resolvedCat,
        quantity: addQty,
        unit: addUnit,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  await Promise.all([savePantryItems(uid, updated), saveGroceryItems(uid, remaining)]);
  return { transferredCount: purchased.length, updatedPantry: updated };
}
