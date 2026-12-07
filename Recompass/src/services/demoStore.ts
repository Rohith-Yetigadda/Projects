import {
  DEMO_CHAT_MESSAGES,
  DEMO_CHAT_SESSIONS,
  DEMO_GROCERIES,
  DEMO_PANTRY,
  DEMO_PROFILE,
  DEMO_RECIPES,
  DEMO_STAPLES,
  DEMO_UID,
  DEMO_WEEKLY_MENU,
  createDemoLogsByDate,
  createDemoWeights,
} from "../data/demoData.ts";
import { fastClassifyFood } from "../lib/foodClassifier.ts";
import { getLocalDateStr } from "../lib/dateUtils.ts";
import { inferFoodPortionDefaults } from "../lib/portionClassifier.ts";
import type { ChatMessage, ChatSession } from "../types/chat.ts";
import type { MealPlan, SavedMenu } from "../types/menu.ts";
import type { DayLog, StapleMeal, UserProfile, WeightEntry } from "../types/nutrition.ts";
import type { GroceryItem, PantryItem, Recipe } from "../types/pantry.ts";

const DEMO_FLAG_KEY = "recompass_demo_mode";

interface DemoDatabaseState {
  profile: UserProfile;
  menus: SavedMenu[];
  logs: Record<string, DayLog>;
  staples: StapleMeal[];
  pantry: PantryItem[];
  groceries: GroceryItem[];
  savedRecipes: Recipe[];
  customGear: string[];
  weights: WeightEntry[];
  sessions: ChatSession[];
  messages: Record<string, ChatMessage[]>;
}

function buildFreshDemoState(): DemoDatabaseState {
  return {
    profile: structuredClone(DEMO_PROFILE),
    menus: [
      {
        id: "demo-menu-1",
        startDate: getLocalDateStr(),
        status: "ready",
        uploadedAt: new Date().toISOString(),
        extractedData: structuredClone(DEMO_WEEKLY_MENU),
      },
    ],
    logs: createDemoLogsByDate(),
    staples: structuredClone(DEMO_STAPLES),
    pantry: structuredClone(DEMO_PANTRY),
    groceries: structuredClone(DEMO_GROCERIES),
    savedRecipes: [structuredClone(DEMO_RECIPES[0])],
    customGear: ["Induction Cooktop"],
    weights: createDemoWeights(),
    sessions: structuredClone(DEMO_CHAT_SESSIONS),
    messages: structuredClone(DEMO_CHAT_MESSAGES),
  };
}

let demoState: DemoDatabaseState = buildFreshDemoState();

export function isDemoModeActive(): boolean {
  try {
    return sessionStorage.getItem(DEMO_FLAG_KEY) === "true";
  } catch {
    return false;
  }
}

export function isDemoUserId(uid?: string | null): boolean {
  return uid === DEMO_UID || isDemoModeActive();
}

export function activateDemoStore(): void {
  demoState = buildFreshDemoState();
  try {
    sessionStorage.setItem(DEMO_FLAG_KEY, "true");
  } catch {
    // Ignore storage errors
  }
}

