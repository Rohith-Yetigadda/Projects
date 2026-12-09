import type { FoodPortionProfile, MacroTotals } from "../types/nutrition.js";

export interface CachedMacroEstimate extends MacroTotals {
  name?: string;
}

const PORTION_STORAGE_KEY = "recompass_portion_profiles_v1";
const MACRO_STORAGE_KEY = "recompass_macro_estimates_v2";
const LEGACY_MACRO_STORAGE_KEY = "recompass_macro_estimates_v1";
const MAX_LOCAL_CACHE_ENTRIES = 200;

function hydrateMap<T>(storageKey: string): Map<string, T> {
  const map = new Map<string, T>();
  try {
    if (typeof localStorage === "undefined") return map;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const pair of parsed.slice(-MAX_LOCAL_CACHE_ENTRIES)) {
        if (Array.isArray(pair) && typeof pair[0] === "string" && pair[1] && typeof pair[1] === "object") {
          map.set(pair[0], pair[1] as T);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return map;
}

function persistMap<T>(storageKey: string, map: Map<string, T>): void {
  try {
    if (typeof localStorage === "undefined") return;
    while (map.size > MAX_LOCAL_CACHE_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
    localStorage.setItem(storageKey, JSON.stringify(Array.from(map.entries())));
  } catch {
    // Ignore quota/private mode errors
  }
}

const PORTION_MEMORY_CACHE = hydrateMap<FoodPortionProfile>(PORTION_STORAGE_KEY);
const MACRO_MEMORY_CACHE = hydrateMap<CachedMacroEstimate>(MACRO_STORAGE_KEY);

export function clearPortionAndMacroCaches(): void {
  PORTION_MEMORY_CACHE.clear();
  MACRO_MEMORY_CACHE.clear();
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(PORTION_STORAGE_KEY);
      localStorage.removeItem(MACRO_STORAGE_KEY);
      localStorage.removeItem(LEGACY_MACRO_STORAGE_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function getCachedMacroEstimate(queryKey: string): CachedMacroEstimate | null {
  return MACRO_MEMORY_CACHE.get(queryKey.toLowerCase().trim()) || null;
}

export function setCachedMacroEstimate(queryKey: string, value: CachedMacroEstimate): void {
  const key = queryKey.toLowerCase().trim();
  if (!key) return;
  MACRO_MEMORY_CACHE.set(key, value);
  persistMap(MACRO_STORAGE_KEY, MACRO_MEMORY_CACHE);
}

export function setCachedPortionProfile(foodName: string, profile: FoodPortionProfile): void {
  const cleaned = cleanFoodName(foodName).toLowerCase();
  if (!cleaned) return;
  PORTION_MEMORY_CACHE.set(cleaned, profile);
  persistMap(PORTION_STORAGE_KEY, PORTION_MEMORY_CACHE);
  if (profile.estimatedMacros) {
    setCachedMacroEstimate(`${profile.defaultQuantity} ${cleaned}`, {
      ...profile.estimatedMacros,
      name: (profile.cleanName || cleaned).toUpperCase(),
    });
  }
}

const LEADING_PORTION_RE =
  /^(?:(?:half|quarter|one|two|three|four|five|\d+(?:\.\d+)?)\s*(?:pieces?|pcs?|nos?|slices?|cups?|mugs?|glasses?|bowls?|ladles?|paddles?|servings?|plates?|tbsp|tsp|scoops?|packs?|packets?|boxes?|ml|l|ltr|liters?|litres?|g|gm|gms|grams?|kg|kgs)\s*(?:of\s+)?)+/i;
const PAREN_PORTION_RE =
  /\s*\(\s*(?:~|approx\.?\s*)?(?:\d+(?:\.\d+)?|half|quarter)\s*(?:pc|pcs|nos?|piece|pieces|slice|slices|plate|plates|bowl|bowls|katori|cup|cups|mug|mugs|glass|glasses|ladle|ladles|paddle|paddles|serving|servings|scoop|scoops|tbsp|tsp|ml|l|ltr|liters?|litres?|g|gm|gms|grams?|kg|kgs|roti|rotis|chapati|chapatis|egg|eggs)?(?:\s*\([^)]*\))?\s*\)/gi;
const HYPHEN_PORTION_RE =
  /\s*[-–—]\s*(?:\d+(?:\.\d+)?|half|quarter)\s*(?:pc|pcs|nos?|piece|pieces|slice|slices|plate|plates|bowl|bowls|katori|cup|cups|mug|mugs|glass|glasses|ladle|ladles|paddle|paddles|serving|servings|scoop|scoops|tbsp|tsp|ml|l|ltr|g|gm|gms|grams?|kg)?$/i;
const TRAILING_UNIT_PORTION_RE =
  /\s+\d+(?:\.\d+)?\s*(?:pc|pcs|nos?|piece|pieces|slice|slices|plate|plates|bowl|bowls|katori|cup|cups|mug|mugs|glass|glasses|ladle|ladles|paddle|paddles|serving|servings|scoop|scoops|tbsp|tsp|ml|l|ltr|g|gm|gms|grams?|kg)$/i;

/**
 * Strips trailing/leading portion labels and annotations from mess dish names.
 */
export function cleanFoodName(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\s*\((?:limited|unlimited|special|extra)\)/gi, "")
    .replace(PAREN_PORTION_RE, "")
    .replace(LEADING_PORTION_RE, "")
    .replace(HYPHEN_PORTION_RE, "")
    .replace(TRAILING_UNIT_PORTION_RE, "")
    .replace(/^[-,:.]+|[-,:.]+$/g, "")
    .trim();
}

/**
 * Normalizes logged meal titles when quantity is stored separately so pills never
 * duplicate quantities beside names (e.g. "2 PIECES EGG WHITES" + "2 pieces" -> "EGG WHITES").
 */
export function cleanLoggedMealTitle(rawName: string, hasSeparateQuantity = true): string {
  let cleaned = cleanFoodName(rawName);
  if (!cleaned) return rawName.trim();
  if (!hasSeparateQuantity) return cleaned;

  const isCompound = /\b(?:and|with|plus|from)\b|[&+,]/i.test(cleaned);
  if (isCompound) return cleaned;

  const bareCountMatch = cleaned.match(
    /^(?:\d+(?:\.\d+)?|half|quarter|one|two|three|four|five)\s+([^\s\d].+)$/i
  );
  if (bareCountMatch) {
    const rest = bareCountMatch[1].trim();
    if (!/^(?:minute|minutes|min|sec|layer|tier|step|in[- ]?1)\b/i.test(rest)) {
      cleaned = rest;
    }
  }
  return cleaned;
}

/**
 * Clamps and validates macro numbers while preserving consistent fallback calorie math.
 */
export function sanitizeMacros(raw: {
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
}): MacroTotals {
  const finiteCal = Number.isFinite(Number(raw.calories)) ? Number(raw.calories) : 0;
  const finiteProt = Number.isFinite(Number(raw.protein)) ? Number(raw.protein) : 0;
  const finiteCarbs = Number.isFinite(Number(raw.carbs)) ? Number(raw.carbs) : 0;
  const finiteFats = Number.isFinite(Number(raw.fats)) ? Number(raw.fats) : 0;
  const calories = Math.min(20_000, Math.max(0, Math.round(finiteCal)));
  const protein = Math.min(10_000, Math.max(0, Math.round(finiteProt * 10) / 10));
  const carbs = Math.min(10_000, Math.max(0, Math.round(finiteCarbs * 10) / 10));
  const fats = Math.min(10_000, Math.max(0, Math.round(finiteFats * 10) / 10));
  const finalCals =
    calories > 0 ? calories : Math.min(20_000, Math.round(protein * 4 + carbs * 4 + fats * 9));

  return {
    calories: finalCals,
    protein,
    carbs,
    fats,
  };
}

/**
 * Converts descriptive mess utensil quantities ("2 ladles", "half cup", "250ml") to base multipliers.
 */
export function parseQuantityMultiplier(quantity: string, foodName = ""): number {
  const q = quantity.toLowerCase().trim();
  const f = cleanFoodName(foodName).toLowerCase().trim();
  if (!q) return 1.0;

  const mainText = q.replace(/\([^)]*\)/g, "").trim();

  // Check mixed or fractional quantities before keyword matching ("1 1/2 cups", "1/2 cup")
  const fracUnitMatch = mainText.match(
    /^(?:(\d+)\s+)?(\d+)\/(\d+)\s*(?:(big\s*mug)s?|(mug)s?|(plate)s?|(cup)s?|(tbsp)|(tsp)|[a-z]+)?\b/i
  );
  if (fracUnitMatch) {
    const whole = fracUnitMatch[1] ? parseFloat(fracUnitMatch[1]) : 0;
    const num = parseFloat(fracUnitMatch[2]);
    const den = parseFloat(fracUnitMatch[3]);
    if (den > 0 && Number.isFinite(whole + num / den)) {
      const baseQty = whole + num / den;
      if (fracUnitMatch[4]) return Math.round(baseQty * 2.0 * 100) / 100;
      if (fracUnitMatch[5] || fracUnitMatch[6]) return Math.round(baseQty * 1.67 * 100) / 100;
      if (fracUnitMatch[9]) return Math.round(baseQty * 0.33 * 100) / 100;
      return Math.round(baseQty * 100) / 100;
    }
  }

  // Handle "half mug" specifically before generic "half" match
  if (/\bhalf\s*mug\b/i.test(mainText)) return 0.83;
  if (/\b(?:half|0\.5|\b1\/2)\s*(?:ladle|paddle|glass|cup|serving|plate|piece|slice|scoop)?\b/i.test(mainText)) {
    return 0.5;
  }
  if (/\b(?:quarter|0\.25|\b1\/4)\b/i.test(mainText)) return 0.25;
  if (/small\s+(?:ladle|paddle|cup|portion|piece)/i.test(mainText)) return 0.65;
  if (/large\s+(?:ladle|paddle|glass|mug|portion|piece)|big\b/i.test(mainText)) return 1.5;

  const mulMatch = mainText.match(
    /^(\d+(?:\.\d+)?|\.\d+)\s*(?:(big\s*mug)s?|(mug)s?|(plate)s?|(cup)s?|(tbsp)|(tsp))\b/i
  );
  if (mulMatch) {
    const qtyNum = parseFloat(mulMatch[1]);
    if (!isNaN(qtyNum) && qtyNum > 0) {
      if (mulMatch[2]) return qtyNum * 2.0;
      if (mulMatch[3]) return qtyNum * 1.67;
      if (mulMatch[4]) return qtyNum * 1.67;
      if (mulMatch[5]) return qtyNum * 1.0;
      if (mulMatch[6]) return qtyNum * 1.0;
      if (mulMatch[7]) return qtyNum * 0.33;
    }
  }

  const isLadleLiquid = /\b(dal|sambar|rasam|curry|gravy|soup|chole|rajma|kadhi|curd|dahi|yogurt|raita)\b/.test(f);

  // Check metric weight/volume BEFORE generic countMatch so "30 ml" / "50 g" never return 30 / 50
  const explicitWeightOrVolMatch = mainText.match(
    /^(\d+(?:\.\d+)?|\.\d+)\s*(ml|l|ltr|liters?|litres?|g|gm|gms|grams?|kg)\b/i
  );
  if (explicitWeightOrVolMatch) {
    const val = parseFloat(explicitWeightOrVolMatch[1]);
    const unit = explicitWeightOrVolMatch[2].toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      if (unit === "ml") {
        return Math.max(0.1, Math.round((val / (isLadleLiquid ? 100 : 150)) * 100) / 100);
      }
      if (/^(l|ltr|liters?|litres?)$/.test(unit)) {
        return Math.max(0.1, Math.round(((val * 1000) / (isLadleLiquid ? 100 : 150)) * 100) / 100);
      }
      if (unit === "kg") {
        return Math.max(0.1, Math.round(((val * 1000) / 150) * 100) / 100);
      }
      return Math.max(0.1, Math.round((val / 150) * 100) / 100);
    }
  }

  const countMatch = mainText.match(
    /^(\d+(?:\.\d+)?|\.\d+)\s*(?:nos?|pcs?|pieces?|ladles?|paddles?|glasses?|cups?|mugs?|slices?|scoops?|rotis?|chapatis?|eggs?|servings?|plates?)?\b/
  );
  if (countMatch) {
    const count = parseFloat(countMatch[1]);
    if (!isNaN(count) && count > 0 && count <= 50) return count;
  }

  const mlMatch = q.match(/(\d+(?:\.\d+)?)\s*ml\b/);
  if (mlMatch) {
    const ml = parseFloat(mlMatch[1]);
    if (isLadleLiquid) {
      return Math.max(0.1, Math.round((ml / 100) * 100) / 100);
    }
    return Math.max(0.1, Math.round((ml / 150) * 100) / 100);
  }

  const gMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|grams)\b/);
  if (gMatch) {
    const g = parseFloat(gMatch[1]);
    return Math.max(0.1, Math.round((g / 150) * 100) / 100);
  }

  return 1.0;
}

