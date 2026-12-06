import { GoogleGenAI, type Interactions } from "@google/genai";
import fsSync from "fs";
import path from "path";

export const maxDuration = 60;

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "15mb",
    },
  },
};

type ModelCandidate = {
  model: string;
  thinkingLevel: "minimal" | "low" | "medium" | "high";
};

const FAST_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-flash-lite-latest", thinkingLevel: "minimal" },
  { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-3.1-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-3.6-flash", thinkingLevel: "minimal" },
  { model: "gemini-flash-latest", thinkingLevel: "low" },
  { model: "gemini-4-hydrogen", thinkingLevel: "low" },
];

const REASONING_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-flash-latest", thinkingLevel: "low" },
  { model: "gemini-4-hydrogen", thinkingLevel: "low" },
  { model: "gemini-3.6-flash", thinkingLevel: "low" },
  { model: "gemini-3.8-flash", thinkingLevel: "low" },
  { model: "gemini-flash-lite-latest", thinkingLevel: "low" },
  { model: "gemini-3.5-flash-lite", thinkingLevel: "low" },
];

const STICKY_TTL_MS = 6 * 60 * 60 * 1000;
let stickyFast: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;
let stickyReasoning: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;

function parseGeminiVersionScore(modelId: string): number {
  const m = modelId.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  if (!m) return 0;
  const major = Number(m[1]) || 0;
  const minor = Number(m[2]) || 0;
  return major * 100 + minor;
}

function isEligibleTextGenModel(modelId: string, supportedActions?: string[]): boolean {
  const id = modelId.toLowerCase();
  if (!id.startsWith("gemini-")) return false;
  if (/(embed|tts|image|nano-banana|omni|genie|veo|lyria|robotics|transcribe|decision|aqa|customtools)/.test(id)) {
    return false;
  }
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    return supportedActions.some(a => a === "generateContent" || a === "interactions");
  }
  return true;
}

