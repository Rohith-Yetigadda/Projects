import { FOOD_CATEGORIES, type ClassifiedFood, type FoodCategory } from "../types/pantry.js";

// Ephemeral in-memory session cache (no localStorage/database persistence)
const CLASSIFICATION_CACHE = new Map<string, { name: string; category: FoodCategory; unit: string }>();

export function cacheFoodClassification(key: string, item: ClassifiedFood): void {
  CLASSIFICATION_CACHE.set(key.toLowerCase().trim(), {
    name: item.name,
    category: item.category,
    unit: item.unit,
  });
}

/**
 * Instant local parser & classifier (<1ms, 0 network delay).
 * Enables instant UI updates and server-side command classification without client roundtrips.
 */
export function fastClassifyFood(
  input: string,
  fallbackQty = 1,
  defaultUnit = "pcs",
  unitExplicitlyChosen = false
): ClassifiedFood {
  const trimmed = input.trim();
  const safeFallbackQty =
    Number.isFinite(fallbackQty) && fallbackQty >= 0 ? Math.min(100_000, fallbackQty) : 1;
  const safeDefaultUnit = (defaultUnit || "pcs").trim() || "pcs";

  if (!trimmed) {
    return { name: "", category: "Other", quantity: safeFallbackQty, unit: safeDefaultUnit };
  }

  let cleanName = trimmed;
  let parsedQty = safeFallbackQty;
  let parsedUnit = safeDefaultUnit;
  let hadInlineQuantity = false;

  const matchLeading = cleanName.match(
    /^((?:\d+(?:\.\d+)?|\.\d+))\s*(g|gm|gms|gram|grams|kg|kgs|ml|l|ltr|litre|litres|pcs|piece|pieces|slice|slices|scoop|scoops|jar|jars|pack|packs|packet|packets|bottle|bottles|box|boxes|bowl|bowls|tbsp|tsp)\b\s*(?:of\s+)?(.*)$/i
  );
  if (matchLeading) {
    const numVal = parseFloat(matchLeading[1]);
    if (Number.isFinite(numVal) && numVal >= 0) {
      hadInlineQuantity = true;
      parsedQty = Math.min(100_000, numVal);
      const rawUnit = matchLeading[2].toLowerCase();
      if (rawUnit.startsWith("g") && !rawUnit.startsWith("gar")) parsedUnit = "g";
      else if (rawUnit.startsWith("kg")) parsedUnit = "kg";
      else if (rawUnit === "ml") parsedUnit = "ml";
      else if (rawUnit.startsWith("l")) parsedUnit = "l";
      else if (rawUnit.startsWith("scoop")) parsedUnit = "scoops";
      else if (rawUnit.startsWith("pack")) parsedUnit = "packs";
      else if (rawUnit.startsWith("box")) parsedUnit = "box";
      else if (rawUnit.startsWith("slice")) parsedUnit = "slices";
      else if (rawUnit.startsWith("tbsp")) parsedUnit = "tbsp";
      else if (rawUnit.startsWith("tsp")) parsedUnit = "tsp";
      else if (rawUnit.startsWith("jar")) {
        parsedQty = Math.min(100_000, parsedQty * 350);
        parsedUnit = "g";
      } else if (rawUnit.startsWith("bottle")) {
        parsedQty = Math.min(100_000, parsedQty * 500);
        parsedUnit = "ml";
      } else {
        parsedUnit = "pcs";
      }
      cleanName = matchLeading[3].trim();
    }
  }

  cleanName = (cleanName.replace(/^[-,:.]+|[-,:.]+$/g, "").trim() || trimmed).slice(0, 120);
  const capitalized = cleanName
    .split(/\s+/)
    .map(w => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""))
    .filter(Boolean)
    .join(" ");

  const cacheHit = CLASSIFICATION_CACHE.get(trimmed.toLowerCase());
  if (cacheHit && !hadInlineQuantity) {
    return {
      name: capitalized || cacheHit.name,
      category: cacheHit.category,
      quantity: parsedQty,
      unit: unitExplicitlyChosen ? parsedUnit : parsedUnit !== "pcs" ? parsedUnit : cacheHit.unit,
    };
  }

  const lower = cleanName.toLowerCase();
  const shouldInferUnit = !unitExplicitlyChosen && parsedUnit === "pcs" && !hadInlineQuantity;
  let category: FoodCategory = "Other";

  if (/\b(peanut butter|pb|mayo|mayonnaise|ketchup|tomato ketchup|jam|jams|marmalade|chocolate spread|nutella|hummus|cream cheese spread|spreads?)\b/.test(lower)) {
    category = "Spreads";
    if (shouldInferUnit) {
      parsedUnit = "g";
      if (parsedQty === 1) parsedQty = 350;
    }
  } else if (/\b(oats?|rolled oats?|instant oats?|steel cut|muesli|oatmeal|breakfast cereal|cornflakes?|rice|steamed rice|basmati|brown rice|wheat|flour|atta|maida|besan|sooji|rava|semolina|poha|chivda|quinoa|daliya|vermicelli|semiya|noodles?|maggi|ramen|pasta|macaroni|bread|brown bread|white bread|multigrain|loaf|roti|chapatis?|parathas?|kulcha|naan|dals?|moong|toor|masoor|urad|chana|rajma|chole|lentils?)\b/.test(lower)) {
    category = "Grains";
    if (shouldInferUnit) {
      if (/\b(bread|brown bread|white bread|multigrain|loaf|maggi|noodles?|ramen)\b/.test(lower)) {
        parsedUnit = "packs";
      } else if (/\b(roti|chapatis?|parathas?|kulcha|naan)\b/.test(lower)) {
        parsedUnit = "pcs";
      } else {
        parsedUnit = "g";
      }
    }
  } else if (/\b(eggs?|egg whites?|boiled eggs?|chickens?|chicken breast|chicken curry|butter chicken|fish|fishes?|tuna|salmon|mutton|prawns?|tofu|soya chunks?|nutrela|nutri|meat)\b/.test(lower) && !/\b(egg noodles?|fish oil|soya sauce|soy sauce)\b/.test(lower)) {
    category = "Protein";
    if (shouldInferUnit) {
      parsedUnit = /egg/.test(lower) ? "pcs" : "g";
    }
  } else if (/\b(milks?|toned milk|skim milk|dairy|curds?|dahi|yogurt|cheese|paneer|cottage cheese|butter|ghee|cream|malai|chaas|buttermilk|lassis?)\b/.test(lower)) {
    category = "Dairy";
    if (shouldInferUnit) {
      parsedUnit = /milk|chaas|lassi/.test(lower)
        ? "ml"
        : /cheese/.test(lower)
        ? "slices"
        : /paneer|butter|ghee/.test(lower)
        ? "g"
        : "packs";
    }
  } else if (/\b(whey|protein powder|casein|creatine|multivitamin|fish oil|omega 3|bcaa|pre-workout|preworkout|electrolytes?|isolate)\b/.test(lower)) {
    category = "Supplements";
    if (shouldInferUnit) parsedUnit = "scoops";
  } else if (/\b(chilli|chilli powder|red chilli|mirchi|turmeric|haldi|jeera|cumin|coriander powder|dhania|garam masala|masala|black pepper|pepper|salt|black salt|rock salt|chaat masala|oregano|chilli flakes|paprika|cardamom|elaichi|clove|laung|cinnamon|dalchini|ginger garlic|mustard seeds|rai|soya sauce|soy sauce)\b/.test(lower)) {
    category = "Spices";
    if (shouldInferUnit) parsedUnit = "g";
  } else if (/\b(oils?|olive oil|mustard oil|coconut oil|sunflower oil|vegetable oil|refined oil|sesame oil|cooking spray)\b/.test(lower)) {
    category = "Oils";
    if (shouldInferUnit) parsedUnit = "ml";
  } else if (/\b(almonds?|badam|cashews?|kaju|walnuts?|akhrot|raisins?|kishmish|chia seeds?|flax seeds?|pumpkin seeds?|sunflower seeds?|mixed seeds?|dry fruits?|peanuts?|groundnuts?|biscuits?|cookies?|chips?|popcorn|chocolates?|energy bar|protein bar|honey)\b/.test(lower)) {
    category = "Snacks";
    if (shouldInferUnit) {
      parsedUnit = /honey/.test(lower) ? "g" : /seeds|almonds|cashews|nuts/.test(lower) ? "g" : "packs";
    }
  } else if (/\b(bananas?|apples?|oranges?|papayas?|watermelons?|melons?|mangoes?|grapes?|guavas?|pineapples?|onions?|tomatoes?|potatoes?|aloo|pyaz|garlic|lahsun|ginger|adrak|spinach|palak|coriander|cilantro|mint|pudina|lemons?|nimbu|carrots?|cucumber|kheera|capsicum|shimla mirch|gobi|cauliflower|cabbage|matar|green peas|mushrooms?|vegetables?|veggies?|fruits?)\b/.test(lower)) {
    category = "Produce";
    if (shouldInferUnit) {
      parsedUnit = /banana|apple|orange|lemon/.test(lower) ? "pcs" : "kg";
    }
  }

  const result: ClassifiedFood = {
    name: capitalized,
    category,
    quantity: parsedQty,
    unit: parsedUnit,
  };

  if (category !== "Other" && !unitExplicitlyChosen && !hadInlineQuantity) {
    cacheFoodClassification(trimmed, result);
  }

  return result;
}

/**
 * Automatically migrates legacy or misclassified food categories.
 */
export function migrateFoodCategory(name: string, currentCategory: string): FoodCategory {
  const n = (name || "").toLowerCase().trim();
  const c = (currentCategory || "").trim();

  if (
    !/\b(egg noodles?|fish oil|soya sauce|soy sauce)\b/i.test(n) &&
    /\b(chicken|fish|eggs?|egg whites?|tuna|salmon|mutton|prawns?|tofu|soya chunks?)\b/i.test(n)
  ) {
    return "Protein";
  }

  if (/\b(peanut butter|pb|mayo|mayonnaise|ketchup|tomato ketchup|jam|jams|marmalade|chocolate spread|nutella|hummus|cream cheese spread|spreads?)\b/i.test(n)) {
    return "Spreads";
  }

  const matched = FOOD_CATEGORIES.find(cat => cat.toLowerCase() === c.toLowerCase());
  if (matched && matched !== "Other") {
    return matched;
  }

  return fastClassifyFood(name).category;
}
