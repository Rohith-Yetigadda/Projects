import { doc, getDoc, setDoc } from "firebase/firestore";
import { setCachedData } from "@/lib/dataCache";
import { migrateFoodCategory } from "@/lib/foodClassifier";
import { db } from "@/lib/firebase/config";
import type { PantryItem } from "@/types/pantry";
import { getDemoState, isDemoUserId } from "./demoStore";

function normalizePantryList(raw: any[]): { list: PantryItem[]; changed: boolean } {
  let changed = false;
  const list = raw.slice(0, 300).map(item => {
    const prevCat = item.category || "Other";
    const nextCat = migrateFoodCategory(item.name, prevCat);
    const nextUnit = item.unit === "L" ? "l" : item.unit;
    const rawQty = Number(item.quantity);
    const nextQty = Number.isFinite(rawQty) && rawQty >= 0 ? Math.round(rawQty * 1000) / 1000 : 0;
    if (nextCat !== item.category || nextUnit !== item.unit || nextQty !== item.quantity) changed = true;
    return {
      ...item,
      category: nextCat,
      unit: nextUnit,
      quantity: nextQty,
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
  const capped = (Array.isArray(items) ? items : []).slice(0, 300).map(item => ({
    ...item,
    quantity: Number.isFinite(Number(item.quantity)) && Number(item.quantity) >= 0
      ? Math.round(Number(item.quantity) * 1000) / 1000
      : 0,
  }));
  if (isDemoUserId(uid)) {
    getDemoState().pantry = structuredClone(capped);
    return;
  }
  await setDoc(
    doc(db, "users", uid, "pantry", "current"),
    { items: capped, lastUpdated: new Date().toISOString() },
    { merge: true }
  );
  setCachedData("pantry_items", capped);
}
