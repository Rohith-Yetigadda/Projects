import { collection, doc, getDocs, limit, orderBy, query, setDoc } from "firebase/firestore";
import { clearCachedData, setCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { MealPlan, SavedMenu } from "@/types/menu";
import { getDemoState, isDemoUserId, setDemoMenuData } from "./demoStore";
import { postCompassApi } from "./apiClient";

export async function getLatestSavedMenu(uid: string): Promise<SavedMenu | null> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().menus[0] || null);
  }

  const snap = await getDocs(
    query(collection(db, "users", uid, "menus"), orderBy("uploadedAt", "desc"), limit(1))
  );
  if (snap.empty) return null;

  const d = snap.docs[0];
  const saved: SavedMenu = { id: d.id, ...(d.data() as Omit<SavedMenu, "id">) };
  setCachedData("saved_mess_menu", saved);
  return saved;
}

export async function getWeeklyMealForDay(
  uid: string,
  dayName: string
): Promise<MealPlan | null> {
  const latest = await getLatestSavedMenu(uid);
  if (!latest?.extractedData?.length) return null;

  const found =
    latest.extractedData.find(
      d => d.day?.trim().toLowerCase() === dayName.trim().toLowerCase()
    ) || null;

  if (found && !isDemoUserId(uid)) {
    setCachedData("weekly_menu_" + dayName, found);
  }
  return found;
}

export async function saveExtractedMenu(
  uid: string,
  startDate: string,
  extractedData: MealPlan[]
): Promise<SavedMenu> {
  const capped = (Array.isArray(extractedData) ? extractedData : []).slice(0, 14);
  const uploadedAt = new Date().toISOString();
  if (isDemoUserId(uid)) {
    setDemoMenuData(capped);
    return structuredClone(getDemoState().menus[0]);
  }

  const menuId = "menu_" + Date.now();
  const payload = {
    startDate,
    status: "ready",
    uploadedAt,
    extractedData: capped,
  };
  await setDoc(doc(db, "users", uid, "menus", menuId), payload);

  const saved: SavedMenu = { id: menuId, ...payload };
  clearCachedData("saved_mess_menu");
  clearCachedData("weekly_menu_all");
  for (const dayPlan of capped) {
    if (dayPlan.day) clearCachedData("weekly_menu_" + dayPlan.day);
  }
  setCachedData("saved_mess_menu", saved);
  return saved;
}

export async function updateSavedMenuData(
  uid: string,
  menuId: string,
  extractedData: MealPlan[]
): Promise<void> {
  const capped = (Array.isArray(extractedData) ? extractedData : []).slice(0, 14);
  if (isDemoUserId(uid)) {
    setDemoMenuData(capped);
    return;
  }

  await setDoc(doc(db, "users", uid, "menus", menuId), { extractedData: capped }, { merge: true });
  clearCachedData("saved_mess_menu");
  clearCachedData("weekly_menu_all");
  for (const dayPlan of capped) {
    if (dayPlan.day) clearCachedData("weekly_menu_" + dayPlan.day);
  }
}

export async function extractWeeklyMenuAI(
  files: Array<{ base64: string; mimeType: string }>
): Promise<{ menu: MealPlan[] }> {
  return postCompassApi<{ menu: MealPlan[] }>("extract_menu", { files });
}
