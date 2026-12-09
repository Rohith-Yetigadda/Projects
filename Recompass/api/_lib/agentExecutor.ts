import type { VerifiedUser } from "./auth.js";
import { ctxFromUser, getServerDb, type FirestoreRestContext } from "./firestoreServer.js";
import { runInteractionWithFallback, parseJsonResponse, type GenAIClientLike } from "./geminiClient.js";
import { BATCH_PANTRY_CLASSIFY_SCHEMA } from "./schemas.js";
import { buildBatchGroceryPantryPrompt } from "./prompts/compassPrompts.js";
import { fastClassifyFood } from "../../src/lib/foodClassifier.js";
import { getStockStatus } from "../../src/lib/pantryHelpers.js";
import { cleanLoggedMealTitle } from "../../src/lib/portionClassifier.js";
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
    breakfast: Array.isArray(existing?.breakfast) ? existing.breakfast.slice(-100) : [],
    lunch: Array.isArray(existing?.lunch) ? existing.lunch.slice(-100) : [],
    dinner: Array.isArray(existing?.dinner) ? existing.dinner.slice(-100) : [],
    snacks: Array.isArray(existing?.snacks) ? existing.snacks.slice(-100) : [],
  };
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (Array.isArray(v)) nextDoc[k] = v.slice(-100);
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
  const fallbackMap: Record<string, ClassifiedFood> = Object.create(null);
  for (const name of unique) {
    fallbackMap[name] = fastClassifyFood(name, 1, "pcs", false);
  }
  if (unique.length === 0 || !ai) return fallbackMap;

  try {
    const raw = await runInteractionWithFallback(ai, {
      input: [{ type: "text", text: buildBatchGroceryPantryPrompt(unique) }],
      schema: BATCH_PANTRY_CLASSIFY_SCHEMA,
      expectJson: true,
      maxOutputTokens: 4096,
      tier: "fast",
    });
    const parsed = parseJsonResponse(raw);
    const entries: any[] = Array.isArray(parsed?.entries) ? parsed.entries : [];
    const result: Record<string, ClassifiedFood> = Object.assign(Object.create(null), fallbackMap);
    for (const orig of unique) {
      const fb = fallbackMap[orig];
      const entry = entries.find(
        e => e?.input === orig || String(e?.input || "").toLowerCase().trim() === orig.toLowerCase()
      );
      if (entry?.name) {
        const matchedCat =
          FOOD_CATEGORIES.find(c => c.toLowerCase() === String(entry.category || "").toLowerCase().trim()) ||
          fb.category;
        const parsedQty = Number(entry.quantity);
        const qty =
          Number.isFinite(parsedQty) && parsedQty > 0 ? Math.min(100_000, parsedQty) : fb.quantity;
        const unitRaw = String(entry.unit || fb.unit).trim();
        result[orig] = {
          name: String(entry.name).trim().slice(0, 120) || fb.name,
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
  const commandRegex = /(?:```|~~~)command\b[^\S\r\n]*\r?\n?([\s\S]*?)(?:```|~~~)/gi;
  const rawCommands: unknown[] = [];
  let match: RegExpExecArray | null;
  while ((match = commandRegex.exec(rawText)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rawCommands.push(parsed);
      }
    } catch {
      // Ignore malformed command JSON blocks from LLM output
    }
  }

  const cleanText = rawText
    .replace(/(?:```|~~~)command\b[^\S\r\n]*\r?\n?[\s\S]*?(?:```|~~~)/gi, "")
    .replace(/^(?:✅|🔄|🗑️|🛒|📦|🎯|👤)\s*\*.*?\*\s*$/gm, "")
    .trim();

  return { cleanText, rawCommands };
}

function roundStockQty(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(0, Math.min(100_000, n)) * 1000) / 1000;
}

function normalizePantryUnit(unit: unknown, fallback = "pcs"): string {
  const raw = String(unit || fallback).trim();
  if (!raw) return fallback;
  const low = raw.toLowerCase();
  if (low === "l" || low === "ltr" || low === "litre" || low === "litres") return "l";
  if (low === "gm" || low === "gms" || low === "gram" || low === "grams") return "g";
  if (low === "kgs") return "kg";
  return raw;
}

function convertPantryQty(qty: number, fromUnitRaw: string, toUnitRaw: string): number | null {
  const from = normalizePantryUnit(fromUnitRaw).toLowerCase();
  const to = normalizePantryUnit(toUnitRaw).toLowerCase();
  if (from === to) return qty;
  if (from === "kg" && to === "g") return qty * 1000;
  if (from === "g" && to === "kg") return qty / 1000;
  if (from === "l" && to === "ml") return qty * 1000;
  if (from === "ml" && to === "l") return qty / 1000;
  return null;
}

function findBestNamedIndex(items: any[], targetName: string, targetId?: unknown): number {
  if (targetId) {
    const byId = items.findIndex(item => item?.id === targetId);
    if (byId >= 0) return byId;
  }
  if (!targetName) return -1;
  const exact = items.findIndex(item => String(item?.name || "").toLowerCase().trim() === targetName);
  if (exact >= 0) return exact;
  return items.findIndex(item => {
    const lower = String(item?.name || "").toLowerCase().trim();
    if (!lower) return false;
    return lower.includes(targetName) || (lower.length >= 2 && targetName.includes(lower));
  });
}

function inferActionStore(actionType: string): ActionStore {
  if (actionType.includes("PANTRY")) return "pantry";
  if (actionType.includes("GROCERIES")) return "groceries";
  if (actionType.includes("STAPLE")) return "staples";
  if (actionType.includes("MENU")) return "menu";
  if (
    actionType === "UPDATE_GOAL" ||
    actionType === "UPDATE_WEIGHT" ||
    actionType === "UPDATE_PROFILE" ||
    actionType === "UPDATE_TARGETS" ||
    actionType === "RESET_TARGETS"
  ) {
    return "profile";
  }
  return "nutrition";
}

async function appendMealToDate(
  ctx: FirestoreRestContext,
  targetDate: string,
  mealType: MealType,
  entry: Record<string, any>
) {
  const db = getServerDb();
  const existing = await db.getUserDoc(ctx, `logs/${targetDate}`);
  const prevList = Array.isArray(existing?.[mealType]) ? existing[mealType] : [];
  const nextDoc = buildCleanLogDoc(existing, targetDate, {
    [mealType]: [...prevList, entry].slice(-100),
  });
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
          const qtyStr = String(actionData.quantity || "1 serving").slice(0, 60);
          const entry = {
            id: createItemId(),
            name: cleanLoggedMealTitle(String(actionData.foodName || "MEAL"), Boolean(qtyStr))
              .toUpperCase()
              .slice(0, 140) || "MEAL",
            quantity: qtyStr,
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
            const currentItems: any[] = Array.isArray(existing[mealType]) ? [...existing[mealType]] : [];
            const matchIdx = findBestNamedIndex(currentItems, targetName, actionData.id);
            if (matchIdx >= 0) {
              const item = currentItems[matchIdx];
              const macros = clampMacroRecord(actionData);
              const hasCal = actionData.calories !== undefined && actionData.calories !== null;
              const hasProt = actionData.protein !== undefined && actionData.protein !== null;
              const hasCarb = actionData.carbs !== undefined && actionData.carbs !== null;
              const hasFat = actionData.fats !== undefined && actionData.fats !== null;
              const updatedName =
                cleanLoggedMealTitle(
                  String(actionData.updatedName || actionData.foodName || item.name || "MEAL"),
                  Boolean(actionData.quantity || item.quantity)
                )
                  .trim()
                  .toUpperCase()
                  .slice(0, 140) || "MEAL";
              const nextCal = hasCal ? macros.calories : Number(item.calories) || 0;
              const nextProt = hasProt ? macros.protein : Number(item.protein) || 0;
              const nextCarb = hasCarb ? macros.carbs : Number(item.carbs) || 0;
              const nextFat = hasFat ? macros.fats : Number(item.fats) || 0;
              currentItems[matchIdx] = {
                ...item,
                name: updatedName,
                quantity: actionData.quantity ? String(actionData.quantity).slice(0, 60) : item.quantity,
                calories: nextCal,
                protein: nextProt,
                carbs: nextCarb,
                fats: nextFat,
                updatedAt: new Date().toISOString(),
              };
              const nextDoc = buildCleanLogDoc(existing, today, { [mealType]: currentItems });
              await db.setUserDoc(ctx, `logs/${today}`, nextDoc);
              pushAction(
                {
                  type: "UPDATE_MEAL",
                  title: "Meal Record Updated",
                  description: `Updated "${updatedName}" in ${mealType} (${nextCal} kcal • P: ${nextProt}g, C: ${nextCarb}g)`,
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
            const currentItems: any[] = Array.isArray(existing[mealType]) ? [...existing[mealType]] : [];
            const matchIdx = findBestNamedIndex(currentItems, targetName, actionData.id);
            if (matchIdx >= 0) {
              const removedItem = currentItems[matchIdx];
              currentItems.splice(matchIdx, 1);
              const nextDoc = buildCleanLogDoc(existing, today, { [mealType]: currentItems });
              await db.setUserDoc(ctx, `logs/${today}`, nextDoc);
              pushAction(
                {
                  type: "REMOVE_MEAL",
                  title: "Food Item Deleted",
                  description: `Removed "${actionData.foodName || removedItem?.name || ""}" from ${mealType}`,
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
          const qtyStr = String(actionData.quantity || "1 serving").slice(0, 60);
          const entry = {
            id: createItemId(),
            name: cleanLoggedMealTitle(String(actionData.foodName || "MEAL"), Boolean(qtyStr))
              .toUpperCase()
              .slice(0, 140) || "MEAL",
            quantity: qtyStr,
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
          const hasId = Boolean(actionData.id);
          if (!isValidCalendarDate(requestedDate) || (!targetName && !hasId)) break;
          const targetDate = requestedDate;
          const existing = await db.getUserDoc(ctx, `logs/${targetDate}`);
          if (existing) {
            const mealType = normalizeMealType(actionData.mealType, "lunch");
            const prevItems: any[] = Array.isArray(existing[mealType]) ? [...existing[mealType]] : [];
            const matchIdx = findBestNamedIndex(prevItems, targetName, actionData.id);
            if (matchIdx >= 0) {
              const removedItem = prevItems[matchIdx];
              prevItems.splice(matchIdx, 1);
              const nextDoc = buildCleanLogDoc(existing, targetDate, { [mealType]: prevItems });
              await db.setUserDoc(ctx, `logs/${targetDate}`, nextDoc);
              pushAction(
                {
                  type: "REMOVE_DATE_MEAL",
                  title: "Historical Food Record Removed",
                  description: `Removed "${actionData.foodName || removedItem?.name || ""}" from ${targetDate}`,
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
          const existingItems: any[] = Array.isArray(docData?.items) ? [...docData.items] : [];
          const matchIdx = findBestNamedIndex(existingItems, targetName, actionData.id);
          if (matchIdx >= 0) {
            const removedItem = existingItems[matchIdx];
            existingItems.splice(matchIdx, 1);
            await db.setUserDoc(
              ctx,
              "staples/current",
              { items: existingItems, lastUpdated: new Date().toISOString() },
              { merge: true }
            );
            pushAction({
              type: "REMOVE_STAPLE",
              title: "Custom Staple Deleted",
              description: `Removed "${actionData.name || removedItem?.name || ""}" from your staples library`,
              store: "staples",
              status: "success",
            });
          }
          break;
        }

        case "LOG_STAPLE": {
          const targetName = String(actionData.stapleName || actionData.name || "").toLowerCase().trim();
          const hasId = Boolean(actionData.id);
          if (!targetName && !hasId) break;
          const mealType = normalizeMealType(actionData.mealType, "snacks");
          const docData = await db.getUserDoc(ctx, "staples/current");
          const existingItems: any[] = Array.isArray(docData?.items) ? docData.items : [];
          const matchIdx = findBestNamedIndex(existingItems, targetName, actionData.id);
          const found = matchIdx >= 0 ? existingItems[matchIdx] : undefined;
          if (found) {
            const entry = {
              id: createItemId(),
              name: String(found.name || "").toUpperCase().slice(0, 140),
              quantity: String(found.portionSize || "1 serving").slice(0, 60),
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
          const rawName = String(actionData.name || "").trim().slice(0, 120);
          if (rawName) {
            const explicitUnit = Boolean(actionData.unit);
            const classified = fastClassifyFood(
              rawName,
              Number(actionData.quantity) || 1,
              actionData.unit ? normalizePantryUnit(actionData.unit) : "pcs",
              explicitUnit
            );
            const category =
              actionData.category && actionData.category !== "Other"
                ? String(actionData.category).trim().slice(0, 40)
                : classified.category;
            let unit = normalizePantryUnit(actionData.unit || classified.unit || "pcs");
            const parsedQty = Number(actionData.quantity);
            let quantity = roundStockQty(
              actionData.quantity !== undefined && actionData.quantity !== null && Number.isFinite(parsedQty)
                ? parsedQty
                : classified.quantity || 1
            );
            if (unit === "jar" && !actionData.quantity) {
              unit = "g";
              quantity = 350;
            } else if (unit === "bottle" && !actionData.quantity) {
              unit = "ml";
              quantity = 500;
            }

            const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
            const currentItems: any[] = Array.isArray(pantryDoc?.items) ? [...pantryDoc.items] : [];
            const idx = currentItems.findIndex(
              p =>
                String(p?.name || "").toLowerCase().trim() === classified.name.toLowerCase().trim() ||
                String(p?.name || "").toLowerCase().trim() === rawName.toLowerCase()
            );
            let finalDisplayQty = quantity;
            let finalDisplayUnit = unit;
            const resolvedItemName = classified.name || rawName;
            if (idx >= 0) {
              const existingUnit = normalizePantryUnit(currentItems[idx].unit, unit);
              const convertedAdd = convertPantryQty(quantity, unit, existingUnit);
              if (convertedAdd !== null) {
                const updatedQty = roundStockQty((Number(currentItems[idx].quantity) || 0) + convertedAdd);
                currentItems[idx] = {
                  ...currentItems[idx],
                  quantity: updatedQty,
                  unit: existingUnit,
                  updatedAt: new Date().toISOString(),
                };
                finalDisplayQty = roundStockQty(convertedAdd);
                finalDisplayUnit = existingUnit;
              } else {
                const updatedQty = roundStockQty((Number(currentItems[idx].quantity) || 0) + quantity);
                currentItems[idx] = {
                  ...currentItems[idx],
                  quantity: updatedQty,
                  updatedAt: new Date().toISOString(),
                };
                finalDisplayUnit = existingUnit;
              }
            } else {
              currentItems.unshift({
                id: createItemId(),
                name: resolvedItemName,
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
              description: `Added ${finalDisplayQty} ${finalDisplayUnit} of "${resolvedItemName}" to pantry inventory`,
              store: "pantry",
              status: "success",
            });
          }
          break;
        }

        case "CONSUME_PANTRY": {
          const rawName = String(actionData.name || "").trim();
          const parsedQty = Number(actionData.quantity);
          const quantity = roundStockQty(
            actionData.quantity !== undefined && actionData.quantity !== null && Number.isFinite(parsedQty)
              ? parsedQty
              : 1
          );
          if (rawName && quantity > 0) {
            const pantryDoc = await db.getUserDoc(ctx, "pantry/current");
            if (pantryDoc) {
              const currentItems: any[] = Array.isArray(pantryDoc.items) ? [...pantryDoc.items] : [];
              const idx = findBestNamedIndex(currentItems, rawName.toLowerCase(), actionData.id);
              if (idx >= 0) {
                const existingUnit = normalizePantryUnit(currentItems[idx].unit, "pcs");
                const fromUnit = actionData.unit ? normalizePantryUnit(actionData.unit) : existingUnit;
                const convertedConsume = convertPantryQty(quantity, fromUnit, existingUnit);
                const amountToSubtract = convertedConsume !== null ? convertedConsume : quantity;
                const newQty = roundStockQty((Number(currentItems[idx].quantity) || 0) - amountToSubtract);
                currentItems[idx] = {
                  ...currentItems[idx],
                  quantity: newQty,
                  updatedAt: new Date().toISOString(),
                };
                await db.setUserDoc(
                  ctx,
                  "pantry/current",
                  { items: currentItems.slice(0, 300), lastUpdated: new Date().toISOString() },
                  { merge: true }
                );
                pushAction({
                  type: "CONSUME_PANTRY",
                  title: "Pantry Inventory Deducted",
                  description: `Used ${roundStockQty(amountToSubtract)} ${existingUnit} of "${currentItems[idx].name}" (Remaining: ${newQty})`,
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
          if (pantryDoc && (target || actionData.id)) {
            const currentItems: any[] = Array.isArray(pantryDoc.items) ? [...pantryDoc.items] : [];
            const idx = findBestNamedIndex(currentItems, target, actionData.id);
            if (idx >= 0) {
              const qtyNum = Number(actionData.quantity);
              const hasQty =
                actionData.quantity !== undefined && actionData.quantity !== null && Number.isFinite(qtyNum);
              currentItems[idx] = {
                ...currentItems[idx],
                ...(hasQty ? { quantity: roundStockQty(qtyNum) } : {}),
                ...(actionData.unit ? { unit: normalizePantryUnit(actionData.unit) } : {}),
                ...(actionData.category ? { category: String(actionData.category).trim().slice(0, 40) } : {}),
                updatedAt: new Date().toISOString(),
              };
              await db.setUserDoc(
                ctx,
                "pantry/current",
                { items: currentItems.slice(0, 300), lastUpdated: new Date().toISOString() },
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
          if (pantryDoc && (target || actionData.id)) {
            const currentItems: any[] = Array.isArray(pantryDoc.items) ? [...pantryDoc.items] : [];
            const idx = findBestNamedIndex(currentItems, target, actionData.id);
            if (idx >= 0) {
              const removedItem = currentItems[idx];
              currentItems.splice(idx, 1);
              await db.setUserDoc(
                ctx,
                "pantry/current",
                { items: currentItems.slice(0, 300), lastUpdated: new Date().toISOString() },
                { merge: true }
              );
              pushAction({
                type: "REMOVE_PANTRY",
                title: "Pantry Item Deleted",
                description: `Removed "${actionData.name || removedItem?.name || ""}" from pantry`,
                store: "pantry",
                status: "success",
              });
            }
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
              if (toAdd.length > 0) {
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
                const trimmed = name.trim().slice(0, 120);
                if (!trimmed) return null;
                const classified = fastClassifyFood(trimmed, 1, "pcs", false);
                const category =
                  typeof obj === "object" && obj?.category && obj.category !== "Other"
                    ? String(obj.category).trim().slice(0, 40)
                    : classified.category;
                return {
                  id: createItemId(),
                  name: trimmed,
                  category,
                  purchased: false,
                };
              })
              .filter(Boolean) as Array<{ id: string; name: string; category: string; purchased: boolean }>;

            const existingNames = new Set(currentItems.map(i => String(i?.name || "").toLowerCase().trim()));
            const filteredNew = newItems.filter(i => !existingNames.has(i.name.toLowerCase()));
            if (filteredNew.length > 0) {
              await db.setUserDoc(
                ctx,
                "groceries/current",
                { items: [...currentItems, ...filteredNew].slice(0, 300), lastUpdated: new Date().toISOString() },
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
          }
          break;
        }

        case "REMOVE_GROCERIES": {
          const itemsToRemove: string[] = Array.isArray(actionData.items)
            ? actionData.items.map((x: unknown) => String(x || "").trim().toLowerCase()).filter(Boolean)
            : [];
          if (itemsToRemove.length > 0) {
            const grocDoc = await db.getUserDoc(ctx, "groceries/current");
            if (grocDoc) {
              const currentItems: any[] = Array.isArray(grocDoc.items) ? grocDoc.items : [];
              const lowerSet = new Set(itemsToRemove);
              const filtered = currentItems.filter(i => !lowerSet.has(String(i?.name || "").toLowerCase().trim()));
              const removedCount = currentItems.length - filtered.length;
              if (removedCount > 0) {
                await db.setUserDoc(
                  ctx,
                  "groceries/current",
                  { items: filtered.slice(0, 300), lastUpdated: new Date().toISOString() },
                  { merge: true }
                );
                pushAction({
                  type: "REMOVE_GROCERIES",
                  title: "Grocery Items Removed",
                  description: `Removed ${removedCount} items from your groceries list`,
                  store: "groceries",
                  status: "success",
                });
              }
            }
          }
          break;
        }

        case "CHECK_GROCERIES":
        case "UNCHECK_GROCERIES": {
          const purchasedFlag = actionType === "CHECK_GROCERIES";
          const targetNames: string[] = Array.isArray(actionData.items)
            ? actionData.items.map((x: unknown) => String(x || "").trim().toLowerCase()).filter(Boolean)
            : [];
          if (targetNames.length > 0) {
            const grocDoc = await db.getUserDoc(ctx, "groceries/current");
            if (grocDoc) {
              const currentItems: any[] = Array.isArray(grocDoc.items) ? grocDoc.items : [];
              const lowerSet = new Set(targetNames);
              let changedCount = 0;
              const updated = currentItems.map(item => {
                if (lowerSet.has(String(item?.name || "").toLowerCase().trim()) && Boolean(item?.purchased) !== purchasedFlag) {
                  changedCount++;
                  return { ...item, purchased: purchasedFlag };
                }
                return item;
              });
              if (changedCount > 0) {
                await db.setUserDoc(
                  ctx,
                  "groceries/current",
                  { items: updated.slice(0, 300), lastUpdated: new Date().toISOString() },
                  { merge: true }
                );
                pushAction({
                  type: actionType,
                  title: purchasedFlag ? "Groceries Marked Purchased" : "Groceries Unchecked",
                  description: purchasedFlag
                    ? `Marked ${changedCount} items as bought`
                    : `Unchecked ${changedCount} items on groceries list`,
                  store: "groceries",
                  status: "success",
                });
              }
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
                const rawItemName = String(item.name || "");
                const aiEntry = Object.hasOwn(aiMap, rawItemName)
                  ? aiMap[rawItemName]
                  : fastClassifyFood(rawItemName, 1, "pcs", false);
                const addQty = roundStockQty(aiEntry.quantity || 1);
                const addUnit = normalizePantryUnit(aiEntry.unit, "pcs");
                const resolvedName = (aiEntry.name || rawItemName).trim().slice(0, 120) || "Item";
                const resolvedCat =
                  item.category && item.category !== "Other" ? item.category : aiEntry.category;
                const idx = pantryItems.findIndex(
                  p =>
                    String(p?.name || "").toLowerCase().trim() === resolvedName.toLowerCase() ||
                    String(p?.name || "").toLowerCase().trim() === rawItemName.toLowerCase().trim()
                );
                if (idx >= 0) {
                  const existingUnit = normalizePantryUnit(pantryItems[idx].unit, addUnit);
                  const convertedQty = convertPantryQty(addQty, addUnit, existingUnit);
                  const delta = convertedQty !== null ? convertedQty : addQty;
                  pantryItems[idx] = {
                    ...pantryItems[idx],
                    quantity: roundStockQty((Number(pantryItems[idx].quantity) || 0) + delta),
                    unit: existingUnit,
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
                  { items: remainingGroc.slice(0, 300), lastUpdated: new Date().toISOString() },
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
              ? [...latestMenu.data.extractedData].slice(0, 14)
              : [];
            const dayIdx = extracted.findIndex(d => String(d?.day || "").toLowerCase().trim() === day.toLowerCase());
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
                  [mealType]: Array.isArray(actionData.dishes)
                    ? actionData.dishes.map(x => String(x || "").trim().slice(0, 120)).filter(Boolean).slice(0, 40)
                    : [],
                };
                changed = true;
                description = `Updated ${day} ${mealType} dishes in weekly mess schedule`;
              } else if (actionType === "ADD_MENU_ITEM" && actionData.dish) {
                const dish = String(actionData.dish).trim().slice(0, 120);
                if (dish && !currentDishes.some(d => d.toLowerCase().trim() === dish.toLowerCase())) {
                  extracted[dayIdx] = {
                    ...extracted[dayIdx],
                    [mealType]: [...currentDishes, dish].slice(0, 40),
                  };
                  changed = true;
                  title = "Dish Added to Mess Menu";
                  description = `Added "${dish}" to ${day} ${mealType}`;
                }
              } else if (actionType === "REMOVE_MENU_ITEM" && actionData.dish) {
                const dishLower = String(actionData.dish).toLowerCase().trim();
                const exactIdx = currentDishes.findIndex(d => d.toLowerCase().trim() === dishLower);
                const removeIdx =
                  exactIdx >= 0
                    ? exactIdx
                    : currentDishes.findIndex(d => dishLower && d.toLowerCase().includes(dishLower));
                if (removeIdx >= 0) {
                  const nextDishes = [...currentDishes];
                  nextDishes.splice(removeIdx, 1);
                  extracted[dayIdx] = {
                    ...extracted[dayIdx],
                    [mealType]: nextDishes,
                  };
                  changed = true;
                  title = "Dish Removed from Mess Menu";
                  description = `Removed "${actionData.dish}" from ${day} ${mealType}`;
                }
              }

              if (changed) {
                await db.setUserDoc(ctx, latestMenu.subPath, { extractedData: extracted.slice(0, 14) }, { merge: true });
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
            .slice(-365);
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
          const hasCal = actionData.calories !== undefined && actionData.calories !== null && Number.isFinite(cal);
          const hasProt = actionData.protein !== undefined && actionData.protein !== null && Number.isFinite(prot);
          const hasCarb = actionData.carbs !== undefined && actionData.carbs !== null && Number.isFinite(carb);
          const hasFat = actionData.fats !== undefined && actionData.fats !== null && Number.isFinite(fat);
          const overrides = {
            enabled: true,
            calories: Math.min(20000, Math.max(500, Math.round(hasCal ? cal : fallback.calories ?? 2000))),
            protein: Math.min(2000, Math.max(10, Math.round(hasProt ? prot : fallback.protein ?? 120))),
            carbs: Math.min(3000, Math.max(10, Math.round(hasCarb ? carb : fallback.carbs ?? 200))),
            fats: Math.min(1000, Math.max(10, Math.round(hasFat ? fat : fallback.fats ?? 60))),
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
        store: inferActionStore(actionType),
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
