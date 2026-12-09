import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { clearCachedData, clearCachedMatching } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { ActionStore, AgentAction, ChatMessage, ChatSession } from "@/types/chat";
import type { MealPlan } from "@/types/menu";
import type { DayLog, UserProfile } from "@/types/nutrition";
import { calculateMacroTargets } from "@/lib/nutritionCalculator";
import { postCompassApi } from "./apiClient";
import { getDemoState, isDemoUserId } from "./demoStore";
import { getGroceryItems } from "./groceriesService";
import { getDailyLog } from "./logService";
import { getLatestSavedMenu } from "./menuService";
import { getPantryItems } from "./pantryService";
import { getStaples } from "./staplesService";

export interface CompassChatApiResponse {
  text: string;
  actions: AgentAction[];
  touchedStores: ActionStore[];
  touchedDates: string[];
}

export async function loadChatSessions(uid: string): Promise<ChatSession[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().sessions);
  }

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoTs = Timestamp.fromDate(thirtyDaysAgo);
  const sessionsRef = collection(db, "users", uid, "compass_sessions");

  try {
    const oldSnap = await getDocs(query(sessionsRef, where("updatedAt", "<", thirtyDaysAgoTs)));
    if (!oldSnap.empty) {
      for (const oldDoc of oldSnap.docs.slice(0, 15)) {
        await deleteChatSessionById(uid, oldDoc.id);
      }
    }
  } catch {
    // Non-fatal cleanup error
  }

  const recentSnap = await getDocs(
    query(sessionsRef, where("updatedAt", ">=", thirtyDaysAgoTs), orderBy("updatedAt", "desc"))
  );
  return recentSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ChatSession, "id">) }));
}

export async function loadSessionMessages(uid: string, sessionId: string): Promise<ChatMessage[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().messages[sessionId] || []);
  }
  const msgsRef = collection(db, "users", uid, "compass_sessions", sessionId, "messages");
  const snap = await getDocs(query(msgsRef, orderBy("createdAt", "asc")));
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      role: data.role,
      text: data.text || "",
      image: data.image || undefined,
      actions: data.actions || undefined,
      createdAt: data.createdAt,
    } as ChatMessage;
  });
}

export async function createOrTouchChatSession(
  uid: string,
  sessionId: string | null,
  title: string
): Promise<{ sessionId: string; isNew: boolean; session: ChatSession }> {
  const safeTitle = String(title || "").trim().slice(0, 200) || "Compass Chat";
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    if (!sessionId) {
      const id = "demo-session-" + Date.now();
      const session: ChatSession = { id, title: safeTitle, updatedAt: new Date() };
      state.sessions = [session, ...state.sessions];
      state.messages[id] = [];
      return { sessionId: id, isNew: true, session };
    }
    const existing = state.sessions.find(s => s.id === sessionId);
    const updated: ChatSession = {
      id: sessionId,
      title: existing?.title || safeTitle,
      updatedAt: new Date(),
    };
    state.sessions = [updated, ...state.sessions.filter(s => s.id !== sessionId)];
    return { sessionId, isNew: false, session: updated };
  }

  if (!sessionId) {
    const sessionRef = doc(collection(db, "users", uid, "compass_sessions"));
    const id = sessionRef.id;
    await setDoc(sessionRef, { title: safeTitle, updatedAt: serverTimestamp() });
    return { sessionId: id, isNew: true, session: { id, title: safeTitle, updatedAt: new Date() } };
  }

  await setDoc(
    doc(db, "users", uid, "compass_sessions", sessionId),
    { title: safeTitle, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return { sessionId, isNew: false, session: { id: sessionId, title: safeTitle, updatedAt: new Date() } };
}

export async function appendChatMessage(
  uid: string,
  sessionId: string,
  message: Pick<ChatMessage, "role" | "text" | "image" | "actions">
): Promise<void> {
  const safeText = String(message.text || "").slice(0, 50_000);
  const safeActions = Array.isArray(message.actions) ? message.actions.slice(0, 40) : undefined;
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    const prev = state.messages[sessionId] || [];
    state.messages[sessionId] = [
      ...prev,
      {
        id: "demo-msg-" + Date.now(),
        role: message.role,
        text: safeText,
        image: message.image,
        ...(safeActions !== undefined ? { actions: safeActions } : {}),
        createdAt: new Date(),
      },
    ];
    return;
  }

  const msgsRef = collection(db, "users", uid, "compass_sessions", sessionId, "messages");
  await addDoc(msgsRef, {
    role: message.role,
    text: safeText,
    image: message.image ?? null,
    ...(safeActions !== undefined ? { actions: safeActions } : {}),
    createdAt: serverTimestamp(),
  });
}

