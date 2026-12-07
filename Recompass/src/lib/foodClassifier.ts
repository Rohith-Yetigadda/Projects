import { FOOD_CATEGORIES, type ClassifiedFood, type FoodCategory } from "../types/pantry.js";

// Ephemeral in-memory session cache (no localStorage/database persistence)
const CLASSIFICATION_CACHE = new Map<string, ClassifiedFood>();

export function cacheFoodClassification(key: string, item: ClassifiedFood): void {
  CLASSIFICATION_CACHE.set(key.toLowerCase().trim(), item);
}

/**
 * Instant local parser & classifier (<1ms, 0 network delay).
 * Enables instant UI updates and server-side command classification without client roundtrips.
 */
export function fastClassifyFood(
  input: string,
  fallbackQty = 1,
  defaultUnit = "pcs"
): ClassifiedFood {
  const trimmed = input.trim();
  if (!trimmed) {
    return { name: "", category: "Other", quantity: fallbackQty, unit: defaultUnit };
  }

  const cached = CLASSIFICATION_CACHE.get(trimmed.toLowerCase());
  if (cached) {
    return {
      ...cached,
      quantity: fallbackQty !== 1 ? fallbackQty : cached.quantity,
      unit: defaultUnit !== "pcs" ? defaultUnit : cached.unit,
    };
  }

  let cleanName = trimmed;
  let parsedQty = fallbackQty;
  let parsedUnit = defaultUnit;

  const matchLeading = cleanName.match(
    /^(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams|kg|kgs|ml|l|ltr|litre|litres|pcs|piece|pieces|slice|slices|scoop|scoops|jar|jars|pack|packs|packet|packets|bottle|bottles|box|boxes|bowl|bowls|tbsp|tsp)\b\s*(?:of\s+)?(.*)$/i
  );
  if (matchLeading) {
    parsedQty = parseFloat(matchLeading[1]);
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
      parsedQty = parsedQty * 350;
      parsedUnit = "g";
    } else if (rawUnit.startsWith("bottle")) {
      parsedQty = parsedQty * 500;
      parsedUnit = "ml";
    } else {
      parsedUnit = "pcs";
    }
    cleanName = matchLeading[3].trim();
  }

  cleanName = cleanName.replace(/^[-,:.]+|[-,:.]+$/g, "").trim() || trimmed;
  const capitalized = cleanName
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");

  const lower = cleanName.toLowerCase();
  let category: FoodCategory = "Other";

  if (/\b(peanut butter|pb|mayo|mayonnaise|ketchup|tomato ketchup|jam|jams|marmalade|chocolate spread|nutella|hummus|cream cheese spread|spreads?)\b/.test(lower)) {
    category = "Spreads";
    if (parsedUnit === "pcs" && !matchLeading) {
      parsedUnit = "g";
      parsedQty = 350;
    }
  } else if (/\b(oats?|rolled oats?|instant oats?|steel cut|muesli|oatmeal|breakfast cereal|cornflakes?|rice|steamed rice|basmati|brown rice|wheat|flour|atta|maida|besan|sooji|rava|semolina|poha|chivda|quinoa|daliya|vermicelli|semiya|noodles?|maggi|pasta|macaroni|bread|brown bread|white bread|multigrain|loaf|roti|chapatis?|parathas?|kulcha|naan|dals?|moong|toor|masoor|urad|chana|rajma|chole|lentils?)\b/.test(lower)) {
    category = "Grains";
    if (parsedUnit === "pcs" && !matchLeading) {
      if (/bread|brown bread|white bread|multigrain|loaf/.test(lower)) {
        parsedUnit = "packs";
      } else if (/roti|chapatis?|parathas?|kulcha|naan/.test(lower)) {
        parsedUnit = "pcs";
      } else {
        parsedUnit = "g";
      }
    }
  } else if (/\b(eggs?|egg whites?|boiled eggs?|chickens?|chicken breast|chicken curry|butter chicken|fish|fishes?|tuna|salmon|mutton|prawns?|tofu|soya|soya chunks?|nutrela|nutri|meat)\b/.test(lower)) {
    category = "Protein";
    if (parsedUnit === "pcs" && !matchLeading) {
      parsedUnit = /egg/.test(lower) ? "pcs" : "g";
    }
  } else if (/\b(milks?|toned milk|skim milk|dairy|curds?|dahi|yogurt|cheese|paneer|cottage cheese|butter|ghee|cream|malai|chaas|buttermilk|lassis?)\b/.test(lower)) {
    category = "Dairy";
    if (parsedUnit === "pcs" && !matchLeading) {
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
    if (parsedUnit === "pcs" && !matchLeading) parsedUnit = "scoops";
  } else if (/\b(chilli|chilli powder|red chilli|mirchi|turmeric|haldi|jeera|cumin|coriander powder|dhania|garam masala|masala|black pepper|pepper|salt|black salt|rock salt|chaat masala|oregano|chilli flakes|paprika|cardamom|elaichi|clove|laung|cinnamon|dalchini|ginger garlic|mustard seeds|rai)\b/.test(lower)) {
    category = "Spices";
    if (parsedUnit === "pcs" && !matchLeading) parsedUnit = "g";
  } else if (/\b(oils?|olive oil|mustard oil|coconut oil|sunflower oil|vegetable oil|refined oil|sesame oil|cooking spray)\b/.test(lower)) {
    category = "Oils";
    if (parsedUnit === "pcs" && !matchLeading) parsedUnit = "ml";
  } else if (/\b(almonds?|badam|cashews?|kaju|walnuts?|akhrot|raisins?|kishmish|chia seeds?|flax seeds?|pumpkin seeds?|sunflower seeds?|mixed seeds?|dry fruits?|peanuts?|groundnuts?|biscuits?|cookies?|chips?|popcorn|chocolates?|energy bar|protein bar|honey)\b/.test(lower)) {
    category = "Snacks";
    if (parsedUnit === "pcs" && !matchLeading) {
      parsedUnit = /honey/.test(lower) ? "g" : /seeds|almonds|cashews|nuts/.test(lower) ? "g" : "packs";
    }
  } else if (/\b(bananas?|apples?|oranges?|papayas?|watermelons?|melons?|mangoes?|grapes?|guavas?|pineapples?|onions?|tomatoes?|potatoes?|aloo|pyaz|garlic|lahsun|ginger|adrak|spinach|palak|coriander|cilantro|mint|pudina|lemons?|nimbu|carrots?|cucumber|kheera|capsicum|shimla mirch|gobi|cauliflower|cabbage|matar|green peas|mushrooms?|vegetables?|veggies?|fruits?)\b/.test(lower)) {
    category = "Produce";
    if (parsedUnit === "pcs" && !matchLeading) {
      parsedUnit = /banana|apple|orange|lemon/.test(lower) ? "pcs" : "kg";
    }
  }

  const result: ClassifiedFood = {
    name: capitalized,
    category,
    quantity: parsedQty,
    unit: parsedUnit,
  };

  if (category !== "Other") {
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

  if (/\b(chicken|fish|egg|tuna|salmon|mutton|prawn|tofu|soya)\b/i.test(n)) {
    return "Protein";
  }

  if (/\b(peanut butter|pb|mayo|mayonnaise|ketchup|tomato ketchup|jam|jams|marmalade|chocolate spread|nutella|hummus|cream cheese spread|spreads?)\b/i.test(n)) {
    return "Spreads";
  }

  const matched = FOOD_CATEGORIES.find(cat => cat.toLowerCase() === c.toLowerCase());
  if (matched) {
    return matched;
  }

  return fastClassifyFood(name).category;
}