export function isObsoleteProfile(
  p: FoodPortionProfile | null | undefined,
  foodName = ""
): boolean {
  if (!p || !p.presets || !Array.isArray(p.presets) || p.presets.length === 0) return true;
  if (p.category === "bowl") return true;
  if (p.presets.some(preset => /bowl|katori|half portion/i.test(preset))) return true;
  if (p.category === "portion" && p.presets.includes("half portion")) return true;
  if (p.presets.some(preset => /serving\s*\(~\d+g\)/i.test(preset))) return true;
  const lower = (foodName || p.cleanName || "").toLowerCase();
  if (/\b(rice|biryani|pulao|pulav|khichdi|fried rice)\b/.test(lower) && p.category !== "paddle") {
    return true;
  }
  if (/\b(dal|sambar|rasam|kadhi|curry|gravy)\b/.test(lower) && p.category !== "ladle") {
    return true;
  }
  if (/\b(milk|tea|chai|coffee|lassi|chaas|juice|shake)\b/.test(lower) && p.category !== "cup/mug") {
    return true;
  }
  return false;
}

/**
 * UI-only Mess Container Classifier (returns domain-appropriate mess utensil presets without fake macros).
 */
export function inferFoodPortionDefaults(foodName: string): FoodPortionProfile {
  const clean = cleanFoodName(foodName);
  const lower = clean.toLowerCase();

  if (
    /\b(milk|tea|chai|coffee|lassi|chaas|buttermilk|juice|shake|smoothie|badam milk|bournvita|horlicks|water)\b/.test(
      lower
    )
  ) {
    const isTeaOrCoffee = /\b(tea|chai|coffee)\b/.test(lower);
    return {
      cleanName: clean,
      category: "cup/mug",
      defaultQuantity: isTeaOrCoffee ? "1 cup (150ml)" : "1 mug (250ml)",
      presets: [
        "1 cup (150ml)",
        "1 mug (250ml)",
        "1 big mug (300ml)",
        "half cup (75ml)",
        "half mug (125ml)",
      ],
    };
  }

  if (
    /\b(dal|sambar|rasam|kadhi|curry|gravy|soup|shorba|saag|rajma|chole|chana masala|salan|korma|paneer butter masala|butter chicken|egg curry|chicken curry|mutton curry|fish curry)\b/.test(
      lower
    )
  ) {
    return {
      cleanName: clean,
      category: "ladle",
      defaultQuantity: "1 ladle (~100ml)",
      presets: [
        "1 ladle (~100ml)",
        "2 ladles (~200ml)",
        "3 ladles (~300ml)",
        "half ladle (~50ml)",
      ],
    };
  }

  if (/\b(rice|pulao|pulav|biryani|khichdi|fried rice|jeera rice|curd rice)\b/.test(lower)) {
    return {
      cleanName: clean,
      category: "paddle",
      defaultQuantity: "1 paddle (~150g)",
      presets: [
        "1 paddle (~150g)",
        "2 paddles (~300g)",
        "3 paddles (~450g)",
        "half paddle (~75g)",
      ],
    };
  }

  if (/\b(curd|dahi|raita|boondi raita|cucumber raita|yogurt)\b/.test(lower)) {
    return {
      cleanName: clean,
      category: "ladle",
      defaultQuantity: "1 ladle (~100ml)",
      presets: [
        "1 ladle (~100ml)",
        "2 ladles (~200ml)",
        "3 ladles (~300ml)",
        "half ladle (~50ml)",
      ],
    };
  }

  if (
    /\b(roti|rotis|chapati|chapatis|phulka|phulkas|paratha|parathas|naan|naans|puri|puris|poori|pooris|bhatura|bhature|kulcha|kulchas|idli|idlis|dosa|dosas|uttapam|vada|vadas|egg|eggs|boiled egg|boiled eggs|omelette|omlet|bread|toast|banana|bananas|apple|apples|orange|oranges|samosa|samosas|cutlet|cutlets|kachori|patties|puff|puffs|roll|rolls|sandwich|sandwiches|biscuit|biscuits|cookie|cookies|gulab jamun|rasgulla|laddu|ladoo|jalebi|barfi|sweet|sweets)\b/.test(
      lower
    )
  ) {
    const isMultiDefault =
      /\b(roti|rotis|chapati|chapatis|phulka|phulkas|puri|puris|poori|pooris|idli|idlis|bread|toast)\b/.test(
        lower
      );
    return {
      cleanName: clean,
      category: "piece",
      defaultQuantity: isMultiDefault ? "2 pieces" : "1 piece",
      presets: ["1 piece", "2 pieces", "3 pieces", "4 pieces", "half piece"],
    };
  }

  if (/\b(watermelon|papaya|pineapple|melon|muskmelon|pizza)\b/.test(lower)) {
    return {
      cleanName: clean,
      category: "slice",
      defaultQuantity: "1 slice",
      presets: ["1 slice", "2 slices", "3 slices", "half slice"],
    };
  }

  if (/\b(butter|ghee|jam|pickle|achar|chutney|peanut butter|honey|sugar|sauce|mayo|mayonnaise)\b/.test(lower)) {
    return {
      cleanName: clean,
      category: "tbsp",
      defaultQuantity: "1 tbsp (~15g)",
      presets: ["1 tsp (~5g)", "1 tbsp (~15g)", "2 tbsp (~30g)", "half tsp"],
    };
  }

  if (/\b(whey|protein powder|scoop|creatine)\b/.test(lower)) {
    return {
      cleanName: clean,
      category: "scoop",
      defaultQuantity: "1 scoop (~30g)",
      presets: ["1 scoop (~30g)", "half scoop (~15g)", "2 scoops (~60g)"],
    };
  }

  return {
    cleanName: clean,
    category: "serving",
    defaultQuantity: "1 serving",
    presets: ["1 serving", "half serving", "2 servings", "3 servings"],
  };
}

