export const MESS_UNITS_RULE = `MESS PORTION RULES (NEVER use "bowl" or "katori"):
- "ladle" (dal, curry, sambar, rasam, gravy, kadhi, soup, curd, raita): presets ["1 ladle (~100ml)","2 ladles (~200ml)","3 ladles (~300ml)","half ladle (~50ml)"], default "1 ladle (~100ml)"
- "paddle" (rice, biryani, pulao, khichdi): presets ["1 paddle (~150g)","2 paddles (~300g)","3 paddles (~450g)","half paddle (~75g)"], default "1 paddle (~150g)"
- "cup/mug" (milk, tea, coffee, chai, lassi, chaas, buttermilk, juice, shakes): presets ["1 cup (150ml)","1 mug (250ml)","1 big mug (300ml)","half cup (75ml)","half mug (125ml)"], default "1 cup (150ml)" or "1 mug (250ml)" for milk/shakes
- "piece" (chapati, roti, phulka, paratha, naan, puri, bhatura, idli, dosa, vada, egg, omelette, bread, banana, apple, samosa, cutlet, sweets): presets ["1 piece","2 pieces","3 pieces","4 pieces","half piece"], default "1 piece" (or "2 pieces" for rotis/chapatis/puris/idlis)
- "serving" (dry sabzi, bhurji, poha, upma, oats, noodles, pasta, salad, recipes): presets ["1 serving","half serving","2 servings","3 servings"], default "1 serving"
- "slice" (cut fruits, bread slices, pizza): presets ["half slice","1 slice","2 slices","3 slices","4 slices"], default "1 slice"
- "tbsp" (butter, ghee, peanut butter, jam, pickle, sugar, honey): presets ["1 tsp (~5g)","1 tbsp (~15g)","2 tbsp (~30g)","half tsp"], default "1 tbsp (~15g)"
- "scoop" (whey protein, ice cream, powders): presets ["1 scoop (~30g)","half scoop (~15g)","1.5 scoops (~45g)","2 scoops (~60g)"], default "1 scoop (~30g)"`;

