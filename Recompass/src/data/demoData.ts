import { getLocalDateStr, getRecentDateStrings } from "../lib/dateUtils.ts";
import type { ChatMessage, ChatSession } from "../types/chat.ts";
import type { MealPlan } from "../types/menu.ts";
import type { DayLog, StapleMeal, UserProfile, WeightEntry } from "../types/nutrition.ts";
import type { GroceryItem, PantryItem, Recipe } from "../types/pantry.ts";

export const DEMO_UID = "demo-user";

export const DEMO_PROFILE: UserProfile = {
  name: "Arjun Sharma",
  email: "arjun.demo@recompass.campus",
  onboardingComplete: true,
  goal: "recomp",
  age: 20,
  weight: 71.5,
  height: 176,
  bodyFat: 18,
  gender: "male",
  activity: "moderate",
  diet: "eggetarian",
  cookingSkill: "intermediate",
  budget: "moderate",
  targetOverrides: { enabled: false },
  createdAt: "2026-01-10T08:00:00.000Z",
};

export const DEMO_WEEKLY_MENU: MealPlan[] = [
  {
    day: "Monday",
    breakfast: ["Masala Oats", "Boiled Eggs", "Banana", "Milk", "Tea"],
    lunch: ["Dal Tadka", "Jeera Rice", "Aloo Gobi", "Chapati", "Curd"],
    dinner: ["Paneer Butter Masala", "Dal Fry", "Steamed Rice", "Chapati", "Green Salad"],
  },
  {
    day: "Tuesday",
    breakfast: ["Poha", "Boiled Eggs", "Sprouts Salad", "Milk", "Coffee"],
    lunch: ["Rajma Masala", "Steamed Rice", "Bhindi Fry", "Chapati", "Buttermilk"],
    dinner: ["Egg Curry", "Dal Tadka", "Steamed Rice", "Chapati", "Pickle"],
  },
  {
    day: "Wednesday",
    breakfast: ["Idli", "Sambar", "Coconut Chutney", "Boiled Eggs", "Milk"],
    lunch: ["Chole Masala", "Pulao", "Boondi Raita", "Chapati", "Mix Salad"],
    dinner: ["Kadhai Paneer", "Soya Chunks Curry", "Steamed Rice", "Chapati", "Gulab Jamun"],
  },
  {
    day: "Thursday",
    breakfast: ["Aloo Paratha", "Curd", "Boiled Eggs", "Banana", "Tea"],
    lunch: ["Kadhi Pakoda", "Aloo Bhujia", "White Rice", "Chapati", "Butter Milk"],
    dinner: ["Dal Makhani", "Egg Bhurji", "Jeera Rice", "Chapati", "Mix Salad"],
  },
  {
    day: "Friday",
    breakfast: ["Upma", "Chutney", "Boiled Eggs", "Milk", "Bread Jam"],
    lunch: ["Sambar", "Mix Veg", "Steamed Rice", "Chapati", "Curd"],
    dinner: ["Matar Paneer", "Dal Tadka", "Steamed Rice", "Chapati", "Fruit Custard"],
  },
  {
    day: "Saturday",
    breakfast: ["Dosa", "Sambar", "Boiled Eggs", "Banana", "Coffee"],
    lunch: ["Khichdi", "Kadhi", "Aloo Chokha", "Chapati", "Curd"],
    dinner: ["Egg Biryani", "Mirchi Salan", "Raita", "Chapati", "Salad"],
  },
  {
    day: "Sunday",
    breakfast: ["Chole Bhature", "Boiled Eggs", "Milk", "Tea", "Apple"],
    lunch: ["Veg Pulao", "Dal Fry", "Paneer Tikka Masala", "Chapati", "Raita"],
    dinner: ["Dal Tadka", "Gobi Masala", "Steamed Rice", "Chapati", "Kheer"],
  },
];