/**
 * Parses custom food inputs such as "2 chapatis", "200ml milk", or compound inputs.
 */
export function parseCustomFoodInput(input: string): { foodName: string; quantity: string } {
  const trimmed = input.trim();
  if (!trimmed) return { foodName: "", quantity: "" };

  if (/\b(and|with|plus|from)\b|[&+,]/i.test(trimmed)) {
    return { foodName: trimmed, quantity: "" };
  }

  const match = trimmed.match(
    /^((?:\d+(?:\.\d+)?|half|quarter|one|two|three|four|five)\s*(?:nos?|pcs?|pieces?|ladles?|paddles?|glasses?|cups?|mugs?|servings?|plates?|slices?|scoops?|tbsp|tsp|ml|l|ltr|g|gm|gms|grams?|kg|rotis?|chapatis?|eggs?|packets?|boxes?))\s+(?:of\s+)?(.+)$/i
  );
  if (match) {
    const rawQty = match[1].trim();
    const rawDish = match[2].trim();
    let cleanQty = rawQty;
    if (/^\d+\s*(?:rotis?|chapatis?|eggs?)$/i.test(rawQty)) {
      cleanQty = rawQty.replace(/\b(?:rotis?|chapatis?|eggs?)\b/i, "pieces").trim();
    }
    return {
      foodName: rawDish,
      quantity: cleanQty,
    };
  }

  const numFoodMatch = trimmed.match(/^((?:\d+(?:\.\d+)?|\.\d+))\s+([^\s\d].+)$/u);
  if (numFoodMatch) {
    return {
      foodName: numFoodMatch[2].trim(),
      quantity: `${numFoodMatch[1]} pieces`,
    };
  }

  return { foodName: trimmed, quantity: "" };
}