async function discoverLiveCandidates(
  ai: GoogleGenAI,
  tier: "fast" | "reasoning",
  excludeModels: Set<string>
): Promise<ModelCandidate[]> {
  try {
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const scored: { model: string; score: number }[] = [];

    for await (const entry of pager) {
      const rawName = entry?.name || "";
      const id = rawName.replace(/^models\//, "").trim();
      if (!id || excludeModels.has(id)) continue;
      if (!isEligibleTextGenModel(id, entry?.supportedActions)) continue;

      const lower = id.toLowerCase();
      let score = parseGeminiVersionScore(lower) * 10;

      if (tier === "fast") {
        if (lower.includes("flash-lite-latest")) score += 800;
        else if (lower.includes("flash-lite")) score += 600;
        else if (lower.includes("flash")) score += 400;
        else if (lower.includes("hydrogen")) score += 350;
        else if (lower.includes("argon")) score += 250;
      } else {
        if (lower.includes("hydrogen")) score += 650;
        else if (lower.includes("flash-latest") && !lower.includes("lite")) score += 620;
        else if (lower.includes("flash") && !lower.includes("lite")) score += 600;
        else if (lower.includes("argon") || lower.includes("neon")) score += 500;
        else if (lower.includes("flash-lite")) score += 300;
      }

      if (/(preview|exp)/.test(lower)) score -= 40;
      scored.push({ model: id, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map(item => ({
      model: item.model,
      thinkingLevel: "low" as const,
    }));
  } catch (err: any) {
    console.warn("[compass] Live model discovery failed:", err?.message || err);
    return [];
  }
}

function getApiKey(): string {
  const envKey =
    process.env.AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY;
  if (envKey) return envKey.trim();
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fsSync.existsSync(envPath)) {
      const raw = fsSync.readFileSync(envPath, "utf8");
      const m = raw.match(/^AI_API_KEY=(.+)$/m);
      if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    // Ignore local .env fallback errors in serverless runtimes
  }
  return "";
}

function formatDietaryInstruction(diet?: string): string {
  switch ((diet || "").toLowerCase()) {
    case "veg":
    case "vegetarian":
      return "Vegetarian (STRICT: NO meat, chicken, fish, seafood, or eggs — dairy/paneer/plant proteins only)";
    case "eggetarian":
      return "Eggetarian (Vegetarian + eggs allowed; STRICT: NO meat, chicken, fish, or seafood)";
    case "vegan":
      return "Vegan (STRICT: 100% plant-based — NO meat, fish, eggs, milk, paneer, curd, ghee, butter, honey, or whey)";
    case "non_veg":
    case "non-veg":
      return "Non-Vegetarian (all proteins including chicken, eggs, fish, paneer, and pulses allowed)";
    default:
      return "Standard mixed / flexible diet";
  }
}

function extractInteractionText(interaction: Interactions.Interaction): string {
  if (interaction.output_text) return interaction.output_text;
  const steps = interaction.steps || [];
  const textParts: string[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.type === "model_output" && Array.isArray(step.content)) {
      const chunk = step.content
        .filter((c): c is Interactions.TextContent => c.type === "text" && typeof c.text === "string")
        .map(c => c.text)
        .join("");
      if (chunk) textParts.unshift(chunk);
    } else if (textParts.length > 0) {
      break;
    }
  }
  return textParts.join("");
}

function parseJsonResponse(rawText: string): any {
  const firstCurly = rawText.indexOf("{");
  const lastCurly = rawText.lastIndexOf("}");
  const firstSquare = rawText.indexOf("[");
  const lastSquare = rawText.lastIndexOf("]");

  let jsonStr = rawText.trim();
  if (firstCurly !== -1 && lastCurly !== -1 && (firstSquare === -1 || firstCurly < firstSquare)) {
    jsonStr = rawText.substring(firstCurly, lastCurly + 1);
  } else if (firstSquare !== -1 && lastSquare !== -1) {
    jsonStr = rawText.substring(firstSquare, lastSquare + 1);
  }

  return JSON.parse(jsonStr);
}

type InteractionInput = Interactions.Content | Array<Interactions.Content> | Array<Interactions.Step> | string;

async function invokeCandidate(
  ai: GoogleGenAI,
  candidate: ModelCandidate,
  params: {
    input: InteractionInput;
    systemInstruction?: string;
    schema?: { [k: string]: any };
    expectJson: boolean;
    maxOutputTokens?: number;
  },
  omitThinking = false
): Promise<{ outputText: string; usedThinking: ModelCandidate["thinkingLevel"] }> {
  const genConfig: Record<string, any> = {};
  if (!omitThinking) genConfig.thinking_level = candidate.thinkingLevel;
  if (params.maxOutputTokens) genConfig.max_output_tokens = params.maxOutputTokens;

  const interaction = await ai.interactions.create({
    model: candidate.model,
    input: params.input,
    store: false,
    ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
    ...(Object.keys(genConfig).length > 0 ? { generation_config: genConfig } : {}),
    ...(params.expectJson
      ? {
          response_format: {
            type: "text",
            mime_type: "application/json",
            ...(params.schema ? { schema: params.schema } : {}),
          },
        }
      : {}),
  });

  return {
    outputText: extractInteractionText(interaction),
    usedThinking: candidate.thinkingLevel,
  };
}

async function runInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    input: InteractionInput;
    systemInstruction?: string;
    schema?: { [k: string]: any };
    expectJson: boolean;
    maxOutputTokens?: number;
    tier: "fast" | "reasoning";
  }
): Promise<string> {
  const now = Date.now();
  const baseChain = params.tier === "reasoning" ? REASONING_CANDIDATES : FAST_CANDIDATES;
  const envOverride = (
    params.tier === "reasoning" ? process.env.AI_REASONING_MODEL : process.env.AI_FAST_MODEL
  )?.trim();

  const stickyEntry = params.tier === "reasoning" ? stickyReasoning : stickyFast;
  const activeSticky = stickyEntry && stickyEntry.expiresAt > now ? stickyEntry : null;

  const ordered: ModelCandidate[] = [];
  const seen = new Set<string>();
  const pushUnique = (c: ModelCandidate) => {
    if (!c.model || seen.has(c.model)) return;
    seen.add(c.model);
    ordered.push(c);
  };

  if (envOverride) {
    pushUnique({
      model: envOverride,
      thinkingLevel: params.tier === "fast" ? "minimal" : "low",
    });
  }
  if (activeSticky) {
    pushUnique({ model: activeSticky.model, thinkingLevel: activeSticky.thinkingLevel });
  }
  for (const c of baseChain) pushUnique(c);

  const tryCandidate = async (candidate: ModelCandidate): Promise<string> => {
    const saveSticky = (thinkingLevel: ModelCandidate["thinkingLevel"]) => {
      const nextSticky = {
        model: candidate.model,
        thinkingLevel,
        expiresAt: Date.now() + STICKY_TTL_MS,
      };
      if (params.tier === "reasoning") stickyReasoning = nextSticky;
      else stickyFast = nextSticky;
    };

    try {
      const { outputText, usedThinking } = await invokeCandidate(ai, candidate, params);
      saveSticky(usedThinking);
      return outputText;
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      // If a "-latest" alias or custom model rejects thinking_level="minimal", retry safely with "low" then default
      if (candidate.thinkingLevel === "minimal" && /thinking/i.test(msg)) {
        try {
          const { outputText } = await invokeCandidate(ai, { model: candidate.model, thinkingLevel: "low" }, params);
          saveSticky("low");
          return outputText;
        } catch (lowErr: any) {
          if (/thinking/i.test(String(lowErr?.message || lowErr || ""))) {
            const { outputText } = await invokeCandidate(ai, candidate, params, true);
            saveSticky("low");
            return outputText;
          }
          throw lowErr;
        }
      }
      if (/thinking/i.test(msg)) {
        const { outputText } = await invokeCandidate(ai, candidate, params, true);
        saveSticky(candidate.thinkingLevel);
        return outputText;
      }
      throw err;
    }
  };

  let lastErr: any = null;
  for (const candidate of ordered) {
    try {
      return await tryCandidate(candidate);
    } catch (err: any) {
      lastErr = err;
      console.warn(`[compass] Model ${candidate.model} (${candidate.thinkingLevel}) error:`, err?.message || err);
    }
  }

  // Self-healing fallback: query live Gemini catalog via ai.models.list() if all configured models failed
  const discovered = await discoverLiveCandidates(ai, params.tier, seen);
  for (const candidate of discovered) {
    try {
      return await tryCandidate(candidate);
    } catch (err: any) {
      lastErr = err;
      console.warn(`[compass] Discovered model ${candidate.model} error:`, err?.message || err);
    }
  }

  throw lastErr || new Error("All Gemini models unavailable");
}

