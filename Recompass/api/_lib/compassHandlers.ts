import type { Interactions } from "@google/genai";
import type { VerifiedUser } from "./auth.js";
import { executeCompassCommandsFromText } from "./agentExecutor.js";
import {
  createGeminiClient,
  getApiKey,
  parseJsonResponse,
  runInteractionWithFallback,
  type InteractionInput,
} from "./geminiClient.js";
import {
  ANALYZE_PLATE_SCHEMA,
  BATCH_PANTRY_CLASSIFY_SCHEMA,
  BATCH_PORTIONS_SCHEMA,
  DAILY_GUIDANCE_SCHEMA,
  MACRO_ESTIMATE_SCHEMA,
  MENU_SCHEMA,
  PARSE_FOOD_SCHEMA,
  PORTION_PROFILE_SCHEMA,
  RECIPES_SCHEMA,
} from "./schemas.js";
import {
  CHAT_PORTION_RULE,
  EXTRACT_MENU_PROMPT,
  buildAnalyzePlatePrompt,
  buildBatchClassifyPortionsPrompt,
  buildBatchGroceryPantryPrompt,
  buildClassifyPortionPrompt,
  buildDailyGuidancePrompt,
  buildEstimateMacrosPrompt,
  buildGenerateRecipesPrompt,
  buildParseFoodPrompt,
} from "./prompts/compassPrompts.js";
import type { ValidatedCompassRequest } from "../../src/shared/schemas.js";

function normalizeBase64Data(raw: string): string {
  const trimmed = String(raw || "").trim();
  const idx = trimmed.indexOf("base64,");
  return idx !== -1 ? trimmed.slice(idx + 7).trim() : trimmed;
}

function safeAssignLookup(map: Record<string, any>, key: string, val: any) {
  if (!key || key === "__proto__" || key === "constructor" || key === "prototype") return;
  Object.defineProperty(map, key, { value: val, enumerable: true, configurable: true, writable: true });
}
export interface HandlerHttpResult {
  status: number;
  body: Record<string, any> | any[];
}

