import { describe, expect, it } from "vitest";
import {
  applyPantryDeductions,
  calculateDeductionAmount,
  cleanIngredientName,
  getRecipePantryImpact,
  matchPantryItem,
  parseRecipeIngredient,
} from "@/lib/pantryDeduction";
import { getStockStatus } from "@/lib/pantryHelpers";
import type { PantryItem } from "@/types/pantry";

describe("pantryDeduction", () => {
  it("parses mixed fractions, simple fractions, and units from recipe lines", () => {
    expect(parseRecipeIngredient("1 1/2 tbsp Peanut Butter")).toEqual({
      raw: "1 1/2 tbsp Peanut Butter",
      quantity: 1.5,
      unit: "tbsp",
      name: "Peanut Butter",
    });
    expect(parseRecipeIngredient("1/2 cup Rolled Oats")).toEqual({
      raw: "1/2 cup Rolled Oats",
      quantity: 0.5,
      unit: "cup",
      name: "Rolled Oats",
    });
    expect(parseRecipeIngredient("250ml Toned Milk")).toEqual({
      raw: "250ml Toned Milk",
      quantity: 250,
      unit: "ml",
      name: "Toned Milk",
    });
  });

  it("cleans prep adjectives while preserving essential noun modifiers like powder", () => {
    expect(cleanIngredientName("fresh chopped red onion")).toBe("red onion");
    expect(cleanIngredientName("Whey Protein Powder")).toBe("Whey Protein Powder");
  });

  it("matches pantry items with plural normalization and handles unit conversions", () => {
    const oats: PantryItem = {
      id: "oats",
      name: "Rolled Oats",
      quantity: 1,
      unit: "kg",
      category: "Grains",
    };
    const whey: PantryItem = {
      id: "whey",
      name: "Whey Protein Powder",
      quantity: 900,
      unit: "g",
      category: "Supplements",
    };
    const bread: PantryItem = {
      id: "bread",
      name: "Whole Wheat Bread",
      quantity: 1,
      unit: "pack",
      category: "Bakery",
    };

    const matchOats = matchPantryItem("Rolled Oats", [oats, whey, bread]);
    expect(matchOats?.id).toBe("oats");

    // 100g from 1kg -> 0.1kg
    expect(calculateDeductionAmount(oats, 100, "g")).toBe(0.1);
    // 1 scoop whey -> 30g
    expect(calculateDeductionAmount(whey, 1, "scoop", "Whey Protein Powder")).toBe(30);
    // 2 slices from 1 pack (~16 slices) -> ~0.13 pack
    expect(calculateDeductionAmount(bread, 2, "slice", "Bread")).toBeCloseTo(0.13, 2);
  });

  it("computes recipe pantry impact and flags low-stock / depleted items after deduction", () => {
    const pantry: PantryItem[] = [
      { id: "1", name: "Rolled Oats", quantity: 1, unit: "kg", category: "Grains" },
      { id: "2", name: "Almond Milk", quantity: 1, unit: "l", category: "Dairy" },
      { id: "3", name: "Peanut Butter", quantity: 32, unit: "g", category: "Spreads" },
    ];

    const ingredients = ["900g Rolled Oats", "900ml Almond Milk", "2 tbsp Peanut Butter"];
    const impacts = getRecipePantryImpact(ingredients, pantry);
    expect(impacts).toHaveLength(3);
    expect(impacts.find(i => i.matchedItem?.id === "2")?.willBeLowStock).toBe(true);
    expect(impacts.find(i => i.matchedItem?.id === "3")?.willDeplete).toBe(true);

    const updatedPantry = applyPantryDeductions(pantry, impacts);

    const updatedOats = updatedPantry.find(p => p.id === "1")!;
    // 1kg - 0.9kg = 0.1kg -> auto-converted to 100g
    expect(updatedOats.unit).toBe("g");
    expect(updatedOats.quantity).toBe(100);

    const updatedMilk = updatedPantry.find(p => p.id === "2")!;
    // 1L - 0.9L = 0.1L -> auto-converted to 100ml (low_stock threshold <= 100ml)
    expect(updatedMilk.unit).toBe("ml");
    expect(updatedMilk.quantity).toBe(100);
    expect(getStockStatus(updatedMilk)).toBe("low_stock");

    const updatedPB = updatedPantry.find(p => p.id === "3")!;
    // 32g - 32g (2 tbsp * 16g peanut butter) = 0 -> depleted
    expect(updatedPB.quantity).toBe(0);
    expect(getStockStatus(updatedPB)).toBe("depleted");
  });

  it("handles leading decimals, non-mixed fractions, potato plurals, empty names, and 0-qty depletion without unit flipping", () => {
    expect(parseRecipeIngredient(".5 cup Oats")).toEqual({
      raw: ".5 cup Oats",
      quantity: 0.5,
      unit: "cup",
      name: "Oats",
    });
    expect(parseRecipeIngredient("12/20 cup Milk")).toEqual({
      raw: "12/20 cup Milk",
      quantity: 0.6,
      unit: "cup",
      name: "Milk",
    });
    expect(parseRecipeIngredient("2 boxes Pasta")).toEqual({
      raw: "2 boxes Pasta",
      quantity: 2,
      unit: "box",
      name: "Pasta",
    });

    const potato: PantryItem = { id: "pot", name: "Potato", quantity: 1, unit: "kg", category: "Produce" };
    const blank: PantryItem = { id: "blank", name: "   ", quantity: 1, unit: "pcs", category: "Other" };
    expect(matchPantryItem("2 potatoes", [blank, potato])?.id).toBe("pot");
    expect(calculateDeductionAmount(potato, 0, "g")).toBe(0);

    // 1kg minus 0.9999kg must round to 0 kg cleanly rather than flipping to "0 g"
    const depleted = applyPantryDeductions(
      [potato],
      [
        {
          ingredientStr: "1kg Potato",
          matchedItem: potato,
          deductQuantity: 0.9999,
          remainingQuantity: 0,
          deductedDisplay: "-1 kg",
          remainingDisplay: "depleted",
          statusBefore: "in_stock",
          statusAfter: "depleted",
          willBeLowStock: false,
          willDeplete: true,
          notInPantry: false,
        },
      ]
    );
    expect(depleted[0].quantity).toBe(0);
    expect(depleted[0].unit).toBe("kg");
  });
});