const MENU_SCHEMA = {
  type: "object",
  properties: {
    menu: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "string" },
          breakfast: { type: "array", items: { type: "string" } },
          lunch: { type: "array", items: { type: "string" } },
          dinner: { type: "array", items: { type: "string" } },
        },
        required: ["day", "breakfast", "lunch", "dinner"],
      },
    },
  },
  required: ["menu"],
};

const MACRO_ESTIMATE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    calories: { type: "number" },
    protein: { type: "number" },
    carbs: { type: "number" },
    fats: { type: "number" },
    error: { type: "string" },
  },
};

const PORTION_PROFILE_SCHEMA = {
  type: "object",
  properties: {
    cleanName: { type: "string" },
    category: {
      type: "string",
      enum: ["ladle", "paddle", "cup/mug", "piece", "serving", "slice", "tbsp", "scoop"],
    },
    defaultQuantity: { type: "string" },
    presets: { type: "array", items: { type: "string" } },
    estimatedMacros: {
      type: "object",
      properties: {
        calories: { type: "number" },
        protein: { type: "number" },
        carbs: { type: "number" },
        fats: { type: "number" },
      },
      required: ["calories", "protein", "carbs", "fats"],
    },
    error: { type: "string" },
  },
  required: ["cleanName", "category", "defaultQuantity", "presets", "estimatedMacros"],
};

