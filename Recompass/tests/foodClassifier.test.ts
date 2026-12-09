import { describe, expect, it } from "vitest";
import { fastClassifyFood, migrateFoodCategory } from "@/lib/foodClassifier";
import { getStockStatus } from "@/lib/pantryHelpers";

describe("foodClassifier & pantryHelpers", () => {
  it("preserves explicit user units such as Maggi 3 pcs and infers packs rather than grams when unchosen", () => {
    const explicit = fastClassifyFood("Maggi", 3, "pcs", true);
    expect(explicit).toEqual({
      name: "Maggi",
      category: "Grains",
      quantity: 3,
      unit: "pcs",
    });

    const implicit = fastClassifyFood("Maggi", 3, "pcs", false);
    expect(implicit).toEqual({
      name: "Maggi",
      category: "Grains",
      quantity: 3,
      unit: "packs",
    });
  });

  it("extracts inline units and respects explicit vs default quantities", () => {
    expect(fastClassifyFood("500g Rolled Oats", 1, "pcs", false)).toEqual({
      name: "Rolled Oats",
      category: "Grains",
      quantity: 500,
      unit: "g",
    });

    expect(fastClassifyFood("Peanut Butter", 1, "pcs", false)).toEqual({
      name: "Peanut Butter",
      category: "Spreads",
      quantity: 350,
      unit: "g",
    });

    expect(fastClassifyFood("Peanut Butter", 2, "pcs", true)).toEqual({
      name: "Peanut Butter",
      category: "Spreads",
      quantity: 2,
      unit: "pcs",
    });
  });

  it("avoids false-positive Protein migration on Fish Oil, Egg Noodles, and Soya Sauce", () => {
    expect(migrateFoodCategory("Fish Oil", "Other")).toBe("Supplements");
    expect(migrateFoodCategory("Egg Noodles", "Grains")).toBe("Grains");
    expect(migrateFoodCategory("Soya Sauce", "Other")).toBe("Spices");
  });

  it("evaluates container and kg spread stock thresholds cleanly including explicit 0 threshold", () => {
    expect(
      getStockStatus({
        id: "pb-kg",
        name: "Peanut Butter",
        category: "Spreads",
        quantity: 0.5,
        unit: "kg",
      })
    ).toBe("in_stock");

    expect(
      getStockStatus({
        id: "jar-0",
        name: "Jam",
        category: "Spreads",
        quantity: 1,
        unit: "jar",
        lowStockThreshold: 0,
      })
    ).toBe("in_stock");

    expect(
      getStockStatus({
        id: "jar-1",
        name: "Jam",
        category: "Spreads",
        quantity: 1,
        unit: "jar",
        lowStockThreshold: 1,
      })
    ).toBe("low_stock");
  });
});
