export const ALLOWED_UNITS = [
  { value: "pcs", label: "pcs", desc: "pieces / items" },
  { value: "g", label: "g", desc: "grams" },
  { value: "ml", label: "ml", desc: "milliliters" },
  { value: "kg", label: "kg", desc: "kilograms" },
  { value: "l", label: "l", desc: "liters" },
  { value: "slices", label: "slices", desc: "bread/cheese" },
  { value: "packs", label: "packs", desc: "packets" },
  { value: "scoops", label: "scoops", desc: "protein/powders" },
  { value: "servings", label: "servings", desc: "portions" },
  { value: "tbsp", label: "tbsp", desc: "tablespoons (~15g)" },
  { value: "tsp", label: "tsp", desc: "teaspoons (~5g)" },
] as const;

export type AllowedUnit = (typeof ALLOWED_UNITS)[number]["value"];