const BATCH_PORTIONS_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: PORTION_PROFILE_SCHEMA,
    },
  },
  required: ["items"],
};

const DAILY_GUIDANCE_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    advice: { type: "string" },
    suggestedCombo: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "string" },
          calories: { type: "number" },
          protein: { type: "number" },
          carbs: { type: "number" },
          fats: { type: "number" },
        },
        required: ["name", "quantity", "calories", "protein", "carbs", "fats"],
      },
    },
  },
  required: ["headline", "advice", "suggestedCombo"],
};

const RECIPES_SCHEMA = {
  type: "object",
  properties: {
    recipes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          tag: { type: "string" },
          time: { type: "string" },
          method: { type: "string" },
          difficulty: { type: "string" },
          ingredients: { type: "array", items: { type: "string" } },
          pantryDeductions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                ingredientStr: { type: "string" },
                pantryItemName: { type: "string" },
                deductQuantity: { type: "number" },
                unit: { type: "string" },
              },
              required: ["ingredientStr", "pantryItemName", "deductQuantity", "unit"],
            },
          },
          instructions: { type: "array", items: { type: "string" } },
          hostelHack: { type: "string" },
          macros: {
            type: "object",
            properties: {
              calories: { type: "number" },
              protein: { type: "number" },
              carbs: { type: "number" },
              fats: { type: "number" },
            },
            required: ["calories", "protein", "carbs", "fats"],
          },
        },
        required: [
          "id",
          "title",
          "tag",
          "time",
          "method",
          "difficulty",
          "ingredients",
          "pantryDeductions",
          "instructions",
          "hostelHack",
          "macros",
        ],
      },
    },
  },
  required: ["recipes"],
};

const ANALYZE_PLATE_SCHEMA = {
  type: "object",
  properties: {
    error: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "string" },
          calories: { type: "number" },
          protein: { type: "number" },
          carbs: { type: "number" },
          fats: { type: "number" },
          matchedFromMenu: { type: "boolean" },
        },
        required: ["name", "quantity", "calories", "protein", "carbs", "fats"],
      },
    },
  },
  required: ["items"],
};

const PARSE_FOOD_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    category: {
      type: "string",
      enum: ["Protein", "Dairy", "Produce", "Grains", "Spreads", "Snacks", "Supplements", "Spices", "Oils", "Other"],
    },
    quantity: { type: "number" },
    unit: {
      type: "string",
      enum: ["pcs", "g", "ml", "kg", "l", "slices", "packs", "scoops", "servings", "tbsp", "tsp"],
    },
  },
  required: ["name", "category", "quantity", "unit"],
};

const BATCH_PANTRY_CLASSIFY_SCHEMA = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          input: { type: "string" },
          name: { type: "string" },
          category: {
            type: "string",
            enum: ["Protein", "Dairy", "Produce", "Grains", "Spreads", "Snacks", "Supplements", "Spices", "Oils", "Other"],
          },
          quantity: { type: "number" },
          unit: {
            type: "string",
            enum: ["pcs", "g", "ml", "kg", "l", "slices", "packs", "scoops", "servings", "tbsp", "tsp"],
          },
        },
        required: ["input", "name", "category", "quantity", "unit"],
      },
    },
  },
  required: ["entries"],
};