export async function deleteChatSessionById(uid: string, sessionId: string): Promise<void> {
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    state.sessions = state.sessions.filter(s => s.id !== sessionId);
    delete state.messages[sessionId];
    return;
  }

  const msgsSnap = await getDocs(collection(db, "users", uid, "compass_sessions", sessionId, "messages"));
  if (!msgsSnap.empty) {
    const batch = writeBatch(db);
    msgsSnap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, "users", uid, "compass_sessions", sessionId));
}

function formatMealItems(items: any[]) {
  if (!items || items.length === 0) return "None";
  return items
    .map(
      (i: any) =>
        `${i.name} (${i.quantity || "1 serving"} - ${i.calories} kcal, P:${i.protein}g, C:${i.carbs}g, F:${i.fats}g)`
    )
    .join(", ");
}

export async function buildCompassContextPrompt(
  uid: string,
  todayStr: string,
  dayName: string,
  userProfile: UserProfile | null
): Promise<string> {
  const [logData, latestMenu, pantryItems, grocItems, staplesList] = await Promise.all([
    getDailyLog(uid, todayStr),
    getLatestSavedMenu(uid),
    getPantryItems(uid),
    getGroceryItems(uid),
    getStaples(uid),
  ]);

  let menuStr = "No menu uploaded.";
  let weekMenuSummary = "";
  const fullWeeklyMenu: MealPlan[] = latestMenu?.extractedData || [];
  if (fullWeeklyMenu.length > 0) {
    const todayMenu =
      fullWeeklyMenu.find(d => d.day?.trim().toLowerCase() === dayName.toLowerCase()) || null;
    menuStr = todayMenu
      ? JSON.stringify(todayMenu)
      : `No entry listed for ${dayName}. Available days: ${fullWeeklyMenu.map(d => d.day).join(", ")}.`;
    weekMenuSummary = fullWeeklyMenu
      .slice(0, 7)
      .map(d => `${d.day}: B[${(d.breakfast || []).slice(0, 6).join(", ")}] L[${(d.lunch || []).slice(0, 6).join(", ")}] D[${(d.dinner || []).slice(0, 6).join(", ")}]`)
      .join("\n")
      .slice(0, 2600);
  }

  const pantryStr =
    pantryItems.length > 0
      ? pantryItems
          .slice(0, 40)
          .map(p => `${p.name}: ${p.quantity} ${p.unit} (${p.category})`)
          .join(", ")
          .slice(0, 2200)
      : "No items currently logged in pantry.";

  const grocStr =
    grocItems.length > 0
      ? grocItems
          .slice(0, 40)
          .map(g => `${g.name} (${g.category})${g.purchased ? " [Purchased]" : ""}`)
          .join(", ")
          .slice(0, 1400)
      : "No grocery items currently on list.";

  const staplesStr =
    staplesList.length > 0
      ? staplesList
          .slice(0, 25)
          .map(s => `${s.name} (${s.mealType}): ${s.calories} kcal, P:${s.protein}g, C:${s.carbs}g, F:${s.fats}g`)
          .join("; ")
          .slice(0, 1800)
      : "No custom staples saved.";

  const computedTargets = calculateMacroTargets(userProfile);
  const pData = `Goal: ${userProfile?.goal || "maintain"}\nDiet: ${userProfile?.diet || "eggetarian"}\nWeight: ${userProfile?.weight || 70}kg\nActive Targets: ${JSON.stringify(computedTargets)} (override enabled: ${Boolean(userProfile?.targetOverrides?.enabled)})`;

  const hasMeals =
    (logData as DayLog).breakfast.length > 0 ||
    logData.lunch.length > 0 ||
    logData.dinner.length > 0 ||
    logData.snacks.length > 0;

  const lData = hasMeals
    ? `
Breakfast: ${formatMealItems(logData.breakfast)}
Lunch: ${formatMealItems(logData.lunch)}
Dinner: ${formatMealItems(logData.dinner)}
Snacks: ${formatMealItems(logData.snacks)}
Totals Today: ${JSON.stringify(logData.totals || { calories: 0, protein: 0, carbs: 0, fats: 0 })}
`.slice(0, 2800)
    : "Nothing logged yet today.";

  const rawPrompt = `You are Compass, the omniscient and authoritative full-stack AI agent for Recompass. You have full system-level CRUD access across EVERY store in this app:
1. DAILY LOGS: What they ate today or on past dates.
2. STAPLES: Reusable custom meals & recipes saved forever.
3. MESS MENU: The weekly mess dining schedule.
4. PANTRY: Live kitchen stock & quantities.
5. GROCERIES: Active shopping list.
6. PROFILE & TARGETS: Goals, bodyweight, and macro overrides.

AGENTIC CAPABILITIES (CRITICAL):
Whenever the user asks to log, edit, delete, restock, transfer, save, or adjust data, output a \`\`\`command JSON block at the end.

Format:
\`\`\`command
{
  "action": "<ACTION_NAME>",
  "data": { ... }
}
\`\`\`

SUPPORTED ACTIONS:
- "LOG_MEAL": { mealType: "breakfast"|"lunch"|"dinner"|"snacks", foodName, quantity, calories, protein, carbs, fats }
- "UPDATE_MEAL": { mealType, foodName, updatedName?, quantity?, calories, protein, carbs, fats }
- "REMOVE_MEAL": { mealType, foodName }
- "CLEAR_TODAY_LOGS": {}
- "LOG_DATE_MEAL": { date: "YYYY-MM-DD", mealType, foodName, quantity, calories, protein, carbs, fats }
- "REMOVE_DATE_MEAL": { date: "YYYY-MM-DD", mealType, foodName }
- "CLEAR_DATE_LOGS": { date: "YYYY-MM-DD" }
- "ADD_STAPLE": { name, recipe, portionSize?, mealType?: "breakfast"|"lunch"|"dinner"|"snacks"|"any", calories, protein, carbs, fats }
- "REMOVE_STAPLE": { name }
- "LOG_STAPLE": { stapleName, mealType }
- "ADD_PANTRY": { name, quantity, unit?, category? }
- "CONSUME_PANTRY": { name, quantity }
- "UPDATE_PANTRY": { name, quantity, unit?, category? }
- "REMOVE_PANTRY": { name }
- "CLEAR_PANTRY": {}
- "RESTOCK_LOW_TO_GROCERIES": {}
- "ADD_GROCERIES": { items: Array<{ name, category }> | string[] }
- "REMOVE_GROCERIES": { items: string[] }
- "CHECK_GROCERIES" / "UNCHECK_GROCERIES": { items: string[] }
- "CLEAR_GROCERIES": {}
- "TRANSFER_GROCERIES_TO_PANTRY": {}
- "UPDATE_MENU_ITEM": { day, mealType: "breakfast"|"lunch"|"dinner", dishes: string[] }
- "ADD_MENU_ITEM" / "REMOVE_MENU_ITEM": { day, mealType: "breakfast"|"lunch"|"dinner", dish }
- "UPDATE_GOAL": { goal: "fat_loss"|"muscle_gain"|"recomp"|"maintain" }
- "UPDATE_WEIGHT": { weight: number }
- "UPDATE_TARGETS": { calories, protein, carbs, fats }
- "RESET_TARGETS": {}
- "UPDATE_PROFILE": { age?, height?, name?, gender?, activity?, diet? }

Instructions:
1. Calculate accurate macros (no placeholder values) and use mess portions (ladle, paddle, cup/mug, piece, serving — never "bowl" or "katori").
2. Keep LOG_MEAL / LOG_DATE_MEAL / UPDATE_MEAL "foodName" as a clean dish title ONLY without quantities or units (e.g. foodName: "Boiled Eggs", quantity: "2 pieces", NEVER "2 Boiled Eggs" or "Curd (200ml)").
3. Emit LOG_MEAL / UPDATE_MEAL whenever the user describes eaten food.
4. For meal plate photos: match items against TODAY'S MESS MENU where applicable, otherwise identify actual dish; if no food is visible, politely state so.

PROFILE:
${pData}

TODAY'S LOGGED FOOD (${todayStr}):
${lData}

TODAY'S MESS MENU (${dayName}):
${menuStr}${weekMenuSummary ? `\n\nWEEKLY MESS SUMMARY:\n${weekMenuSummary}` : ""}

SAVED USER STAPLES:
${staplesStr}

PANTRY INVENTORY:
${pantryStr}

GROCERY LIST:
${grocStr}`;

  return rawPrompt.length > 18500 ? rawPrompt.slice(0, 18500) : rawPrompt;
}

export async function sendCompassChat(params: {
  message: string;
  history: Array<{ role: "user" | "model"; text: string }>;
  context: string;
  images: Array<{ base64: string; mimeType: string }>;
  localDate: string;
  currentWeightFallback?: number;
  customTargetsFallback?: { calories?: number; protein?: number; carbs?: number; fats?: number };
}): Promise<CompassChatApiResponse> {
  const data = await postCompassApi<CompassChatApiResponse>("chat", {
    ...params,
    executeAgentActions: true,
  });

  for (const store of data.touchedStores || []) {
    if (store === "pantry") clearCachedData("pantry_items");
    if (store === "groceries") clearCachedData("grocery_items");
    if (store === "staples") clearCachedData("user_staples");
    if (store === "nutrition") clearCachedMatching("progress_w_");
    if (store === "profile") clearCachedMatching("weight_history_");
    if (store === "menu") {
      clearCachedData("saved_mess_menu");
      clearCachedData("weekly_menu_all");
      for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
        clearCachedData("weekly_menu_" + day);
      }
    }
  }
  for (const d of data.touchedDates || []) {
    clearCachedData("daily_log_" + d);
  }

  return data;
}
