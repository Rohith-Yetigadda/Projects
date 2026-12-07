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
import { clearCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { ActionStore, AgentAction, ChatMessage, ChatSession } from "@/types/chat";
import type { MealPlan } from "@/types/menu";
import type { DayLog, UserProfile } from "@/types/nutrition";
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
      const batch = writeBatch(db);
      oldSnap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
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
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    if (!sessionId) {
      const id = "demo-session-" + Date.now();
      const session: ChatSession = { id, title, updatedAt: new Date() };
      state.sessions = [session, ...state.sessions];
      state.messages[id] = [];
      return { sessionId: id, isNew: true, session };
    }
    const existing = state.sessions.find(s => s.id === sessionId);
    const updated: ChatSession = { id: sessionId, title: existing?.title || title, updatedAt: new Date() };
    state.sessions = [updated, ...state.sessions.filter(s => s.id !== sessionId)];
    return { sessionId, isNew: false, session: updated };
  }

  if (!sessionId) {
    const sessionRef = doc(collection(db, "users", uid, "compass_sessions"));
    const id = sessionRef.id;
    await setDoc(sessionRef, { title, updatedAt: serverTimestamp() });
    return { sessionId: id, isNew: true, session: { id, title, updatedAt: new Date() } };
  }

  await setDoc(
    doc(db, "users", uid, "compass_sessions", sessionId),
    { title, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return { sessionId, isNew: false, session: { id: sessionId, title, updatedAt: new Date() } };
}

export async function appendChatMessage(
  uid: string,
  sessionId: string,
  message: Pick<ChatMessage, "role" | "text" | "image" | "actions">
): Promise<void> {
  if (isDemoUserId(uid)) {
    const state = getDemoState();
    const prev = state.messages[sessionId] || [];
    state.messages[sessionId] = [
      ...prev,
      { id: "demo-msg-" + Date.now(), ...message, createdAt: new Date() },
    ];
    return;
  }

  const msgsRef = collection(db, "users", uid, "compass_sessions", sessionId, "messages");
  await addDoc(msgsRef, {
    role: message.role,
    text: message.text,
    image: message.image ?? null,
    ...(message.actions !== undefined ? { actions: message.actions } : {}),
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
  const fullWeeklyMenu: MealPlan[] = latestMenu?.extractedData || [];
  if (fullWeeklyMenu.length > 0) {
    const todayMenu =
      fullWeeklyMenu.find(d => d.day?.trim().toLowerCase() === dayName.toLowerCase()) ||
      fullWeeklyMenu[0];
    if (todayMenu) menuStr = JSON.stringify(todayMenu);
  }

  const pantryStr =
    pantryItems.length > 0
      ? pantryItems
          .slice(0, 60)
          .map(p => `${p.name}: ${p.quantity} ${p.unit} (${p.category})`)
          .join(", ")
      : "No items currently logged in pantry.";

  const grocStr =
    grocItems.length > 0
      ? grocItems
          .slice(0, 60)
          .map(g => `${g.name} (${g.category})${g.purchased ? " [Purchased]" : ""}`)
          .join(", ")
      : "No grocery items currently on list.";

  const staplesStr =
    staplesList.length > 0
      ? staplesList
          .slice(0, 30)
          .map(s => `${s.name} (${s.mealType}): ${s.calories} kcal, P:${s.protein}g, C:${s.carbs}g, F:${s.fats}g`)
          .join("; ")
      : "No custom staples saved.";

  const pData = `Goal: ${userProfile?.goal || "maintain"}\nDiet: ${userProfile?.diet || "eggetarian"}\nWeight: ${userProfile?.weight || 70}kg\nTargets: ${JSON.stringify(userProfile?.targetOverrides || "Auto Calculated")}`;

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
`
    : "Nothing logged yet today.";

  const rawPromptPrefix = `You are Compass, the omniscient and authoritative full-stack AI agent for Recompass. You have full system-level CRUD access across EVERY store in this app:
1. DAILY LOGS: What they ate today or on past dates.
2. STAPLES: Reusable custom meals & recipes saved forever.
3. MESS MENU: The weekly mess dining schedule.
4. PANTRY: Live kitchen stock & quantities.
5. GROCERIES: Active shopping list.
6. PROFILE & TARGETS: Goals, bodyweight, and macro overrides.

PROFILE:
${pData}

TODAY'S LOGGED FOOD (${todayStr}):
${lData}

TODAY'S MESS MENU (${dayName}):
${menuStr}

SAVED USER STAPLES:
${staplesStr}

PANTRY INVENTORY:
${pantryStr}

GROCERY LIST:
${grocStr}

AGENTIC CAPABILITIES (CRITICAL):
You have absolute authority to mutate any data in the app. Whenever the user asks you to log, edit, delete, restock, transfer, save, or adjust anything, you MUST output a JSON command block at the end of your response. Never output raw emoji tags; the UI transforms your commands into hardware-accelerated action badges.

Format:
\`\`\`command
{
  "action": "<ACTION_NAME>",
  "data": { ... }
}
\`\`\`

SUPPORTED ACTIONS:
- "LOG_MEAL": Log item to today (data: { mealType: "breakfast"|"lunch"|"dinner"|"snacks", foodName: string, quantity: string, calories: number, protein: number, carbs: number, fats: number })
- "UPDATE_MEAL": Modify item in today's log (data: { mealType: string, foodName: string to find, updatedName?: string, quantity?: string, calories: number, protein: number, carbs: number, fats: number })
- "REMOVE_MEAL": Delete item from today (data: { mealType: string, foodName: string })
- "CLEAR_TODAY_LOGS": Wipe all meals for today (data: {})
- "LOG_DATE_MEAL": Log food to a specific past/future date (data: { date: "YYYY-MM-DD", mealType: string, foodName: string, quantity: string, calories: number, protein: number, carbs: number, fats: number })
- "REMOVE_DATE_MEAL": Remove food from a date (data: { date: "YYYY-MM-DD", mealType: string, foodName: string })
- "CLEAR_DATE_LOGS": Wipe food logs for a date (data: { date: "YYYY-MM-DD" })
- "ADD_STAPLE": Save reusable recurring meal/shake (data: { name: string, recipe: string, portionSize?: string, mealType?: "breakfast"|"lunch"|"dinner"|"snacks"|"any", calories: number, protein: number, carbs: number, fats: number })
- "REMOVE_STAPLE": Delete a staple recipe (data: { name: string })
- "LOG_STAPLE": 1-tap log an existing staple to today (data: { stapleName: string, mealType: string })
- "ADD_PANTRY": Restock kitchen (data: { name: string, quantity: number, unit?: string, category?: "Protein"|"Dairy"|"Produce"|"Snacks"|"Supplements"|"Grains"|"Spices"|"Oils"|"Spreads"|"Other" })
- "CONSUME_PANTRY": Deduct kitchen stock (data: { name: string, quantity: number })
- "UPDATE_PANTRY": Edit stock or category (data: { name: string, quantity: number, unit?: string, category?: string })
- "REMOVE_PANTRY": Delete pantry item (data: { name: string })
- "CLEAR_PANTRY": Empty pantry (data: {})
- "RESTOCK_LOW_TO_GROCERIES": Auto-transfer low pantry items to groceries (data: {})
- "ADD_GROCERIES": Add items to shopping list (data: { items: Array<{ name: string, category: "Protein"|"Dairy"|"Produce"|"Snacks"|"Supplements"|"Grains"|"Spices"|"Oils"|"Spreads"|"Other" }> | string[] })
- "REMOVE_GROCERIES": Remove items from list (data: { items: string[] })
- "CHECK_GROCERIES": Mark items bought (data: { items: string[] })
- "UNCHECK_GROCERIES": Unmark items (data: { items: string[] })
- "CLEAR_GROCERIES": Empty grocery list (data: {})
- "TRANSFER_GROCERIES_TO_PANTRY": Move bought grocery items into pantry inventory (data: {})
- "UPDATE_MENU_ITEM": Update mess menu items (data: { day: string, mealType: "breakfast"|"lunch"|"dinner", dishes: string[] })
- "ADD_MENU_ITEM": Add dish to mess menu (data: { day: string, mealType: "breakfast"|"lunch"|"dinner", dish: string })
- "REMOVE_MENU_ITEM": Remove dish from mess menu (data: { day: string, mealType: "breakfast"|"lunch"|"dinner", dish: string })
- "UPDATE_GOAL": Set fitness goal (data: { goal: "fat_loss" | "muscle_gain" | "recomp" | "maintain" })
- "UPDATE_WEIGHT": Log bodyweight (data: { weight: number })
- "UPDATE_TARGETS": Override daily calorie/macro goals (data: { calories: number, protein: number, carbs: number, fats: number })
- "RESET_TARGETS": Reset overrides back to automatic calculation (data: {})
- "UPDATE_PROFILE": Update vitals (data: { age?: number, height?: number, name?: string, gender?: string, activity?: string, diet?: string })

Instructions:
1. Always calculate accurate macros using your nutritional intelligence. Never use fake placeholders.
2. If the user tells you about food they ate, ALWAYS calculate macros and emit LOG_MEAL or UPDATE_MEAL.
3. If the user mentions groceries, pantry, staples, or profile changes, emit the corresponding command.
4. If an image is attached, inspect it:
   - If it contains a food plate, meal, snack, or drink: compare the visible items against TODAY'S MESS MENU above, clearly distinguish items matching the mess menu (using exact mess menu names) from off-menu/external items, estimate portion macros accurately, and log them if requested.
   - If it contains NO food/drink (selfie, room, objects, pets, documents): politely explain that no food was detected and ask for a picture of their meal.`;

  const promptText = rawPromptPrefix.length > 18500 ? rawPromptPrefix.slice(0, 18500) : rawPromptPrefix;
  return promptText;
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
    if (store === "nutrition") clearCachedData("progress_7_days_v2");
    if (store === "profile") clearCachedData("weight_history_v1");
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