const MESS_UNITS_RULE = `MESS PORTION RULES (NEVER use "bowl" or "katori"):
- "ladle" (dal, curry, sambar, rasam, gravy, kadhi, soup, curd, raita): presets ["1 ladle (~100ml)","2 ladles (~200ml)","3 ladles (~300ml)","half ladle (~50ml)"], default "1 ladle (~100ml)"
- "paddle" (rice, biryani, pulao, khichdi): presets ["1 paddle (~150g)","2 paddles (~300g)","3 paddles (~450g)","half paddle (~75g)"], default "1 paddle (~150g)"
- "cup/mug" (milk, tea, coffee, chai, lassi, chaas, buttermilk, juice, shakes): presets ["1 cup (150ml)","1 mug (250ml)","1 big mug (300ml)","half cup (75ml)","half mug (125ml)"], default "1 cup (150ml)" or "1 mug (250ml)" for milk/shakes
- "piece" (chapati, roti, phulka, paratha, naan, puri, bhatura, idli, dosa, vada, egg, omelette, bread, banana, apple, samosa, cutlet, sweets): presets ["1 piece","2 pieces","3 pieces","4 pieces","half piece"], default "1 piece" (or "2 pieces" for rotis/chapatis/puris/idlis)
- "serving" (dry sabzi, bhurji, poha, upma, oats, noodles, pasta, salad, recipes): presets ["1 serving","half serving","2 servings","3 servings"], default "1 serving"
- "slice" (cut fruits, bread slices, pizza): presets ["half slice","1 slice","2 slices","3 slices","4 slices"], default "1 slice"
- "tbsp" (butter, ghee, peanut butter, jam, pickle, sugar, honey): presets ["1 tsp (~5g)","1 tbsp (~15g)","2 tbsp (~30g)","half tsp"], default "1 tbsp (~15g)"
- "scoop" (whey protein, ice cream, powders): presets ["1 scoop (~30g)","half scoop (~15g)","1.5 scoops (~45g)","2 scoops (~60g)"], default "1 scoop (~30g)"`;

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { action, payload } = req.body || {};

    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(500).json({ error: "AI API key not configured on server" });
    }

    const ai = new GoogleGenAI({ apiKey });

    let input: InteractionInput;
    let systemInstruction: string | undefined;
    let schema: { [k: string]: any } | undefined;
    let expectJson = true;
    let tier: "fast" | "reasoning" = "fast";
    let maxOutputTokens = 2048;

    switch (action) {
      case "chat": {
        expectJson = false;
        tier = "reasoning";
        maxOutputTokens = 4096;
        systemInstruction = payload?.context ? String(payload.context) : undefined;

        const history: any[] = Array.isArray(payload?.history) ? payload.history.slice(-24) : [];
        const currentContent: Interactions.Content[] = [
          { type: "text", text: `User: ${payload?.message || ""}` },
        ];

        if (Array.isArray(payload?.images)) {
          for (const img of payload.images) {
            if (img?.base64) {
              currentContent.push({
                type: "image",
                data: img.base64,
                mime_type: img.mimeType || "image/jpeg",
                resolution: "medium",
              });
            }
          }
        }

        if (history.length > 0) {
          const steps: Interactions.Step[] = history.map((msg: any) =>
            msg.role === "model"
              ? { type: "model_output", content: [{ type: "text", text: msg.text || "" }] }
              : { type: "user_input", content: [{ type: "text", text: msg.text || "" }] }
          );
          steps.push({ type: "user_input", content: currentContent });
          input = steps;
        } else {
          input = currentContent;
        }
        break;
      }

      case "extract_menu": {
        tier = "fast";
        maxOutputTokens = 8192;
        schema = MENU_SCHEMA;

        const prompt = `Extract the FULL WEEKLY MESS MENU from the provided image(s) or PDF.
RULES:
1. Strip ALL portion/quantity suffixes from dish names (e.g. "Banana - 1pc" -> "Banana", "Milk 200ml" -> "Milk", "Boiled Eggs (2)" -> "Boiled Eggs").
2. Extract all 7 days (Monday through Sunday) with Breakfast, Lunch, and Dinner arrays.
3. Title Case every food name cleanly (e.g. "Dal Tadka", "Aloo Gobi", "Steam Rice").`;

        const mediaContent: Interactions.Content[] = [{ type: "text", text: prompt }];
        for (const f of payload?.files || []) {
          if (!f?.base64) continue;
          if (f.mimeType === "application/pdf") {
            mediaContent.push({
              type: "document",
              data: f.base64,
              mime_type: "application/pdf",
              resolution: "medium",
            });
          } else {
            mediaContent.push({
              type: "image",
              data: f.base64,
              mime_type: f.mimeType || "image/jpeg",
              resolution: "high",
            });
          }
        }
        input = mediaContent;
        break;
      }

      case "estimate_macros": {
        tier = "fast";
        maxOutputTokens = 512;
        schema = MACRO_ESTIMATE_SCHEMA;
        const prompt = `Estimate realistic macronutrients for: "${payload?.foodName || ""}".
RULES:
1. "name": concise UPPERCASE title (e.g. "DAL MAKHANI", "2 EGGS & 1 BREAD").
2. Scale calories, protein, carbs, fats strictly in proportion to requested quantity/multi-item combo (e.g. 100ml milk ~65 kcal, 250ml milk ~165 kcal, 1 ladle ~100ml dal vs 2 ladles).
3. If purely gibberish/non-food (e.g. "asdfg123"), return {"error":"INVALID_FOOD","name":"","calories":0,"protein":0,"carbs":0,"fats":0}.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "classify_food_portion": {
        tier = "fast";
        maxOutputTokens = 768;
        schema = PORTION_PROFILE_SCHEMA;
        const prompt = `Classify this food item for a college student mess nutrition tracker: "${payload?.foodName || ""}".
${MESS_UNITS_RULE}
Return cleanName (Title Case, no quantity suffixes), category, defaultQuantity, presets (4-6 realistic mess presets), and accurate estimatedMacros for defaultQuantity.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "batch_classify_food_portions": {
        tier = "fast";
        maxOutputTokens = 4096;
        schema = BATCH_PORTIONS_SCHEMA;
        const foods: string[] = Array.isArray(payload?.foods) ? payload.foods : [payload?.foodName].filter(Boolean);
        const prompt = `Classify each food item with mess portion unit category, presets, defaultQuantity, and accurate estimatedMacros for 1 defaultQuantity.
FOODS: ${JSON.stringify(foods)}
${MESS_UNITS_RULE}
Include an item in "items" for every dish in FOODS with exact cleanName matching each dish.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "get_daily_guidance": {
        tier = "fast";
        maxOutputTokens = 1024;
        schema = DAILY_GUIDANCE_SCHEMA;
        const dietRule = formatDietaryInstruction(payload?.diet);
        const prompt = `You are Compass, an elite student fitness coach. Give a sharp 1-2 sentence meal strategy + up to 3 suggestedCombo items.
CONTEXT:
- Meal Slot: ${payload?.currentMeal || "lunch"}
- Strict Diet (ZERO violation): ${dietRule}
- Mess Menu: ${JSON.stringify(payload?.menuItems || [])}
- Remaining Budget: ${JSON.stringify(payload?.remaining || { calories: 500, protein: 30, carbs: 60, fats: 15 })}
- Goal: ${payload?.goal || "maintain"}
- Pantry: ${JSON.stringify(payload?.pantryItems || [])}
Recommend specific compliant menu/pantry items optimizing remaining protein inside remaining calories.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "generate_recipes": {
        tier = "reasoning";
        maxOutputTokens = 8192;
        schema = RECIPES_SCHEMA;
        const methodsStr =
          Array.isArray(payload?.methods) && payload.methods.length > 0
            ? payload.methods.join(", ")
            : payload?.method || "any hostel equipment";
        const skill = String(payload?.skillLevel || "intermediate");
        const pantryItemsList =
          Array.isArray(payload?.pantryItems) && payload.pantryItems.length > 0
            ? payload.pantryItems
            : Array.isArray(payload?.ingredients)
            ? payload.ingredients.map((name: string) => ({ name, unit: "pcs", quantity: 1 }))
            : [];
        const dietRule = formatDietaryInstruction(payload?.diet);

        const prompt = `Create 5-6 diverse, practical, appetizing hostel recipes tailored to this student.
PANTRY: ${JSON.stringify(pantryItemsList)}
STRICT DIET (zero violations): ${dietRule}
GOAL: ${payload?.goal || "healthy nutrition"}
EQUIPMENT: ${methodsStr}
SKILL: ${skill}

CULINARY & DEDUCTION RULES:
1. STRICT SWEET VS SAVORY: Never combine fresh fruits or sweet flavored oats/whey into savory egg/onion/spice dishes. Keep sweet & savory separate, normal, comforting recipes.
2. SELECT 3-6 natural ingredients per dish — do not dump the whole pantry into one meal.
3. APPLIANCE FIT: Only use Egg Boiler for boiled eggs; shakes/fruit bowls use No-Cook/Shaker; kettle for boiling water/oats/noodles; pan/induction for sauté/omelettes/toast.
4. Put concrete gear settings/timings inside instructions (e.g. wattage, heat, seconds/minutes).
5. "pantryDeductions" MUST match exact pantryItemName and unit from PANTRY:
   - protein powder ~30g (or 1 scoop), creatine ~5g, oil/butter 1tsp=5ml / 1tbsp=15ml, spices 1pinch=1g / 1tsp=3g, peanut butter 1tbsp=16g, oats/grains 50g or 0.05kg, milk 250ml or 0.5 pack, bread 2 slices or 0.12 packs, eggs 2 pcs.
6. Mix varieties: quick snack (<5m), 2 hearty protein mains, wrap/sandwich/toast, sweet protein craving, chef special.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "analyze_plate": {
        tier = "fast";
        maxOutputTokens = 2048;
        schema = ANALYZE_PLATE_SCHEMA;
        const mealSlot = payload?.mealType || "meal";
        const dayLabel = payload?.dayName || "today";
        const expectedMenuItems: string[] = Array.isArray(payload?.menuItems)
          ? payload.menuItems.filter((x: any) => typeof x === "string" && x.trim())
          : [];

        const menuContextBlock =
          expectedMenuItems.length > 0
            ? `ACTUAL MESS MENU FOR ${String(dayLabel).toUpperCase()} (${String(mealSlot).toUpperCase()}):
${JSON.stringify(expectedMenuItems)}
Compare EVERY visible food item independently against the menu above:
- Mixed plates are common: if a dish visually matches a menu dish, set "name" to that EXACT Title Case menu name and "matchedFromMenu": true.
- If a dish is clearly different / off-menu (eggs, fruit, outside dish, different curry), identify the ACTUAL dish and set "matchedFromMenu": false.`
            : `No mess menu exists for this slot — identify every visible dish accurately.`;

        const prompt = `Analyze this meal photo for "${mealSlot}".
${menuContextBlock}
RULES:
1. If NO food/meal/drink is visible (person, empty plate, room, document, object), return {"error":"NO_FOOD_DETECTED","items":[]}.
2. Identify each visible dish, realistic portion size using mess units (ladle + ml for dal/curry/curd, paddle + g for rice, serving for dry sabzi, piece for rotis/eggs/snacks, cup/mug + ml for drinks; NEVER use "bowl"), and realistic calories, protein, carbs, fats.`;

        const plateInput: Interactions.Content[] = [{ type: "text", text: prompt }];
        if (payload?.image) {
          plateInput.push({
            type: "image",
            data: payload.image,
            mime_type: payload.mimeType || "image/jpeg",
            resolution: "medium",
          });
        }
        input = plateInput;
        break;
      }

      case "parse_and_classify_food": {
        tier = "fast";
        maxOutputTokens = 256;
        schema = PARSE_FOOD_SCHEMA;
        const inferStock = Boolean(payload?.inferRealisticStock);
        const prompt = `Parse & classify pantry/grocery input: "${payload?.input || ""}".
RULES:
- Clean Title Case name.
- Composite meat/egg dishes like "Butter Chicken" -> "Protein" (not Dairy).
- quantity: ${
          inferStock
            ? `Extract explicit number if present; otherwise infer a standard retail stock pack size (e.g. Oats 500 g, Eggs 6 pcs, Milk 500 ml, Bread 1 packs, Peanut Butter 350 g, Paneer 200 g, Bananas 6 pcs, Spices 100 g, Oil 500 ml).`
            : `Numeric quantity from input, fallback ${payload?.fallbackQty || 1}.`
        }
- Never use "jar", "bottle", or uppercase "L".`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      case "batch_classify_grocery_pantry": {
        tier = "fast";
        maxOutputTokens = 2048;
        schema = BATCH_PANTRY_CLASSIFY_SCHEMA;
        const items: string[] = Array.isArray(payload?.items) ? payload.items : [];
        const prompt = `Convert each grocery entry into a pantry stock item with clean Title Case name, category, quantity, and unit.
ENTRIES: ${JSON.stringify(items)}
If no quantity is present, infer standard retail pack (Oats/Dal/Rice 500 g, Eggs 6 pcs, Milk/Oil 500 ml, Bread 1 packs, Paneer 200 g, Peanut Butter 350 g, Bananas 6 pcs, Whey 30 scoops, Spices 100 g). Return exact input string in each entry's "input" field.`;
        input = [{ type: "text", text: prompt }];
        break;
      }

      default:
        return res.status(400).json({ error: "Unknown action" });
    }

    const responseText = await runInteractionWithFallback(ai, {
      input,
      systemInstruction,
      schema,
      expectJson,
      maxOutputTokens,
      tier,
    });

    if (action === "chat") {
      return res.status(200).json({ text: responseText });
    }

    let responseData: any;
    try {
      responseData = parseJsonResponse(responseText);
    } catch {
      return res.status(200).json({ text: responseText, parseError: true, raw: responseText });
    }

    // Transform structured wrapper schemas into exact expected frontend shapes
    if (action === "generate_recipes") {
      const recipes = Array.isArray(responseData) ? responseData : responseData?.recipes || [];
      return res.status(200).json(recipes);
    }

    if (action === "batch_classify_food_portions") {
      const map: Record<string, any> = {};
      const itemsArr: any[] = Array.isArray(responseData?.items) ? responseData.items : [];
      for (const item of itemsArr) {
        if (item?.cleanName) {
          map[item.cleanName] = {
            category: item.category,
            defaultQuantity: item.defaultQuantity,
            presets: item.presets,
            estimatedMacros: item.estimatedMacros,
          };
        }
      }
      return res.status(200).json(map);
    }

    if (action === "batch_classify_grocery_pantry") {
      const map: Record<string, any> = {};
      const entriesArr: any[] = Array.isArray(responseData?.entries) ? responseData.entries : [];
      for (const entry of entriesArr) {
        if (entry?.input) {
          map[entry.input] = {
            name: entry.name,
            category: entry.category,
            quantity: entry.quantity,
            unit: entry.unit,
          };
        }
      }
      return res.status(200).json(map);
    }

    if (action === "estimate_macros" && responseData?.macronutrients && typeof responseData.macronutrients === "object") {
      const m = responseData.macronutrients;
      responseData.protein = m.protein_g ?? m.protein ?? responseData.protein;
      responseData.carbs = m.carbohydrates_g ?? m.carbs ?? responseData.carbs;
      responseData.fats = m.total_fat_g ?? m.fat_g ?? m.fat ?? m.fats ?? responseData.fats;
    }

    return res.status(200).json(responseData);
  } catch (error: any) {
    console.error("AI Error:", error);
    return res.status(500).json({ error: "Failed to process AI request", details: error?.message || String(error) });
  }
}
