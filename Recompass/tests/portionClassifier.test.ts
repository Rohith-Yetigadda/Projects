import { describe, expect, it } from "vitest";
import {
  cleanFoodName,
  inferFoodPortionDefaults,
  isObsoleteProfile,
  parseCustomFoodInput,
  parseQuantityMultiplier,
  sanitizeMacros,
} from "@/lib/portionClassifier";

describe("portionClassifier", () => {
  it("strips hostel mess annotations and leading/trailing counts cleanly", () => {
    expect(cleanFoodName("2 pcs Paneer Tikka (Special)")).toBe("Paneer Tikka");
    expect(cleanFoodName("Aloo Paratha - 2 nos")).toBe("Aloo Paratha");
    expect(cleanFoodName("Boiled Egg (2)")).toBe("Boiled Egg");
  });

  it("parses quantity multipliers across mess containers and weights", () => {
    expect(parseQuantityMultiplier("half ladle", "Dal Tadka")).toBe(0.5);
    expect(parseQuantityMultiplier("2 paddles", "Jeera Rice")).toBe(2);
    expect(parseQuantityMultiplier("1 mug (250ml)", "Milk")).toBeCloseTo(1.67, 2);
    expect(parseQuantityMultiplier("200ml", "Dal Fry")).toBe(2);
    expect(parseQuantityMultiplier("300g", "Paneer")).toBe(2);
  });

  it("parses custom food input into food name and quantity while keeping compound dishes intact", () => {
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

  it("sanitizes macro records and derives calories when omitted", () => {
    expect(sanitizeMacros({ calories: -50, protein: 25, carbs: 30, fats: 10 })).toEqual({
      calories: 310, // 25*4 + 30*4 + 10*9
      protein: 25,
      carbs: 30,
      fats: 10,
    });
  });
});