export const DEMO_STAPLES: StapleMeal[] = [
  {
    id: "demo-staple-1",
    name: "Whey & Oats Morning Shake",
    recipe: "1 scoop whey + 50g rolled oats + 250ml toned milk",
    portionSize: "1 mug (300ml)",
    mealType: "breakfast",
    calories: 390,
    protein: 34,
    carbs: 44,
    fats: 8,
    createdAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "demo-staple-2",
    name: "Hostel Boiled Eggs (3 pcs)",
    recipe: "3 boiled whole eggs with black pepper & rock salt",
    portionSize: "3 pieces",
    mealType: "any",
    calories: 215,
    protein: 19,
    carbs: 2,
    fats: 15,
    createdAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "demo-staple-3",
    name: "Peanut Butter Protein Toast",
    recipe: "2 multigrain bread slices + 2 tbsp peanut butter",
    portionSize: "2 slices",
    mealType: "snacks",
    calories: 340,
    protein: 13,
    carbs: 31,
    fats: 18,
    createdAt: "2026-04-01T08:00:00.000Z",
  },
];

export const DEMO_PANTRY: PantryItem[] = [
  { id: "p-1", name: "Whey Protein Isolate", category: "Supplements", quantity: 24, unit: "scoops", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-2", name: "Rolled Oats", category: "Grains", quantity: 750, unit: "g", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-3", name: "Eggs", category: "Protein", quantity: 10, unit: "pcs", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-4", name: "Toned Milk", category: "Dairy", quantity: 1000, unit: "ml", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-5", name: "Peanut Butter", category: "Spreads", quantity: 280, unit: "g", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-6", name: "Multigrain Bread", category: "Grains", quantity: 1, unit: "packs", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-7", name: "Bananas", category: "Produce", quantity: 2, unit: "pcs", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-8", name: "Paneer", category: "Dairy", quantity: 200, unit: "g", updatedAt: "2026-04-01T09:00:00.000Z" },
  { id: "p-9", name: "Creatine Monohydrate", category: "Supplements", quantity: 45, unit: "scoops", updatedAt: "2026-04-01T09:00:00.000Z" },
];

export const DEMO_GROCERIES: GroceryItem[] = [
  { id: "g-1", name: "Ripe Bananas (6 pcs)", category: "Produce", purchased: false },
  { id: "g-2", name: "Brown Eggs Crate (12 pcs)", category: "Protein", purchased: false },
  { id: "g-3", name: "Greek Curd Cup", category: "Dairy", purchased: true },
  { id: "g-4", name: "Roasted Almonds (200g)", category: "Snacks", purchased: false },
];

export const DEMO_RECIPES: Recipe[] = [
  {
    id: "demo-rec-1",
    title: "Kettle High-Protein Oats Bowl",
    tag: "5-Min Power Breakfast",
    time: "5 mins",
    method: "Electric Kettle",
    difficulty: "Easy",
    ingredients: ["50g Rolled Oats", "250ml Toned Milk", "1 scoop Whey Protein Isolate", "1 Banana"],
    pantryDeductions: [
      { ingredientStr: "50g Rolled Oats", pantryItemName: "Rolled Oats", deductQuantity: 50, unit: "g" },
      { ingredientStr: "250ml Toned Milk", pantryItemName: "Toned Milk", deductQuantity: 250, unit: "ml" },
      { ingredientStr: "1 scoop Whey Protein Isolate", pantryItemName: "Whey Protein Isolate", deductQuantity: 1, unit: "scoops" },
    ],
    instructions: [
      "Boil 150ml water in your electric kettle and steep 50g rolled oats in a covered mug for 3 minutes.",
      "Stir in cold toned milk until creamy and warm (not boiling hot, so whey stays smooth).",
      "Whisk in 1 scoop Whey Protein Isolate and top with sliced banana.",
    ],
    hostelHack: "Never dump whey directly into boiling water or milk — let it cool for 60s so it never clumps.",
    macros: { calories: 470, protein: 36, carbs: 58, fats: 9 },
  },
  {
    id: "demo-rec-2",
    title: "Egg Boiler Masala Trio & Toast",
    tag: "Savory Recomp Fuel",
    time: "8 mins",
    method: "Egg Boiler",
    difficulty: "Easy",
    ingredients: ["3 Eggs", "2 slices Multigrain Bread", "Chaat Masala & Pepper"],
    pantryDeductions: [
      { ingredientStr: "3 Eggs", pantryItemName: "Eggs", deductQuantity: 3, unit: "pcs" },
    ],
    instructions: [
      "Fill egg boiler measuring cup to medium/hard mark and run a 7-minute steam cycle with 3 eggs.",
      "Peel warm eggs, slice lengthwise, and dust with black pepper and salt.",
      "Pair alongside toasted multigrain bread for steady pre-class energy.",
    ],
    hostelHack: "Drop boiled eggs straight into cold mug water for 45 seconds for effortless peeling.",
    macros: { calories: 365, protein: 24, carbs: 29, fats: 17 },
  },
  {
    id: "demo-rec-3",
    title: "Dorm PB & Whey Nightcap Shake",
    tag: "No-Cook Mass Closer",
    time: "3 mins",
    method: "No-Cook / Shaker",
    difficulty: "Easy",
    ingredients: ["1 scoop Whey Protein Isolate", "250ml Toned Milk", "16g Peanut Butter"],
    pantryDeductions: [
      { ingredientStr: "1 scoop Whey Protein Isolate", pantryItemName: "Whey Protein Isolate", deductQuantity: 1, unit: "scoops" },
      { ingredientStr: "250ml Toned Milk", pantryItemName: "Toned Milk", deductQuantity: 250, unit: "ml" },
      { ingredientStr: "16g Peanut Butter", pantryItemName: "Peanut Butter", deductQuantity: 16, unit: "g" },
    ],
    instructions: [
      "Add 250ml chilled milk to your shaker bottle.",
      "Drop 1 tbsp (16g) peanut butter and 1 scoop whey.",
      "Shake vigorously for 25 seconds until frothy.",
    ],
    hostelHack: "Add 3 ice cubes or cold water splash inside the shaker whisk ball to break up peanut butter effortlessly.",
    macros: { calories: 335, protein: 35, carbs: 16, fats: 13 },
  },
];

export function createDemoLogsByDate(): Record<string, DayLog> {
  const dates = getRecentDateStrings(7);
  const today = getLocalDateStr();
  const templates: Array<{ cal: number; pro: number; carb: number; fat: number }> = [
    { cal: 2120, pro: 132, carb: 235, fat: 64 },
    { cal: 2290, pro: 146, carb: 248, fat: 68 },
    { cal: 1980, pro: 128, carb: 215, fat: 59 },
    { cal: 2350, pro: 151, carb: 262, fat: 71 },
    { cal: 2190, pro: 141, carb: 240, fat: 65 },
    { cal: 2240, pro: 144, carb: 250, fat: 62 },
  ];

  const logs: Record<string, DayLog> = {};
  dates.forEach((d, idx) => {
    if (d === today) {
      const b = [
        {
          id: "demo-log-b1",
          name: "BOILED EGGS",
          quantity: "2 pieces",
          calories: 144,
          protein: 12.6,
          carbs: 1.1,
          fats: 9.8,
          loggedAt: new Date().toISOString(),
        },
        {
          id: "demo-log-b2",
          name: "MILK",
          quantity: "1 mug (250ml)",
          calories: 165,
          protein: 8.5,
          carbs: 12.5,
          fats: 8.8,
          loggedAt: new Date().toISOString(),
        },
      ];
      const l = [
        {
          id: "demo-log-l1",
          name: "DAL TADKA",
          quantity: "2 ladles (~200ml)",
          calories: 240,
          protein: 13.0,
          carbs: 32.0,
          fats: 6.5,
          loggedAt: new Date().toISOString(),
        },
        {
          id: "demo-log-l2",
          name: "CHAPATI",
          quantity: "2 pieces",
          calories: 210,
          protein: 7.0,
          carbs: 42.0,
          fats: 2.0,
          loggedAt: new Date().toISOString(),
        },
        {
          id: "demo-log-l3",
          name: "CURD",
          quantity: "1 ladle (~100ml)",
          calories: 72,
          protein: 4.0,
          carbs: 5.0,
          fats: 4.0,
          loggedAt: new Date().toISOString(),
        },
      ];
      const s = [
        {
          id: "demo-log-s1",
          name: "WHEY & OATS MORNING SHAKE",
          quantity: "1 mug (300ml)",
          calories: 390,
          protein: 34,
          carbs: 44,
          fats: 8,
          loggedAt: new Date().toISOString(),
        },
      ];
      const all = [...b, ...l, ...s];
      logs[d] = {
        date: d,
        breakfast: b,
        lunch: l,
        dinner: [],
        snacks: s,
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
    } else {
      const t = templates[idx % templates.length];
      logs[d] = {
        date: d,
        breakfast: [
          {
            id: `demo-${d}-b`,
            name: "MESS BREAKFAST COMBO",
            quantity: "1 serving",
            calories: Math.round(t.cal * 0.28),
            protein: Math.round(t.pro * 0.3),
            carbs: Math.round(t.carb * 0.3),
            fats: Math.round(t.fat * 0.28),
            loggedAt: "2026-04-01T08:30:00.000Z",
          },
        ],
        lunch: [
          {
            id: `demo-${d}-l`,
            name: "DAL, RICE & CHAPATIS",
            quantity: "1 serving",
            calories: Math.round(t.cal * 0.38),
            protein: Math.round(t.pro * 0.35),
            carbs: Math.round(t.carb * 0.4),
            fats: Math.round(t.fat * 0.36),
            loggedAt: "2026-04-01T13:00:00.000Z",
          },
        ],
        dinner: [
          {
            id: `demo-${d}-d`,
            name: "PANEER / EGG DINNER",
            quantity: "1 serving",
            calories: Math.round(t.cal * 0.34),
            protein: Math.round(t.pro * 0.35),
            carbs: Math.round(t.carb * 0.3),
            fats: Math.round(t.fat * 0.36),
            loggedAt: "2026-04-01T20:00:00.000Z",
          },
        ],
        snacks: [],
        totals: { calories: t.cal, protein: t.pro, carbs: t.carb, fats: t.fat },
      };
    }
  });
  return logs;
}

export function createDemoWeights(): WeightEntry[] {
  const dates = getRecentDateStrings(14);
  return [
    { date: dates[0], weight: 72.3 },
    { date: dates[4], weight: 72.0 },
    { date: dates[9], weight: 71.7 },
    { date: dates[13], weight: 71.5 },
  ];
}

export const DEMO_CHAT_SESSIONS: ChatSession[] = [
  { id: "demo-session-1", title: "Evening Mess Dinner Plan", updatedAt: new Date() },
];

export const DEMO_CHAT_MESSAGES: Record<string, ChatMessage[]> = {
  "demo-session-1": [
    {
      id: "demo-msg-1",
      role: "user",
      text: "Am I hitting my protein goal today? What should I pick at dinner?",
    },
    {
      id: "demo-msg-2",
      role: "model",
      text: "You're already at **79.1g protein** with roughly **60–65g protein** left for dinner! From today's mess dinner counter, go for the protein-heavy items first (2 ladles Paneer / Egg dish + 2 Chapatis + 1 ladle Dal) and pair a 1-scoop **Whey Protein** shaker afterward if you finish slightly short.",
      actions: [],
    },
  ],
};
