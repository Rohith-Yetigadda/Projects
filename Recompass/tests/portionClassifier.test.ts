import { describe, expect, it } from "vitest";
import {
  cleanFoodName,
  cleanLoggedMealTitle,
  inferFoodPortionDefaults,
  isObsoleteProfile,
  parseCustomFoodInput,
  parseQuantityMultiplier,
  sanitizeMacros,
} from "@/lib/portionClassifier";

describe("portionClassifier", () => {
  it("strips hostel mess annotations while preserving trailing dish numbers like Paneer 65", () => {
    expect(cleanFoodName("2 pcs Paneer Tikka (Special)")).toBe("Paneer Tikka");
    expect(cleanFoodName("Aloo Paratha - 2 nos")).toBe("Aloo Paratha");
    expect(cleanFoodName("Boiled Egg (2)")).toBe("Boiled Egg");
    expect(cleanFoodName("Paneer 65")).toBe("Paneer 65");
    expect(cleanFoodName("Gobi 65")).toBe("Gobi 65");
    expect(cleanFoodName("Roti 2 pcs")).toBe("Roti");
  });

  it("parses quantity multipliers including mixed fractions, metric weights, and cup drinks", () => {
    expect(parseQuantityMultiplier("half ladle", "Dal Tadka")).toBe(0.5);
    expect(parseQuantityMultiplier("2 paddles", "Jeera Rice")).toBe(2);
    expect(parseQuantityMultiplier("1 mug (250ml)", "Milk")).toBeCloseTo(1.67, 2);
    expect(parseQuantityMultiplier("250ml", "Milk")).toBeCloseTo(1.67, 2);
    expect(parseQuantityMultiplier("half mug (125ml)", "Milk")).toBe(0.83);
    expect(parseQuantityMultiplier("1 1/2 cups", "Masala Chai")).toBe(1.5);
    expect(parseQuantityMultiplier("30 ml", "Dal Tadka")).toBe(0.3);
    expect(parseQuantityMultiplier("50 g", "Paneer")).toBe(0.33);
    expect(parseQuantityMultiplier("200ml", "Dal Fry")).toBe(2);
    expect(parseQuantityMultiplier("300g", "Paneer")).toBe(2);
  });

  it("parses custom food input including unicode names while keeping compound dishes intact", () => {
    expect(parseCustomFoodInput("2 chapatis")).toEqual({
      foodName: "chapatis",
      quantity: "2 pieces",
    });
    expect(parseCustomFoodInput("200ml toned milk")).toEqual({
      foodName: "toned milk",
      quantity: "200ml",
    });
    expect(parseCustomFoodInput("rice and dal")).toEqual({
      foodName: "rice and dal",
      quantity: "",
    });
    expect(parseCustomFoodInput("2 इडली")).toEqual({
      foodName: "इडली",
      quantity: "2 pieces",
    });
  });

  it("infers authentic Indian hostel mess utensil presets and rejects obsolete bowl/katori profiles", () => {
    const dal = inferFoodPortionDefaults("Dal Tadka");
    expect(dal.category).toBe("ladle");
    expect(dal.defaultQuantity).toContain("ladle");

    const rice = inferFoodPortionDefaults("Jeera Rice");
    expect(rice.category).toBe("paddle");

    const tea = inferFoodPortionDefaults("Masala Chai");
    expect(tea.category).toBe("cup/mug");

    expect(
      isObsoleteProfile(
        {
          cleanName: "Dal Tadka",
          category: "bowl",
          defaultQuantity: "1 bowl",
          presets: ["1 bowl", "1 katori"],
        },
        "Dal Tadka"
      )
    ).toBe(true);

    expect(isObsoleteProfile({ ...dal, estimatedMacros: { calories: 140, protein: 7, carbs: 18, fats: 4 } }, "Dal Tadka")).toBe(false);
  });

  it("sanitizes macro records, guards NaN/Infinity, and derives calories when omitted", () => {
    expect(sanitizeMacros({ calories: -50, protein: 25, carbs: 30, fats: 10 })).toEqual({
      calories: 310, // 25*4 + 30*4 + 10*9
      protein: 25,
      carbs: 30,
      fats: 10,
    });
    expect(sanitizeMacros({ calories: Infinity, protein: NaN, carbs: 20, fats: 5 })).toEqual({
      calories: 125,
      protein: 0,
      carbs: 20,
      fats: 5,
    });
  });

  it("strips duplicate quantity prefixes and parenthetical sizes from logged meal titles while keeping multi-item combos", () => {
    expect(cleanLoggedMealTitle("2 PIECES EGG WHITES", true)).toBe("EGG WHITES");
    expect(cleanLoggedMealTitle("2 EGG WHITES", true)).toBe("EGG WHITES");
    expect(cleanLoggedMealTitle("CURD (200ML)", true)).toBe("CURD");
    expect(cleanLoggedMealTitle("200ml Curd", true)).toBe("Curd");
    expect(cleanLoggedMealTitle("DAL TADKA (1 ladle (~100ml))", true)).toBe("DAL TADKA");
    expect(cleanLoggedMealTitle("2 EGGS & 1 BREAD", true)).toBe("2 EGGS & 1 BREAD");
    expect(cleanLoggedMealTitle("Paneer 65", true)).toBe("Paneer 65");
  });
});
