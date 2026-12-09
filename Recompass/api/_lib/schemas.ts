export const MENU_SCHEMA = {
  type: "object",
  properties: {
    menu: {
      type: "array",
      maxItems: 14,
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

export const MACRO_ESTIMATE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    calories: { type: "number" },
    protein: { type: "number" },
    carbs: { type: "number" },
    fats: { type: "number" },
    error: { type: "string" },
  },
  required: ["name", "calories", "protein", "carbs", "fats"],
};

export const PORTION_PROFILE_SCHEMA = {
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

export const BATCH_PORTIONS_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: PORTION_PROFILE_SCHEMA,
    },
  },
  required: ["items"],
};

export const DAILY_GUIDANCE_SCHEMA = {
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

export const RECIPES_SCHEMA = {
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

export const ANALYZE_PLATE_SCHEMA = {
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

export const PARSE_FOOD_SCHEMA = {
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
      enum: ["pcs", "g", "ml", "kg", "l", "slices", "packs", "scoops", "servings", "tbsp", "tsp", "box"],
    },
  },
  required: ["name", "category", "quantity", "unit"],
};

export const BATCH_PANTRY_CLASSIFY_SCHEMA = {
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
            enum: ["pcs", "g", "ml", "kg", "l", "slices", "packs", "scoops", "servings", "tbsp", "tsp", "box"],
          },
        },
        required: ["input", "name", "category", "quantity", "unit"],
      },
    },
  },
  required: ["entries"],
};
