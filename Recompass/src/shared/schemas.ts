import { z } from "zod";

export const MealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snacks"]);
export const StapleMealSlotSchema = z.enum(["breakfast", "lunch", "dinner", "snacks", "any"]);

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const DateStrSchema = z
  .string()
  .refine(isValidCalendarDate, "Expected valid YYYY-MM-DD calendar date");

const SafeText = (max = 300) =>
  z
    .string()
    .max(max * 2 + 32)
    .trim()
    .min(1)
    .pipe(z.string().max(max));

const Base64Payload = (maxLen: number) =>
  z
    .string()
    .max(maxLen)
    .transform(v => {
      const t = v.trim();
      const idx = t.indexOf("base64,");
      return idx !== -1 ? t.slice(idx + 7).trim() : t;
    })
    .refine(v => v.length > 0 && /^[A-Za-z0-9+/=\r\n]+$/.test(v), {
      message: "Invalid base64 payload",
    });

const SafeImageMime = z
  .string()
  .trim()
  .min(3)
  .max(60)
  .refine(
    m => /^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/i.test(m),
    "Unsupported image MIME type"
  );

const SafeMenuMime = z
  .string()
  .trim()
  .min(3)
  .max(100)
  .refine(
    m => /^(?:image\/(jpeg|jpg|png|webp|gif|heic|heif)|application\/pdf)$/i.test(m.split(";")[0].trim()),
    "Unsupported menu file MIME type"
  );

export const CompassActionSchema = z.enum([
  "chat",
  "extract_menu",
  "estimate_macros",
  "classify_food_portion",
  "batch_classify_food_portions",
  "get_daily_guidance",
  "generate_recipes",
  "analyze_plate",
  "parse_and_classify_food",
  "batch_classify_grocery_pantry",
]);

export type CompassActionName = z.infer<typeof CompassActionSchema>;

const ChatImageSchema = z.object({
  base64: Base64Payload(8_000_000),
  mimeType: SafeImageMime.optional(),
});

const ChatHistoryItemSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().max(12_000).optional().default(""),
});

export const ChatPayloadSchema = z
  .object({
    message: z.string().max(6_000).optional().default(""),
    history: z.array(ChatHistoryItemSchema).max(30).optional().default([]),
    context: z.string().max(20_000).optional(),
    images: z.array(ChatImageSchema).max(4).optional().default([]),
    localDate: DateStrSchema.optional(),
    executeAgentActions: z.boolean().optional().default(true),
    currentWeightFallback: z.number().finite().min(0).max(500).optional(),
    customTargetsFallback: z
      .object({
        calories: z.number().finite().min(0).max(20_000).optional(),
        protein: z.number().finite().min(0).max(2_000).optional(),
        carbs: z.number().finite().min(0).max(3_000).optional(),
        fats: z.number().finite().min(0).max(1_000).optional(),
      })
      .optional(),
  })
  .refine(d => Boolean(d.message.trim()) || (Array.isArray(d.images) && d.images.length > 0), {
    message: "Provide a message or attach at least one image",
  });

export const ExtractMenuPayloadSchema = z.object({
  files: z
    .array(
      z.object({
        base64: Base64Payload(14_000_000),
        mimeType: SafeMenuMime,
      })
    )
    .min(1)
    .max(8),
});

export const EstimateMacrosPayloadSchema = z.object({
  foodName: SafeText(300),
});

export const ClassifyFoodPortionPayloadSchema = z.object({
  foodName: SafeText(200),
});

export const BatchClassifyPortionsPayloadSchema = z
  .object({
    foods: z.array(SafeText(160)).min(1).max(80).optional(),
    foodName: SafeText(160).optional(),
  })
  .refine(d => (Array.isArray(d.foods) && d.foods.length > 0) || Boolean(d.foodName), {
    message: "Provide at least one food item to classify",
  });

export const GetDailyGuidancePayloadSchema = z.object({
  currentMeal: z.enum(["breakfast", "lunch", "dinner", "snacks"]).optional().default("lunch"),
  menuItems: z.array(z.string().max(160)).max(60).optional().default([]),
  remaining: z
    .object({
      calories: z.number().finite().min(0).max(20_000),
      protein: z.number().finite().min(0).max(2_000),
      carbs: z.number().finite().min(0).max(3_000),
      fats: z.number().finite().min(0).max(1_000),
    })
    .optional(),
  goal: z.string().max(60).optional(),
  diet: z.string().max(60).optional(),
  pantryItems: z.array(z.string().max(160)).max(60).optional().default([]),
});

