import { collection, doc, getDocs, limit, orderBy, query, setDoc } from "firebase/firestore";
import { getCachedData, clearCachedData, setCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { MealPlan, SavedMenu } from "@/types/menu";
import { getDemoState, isDemoUserId, setDemoMenuData } from "./demoStore";
import { postCompassApi } from "./apiClient";

export async function getLatestSavedMenu(uid: string): Promise<SavedMenu | null> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().menus[0] || null);
  }
  const cached = getCachedData<SavedMenu>("saved_mess_menu");
  if (cached) return cached;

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
  if (!isDemoUserId(uid)) {
    const dayCache = getCachedData<MealPlan>("weekly_menu_" + dayName);
    if (dayCache) return dayCache;
  }

  const latest = await getLatestSavedMenu(uid);
  if (!latest?.extractedData?.length) return null;

  const found =
    latest.extractedData.find(
      d => d.day?.trim().toLowerCase() === dayName.trim().toLowerCase()
    ) || latest.extractedData[0] || null;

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
  const uploadedAt = new Date().toISOString();
  if (isDemoUserId(uid)) {
    setDemoMenuData(extractedData);
    return structuredClone(getDemoState().menus[0]);
  }

  const menuId = "menu_" + Date.now();
  const payload = {
    startDate,
    status: "ready",
    uploadedAt,
    extractedData,
  };
  await setDoc(doc(db, "users", uid, "menus", menuId), payload);

  const saved: SavedMenu = { id: menuId, ...payload };
  clearCachedData("saved_mess_menu");
  clearCachedData("weekly_menu_all");
  for (const dayPlan of extractedData) {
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
  if (isDemoUserId(uid)) {
    setDemoMenuData(extractedData);
    return;
  }

  await setDoc(doc(db, "users", uid, "menus", menuId), { extractedData }, { merge: true });
  clearCachedData("saved_mess_menu");
  clearCachedData("weekly_menu_all");
  for (const dayPlan of extractedData) {
    if (dayPlan.day) clearCachedData("weekly_menu_" + dayPlan.day);
  }
}

export async function extractWeeklyMenuAI(
  files: Array<{ base64: string; mimeType: string }>
): Promise<{ menu: MealPlan[] }> {
  return postCompassApi<{ menu: MealPlan[] }>("extract_menu", { files });
}
