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
import { cleanLoggedMealTitle, inferFoodPortionDefaults, parseQuantityMultiplier } from "../lib/portionClassifier.ts";
import type { ChatMessage, ChatSession } from "../types/chat.ts";
import type { MealPlan, SavedMenu } from "../types/menu.ts";
import type { DayLog, StapleMeal, UserProfile, WeightEntry } from "../types/nutrition.ts";
import type { GroceryItem, PantryItem, Recipe } from "../types/pantry.ts";

const DEMO_FLAG_KEY = "recompass_demo_mode";
const DEMO_STATE_STORAGE_KEY = "recompass_demo_state_v1";
let demoActiveMemoryFlag = false;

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

function hydrateDemoState(): DemoDatabaseState {
  try {
    if (typeof sessionStorage !== "undefined") {
      const saved = sessionStorage.getItem(DEMO_STATE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && parsed.profile && parsed.logs) {
          return parsed as DemoDatabaseState;
        }
      }
    }
  } catch {
    // Ignore storage parse error
  }
  return buildFreshDemoState();
}

function persistDemoState(state: DemoDatabaseState): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(DEMO_STATE_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota/disabled error
  }
}

let demoState: DemoDatabaseState = hydrateDemoState();

export function isDemoModeActive(): boolean {
  try {
    return demoActiveMemoryFlag || sessionStorage.getItem(DEMO_FLAG_KEY) === "true";
  } catch {
    return demoActiveMemoryFlag;
  }
}

export function isDemoUserId(uid?: string | null): boolean {
  return uid === DEMO_UID || isDemoModeActive();
}

export function activateDemoStore(): void {
  demoActiveMemoryFlag = true;
  demoState = buildFreshDemoState();
  try {
    sessionStorage.setItem(DEMO_FLAG_KEY, "true");
    persistDemoState(demoState);
  } catch {
    // Ignore storage errors
  }
}