export function getCachedPortionProfile(foodName: string): FoodPortionProfile | null {
  const key = cleanFoodName(foodName).toLowerCase();
  if (!key) return null;

  const mem = PORTION_MEMORY_CACHE.get(key);
  if (mem) {
    if (isObsoleteProfile(mem, key) || !mem.estimatedMacros) {
      PORTION_MEMORY_CACHE.delete(key);
    } else {
      return mem;
    }
  }
  return null;
}

export function getQuickPortionPresets(foodName: string): {
  category: string;
  defaultUnit: string;
  presets: string[];
} {
  const sanitizePresets = (presets: string[]) =>
    presets.map(p => p.replace(/\bserving\s*\(~\d+g\)/gi, "serving").trim());

  const cached = getCachedPortionProfile(foodName);
  if (cached) {
    return {
      category: cached.category,
      defaultUnit: cached.defaultQuantity.replace(/\bserving\s*\(~\d+g\)/gi, "serving").trim(),
      presets: sanitizePresets(cached.presets),
    };
  }
  const inferred = inferFoodPortionDefaults(foodName);
  return {
    category: inferred.category,
    defaultUnit: inferred.defaultQuantity.replace(/\bserving\s*\(~\d+g\)/gi, "serving").trim(),
    presets: sanitizePresets(inferred.presets),
  };
}