export function deactivateDemoStore(): void {
  demoState = buildFreshDemoState();
  try {
    sessionStorage.removeItem(DEMO_FLAG_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getDemoState(): DemoDatabaseState {
  return demoState;
}

export function setDemoMenuData(extractedData: MealPlan[]): void {
  if (demoState.menus.length === 0) {
    demoState.menus = [
      {
        id: "demo-menu-1",
        startDate: getLocalDateStr(),
        status: "ready",
        uploadedAt: new Date().toISOString(),
        extractedData,
      },
    ];
  } else {
    demoState.menus[0] = { ...demoState.menus[0], extractedData };
  }
}

/**
 * Simulates /api/compass responses deterministically in Demo Mode so visitors
 * can explore all workflows offline without Firebase Auth or consuming Gemini quota.
 */
export function simulateDemoCompassResponse(action: string, payload: any): any {
  switch (action) {
    case "get_daily_guidance": {
      const meal = String(payload?.currentMeal || "lunch");
      const items: string[] = Array.isArray(payload?.menuItems) ? payload.menuItems : [];
      const remP = Math.round(Number(payload?.remaining?.protein) || 40);
      return {
        headline: `Smart ${meal.charAt(0).toUpperCase() + meal.slice(1)} Strategy (Demo)`,
        advice: `Focus on protein-dense picks from today's counter (${items.slice(0, 2).join(" & ") || "Dal & Paneer/Eggs"}) to close your ${remP}g protein target cleanly.`,
        suggestedCombo: items.slice(0, 2).map((name, idx) => ({
          name: name.toUpperCase(),
          quantity: idx === 0 ? "2 ladles (~200ml)" : "2 pieces",
          calories: idx === 0 ? 260 : 190,
          protein: idx === 0 ? 15 : 10,
          carbs: idx === 0 ? 22 : 28,
          fats: idx === 0 ? 11 : 4,
        })),
      };
    }

    case "estimate_macros": {
      const name = String(payload?.foodName || "CUSTOM MEAL").trim().toUpperCase();
      return { name, calories: 220, protein: 12, carbs: 24, fats: 8 };
    }

    case "classify_food_portion": {
      const name = String(payload?.foodName || "Dish");
      return inferFoodPortionDefaults(name);
    }

    case "batch_classify_food_portions": {
      const foods: string[] = Array.isArray(payload?.foods) ? payload.foods : [];
      const out: Record<string, any> = {};
      for (const f of foods) {
        const d = inferFoodPortionDefaults(f);
        out[f] = {
          category: d.category,
          defaultQuantity: d.defaultQuantity,
          presets: d.presets,
          estimatedMacros: d.estimatedMacros,
        };
      }
      return out;
    }

    case "analyze_plate": {
      const menuItems: string[] = Array.isArray(payload?.menuItems) ? payload.menuItems : [];
      const pickA = menuItems[0] || "Dal Tadka";
      const pickB = menuItems[1] || "Chapati";
      return {
        items: [
          {
            name: pickA,
            quantity: "2 ladles (~200ml)",
            calories: 245,
            protein: 13.5,
            carbs: 31,
            fats: 7,
            matchedFromMenu: menuItems.includes(pickA),
          },
          {
            name: pickB,
            quantity: "2 pieces",
            calories: 210,
            protein: 7,
            carbs: 42,
            fats: 2,
            matchedFromMenu: menuItems.includes(pickB),
          },
        ],
      };
    }

    case "generate_recipes":
      return structuredClone(DEMO_RECIPES);

    case "parse_and_classify_food":
      return fastClassifyFood(
        String(payload?.input || ""),
        Number(payload?.fallbackQty) || 1,
        String(payload?.defaultUnit || "pcs")
      );

    case "batch_classify_grocery_pantry": {
      const items: string[] = Array.isArray(payload?.items) ? payload.items : [];
      const out: Record<string, any> = {};
      for (const item of items) out[item] = fastClassifyFood(item, 1, "pcs");
      return out;
    }

    case "extract_menu":
      return { menu: structuredClone(DEMO_WEEKLY_MENU) };

    case "chat": {
      const msg = String(payload?.message || "").toLowerCase();
      if (msg.includes("log") || msg.includes("egg")) {
        const today = getLocalDateStr();
        const existing = demoState.logs[today] || { date: today, breakfast: [], lunch: [], dinner: [], snacks: [], totals: { calories: 0, protein: 0, carbs: 0, fats: 0 } };
        const entry = {
          id: Date.now().toString(),
          name: "BOILED EGGS",
          quantity: "2 pieces",
          calories: 144,
          protein: 12.6,
          carbs: 1.1,
          fats: 9.8,
          loggedAt: new Date().toISOString(),
        };
        const updatedSnacks = [...existing.snacks, entry];
        const all = [...existing.breakfast, ...existing.lunch, ...existing.dinner, ...updatedSnacks];
        demoState.logs[today] = {
          ...existing,
          snacks: updatedSnacks,
          totals: all.reduce(
            (a, i) => ({
              calories: Math.round(a.calories + i.calories),
              protein: Math.round((a.protein + i.protein) * 10) / 10,
              carbs: Math.round((a.carbs + i.carbs) * 10) / 10,
              fats: Math.round((a.fats + i.fats) * 10) / 10,
            }),
            { calories: 0, protein: 0, carbs: 0, fats: 0 }
          ),
        };
        return {
          text: "Logged **2 pieces of Boiled Eggs** (+144 kcal, +12.6g protein) into your Snacks slot in this interactive demo sandbox!",
          actions: [
            {
              id: "demo-act-" + Date.now(),
              type: "LOG_MEAL",
              title: "Meal Logged to Daily Intake (Demo)",
              description: "2 pieces of BOILED EGGS logged to Snacks (144 kcal • P: 12.6g)",
              store: "nutrition",
              status: "success",
              details: entry,
            },
          ],
          touchedStores: ["nutrition"],
          touchedDates: [today],
        };
      }
      return {
        text: "You're exploring **Compass AI Demo Mode**! In your live signed-in account, I read your full weekly mess menu, pantry stock, and daily logs, then execute real Firestore actions (`LOG_MEAL`, `ADD_PANTRY`, `TRANSFER_GROCERIES_TO_PANTRY`, goal updates) via verified Firebase tokens.\n\nTry typing *\"Log 2 boiled eggs\"* here to test an interactive demo action, or sign up free to connect live Gemini AI!",
        actions: [],
        touchedStores: [],
        touchedDates: [],
      };
    }

    default:
      return {};
  }
}
