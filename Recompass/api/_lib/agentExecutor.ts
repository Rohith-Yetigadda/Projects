import type { VerifiedUser } from "./auth.js";
import { ctxFromUser, getServerDb, type FirestoreRestContext } from "./firestoreServer.js";
import { runInteractionWithFallback, parseJsonResponse, type GenAIClientLike } from "./geminiClient.js";
import { BATCH_PANTRY_CLASSIFY_SCHEMA } from "./schemas.js";
import { buildBatchGroceryPantryPrompt } from "./prompts/compassPrompts.js";
import { fastClassifyFood } from "../../src/lib/foodClassifier.js";
import { getStockStatus } from "../../src/lib/pantryHelpers.js";
import { CompassCommandSchema, clampMacroRecord } from "../../src/shared/schemas.js";
import type { ActionStore, AgentAction } from "../../src/types/chat.js";
import type { MealType } from "../../src/types/nutrition.js";
import { FOOD_CATEGORIES, type ClassifiedFood, type PantryItem } from "../../src/types/pantry.js";

export interface AgentExecutionOptions {
  user: VerifiedUser;
  localDate?: string;
  ai?: GenAIClientLike;
  currentWeightFallback?: number;
  customTargetsFallback?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fats?: number;
  };
}

export interface AgentExecutionResult {
  cleanText: string;
  actions: AgentAction[];
  touchedStores: ActionStore[];
  touchedDates: string[];
}

function createActionId(): string {
  return "act_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
}

function createItemId(suffixLen = 5): string {
  return Date.now().toString() + Math.random().toString(36).slice(2, 2 + suffixLen);
}

function isValidCalendarDate(val: unknown): val is string {
  if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function resolveTodayStr(localDate?: string): string {
  if (isValidCalendarDate(localDate)) return localDate;
  return new Date().toISOString().split("T")[0];
}

function buildCleanLogDoc(existing: Record<string, any> | null, targetDate: string, overrides?: Partial<Record<MealType, any[]>>) {
  const nextDoc: Record<string, any> = {
    date: targetDate,
    breakfast: Array.isArray(existing?.breakfast) ? existing.breakfast.slice(0, 100) : [],
    lunch: Array.isArray(existing?.lunch) ? existing.lunch.slice(0, 100) : [],
    dinner: Array.isArray(existing?.dinner) ? existing.dinner.slice(0, 100) : [],
    snacks: Array.isArray(existing?.snacks) ? existing.snacks.slice(0, 100) : [],
  };
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (Array.isArray(v)) nextDoc[k] = v.slice(0, 100);
    }
  }
  nextDoc.totals = recalcTotals(nextDoc);
  return nextDoc;
}

function normalizeMealType(raw: unknown, fallback: MealType = "lunch"): MealType {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "breakfast" || s === "lunch" || s === "dinner" || s === "snacks") {
    return s;
  }
  return fallback;
}