export function formatDietaryInstruction(diet?: string): string {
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

export const EXTRACT_MENU_PROMPT = `Extract the FULL WEEKLY MESS MENU from the provided image(s) or PDF.
RULES:
1. Strip ALL portion/quantity suffixes from dish names (e.g. "Banana - 1pc" -> "Banana", "Milk 200ml" -> "Milk", "Boiled Eggs (2)" -> "Boiled Eggs").
2. Extract all 7 days (Monday through Sunday) with Breakfast, Lunch, and Dinner arrays.
3. Title Case every food name cleanly (e.g. "Dal Tadka", "Aloo Gobi", "Steam Rice").`;

export const CHAT_PORTION_RULE = `MESS PORTION RULES (ALWAYS follow when recommending food quantities — NEVER use "bowl" or "katori"):
- Dal, curries, sambar, gravy, curd, raita, soup: always measure in "ladle" (~100ml per ladle) or "half ladle".
- Rice, biryani, pulao, khichdi: always measure in "paddle" (~150g per paddle) or "half paddle".
- Beverages/milk/chai/coffee/shakes: "cup" (150ml) or "mug" (250ml).
- Rotis, chapatis, eggs, idlis, dosas, fruits, sweets: "piece(s)".
- Dry sabzi, poha, upma, oats, salad: "serving".`;

export function buildEstimateMacrosPrompt(foodName: string): string {
  return `Estimate realistic macronutrients for: "${foodName}".
RULES:
1. "name": concise UPPERCASE dish name ONLY, WITHOUT leading/trailing counts, units, or parenthetical portions because portion size is displayed separately (e.g. "2 pieces Egg white" -> "EGG WHITE", "200ml Curd" -> "CURD", "1 ladle Dal Tadka" -> "DAL TADKA"). Only retain quantities when combining multiple distinct foods in one entry (e.g. "2 EGGS & 1 BREAD").
2. Scale calories, protein, carbs, fats strictly in proportion to the requested quantity/multi-item combo (e.g. 1 ladle dal ~100ml, 1 paddle rice ~150g, 1 cup 150ml, 1 mug 250ml, 1 chapati ~35-40g, 1 boiled egg ~50g).
3. If purely gibberish/non-food (e.g. "asdfg123"), return {"error":"INVALID_FOOD","name":"","calories":0,"protein":0,"carbs":0,"fats":0}.`;
}

export function buildClassifyPortionPrompt(foodName: string): string {
  return `Classify this food item for a college student mess nutrition tracker: "${foodName}".
${MESS_UNITS_RULE}
Return cleanName (Title Case, no quantity suffixes), category, defaultQuantity, presets (4-6 realistic mess presets), and accurate estimatedMacros for defaultQuantity.`;
}

export function buildBatchClassifyPortionsPrompt(foods: string[]): string {
  return `Classify each food item with mess portion unit category, presets, defaultQuantity, and accurate estimatedMacros for 1 defaultQuantity.
FOODS: ${JSON.stringify(foods)}
${MESS_UNITS_RULE}
Include an item in "items" for every dish in FOODS with exact cleanName matching each dish.`;
}

export function buildDailyGuidancePrompt(params: {
  currentMeal: string;
  diet?: string;
  menuItems: string[];
  remaining: { calories: number; protein: number; carbs: number; fats: number };
  goal?: string;
  pantryItems: string[];
}): string {
  const dietRule = formatDietaryInstruction(params.diet);
  return `You are Compass, an elite student fitness coach. Give a sharp 1-2 sentence meal strategy + up to 3 suggestedCombo items.
CONTEXT:
- Meal Slot: ${params.currentMeal}
- Strict Diet (ZERO violation): ${dietRule}
- Mess Menu: ${JSON.stringify(params.menuItems)}
- Remaining Budget: ${JSON.stringify(params.remaining)}
- Goal: ${params.goal || "maintain"}
- Pantry: ${JSON.stringify(params.pantryItems)}
${CHAT_PORTION_RULE}
Recommend specific compliant menu/pantry items optimizing remaining protein inside remaining calories using mess units (never "bowl"). Keep each suggestedCombo item's "name" as a clean dish title ONLY without quantity suffixes; put the portion string solely in "quantity".`;
}

export function buildGenerateRecipesPrompt(params: {
  pantryItemsList: any[];
  diet?: string;
  goal?: string;
  methodsStr: string;
  skill: string;
}): string {
  const dietRule = formatDietaryInstruction(params.diet);
  return `Create 4-5 diverse, practical, concise hostel recipes tailored to this student. Keep ingredient lines and steps crisp and scannable.
PANTRY: ${JSON.stringify(params.pantryItemsList)}
STRICT DIET (zero violations): ${dietRule}
GOAL: ${params.goal || "healthy nutrition"}
EQUIPMENT: ${params.methodsStr}
SKILL: ${params.skill}

CULINARY & DEDUCTION RULES:
1. STRICT SWEET VS SAVORY: Never combine fresh fruits or sweet flavored oats/whey into savory egg/onion/spice dishes. Keep sweet & savory separate, normal, comforting recipes.
2. SELECT 3-6 natural ingredients per dish — do not dump the whole pantry into one meal.
3. APPLIANCE FIT: Only use Egg Boiler for boiled eggs; shakes/fruit bowls use No-Cook/Shaker; kettle for boiling water/oats/noodles; pan/induction for sauté/omelettes/toast.
4. Put concrete gear settings/timings inside instructions (e.g. wattage, heat, seconds/minutes).
5. "pantryDeductions" MUST match exact pantryItemName and unit from PANTRY:
   - protein powder ~30g (or 1 scoop), creatine ~5g, oil/butter 1tsp=5ml / 1tbsp=15ml, spices 1pinch=1g / 1tsp=3g, peanut butter 1tbsp=16g, oats/grains 50g or 0.05kg, milk 250ml or 0.5 pack, bread 2 slices or 0.12 packs, eggs 2 pcs.
6. Mix varieties: quick snack (<5m), 2 hearty protein mains, wrap/sandwich/toast, sweet protein craving, chef special.`;
}

export function buildAnalyzePlatePrompt(params: {
  mealType?: string;
  dayName?: string;
  menuItems: string[];
}): string {
  const mealSlot = params.mealType || "meal";
  const dayLabel = params.dayName || "today";
  const menuContextBlock =
    params.menuItems.length > 0
      ? `ACTUAL MESS MENU FOR ${dayLabel.toUpperCase()} (${mealSlot.toUpperCase()}):
${JSON.stringify(params.menuItems)}
Compare EVERY visible food item independently against the menu above:
- Mixed plates are common: if a dish visually matches a menu dish, set "name" to that EXACT Title Case menu name and "matchedFromMenu": true.
- If a dish is clearly different / off-menu (eggs, fruit, outside dish, different curry), identify the ACTUAL dish and set "matchedFromMenu": false.`
      : `No mess menu exists for this slot — identify every visible dish accurately.`;

  return `Analyze this meal photo for "${mealSlot}".
${menuContextBlock}
RULES:
1. If NO food/meal/drink is visible (person, empty plate, room, document, object), return {"error":"NO_FOOD_DETECTED","items":[]}.
2. Identify each visible dish, keeping "name" a clean Title Case dish name WITHOUT quantities or parenthetical sizes (e.g. "Curd", "Chapati", NEVER "Curd (200ml)" or "2 Chapatis"), put the portion size in "quantity" using mess units (ladle + ml for dal/curry/curd, paddle + g for rice, serving for dry sabzi, piece for rotis/eggs/snacks, cup/mug + ml for drinks; NEVER use "bowl"), and realistic calories, protein, carbs, fats.`;
}

export function buildParseFoodPrompt(params: {
  input: string;
  inferRealisticStock?: boolean;
  fallbackQty?: number;
}): string {
  return `Parse & classify pantry/grocery input: "${params.input}".
RULES:
- Clean Title Case name.
- Composite meat/egg dishes like "Butter Chicken" -> "Protein" (not Dairy).
- quantity: ${
    params.inferRealisticStock
      ? `Extract explicit number if present; otherwise infer a standard retail stock pack size (e.g. Oats 500 g, Eggs 6 pcs, Milk 500 ml, Bread 1 packs, Peanut Butter 350 g, Paneer 200 g, Bananas 6 pcs, Spices 100 g, Oil 500 ml).`
      : `Numeric quantity from input, fallback ${params.fallbackQty ?? 1}.`
  }
- Never use "jar", "bottle", or uppercase "L".`;
}

export function buildBatchGroceryPantryPrompt(items: string[]): string {
  return `Convert each grocery entry into a pantry stock item with clean Title Case name, category, quantity, and unit.
ENTRIES: ${JSON.stringify(items)}
If no quantity is present, infer standard retail pack (Oats/Dal/Rice 500 g, Eggs 6 pcs, Milk/Oil 500 ml, Bread 1 packs, Paneer 200 g, Peanut Butter 350 g, Bananas 6 pcs, Whey 30 scoops, Spices 100 g). Return exact input string in each entry's "input" field.`;
}