export const GenerateRecipesPayloadSchema = z
  .object({
    ingredients: z.array(SafeText(120)).max(80).optional(),
    pantryItems: z
      .array(
        z.object({
          id: z.string().max(120).optional(),
          name: SafeText(120),
          quantity: z.number().finite().min(0).max(100_000),
          unit: z.string().max(40),
          category: z.string().max(40).optional(),
        })
      )
      .max(80)
      .optional(),
    goal: z.string().max(100).optional(),
    diet: z.string().max(60).optional(),
    method: z.string().max(100).optional(),
    methods: z.array(z.string().max(100)).max(20).optional(),
    skillLevel: z.string().max(40).optional(),
  })
  .refine(
    d =>
      (Array.isArray(d.pantryItems) && d.pantryItems.length > 0) ||
      (Array.isArray(d.ingredients) && d.ingredients.length > 0),
    { message: "Provide pantryItems or ingredients to generate recipes" }
  );

export const AnalyzePlatePayloadSchema = z.object({
  image: Base64Payload(8_000_000),
  mimeType: SafeImageMime.optional(),
  mealType: MealTypeSchema.optional(),
  dayName: z.string().max(40).optional(),
  menuItems: z.array(z.string().max(160)).max(60).optional().default([]),
});

export const ParseClassifyFoodPayloadSchema = z.object({
  input: SafeText(200),
  fallbackQty: z.number().finite().min(0).max(100_000).optional(),
  defaultUnit: z.string().max(40).optional(),
  inferRealisticStock: z.boolean().optional(),
});

export const BatchClassifyGroceryPayloadSchema = z.object({
  items: z.array(SafeText(160)).min(1).max(80),
});

export const CompassRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("chat"), payload: ChatPayloadSchema }),
  z.object({ action: z.literal("extract_menu"), payload: ExtractMenuPayloadSchema }),
  z.object({ action: z.literal("estimate_macros"), payload: EstimateMacrosPayloadSchema }),
  z.object({ action: z.literal("classify_food_portion"), payload: ClassifyFoodPortionPayloadSchema }),
  z.object({ action: z.literal("batch_classify_food_portions"), payload: BatchClassifyPortionsPayloadSchema }),
  z.object({ action: z.literal("get_daily_guidance"), payload: GetDailyGuidancePayloadSchema }),
  z.object({ action: z.literal("generate_recipes"), payload: GenerateRecipesPayloadSchema }),
  z.object({ action: z.literal("analyze_plate"), payload: AnalyzePlatePayloadSchema }),
  z.object({ action: z.literal("parse_and_classify_food"), payload: ParseClassifyFoodPayloadSchema }),
  z.object({ action: z.literal("batch_classify_grocery_pantry"), payload: BatchClassifyGroceryPayloadSchema }),
]);

export type ValidatedCompassRequest = z.infer<typeof CompassRequestSchema>;

export const CompassCommandSchema = z.object({
  action: z.enum([
    "LOG_MEAL",
    "UPDATE_MEAL",
    "REMOVE_MEAL",
    "CLEAR_TODAY_LOGS",
    "LOG_DATE_MEAL",
    "REMOVE_DATE_MEAL",
    "CLEAR_DATE_LOGS",
    "ADD_STAPLE",
    "REMOVE_STAPLE",
    "LOG_STAPLE",
    "ADD_PANTRY",
    "CONSUME_PANTRY",
    "UPDATE_PANTRY",
    "REMOVE_PANTRY",
    "CLEAR_PANTRY",
    "RESTOCK_LOW_TO_GROCERIES",
    "ADD_GROCERIES",
    "REMOVE_GROCERIES",
    "CHECK_GROCERIES",
    "UNCHECK_GROCERIES",
    "CLEAR_GROCERIES",
    "TRANSFER_GROCERIES_TO_PANTRY",
    "UPDATE_MENU_ITEM",
    "ADD_MENU_ITEM",
    "REMOVE_MENU_ITEM",
    "UPDATE_GOAL",
    "UPDATE_WEIGHT",
    "UPDATE_PROFILE",
    "UPDATE_TARGETS",
    "RESET_TARGETS",
  ]),
  data: z.record(z.string(), z.any()).optional().default({}),
});

function extractClampedNumber(raw: unknown, max: number): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.max(0, Math.min(max, raw)) : 0;
  }
  if (typeof raw === "string") {
    const m = raw.trim().match(/-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) return Math.max(0, Math.min(max, n));
    }
  }
  return 0;
}

export function clampMacroRecord(data: Record<string, any>) {
  return {
    calories: Math.round(extractClampedNumber(data?.calories, 20_000)),
    protein: Math.round(extractClampedNumber(data?.protein, 10_000) * 10) / 10,
    carbs: Math.round(extractClampedNumber(data?.carbs, 10_000) * 10) / 10,
    fats: Math.round(extractClampedNumber(data?.fats, 10_000) * 10) / 10,
  };
}
