import { doc, getDoc, setDoc } from "firebase/firestore";
import { setCachedData } from "@/lib/dataCache";
import { migrateFoodCategory } from "@/lib/foodClassifier";
import { db } from "@/lib/firebase/config";
import type { PantryItem } from "@/types/pantry";
import { getDemoState, isDemoUserId } from "./demoStore";

function normalizePantryList(raw: any[]): { list: PantryItem[]; changed: boolean } {
  let changed = false;
  const list = raw.map(item => {
    const prevCat = item.category || "Other";
    const nextCat = migrateFoodCategory(item.name, prevCat);
    const nextUnit = item.unit === "L" ? "l" : item.unit;
    if (nextCat !== item.category || nextUnit !== item.unit) changed = true;
    return {
      ...item,
      category: nextCat,
      unit: nextUnit,
    };
  });
  return { list, changed };
}

export async function getPantryItems(uid: string): Promise<PantryItem[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().pantry);
  }
  const snap = await getDoc(doc(db, "users", uid, "pantry", "current"));
  if (!snap.exists()) {
    setCachedData("pantry_items", []);
    return [];
  }

  const rawItems = Array.isArray(snap.data().items) ? snap.data().items : [];
  const { list, changed } = normalizePantryList(rawItems);
  setCachedData("pantry_items", list);
  if (changed) {
    setDoc(
      doc(db, "users", uid, "pantry", "current"),
      { items: list, lastUpdated: new Date().toISOString() },
      { merge: true }
    ).catch(() => {});
  }
  return list;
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
