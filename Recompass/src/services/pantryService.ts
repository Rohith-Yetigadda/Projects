import { doc, getDoc, setDoc } from "firebase/firestore";
import { getCachedData, setCachedData } from "@/lib/dataCache";
import { migrateFoodCategory } from "@/lib/foodClassifier";
import { db } from "@/lib/firebase/config";
import type { PantryItem } from "@/types/pantry";
import { getDemoState, isDemoUserId } from "./demoStore";

function normalizePantryList(raw: any[]): PantryItem[] {
  return raw.map(item => ({
    ...item,
    category: migrateFoodCategory(item.name, item.category || "Other"),
  }));
}

export async function getPantryItems(uid: string): Promise<PantryItem[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().pantry);
  }
  const cached = getCachedData<PantryItem[]>("pantry_items");
  if (cached) return normalizePantryList(cached);

  const snap = await getDoc(doc(db, "users", uid, "pantry", "current"));
  if (!snap.exists()) return [];

  const rawItems = Array.isArray(snap.data().items) ? snap.data().items : [];
  const migrated = normalizePantryList(rawItems);
  setCachedData("pantry_items", migrated);
  return migrated;
}

export async function savePantryItems(uid: string, items: PantryItem[]): Promise<void> {
  if (isDemoUserId(uid)) {
    getDemoState().pantry = structuredClone(items);
    return;
  }
  await setDoc(
    doc(db, "users", uid, "pantry", "current"),
    { items, lastUpdated: new Date().toISOString() },
    { merge: true }
  );
  setCachedData("pantry_items", items);
}