export async function executeCompassAction(
  reqData: ValidatedCompassRequest,
  user: VerifiedUser
): Promise<HandlerHttpResult> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { status: 500, body: { error: "AI API key not configured on server" } };
  }

  const ai = createGeminiClient(apiKey);
  const { action, payload } = reqData;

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
      const clientContext = payload.context ? String(payload.context).trim() : "";
      systemInstruction = clientContext
        ? `${clientContext}\n\n${CHAT_PORTION_RULE}`
        : CHAT_PORTION_RULE;

      const history = payload.history.slice(-24);
      const currentContent: Interactions.Content[] = [
        { type: "text", text: `User: ${payload.message || ""}` },
      ];

      for (const img of payload.images) {
        const cleanB64 = normalizeBase64Data(img.base64);
        if (cleanB64) {
          currentContent.push({
            type: "image",
            data: cleanB64,
            mime_type: img.mimeType || "image/jpeg",
            resolution: "medium",
          });
        }
      }

      if (history.length > 0) {
        const steps: Interactions.Step[] = history.map(msg =>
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

      const mediaContent: Interactions.Content[] = [{ type: "text", text: EXTRACT_MENU_PROMPT }];
      for (const f of payload.files) {
        const cleanB64 = normalizeBase64Data(f.base64);
        const mime = (f.mimeType || "image/jpeg").toLowerCase();
        if (mime.includes("application/pdf")) {
          mediaContent.push({
            type: "document",
            data: cleanB64,
            mime_type: "application/pdf",
            processing: {
              type: "static",
              page_options: {
                content_layers: ["page_image"],
              },
            },
            resolution: "medium",
          });
        } else {
          mediaContent.push({
            type: "image",
            data: cleanB64,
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
      maxOutputTokens = 768;
      schema = MACRO_ESTIMATE_SCHEMA;
      input = [{ type: "text", text: buildEstimateMacrosPrompt(payload.foodName) }];
      break;
    }

    case "classify_food_portion": {
      tier = "fast";
      maxOutputTokens = 768;
      schema = PORTION_PROFILE_SCHEMA;
      input = [{ type: "text", text: buildClassifyPortionPrompt(payload.foodName) }];
      break;
    }

    case "batch_classify_food_portions": {
      tier = "fast";
      maxOutputTokens = 4096;
      schema = BATCH_PORTIONS_SCHEMA;
      const foods =
        Array.isArray(payload.foods) && payload.foods.length > 0
          ? payload.foods
          : payload.foodName
          ? [payload.foodName]
          : [];
      input = [{ type: "text", text: buildBatchClassifyPortionsPrompt(foods) }];
      break;
    }

    case "get_daily_guidance": {
      tier = "fast";
      maxOutputTokens = 1024;
      schema = DAILY_GUIDANCE_SCHEMA;
      input = [
        {
          type: "text",
          text: buildDailyGuidancePrompt({
            currentMeal: payload.currentMeal,
            diet: payload.diet,
            menuItems: payload.menuItems,
            remaining: payload.remaining || { calories: 500, protein: 30, carbs: 60, fats: 15 },
            goal: payload.goal,
            pantryItems: payload.pantryItems,
          }),
        },
      ];
      break;
    }

    case "generate_recipes": {
      tier = "reasoning";
      maxOutputTokens = 4096;
      schema = RECIPES_SCHEMA;
      const methodsStr =
        Array.isArray(payload.methods) && payload.methods.length > 0
          ? payload.methods.join(", ")
          : payload.method || "any hostel equipment";
      const pantryItemsList =
        Array.isArray(payload.pantryItems) && payload.pantryItems.length > 0
          ? payload.pantryItems
          : Array.isArray(payload.ingredients)
          ? payload.ingredients.map(name => ({ name, unit: "pcs", quantity: 1 }))
          : [];
      input = [
        {
          type: "text",
          text: buildGenerateRecipesPrompt({
            pantryItemsList,
            diet: payload.diet,
            goal: payload.goal,
            methodsStr,
            skill: payload.skillLevel || "intermediate",
          }),
        },
      ];
      break;
    }

    case "analyze_plate": {
      tier = "fast";
      maxOutputTokens = 2048;
      schema = ANALYZE_PLATE_SCHEMA;
      const expectedMenuItems = payload.menuItems.filter(x => typeof x === "string" && x.trim());
      input = [
        {
          type: "text",
          text: buildAnalyzePlatePrompt({
            mealType: payload.mealType,
            dayName: payload.dayName,
            menuItems: expectedMenuItems,
          }),
        },
        {
          type: "image",
          data: normalizeBase64Data(payload.image),
          mime_type: payload.mimeType || "image/jpeg",
          resolution: "medium",
        },
      ];
      break;
    }

    case "parse_and_classify_food": {
      tier = "fast";
      maxOutputTokens = 512;
      schema = PARSE_FOOD_SCHEMA;
      input = [
        {
          type: "text",
          text: buildParseFoodPrompt({
            input: payload.input,
            inferRealisticStock: payload.inferRealisticStock,
            fallbackQty: payload.fallbackQty,
          }),
        },
      ];
      break;
    }

    case "batch_classify_grocery_pantry": {
      tier = "fast";
      maxOutputTokens = 4096;
      schema = BATCH_PANTRY_CLASSIFY_SCHEMA;
      input = [{ type: "text", text: buildBatchGroceryPantryPrompt(payload.items) }];
      break;
    }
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
    if (!payload.executeAgentActions) {
      return { status: 200, body: { text: responseText, actions: [], touchedStores: [], touchedDates: [] } };
    }
    const execResult = await executeCompassCommandsFromText(responseText, {
      user,
      ai,
      localDate: payload.localDate,
      currentWeightFallback: payload.currentWeightFallback,
      customTargetsFallback: payload.customTargetsFallback,
    });
    return {
      status: 200,
      body: {
        text: execResult.cleanText || "Done!",
        actions: execResult.actions,
        touchedStores: execResult.touchedStores,
        touchedDates: execResult.touchedDates,
      },
    };
  }

  let responseData: any;
  try {
    responseData = parseJsonResponse(responseText);
  } catch {
    return {
      status: 502,
      body: { error: "Gemini returned malformed structured output. Please try again.", raw: responseText },
    };
  }

  if (action === "generate_recipes") {
    const recipes = Array.isArray(responseData) ? responseData : responseData?.recipes || [];
    return { status: 200, body: recipes };
  }

  if (action === "batch_classify_food_portions") {
    const requestedFoods =
      Array.isArray(payload.foods) && payload.foods.length > 0
        ? payload.foods
        : payload.foodName
        ? [payload.foodName]
        : [];
    const map: Record<string, any> = Object.create(null);
    const itemsArr: any[] = Array.isArray(responseData?.items) ? responseData.items : [];
    for (const item of itemsArr) {
      if (item?.cleanName) {
        const normalizedProfile = {
          category: item.category,
          defaultQuantity: item.defaultQuantity,
          presets: item.presets,
          estimatedMacros: item.estimatedMacros,
        };
        safeAssignLookup(map, String(item.cleanName), normalizedProfile);
        const matchedOrig = requestedFoods.find(
          f => f.toLowerCase().trim() === String(item.cleanName).toLowerCase().trim()
        );
        if (matchedOrig) {
          safeAssignLookup(map, matchedOrig, normalizedProfile);
        }
      }
    }
    return { status: 200, body: { ...map } };
  }

  if (action === "batch_classify_grocery_pantry") {
    const map: Record<string, any> = Object.create(null);
    const entriesArr: any[] = Array.isArray(responseData?.entries) ? responseData.entries : [];
    for (const entry of entriesArr) {
      if (entry?.input) {
        safeAssignLookup(map, String(entry.input), {
          name: entry.name,
          category: entry.category,
          quantity: entry.quantity,
          unit: entry.unit,
        });
      }
    }
    return { status: 200, body: { ...map } };
  }

  if (action === "estimate_macros" && responseData?.macronutrients && typeof responseData.macronutrients === "object") {
    const m = responseData.macronutrients;
    responseData.calories = m.calories ?? m.energy_kcal ?? responseData.calories;
    responseData.protein = m.protein_g ?? m.protein ?? responseData.protein;
    responseData.carbs = m.carbohydrates_g ?? m.carbs ?? responseData.carbs;
    responseData.fats = m.total_fat_g ?? m.fat_g ?? m.fat ?? m.fats ?? responseData.fats;
  }

  return { status: 200, body: responseData };
}