function recalcTotals(dayDoc: Record<string, any>) {
  const all = [
    ...(Array.isArray(dayDoc.breakfast) ? dayDoc.breakfast : []),
    ...(Array.isArray(dayDoc.lunch) ? dayDoc.lunch : []),
    ...(Array.isArray(dayDoc.dinner) ? dayDoc.dinner : []),
    ...(Array.isArray(dayDoc.snacks) ? dayDoc.snacks : []),
  ];
  return all.reduce(
    (acc, item) => ({
      calories: Math.round(acc.calories + (Number(item?.calories) || 0)),
      protein: Math.round((acc.protein + (Number(item?.protein) || 0)) * 10) / 10,
      carbs: Math.round((acc.carbs + (Number(item?.carbs) || 0)) * 10) / 10,
      fats: Math.round((acc.fats + (Number(item?.fats) || 0)) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );
}

async function classifyPurchasedGroceriesOnServer(
  rawNames: string[],
  ai?: GenAIClientLike
): Promise<Record<string, ClassifiedFood>> {
  const unique = Array.from(new Set(rawNames.map(n => n.trim()).filter(Boolean)));
  const fallbackMap: Record<string, ClassifiedFood> = {};
  for (const name of unique) {
    fallbackMap[name] = fastClassifyFood(name, 1, "pcs");
  }
  if (unique.length === 0 || !ai) return fallbackMap;

  try {
    const raw = await runInteractionWithFallback(ai, {
      input: [{ type: "text", text: buildBatchGroceryPantryPrompt(unique) }],
      schema: BATCH_PANTRY_CLASSIFY_SCHEMA,
      expectJson: true,
      maxOutputTokens: 2048,
      tier: "fast",
    });
    const parsed = parseJsonResponse(raw);
    const entries: any[] = Array.isArray(parsed?.entries) ? parsed.entries : [];
    const result: Record<string, ClassifiedFood> = { ...fallbackMap };
    for (const orig of unique) {
      const entry = entries.find(
        e => e?.input === orig || String(e?.input || "").toLowerCase() === orig.toLowerCase()
      );
      if (entry?.name) {
        const matchedCat =
          FOOD_CATEGORIES.find(c => c.toLowerCase() === String(entry.category || "").toLowerCase()) ||
          fallbackMap[orig].category;
        const qty = Number(entry.quantity) > 0 ? Number(entry.quantity) : fallbackMap[orig].quantity;
        const unitRaw = String(entry.unit || fallbackMap[orig].unit).trim();
        result[orig] = {
          name: String(entry.name),
          category: matchedCat,
          quantity: qty,
          unit: unitRaw === "L" ? "l" : unitRaw,
        };
      }
    }
    return result;
  } catch {
    return fallbackMap;
  }
}

export function extractRawCommands(rawText: string): { cleanText: string; rawCommands: unknown[] } {
  const commandRegex = /```command[^\S\r\n]*\r?\n([\s\S]*?)\r?\n```/g;
  const rawCommands: unknown[] = [];
  let match: RegExpExecArray | null;
  while ((match = commandRegex.exec(rawText)) !== null) {
    try {
      rawCommands.push(JSON.parse(match[1]));
    } catch {
      // Ignore malformed command JSON blocks from LLM output
    }
  }

  const cleanText = rawText
    .replace(/```command[^\S\r\n]*\r?\n[\s\S]*?\r?\n```/g, "")
    .replace(/^(?:✅|🔄|🗑️|🛒|📦|🎯|👤)\s*\*.*?\*\s*$/gm, "")
    .trim();

  return { cleanText, rawCommands };
}

async function appendMealToDate(
  ctx: FirestoreRestContext,
  targetDate: string,
  mealType: MealType,
  entry: Record<string, any>
) {
  const db = getServerDb();
  const existing = (await db.getUserDoc(ctx, `logs/${targetDate}`)) || {
    breakfast: [],
    lunch: [],
    dinner: [],
    snacks: [],
  };
  const updatedList = [...(Array.isArray(existing[mealType]) ? existing[mealType] : []), entry];
  const nextDoc: Record<string, any> = {
    breakfast: Array.isArray(existing.breakfast) ? existing.breakfast : [],
    lunch: Array.isArray(existing.lunch) ? existing.lunch : [],
    dinner: Array.isArray(existing.dinner) ? existing.dinner : [],
    snacks: Array.isArray(existing.snacks) ? existing.snacks : [],
    [mealType]: updatedList,
    date: targetDate,
  };
  nextDoc.totals = recalcTotals(nextDoc);
  await db.setUserDoc(ctx, `logs/${targetDate}`, nextDoc);
}

export async function executeCompassCommandsFromText(
  rawText: string,
  opts: AgentExecutionOptions
): Promise<AgentExecutionResult> {
  const { cleanText, rawCommands } = extractRawCommands(rawText);
  const actions: AgentAction[] = [];
  const touchedStores = new Set<ActionStore>();
  const touchedDates = new Set<string>();
  const db = getServerDb();
  const ctx = ctxFromUser(opts.user);
  const today = resolveTodayStr(opts.localDate);

  const pushAction = (action: Omit<AgentAction, "id">, dateStr?: string) => {
    actions.push({ id: createActionId(), ...action });
    touchedStores.add(action.store);
    if (dateStr) touchedDates.add(dateStr);
  };

  for (const candidate of rawCommands) {
    const parsedCmd = CompassCommandSchema.safeParse(candidate);
    if (!parsedCmd.success) {
      continue;
    }

    const actionType = parsedCmd.data.action;
    const actionData = parsedCmd.data.data || {};

    try {
      switch (actionType) {
        case "LOG_MEAL": {
          const mealType = normalizeMealType(actionData.mealType, "snacks");
          const macros = clampMacroRecord(actionData);
          const entry = {
            id: createItemId(),
            name: String(actionData.foodName || "MEAL").toUpperCase().slice(0, 140),
            quantity: String(actionData.quantity || "1 serving").slice(0, 60),
            ...macros,
            loggedAt: new Date().toISOString(),
          };
          await appendMealToDate(ctx, today, mealType, entry);
          pushAction(
            {
              type: "LOG_MEAL",
              title: "Meal Logged to Daily Intake",
              description: `${entry.quantity} of ${entry.name} logged to ${mealType.charAt(0).toUpperCase() + mealType.slice(1)} (${macros.calories} kcal • P: ${macros.protein}g, C: ${macros.carbs}g, F: ${macros.fats}g)`,
              store: "nutrition",
              status: "success",
              details: entry,
            },
            today
          );
          break;
        }

        case "UPDATE_MEAL": {
          const existing = await db.getUserDoc(ctx, `logs/${today}`);
          const targetName = String(actionData.foodName || "").toLowerCase().trim();
          const hasId = Boolean(actionData.id);
          if (existing && (targetName || hasId)) {
            const mealType = normalizeMealType(actionData.mealType, "lunch");
            const currentItems: any[] = Array.isArray(existing[mealType]) ? existing[mealType] : [];
            let matched = false;
            const updatedName = String(actionData.updatedName || actionData.foodName || "MEAL").toUpperCase().slice(0, 140);
            const macros = clampMacroRecord(actionData);
            const updated = currentItems.map(item => {
              const lowerItem = String(item?.name || "").toLowerCase();
              const isMatch =
                (targetName && (lowerItem.includes(targetName) || targetName.includes(lowerItem))) ||
                (hasId && item.id === actionData.id);
              if (!matched && isMatch) {
                matched = true;
                return {
                  ...item,
                  name: updatedName,
                  quantity: actionData.quantity ? String(actionData.quantity).slice(0, 60) : item.quantity,
                  calories: macros.calories || item.calories,
                  protein: macros.protein || item.protein,
                  carbs: macros.carbs || item.carbs,
                  fats: macros.fats || item.fats,
                  updatedAt: new Date().toISOString(),
                };
              }
              return item;
            });
            if (matched) {
              const nextDoc = buildCleanLogDoc(existing, today, { [mealType]: updated });
              await db.setUserDoc(ctx, `logs/${today}`, nextDoc);
              pushAction(
                {
                  type: "UPDATE_MEAL",
                  title: "Meal Record Updated",
                  description: `Updated "${updatedName}" in ${mealType} (${macros.calories} kcal • P: ${macros.protein}g, C: ${macros.carbs}g)`,
                  store: "nutrition",
                  status: "success",
                  details: actionData,
                },
                today
              );
            }
          }
          break;
        }

        case "REMOVE_MEAL": {
          const existing = await db.getUserDoc(ctx, `logs/${today}`);
          const targetName = String(actionData.foodName || "").toLowerCase().trim();
          const hasId = Boolean(actionData.id);
          if (existing && (targetName || hasId)) {
            const mealType = normalizeMealType(actionData.mealType, "lunch");
            let removed = false;
            const filtered = (Array.isArray(existing[mealType]) ? existing[mealType] : []).filter(
              (item: any) => {
                const lowerItem = String(item?.name || "").toLowerCase();
                const isMatch =
                  (targetName && (lowerItem.includes(targetName) || targetName.includes(lowerItem))) ||
                  (hasId && item.id === actionData.id);
                if (!removed && isMatch) {
                  removed = true;
                  return false;
                }
                return true;
              }
            );
            if (removed) {
              const nextDoc = buildCleanLogDoc(existing, today, { [mealType]: filtered });
              await db.setUserDoc(ctx, `logs/${today}`, nextDoc);
              pushAction(
                {
                  type: "REMOVE_MEAL",
                  title: "Food Item Deleted",
                  description: `Removed "${actionData.foodName || ""}" from ${mealType}`,
                  store: "nutrition",
                  status: "success",
                  details: actionData,
                },
                today
              );
            }
          }
          break;
        }

        case "CLEAR_TODAY_LOGS": {
          await db.setUserDoc(
            ctx,
            `logs/${today}`,
            {
              date: today,
              breakfast: [],
              lunch: [],
              dinner: [],
              snacks: [],
              totals: { calories: 0, protein: 0, carbs: 0, fats: 0 },
            },
            { merge: true }
          );
          pushAction(
            {
              type: "CLEAR_TODAY_LOGS",
              title: "Daily Nutrition Logs Cleared",
              description: "Cleared all meals and reset calories & macros to 0",
              store: "nutrition",
              status: "success",
            },
            today
          );
          break;
        }

        case "LOG_DATE_MEAL": {
          const requestedDate = typeof actionData.date === "string" ? actionData.date.trim() : today;
          if (!isValidCalendarDate(requestedDate)) break;
          const targetDate = requestedDate;
          const mealType = normalizeMealType(actionData.mealType, "lunch");
          const macros = clampMacroRecord(actionData);
          const entry = {
            id: createItemId(),
            name: String(actionData.foodName || "MEAL").toUpperCase().slice(0, 140),
            quantity: String(actionData.quantity || "1 serving").slice(0, 60),
            ...macros,
            loggedAt: new Date().toISOString(),
          };
          await appendMealToDate(ctx, targetDate, mealType, entry);
          pushAction(
            {
              type: "LOG_DATE_MEAL",
              title: "Historical Food Record Logged",
              description: `${entry.quantity} of ${entry.name} logged to ${mealType} on ${targetDate}`,
              store: "nutrition",
              status: "success",
              details: entry,
            },
            targetDate
          );
          break;
        }

        case "REMOVE_DATE_MEAL": {
          const requestedDate = typeof actionData.date === "string" ? actionData.date.trim() : today;
          const targetName = String(actionData.foodName || "").toLowerCase().trim();
          if (!isValidCalendarDate(requestedDate) || !targetName) break;
          const targetDate = requestedDate;
          const existing = await db.getUserDoc(ctx, `logs/${targetDate}`);
          if (existing) {
            const mealType = normalizeMealType(actionData.mealType, "lunch");
            const prevItems: any[] = Array.isArray(existing[mealType]) ? existing[mealType] : [];
            const filtered = prevItems.filter(
              (item: any) => !String(item?.name || "").toLowerCase().includes(targetName)
            );
            if (filtered.length !== prevItems.length) {
              const nextDoc = buildCleanLogDoc(existing, targetDate, { [mealType]: filtered });
              await db.setUserDoc(ctx, `logs/${targetDate}`, nextDoc);
              pushAction(
                {
                  type: "REMOVE_DATE_MEAL",
                  title: "Historical Food Record Removed",
                  description: `Removed "${actionData.foodName || ""}" from ${targetDate}`,
                  store: "nutrition",
                  status: "success",
                },
                targetDate
              );
            }
          }
          break;
        }

        case "CLEAR_DATE_LOGS": {
          const requestedDate = typeof actionData.date === "string" ? actionData.date.trim() : "";
          if (!isValidCalendarDate(requestedDate)) break;
          const targetDate = requestedDate;
          await db.setUserDoc(
            ctx,
            `logs/${targetDate}`,
            {
              date: targetDate,
              breakfast: [],
              lunch: [],
              dinner: [],
              snacks: [],
              totals: { calories: 0, protein: 0, carbs: 0, fats: 0 },
            },
            { merge: true }
          );
          pushAction(
            {
              type: "CLEAR_DATE_LOGS",
              title: "Historical Log Cleared",
              description: `Cleared all nutrition logs for ${targetDate}`,
              store: "nutrition",
              status: "success",
            },
            targetDate
          );
          break;
        }

        case "ADD_STAPLE": {
          const macros = clampMacroRecord(actionData);
          const staple = {
            id: "staple_" + createItemId(4),
            name: String(actionData.name || "Custom Recipe").trim().slice(0, 120),
            recipe: String(actionData.recipe || actionData.name || "").trim().slice(0, 400),
            portionSize: String(actionData.portionSize || "1 serving").slice(0, 60),
            mealType: actionData.mealType || "any",
            ...macros,
            createdAt: new Date().toISOString(),
          };
          const docData = await db.getUserDoc(ctx, "staples/current");
          const existingItems = Array.isArray(docData?.items) ? docData.items : [];
          await db.setUserDoc(
            ctx,
            "staples/current",
            { items: [staple, ...existingItems].slice(0, 150), lastUpdated: new Date().toISOString() },
            { merge: true }
          );
          pushAction({
            type: "ADD_STAPLE",
            title: "Custom Staple Saved",
            description: `Saved "${staple.name}" (${staple.calories} kcal • P: ${staple.protein}g)`,
            store: "staples",
            status: "success",
            details: staple,
          });
          break;
        }

        case "REMOVE_STAPLE": {
          const targetName = String(actionData.name || "").toLowerCase().trim();
          const hasId = Boolean(actionData.id);
          if (!targetName && !hasId) break;
          const docData = await db.getUserDoc(ctx, "staples/current");
          const existingItems: any[] = Array.isArray(docData?.items) ? docData.items : [];
          const filtered = existingItems.filter(
            s =>
              !(
                (targetName && String(s?.name || "").toLowerCase().includes(targetName)) ||
                (hasId && s.id === actionData.id)
              )
          );
          if (filtered.length !== existingItems.length) {
            await db.setUserDoc(
              ctx,
              "staples/current",
              { items: filtered, lastUpdated: new Date().toISOString() },
              { merge: true }
            );
            pushAction({
              type: "REMOVE_STAPLE",
              title: "Custom Staple Deleted",
              description: `Removed "${actionData.name || ""}" from your staples library`,
              store: "staples",
              status: "success",
            });
          }
          break;
        }

        case "LOG_STAPLE": {
          const targetName = String(actionData.stapleName || actionData.name || "").toLowerCase().trim();
          if (!targetName) break;
          const mealType = normalizeMealType(actionData.mealType, "snacks");
          const docData = await db.getUserDoc(ctx, "staples/current");
          const existingItems: any[] = Array.isArray(docData?.items) ? docData.items : [];
          const found = existingItems.find(item => String(item?.name || "").toLowerCase().includes(targetName));
          if (found) {
            const entry = {
              id: createItemId(),
              name: String(found.name || "").toUpperCase(),
              quantity: found.portionSize || "1 serving",
              ...clampMacroRecord(found),
              loggedAt: new Date().toISOString(),
            };
            await appendMealToDate(ctx, today, mealType, entry);
            touchedStores.add("nutrition");
            pushAction(
              {
                type: "LOG_STAPLE",
                title: "Staple Recipe Logged",
                description: `Logged "${found.name}" to ${mealType} (${entry.calories} kcal • P: ${entry.protein}g)`,
                store: "staples",
                status: "success",
                details: entry,
              },
              today
            );
          }
          break;
        }

        case "ADD_PANTRY": {
          const rawName = String(actionData.name || "").trim();
          if (rawName) {
            const classified = fastClassifyFood(rawName);
            const category =
              actionData.category && actionData.category !== "Other"
                ? String(actionData.category)
                : classified.category;
            let unit = String(actionData.unit || classified.unit || "pcs");
            let quantity = Math.max(0, Number(actionData.quantity) || classified.quantity || 1);
            if (unit === "jar") {
              unit = "g";
              if (!actionData.quantity) quantity = 350;
            } else if (unit === "bottle") {
              unit = "ml";
              if (!actionData.quantity) quantity = 500;
            }

            const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
            const currentItems: any[] = Array.isArray(pantryDoc?.items) ? [...pantryDoc.items] : [];
            const idx = currentItems.findIndex(p => String(p?.name || "").toLowerCase() === rawName.toLowerCase());
            if (idx >= 0) {
              currentItems[idx] = {
                ...currentItems[idx],
                quantity: (Number(currentItems[idx].quantity) || 0) + quantity,
                updatedAt: new Date().toISOString(),
              };
            } else {
              currentItems.unshift({
                id: createItemId(),
                name: rawName,
                category,
                quantity,
                unit,
                updatedAt: new Date().toISOString(),
              });
            }
            await db.setUserDoc(
              ctx,
              "pantry/current",
              { items: currentItems.slice(0, 300), lastUpdated: new Date().toISOString() },
              { merge: true }
            );
            pushAction({
              type: "ADD_PANTRY",
              title: "Pantry Restocked",
              description: `Added ${quantity} ${unit} of "${rawName}" to pantry inventory`,
              store: "pantry",
              status: "success",
            });
          }
          break;
        }

        case "CONSUME_PANTRY": {
          const rawName = String(actionData.name || "").trim();
          const quantity = Math.max(0, Number(actionData.quantity) || 1);
          if (rawName) {
            const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
            if (pantryDoc) {
              const currentItems: any[] = Array.isArray(pantryDoc.items) ? [...pantryDoc.items] : [];
              const idx = currentItems.findIndex(p => String(p?.name || "").toLowerCase() === rawName.toLowerCase());
              if (idx >= 0) {
                const newQty = Math.max(0, (Number(currentItems[idx].quantity) || 0) - quantity);
                currentItems[idx] = {
                  ...currentItems[idx],
                  quantity: newQty,
                  updatedAt: new Date().toISOString(),
                };
                await db.setUserDoc(
                  ctx,
                  "pantry/current",
                  { items: currentItems, lastUpdated: new Date().toISOString() },
                  { merge: true }
                );
                pushAction({
                  type: "CONSUME_PANTRY",
                  title: "Pantry Inventory Deducted",
                  description: `Used ${quantity} ${currentItems[idx].unit || "pcs"} of "${rawName}" (Remaining: ${newQty})`,
                  store: "pantry",
                  status: "success",
                });
              }
            }
          }
          break;
        }

        case "UPDATE_PANTRY": {
          const target = String(actionData.name || "").toLowerCase().trim();
          const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
          if (pantryDoc && target) {
            const currentItems: any[] = Array.isArray(pantryDoc.items) ? [...pantryDoc.items] : [];
            const idx = currentItems.findIndex(p => String(p?.name || "").toLowerCase().includes(target));
            if (idx >= 0) {
              currentItems[idx] = {
                ...currentItems[idx],
                ...(actionData.quantity !== undefined ? { quantity: Math.max(0, Number(actionData.quantity) || 0) } : {}),
                ...(actionData.unit ? { unit: String(actionData.unit) } : {}),
                ...(actionData.category ? { category: String(actionData.category) } : {}),
                updatedAt: new Date().toISOString(),
              };
              await db.setUserDoc(
                ctx,
                "pantry/current",
                { items: currentItems, lastUpdated: new Date().toISOString() },
                { merge: true }
              );
              pushAction({
                type: "UPDATE_PANTRY",
                title: "Pantry Item Updated",
                description: `Updated "${currentItems[idx].name}" (${currentItems[idx].quantity} ${currentItems[idx].unit})`,
                store: "pantry",
                status: "success",
              });
            }
          }
          break;
        }

        case "REMOVE_PANTRY": {
          const target = String(actionData.name || "").toLowerCase().trim();
          const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
          if (pantryDoc && target) {
            const currentItems: any[] = Array.isArray(pantryDoc.items) ? pantryDoc.items : [];
            const filtered = currentItems.filter(p => !String(p?.name || "").toLowerCase().includes(target));
            await db.setUserDoc(
              ctx,
              "pantry/current",
              { items: filtered, lastUpdated: new Date().toISOString() },
              { merge: true }
            );
            pushAction({
              type: "REMOVE_PANTRY",
              title: "Pantry Item Deleted",
              description: `Removed "${actionData.name || ""}" from pantry`,
              store: "pantry",
              status: "success",
            });
          }
          break;
        }

        case "CLEAR_PANTRY": {
          await db.setUserDoc(
            ctx,
            "pantry/current",
            { items: [], lastUpdated: new Date().toISOString() },
            { merge: true }
          );
          pushAction({
            type: "CLEAR_PANTRY",
            title: "Pantry Emptied",
            description: "Cleared all items from pantry inventory",
            store: "pantry",
            status: "success",
          });
          break;
        }

        case "RESTOCK_LOW_TO_GROCERIES": {
          const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
          if (pantryDoc) {
            const pantryItems: PantryItem[] = Array.isArray(pantryDoc.items) ? pantryDoc.items : [];
            const lowItems = pantryItems.filter(p => getStockStatus(p) !== "in_stock");
            if (lowItems.length > 0) {
              const grocDoc = await db.getUserDoc(ctx, "groceries/current");
              const currentGroc: any[] = Array.isArray(grocDoc?.items) ? grocDoc.items : [];
              const activeNames = new Set(
                currentGroc.filter(i => !i?.purchased).map(i => String(i?.name || "").toLowerCase())
              );
              const toAdd = lowItems
                .filter(p => !activeNames.has(p.name.toLowerCase()))
                .map(p => ({
                  id: createItemId(),
                  name: p.name,
                  category: p.category || "Produce",
                  purchased: false,
                }));
              await db.setUserDoc(
                ctx,
                "groceries/current",
                { items: [...currentGroc, ...toAdd].slice(0, 300), lastUpdated: new Date().toISOString() },
                { merge: true }
              );
              pushAction({
                type: "RESTOCK_LOW_TO_GROCERIES",
                title: "Low Stock Restock Triggered",
                description: `Transferred ${toAdd.length} low-stock items from pantry to grocery list`,
                store: "groceries",
                status: "success",
              });
            }
          }
          break;
        }

        case "ADD_GROCERIES": {
          const itemsToAdd: any[] = Array.isArray(actionData.items) ? actionData.items : [];
          if (itemsToAdd.length > 0) {
            const grocDoc = await db.getUserDoc(ctx, "groceries/current");
            const currentItems: any[] = Array.isArray(grocDoc?.items) ? grocDoc.items : [];
            const newItems = itemsToAdd
              .map(obj => {
                const name = typeof obj === "string" ? obj : String(obj?.name || "");
                const trimmed = name.trim();
                if (!trimmed) return null;
                const classified = fastClassifyFood(trimmed);
                const category =
                  typeof obj === "object" && obj?.category && obj.category !== "Other"
                    ? String(obj.category)
                    : classified.category;
                return {
                  id: createItemId(),
                  name: trimmed,
                  category,
                  purchased: false,
                };
              })
              .filter(Boolean) as Array<{ id: string; name: string; category: string; purchased: boolean }>;

            const existingNames = new Set(currentItems.map(i => String(i?.name || "").toLowerCase()));
            const filteredNew = newItems.filter(i => !existingNames.has(i.name.toLowerCase()));
            await db.setUserDoc(
              ctx,
              "groceries/current",
              { items: [...currentItems, ...filteredNew], lastUpdated: new Date().toISOString() },
              { merge: true }
            );
            pushAction({
              type: "ADD_GROCERIES",
              title: "Groceries Updated",
              description: `Added ${filteredNew.length} items to your groceries list`,
              store: "groceries",
              status: "success",
            });
          }
          break;
        }

        case "REMOVE_GROCERIES": {
          const itemsToRemove: string[] = Array.isArray(actionData.items)
            ? actionData.items.map((x: unknown) => String(x || ""))
            : [];
          if (itemsToRemove.length > 0) {
            const grocDoc = await db.getUserDoc(ctx, "groceries/current");
            if (grocDoc) {
              const currentItems: any[] = Array.isArray(grocDoc.items) ? grocDoc.items : [];
              const lowerSet = new Set(itemsToRemove.map(i => i.toLowerCase()));
              const filtered = currentItems.filter(i => !lowerSet.has(String(i?.name || "").toLowerCase()));
              await db.setUserDoc(
                ctx,
                "groceries/current",
                { items: filtered, lastUpdated: new Date().toISOString() },
                { merge: true }
              );
              pushAction({
                type: "REMOVE_GROCERIES",
                title: "Grocery Items Removed",
                description: `Removed ${currentItems.length - filtered.length} items from your groceries list`,
                store: "groceries",
                status: "success",
              });
            }
          }
          break;
        }

        case "CHECK_GROCERIES":
        case "UNCHECK_GROCERIES": {
          const purchasedFlag = actionType === "CHECK_GROCERIES";
          const targetNames: string[] = Array.isArray(actionData.items)
            ? actionData.items.map((x: unknown) => String(x || ""))
            : [];
          if (targetNames.length > 0) {
            const grocDoc = await db.getUserDoc(ctx, "groceries/current");
            if (grocDoc) {
              const currentItems: any[] = Array.isArray(grocDoc.items) ? grocDoc.items : [];
              const lowerSet = new Set(targetNames.map(i => i.toLowerCase()));
              const updated = currentItems.map(item =>
                lowerSet.has(String(item?.name || "").toLowerCase())
                  ? { ...item, purchased: purchasedFlag }
                  : item
              );
              await db.setUserDoc(
                ctx,
                "groceries/current",
                { items: updated, lastUpdated: new Date().toISOString() },
                { merge: true }
              );
              pushAction({
                type: actionType,
                title: purchasedFlag ? "Groceries Marked Purchased" : "Groceries Unchecked",
                description: purchasedFlag
                  ? `Marked ${targetNames.length} items as bought`
                  : `Unchecked ${targetNames.length} items on groceries list`,
                store: "groceries",
                status: "success",
              });
            }
          }
          break;
        }

        case "CLEAR_GROCERIES": {
          await db.setUserDoc(
            ctx,
            "groceries/current",
            { items: [], lastUpdated: new Date().toISOString() },
            { merge: true }
          );
          pushAction({
            type: "CLEAR_GROCERIES",
            title: "Grocery List Cleared",
            description: "Emptied your groceries list",
            store: "groceries",
            status: "success",
          });
          break;
        }

        case "TRANSFER_GROCERIES_TO_PANTRY": {
          const [grocDoc, pantryDoc] = await Promise.all([
            db.getUserDoc(ctx, "groceries/current"),
            db.getUserDoc(ctx, "pantry/current"),
          ]);
          if (grocDoc) {
            const grocItems: any[] = Array.isArray(grocDoc.items) ? grocDoc.items : [];
            const purchased = grocItems.filter(i => Boolean(i?.purchased));
            const remainingGroc = grocItems.filter(i => !i?.purchased);
            if (purchased.length > 0) {
              const aiMap = await classifyPurchasedGroceriesOnServer(
                purchased.map(i => String(i.name || "")),
                opts.ai
              );
              const pantryItems: any[] = Array.isArray(pantryDoc?.items) ? [...pantryDoc.items] : [];
              for (const item of purchased) {
                const aiEntry = aiMap[item.name] || fastClassifyFood(String(item.name || ""), 1, "pcs");
                const addQty = aiEntry.quantity || 1;
                const addUnit = aiEntry.unit || "pcs";
                const resolvedName = aiEntry.name || item.name;
                const resolvedCat =
                  item.category && item.category !== "Other" ? item.category : aiEntry.category;
                const idx = pantryItems.findIndex(
                  p =>
                    String(p?.name || "").toLowerCase() === resolvedName.toLowerCase() ||
                    String(p?.name || "").toLowerCase() === String(item.name || "").toLowerCase()
                );
                if (idx >= 0) {
                  pantryItems[idx] = {
                    ...pantryItems[idx],
                    quantity: (Number(pantryItems[idx].quantity) || 0) + addQty,
                    updatedAt: new Date().toISOString(),
                  };
                } else {
                  pantryItems.unshift({
                    id: createItemId(),
                    name: resolvedName,
                    category: resolvedCat,
                    quantity: addQty,
                    unit: addUnit,
                    updatedAt: new Date().toISOString(),
                  });
                }
              }

              await Promise.all([
                db.setUserDoc(
                  ctx,
                  "pantry/current",
                  { items: pantryItems.slice(0, 300), lastUpdated: new Date().toISOString() },
                  { merge: true }
                ),
                db.setUserDoc(
                  ctx,
                  "groceries/current",
                  { items: remainingGroc, lastUpdated: new Date().toISOString() },
                  { merge: true }
                ),
              ]);
              touchedStores.add("groceries");
              pushAction({
                type: "TRANSFER_GROCERIES_TO_PANTRY",
                title: "Purchased Groceries Moved to Pantry",
                description: `Transferred ${purchased.length} bought items into your kitchen pantry inventory`,
                store: "pantry",
                status: "success",
              });
            }
          }
          break;
        }

        case "UPDATE_MENU_ITEM":
        case "ADD_MENU_ITEM":
        case "REMOVE_MENU_ITEM": {
          const day = String(actionData.day || "").trim();
          const mealType = String(actionData.mealType || "").toLowerCase().trim() as
            | "breakfast"
            | "lunch"
            | "dinner";
          const latestMenu = await db.getLatestMenu(ctx);
          if (latestMenu && day && (mealType === "breakfast" || mealType === "lunch" || mealType === "dinner")) {
            const extracted: any[] = Array.isArray(latestMenu.data.extractedData)
              ? [...latestMenu.data.extractedData]
              : [];
            const dayIdx = extracted.findIndex(d => String(d?.day || "").toLowerCase() === day.toLowerCase());
            if (dayIdx >= 0) {
              const currentDishes: string[] = Array.isArray(extracted[dayIdx][mealType])
                ? [...extracted[dayIdx][mealType]]
                : [];
              let changed = false;
              let title = "Mess Menu Updated";
              let description = "";

              if (actionType === "UPDATE_MENU_ITEM") {
                extracted[dayIdx] = {
                  ...extracted[dayIdx],
                  [mealType]: Array.isArray(actionData.dishes) ? actionData.dishes.map(String) : [],
                };
                changed = true;
                description = `Updated ${day} ${mealType} dishes in weekly mess schedule`;
              } else if (actionType === "ADD_MENU_ITEM" && actionData.dish) {
                const dish = String(actionData.dish).trim();
                if (dish && !currentDishes.includes(dish)) {
                  extracted[dayIdx] = { ...extracted[dayIdx], [mealType]: [...currentDishes, dish] };
                  changed = true;
                  title = "Dish Added to Mess Menu";
                  description = `Added "${dish}" to ${day} ${mealType}`;
                }
              } else if (actionType === "REMOVE_MENU_ITEM" && actionData.dish) {
                const dishLower = String(actionData.dish).toLowerCase();
                extracted[dayIdx] = {
                  ...extracted[dayIdx],
                  [mealType]: currentDishes.filter(item => !item.toLowerCase().includes(dishLower)),
                };
                changed = true;
                title = "Dish Removed from Mess Menu";
                description = `Removed "${actionData.dish}" from ${day} ${mealType}`;
              }

              if (changed) {
                await db.setUserDoc(ctx, latestMenu.subPath, { extractedData: extracted }, { merge: true });
                pushAction({
                  type: actionType,
                  title,
                  description,
                  store: "menu",
                  status: "success",
                  details: { day, mealType },
                });
              }
            }
          }
          break;
        }

        case "UPDATE_GOAL": {
          const goal = String(actionData.goal || "recomp").trim().slice(0, 40) || "recomp";
          const existingProfile = await db.getUserDoc(ctx, "profile/main");
          const prevOverrides =
            existingProfile?.targetOverrides && typeof existingProfile.targetOverrides === "object"
              ? existingProfile.targetOverrides
              : {};
          await db.setUserDoc(
            ctx,
            "profile/main",
            {
              goal,
              targetOverrides: {
                ...prevOverrides,
                enabled: false,
              },
            },
            { merge: true }
          );
          pushAction({
            type: "UPDATE_GOAL",
            title: "Fitness Target Updated",
            description: `Goal updated to ${goal.replace("_", " ").toUpperCase()}`,
            store: "profile",
            status: "success",
          });
          break;
        }

        case "UPDATE_WEIGHT": {
          const parsedWeight = Number(actionData.weight);
          const rawWeight =
            Number.isFinite(parsedWeight) && parsedWeight > 0
              ? parsedWeight
              : opts.currentWeightFallback || 0;
          if (!Number.isFinite(rawWeight) || rawWeight <= 0) break;
          const newWeight = Math.min(250, Math.max(30, Math.round(rawWeight * 10) / 10));
          const weightDoc = await db.getUserDoc(ctx, "weights/history");
          const existingWeights: any[] = Array.isArray(weightDoc?.entries) ? weightDoc.entries : [];
          const updatedWeights = [
            ...existingWeights.filter(w => w?.date !== today),
            { date: today, weight: newWeight },
          ]
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .slice(-30);
          await Promise.all([
            db.setUserDoc(ctx, "profile/main", { weight: newWeight }, { merge: true }),
            db.setUserDoc(
              ctx,
              "weights/history",
              { entries: updatedWeights, lastUpdated: new Date().toISOString() },
              { merge: true }
            ),
          ]);
          pushAction({
            type: "UPDATE_WEIGHT",
            title: "Bodyweight Logged",
            description: `Current weight recorded as ${newWeight} kg`,
            store: "profile",
            status: "success",
          });
          break;
        }

        case "UPDATE_PROFILE": {
          const updates: Record<string, any> = {};
          const ageNum = Number(actionData.age);
          if (actionData.age !== undefined && Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 120) {
            updates.age = Math.round(ageNum);
          }
          const heightNum = Number(actionData.height);
          if (
            actionData.height !== undefined &&
            Number.isFinite(heightNum) &&
            heightNum >= 90 &&
            heightNum <= 250
          ) {
            updates.height = Math.round(heightNum);
          }
          if (typeof actionData.name === "string" && actionData.name.trim()) {
            updates.name = actionData.name.trim().slice(0, 120);
          }
          if (typeof actionData.gender === "string" && actionData.gender.trim()) {
            updates.gender = actionData.gender.trim().slice(0, 32);
          }
          const actRaw = actionData.activity ?? actionData.activityLevel;
          if (typeof actRaw === "string" && actRaw.trim()) {
            updates.activity = actRaw.trim().slice(0, 32);
          }
          if (typeof actionData.diet === "string" && actionData.diet.trim()) {
            updates.diet = actionData.diet.trim().slice(0, 32);
          }
          if (Object.keys(updates).length > 0) {
            await db.setUserDoc(ctx, "profile/main", updates, { merge: true });
            pushAction({
              type: "UPDATE_PROFILE",
              title: "Profile Biometrics Synchronized",
              description: "Updated user profile vitals and biometrics",
              store: "profile",
              status: "success",
            });
          }
          break;
        }

        case "UPDATE_TARGETS": {
          const fallback = opts.customTargetsFallback || {};
          const cal = Number(actionData.calories);
          const prot = Number(actionData.protein);
          const carb = Number(actionData.carbs);
          const fat = Number(actionData.fats);
          const overrides = {
            enabled: true,
            calories: Math.min(20000, Math.max(500, Math.round(Number.isFinite(cal) && cal > 0 ? cal : fallback.calories || 2000))),
            protein: Math.min(2000, Math.max(10, Math.round(Number.isFinite(prot) && prot > 0 ? prot : fallback.protein || 120))),
            carbs: Math.min(3000, Math.max(10, Math.round(Number.isFinite(carb) && carb > 0 ? carb : fallback.carbs || 200))),
            fats: Math.min(1000, Math.max(10, Math.round(Number.isFinite(fat) && fat > 0 ? fat : fallback.fats || 60))),
          };
          await db.setUserDoc(ctx, "profile/main", { targetOverrides: overrides }, { merge: true });
          pushAction({
            type: "UPDATE_TARGETS",
            title: "Daily Macro Targets Locked",
            description: `Daily targets overridden: ${overrides.calories} kcal (P: ${overrides.protein}g, C: ${overrides.carbs}g, F: ${overrides.fats}g)`,
            store: "profile",
            status: "success",
          });
          break;
        }

        case "RESET_TARGETS": {
          const existingProfile = await db.getUserDoc(ctx, "profile/main");
          const prevOverrides =
            existingProfile?.targetOverrides && typeof existingProfile.targetOverrides === "object"
              ? existingProfile.targetOverrides
              : {};
          await db.setUserDoc(
            ctx,
            "profile/main",
            { targetOverrides: { ...prevOverrides, enabled: false } },
            { merge: true }
          );
          pushAction({
            type: "RESET_TARGETS",
            title: "Dynamic Targets Restored",
            description: "Switched back to automatic BMR / TDEE macro calculation",
            store: "profile",
            status: "success",
          });
          break;
        }
      }
    } catch (err) {
      console.error(`[agentExecutor] Failed executing ${actionType}:`, err);
      actions.push({
        id: createActionId(),
        type: actionType,
        title: `${actionType.replace(/_/g, " ")} Failed`,
        description: err instanceof Error ? err.message : "Database update failed",
        store: "nutrition",
        status: "error",
      });
    }
  }

  return {
    cleanText,
    actions,
    touchedStores: Array.from(touchedStores),
    touchedDates: Array.from(touchedDates),
  };
}