export function deactivateDemoStore(): void {
  demoActiveMemoryFlag = false;
  demoState = buildFreshDemoState();
  try {
    sessionStorage.removeItem(DEMO_FLAG_KEY);
    sessionStorage.removeItem(DEMO_STATE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getDemoState(): DemoDatabaseState {
  if (typeof window !== "undefined" && isDemoModeActive()) {
    queueMicrotask(() => persistDemoState(demoState));
  }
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

function buildDemoFoodMacros(foodName: string, quantityStr = "") {
  const lower = foodName.toLowerCase();
  const mult = quantityStr ? parseQuantityMultiplier(quantityStr, foodName) : 1;
  let base = { calories: 185, protein: 7.5, carbs: 24, fats: 6.2 };

  if (/\b(egg\s*whites?)\b/.test(lower)) {
    base = { calories: 17, protein: 3.6, carbs: 0.2, fats: 0.1 };
  } else if (/\b(egg|eggs|omelette)\b/.test(lower)) {
    base = { calories: 78, protein: 6.3, carbs: 0.6, fats: 5.3 };
  } else if (/\b(black coffee|green tea|americano|water)\b/.test(lower)) {
    base = { calories: 2, protein: 0, carbs: 0.3, fats: 0 };
  } else if (/\b(whey|protein)\b/.test(lower)) {
    base = { calories: 120, protein: 24, carbs: 3, fats: 1.5 };
  } else if (/\b(paneer|chicken|soya|tofu|fish)\b/.test(lower)) {
    base = { calories: 255, protein: 18, carbs: 9, fats: 15.5 };
  } else if (/\b(dal|sambar|rajma|chole|kadhi)\b/.test(lower)) {
    base = { calories: 135, protein: 7.2, carbs: 19, fats: 3.4 };
  } else if (/\b(rice|biryani|pulao|khichdi)\b/.test(lower)) {
    base = { calories: 205, protein: 4.5, carbs: 42, fats: 2.1 };
  } else if (/\b(roti|chapati|phulka)\b/.test(lower)) {
    base = { calories: 95, protein: 3.1, carbs: 18.5, fats: 1.2 };
  } else if (/\b(paratha|naan|puri)\b/.test(lower)) {
    base = { calories: 225, protein: 5.2, carbs: 30, fats: 9.2 };
  } else if (/\b(curd|dahi|yogurt)\b/.test(lower)) {
    base = { calories: 65, protein: 3.5, carbs: 4.8, fats: 3.5 };
  } else if (/\b(milk|lassi|chaas|buttermilk)\b/.test(lower)) {
    base = { calories: 92, protein: 4.8, carbs: 7.2, fats: 4.5 };
  } else if (/\b(tea|chai|coffee)\b/.test(lower)) {
    base = { calories: 65, protein: 1.8, carbs: 9.5, fats: 2.2 };
  } else if (/\b(oats|poha|upma|muesli)\b/.test(lower)) {
    base = { calories: 215, protein: 6.8, carbs: 36, fats: 4.8 };
  } else if (/\b(banana|apple|fruit|watermelon|papaya)\b/.test(lower)) {
    base = { calories: 95, protein: 1.1, carbs: 24, fats: 0.3 };
  } else if (/\b(peanut butter|ghee|butter)\b/.test(lower)) {
    base = { calories: 96, protein: 3.8, carbs: 3.1, fats: 8.1 };
  } else if (/\b(gulab jamun|rasgulla|ladoo|jalebi|sweet)\b/.test(lower)) {
    base = { calories: 175, protein: 2.5, carbs: 29, fats: 5.5 };
  }

  return {
    calories: Math.max(base.calories <= 5 ? 0 : 10, Math.round(base.calories * mult)),
    protein: Math.round(base.protein * mult * 10) / 10,
    carbs: Math.round(base.carbs * mult * 10) / 10,
    fats: Math.round(base.fats * mult * 10) / 10,
  };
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
      const raw = String(payload?.foodName || "").trim();
      if (!raw || !/[\p{L}]{2,}/u.test(raw)) {
        return { error: "INVALID_FOOD" };
      }
      const macros = buildDemoFoodMacros(raw, raw);
      const displayTitle = cleanLoggedMealTitle(raw, true).toUpperCase() || raw.toUpperCase();
      return { name: displayTitle, ...macros };
    }

    case "classify_food_portion": {
      const name = String(payload?.foodName || "Dish");
      const profile = inferFoodPortionDefaults(name);
      return {
        ...profile,
        estimatedMacros: buildDemoFoodMacros(name, profile.defaultQuantity),
      };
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
          estimatedMacros: buildDemoFoodMacros(f, d.defaultQuantity),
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

    case "generate_recipes": {
      const diet = String(payload?.diet || "").toLowerCase().trim();
      const list = structuredClone(DEMO_RECIPES);
      if (diet === "veg" || diet === "vegetarian" || diet === "vegan") {
        const filtered = list.filter(
          r => !/\b(egg|eggs|chicken|fish|mutton|prawn)\b/i.test(`${r.title} ${r.ingredients.join(" ")}`)
        );
        return filtered.length > 0 ? filtered : list;
      }
      return list;
    }

    case "parse_and_classify_food":
      return fastClassifyFood(
        String(payload?.input || ""),
        Number(payload?.fallbackQty) || 1,
        String(payload?.defaultUnit || "pcs"),
        false
      );

    case "batch_classify_grocery_pantry": {
      const items: string[] = Array.isArray(payload?.items) ? payload.items : [];
      const out: Record<string, any> = {};
      for (const item of items) out[item] = fastClassifyFood(item, 1, "pcs", false);
      return out;
    }

    case "extract_menu":
      return { menu: structuredClone(DEMO_WEEKLY_MENU) };

    case "chat": {
      const msg = String(payload?.message || "").toLowerCase();
      const hasImages = Array.isArray(payload?.images) && payload.images.length > 0;
      const wantsEggLog = /\b(log|add|ate|had)\b.*\beggs?\b/i.test(msg) && !/\bwhat\b|\bcheck\b|\bhow\b|\bshow\b/.test(msg);

      if (hasImages) {
        return {
          text: "Looking at your meal photo in **Demo Mode**: I matched **Dal Tadka** & **Chapati** against today's mess counter (~410 kcal, 16g protein). Sign up free for live Gemini Vision tray recognition!",
          actions: [],
          touchedStores: [],
          touchedDates: [],
        };
      }

      if (wantsEggLog) {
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

      if (msg.includes("protein")) {
        return {
          text: "In this sample sandbox you're at roughly **79g / 143g protein** so far—pair dinner's **Paneer Butter Masala** with a quick **Whey & Oats Shake** (or 2 boiled eggs) from your Pantry to cross 135g cleanly.",
          actions: [],
          touchedStores: [],
          touchedDates: [],
        };
      }

      if (msg.includes("dinner") || msg.includes("healthiest")) {
        return {
          text: "For today's dinner counter, skip extra butter oil on the naan/rice and prioritize **2 chapatis + Paneer Butter Masala + Dal Fry + Green Salad** (~520 kcal, ~26g protein).",
          actions: [],
          touchedStores: [],
          touchedDates: [],
        };
      }

      if (msg.includes("gulab jamun") || msg.includes("calorie")) {
        return {
          text: "Yes! **1 piece of Gulab Jamun** is roughly **175 kcal** (29g C / 5.5g F). With ~1,140 kcal left in today's sample budget, it fits easily—just swap 1 ladle of rice at dinner to stay crisp on fat-loss macros.",
          actions: [],
          touchedStores: [],
          touchedDates: [],
        };
      }

      return {
        text: "You're exploring **Compass AI Demo Mode**! In your signed-in account, live Gemini AI reads your weekly mess menu, pantry stock, and daily logs, then executes verified server actions (`LOG_MEAL`, `ADD_PANTRY`, `TRANSFER_GROCERIES_TO_PANTRY`, goal updates).\n\nTry typing *\"Log 2 boiled eggs\"* here to test a demo action card, or sign up free anytime!",
        actions: [],
        touchedStores: [],
        touchedDates: [],
      };
    }

    default:
      return {};
  }
}
