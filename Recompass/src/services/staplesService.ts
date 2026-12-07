import { doc, getDoc, setDoc } from "firebase/firestore";
import { getCachedData, setCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { StapleMeal } from "@/types/nutrition";
import { getDemoState, isDemoUserId } from "./demoStore";

export async function getStaples(uid: string): Promise<StapleMeal[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().staples);
  }
  const cached = getCachedData<StapleMeal[]>("user_staples");
  if (cached) return cached;

  const snap = await getDoc(doc(db, "users", uid, "staples", "current"));
  const items = snap.exists() && Array.isArray(snap.data().items) ? (snap.data().items as StapleMeal[]) : [];
  setCachedData("user_staples", items);
  return items;
}

export async function saveStaples(uid: string, items: StapleMeal[]): Promise<void> {
  if (isDemoUserId(uid)) {
    getDemoState().staples = structuredClone(items);
    return;
  }
  await setDoc(
    doc(db, "users", uid, "staples", "current"),
    { items, lastUpdated: new Date().toISOString() },
    { merge: true }
  );
  setCachedData("user_staples", items);
}
