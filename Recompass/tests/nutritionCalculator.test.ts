import { describe, expect, it } from "vitest";
import { calculateMacroTargets } from "@/lib/nutritionCalculator";

describe("calculateMacroTargets", () => {
  it("uses Mifflin-St Jeor when body fat is omitted", () => {
    const res = calculateMacroTargets({
      weight: 70,
      height: 175,
      age: 22,
      gender: "male",
      activity: "moderate",
      goal: "maintain",
    });

    // BMR = 10*70 + 6.25*175 - 5*22 + 5 = 700 + 1093.75 - 110 + 5 = 1688.75
    // TDEE = 1688.75 * 1.55 = 2617.5625 -> 2618
    expect(res.formula).toBe("mifflin_st_jeor");
    expect(res.isCustom).toBe(false);
    expect(res.bmr).toBe(1689);
    expect(res.tdee).toBe(2618);
    expect(res.calories).toBe(2618);
    expect(res.protein).toBe(Math.round(70 * 1.6));
    expect(res.fats).toBeGreaterThanOrEqual(25);
    expect(res.carbs).toBeGreaterThanOrEqual(30);
  });

  it("uses Katch-McArdle when valid body fat is provided (5-55%)", () => {
    const res = calculateMacroTargets({
      weight: 80,
      height: 180,
      age: 25,
      bodyFat: 15,
      activity: "light",
      goal: "recomp",
    });

    // LBM = 80 * 0.85 = 68; BMR = 370 + 21.6 * 68 = 1838.8 -> 1839
    // TDEE = 1838.8 * 1.375 = 2528.35 -> recomp = 2528.35 - 175 = 2353.35 -> 2353
    expect(res.formula).toBe("katch_mcardle");
    expect(res.bmr).toBe(1839);
    expect(res.tdee).toBe(2528);
    expect(res.calories).toBe(2353);
    expect(res.protein).toBe(160); // 80 * 2.0
  });

  it("falls back to Mifflin-St Jeor when body fat is out of physiological range", () => {
    const res = calculateMacroTargets({
      weight: 60,
      height: 165,
      age: 24,
      gender: "female",
      bodyFat: 3, // < 5%
      activity: "sedentary",
      goal: "fat_loss",
    });

    expect(res.formula).toBe("mifflin_st_jeor");
    // BMR female = 600 + 1031.25 - 120 - 161 = 1350.25 -> TDEE 1620.3 -> fat loss -350 = 1270
    expect(res.calories).toBe(1270);
    expect(res.protein).toBe(120); // 60 * 2.0
  });

  it("computes muscle gain surplus with 2.2g/kg protein", () => {
    const res = calculateMacroTargets({
      weight: 70,
      height: 175,
      age: 22,
      gender: "male",
      activity: "very_active",
      goal: "muscle_gain",
    });

    expect(res.calories).toBe(res.tdee + 300);
    expect(res.protein).toBe(Math.round(70 * 2.2));
  });

  it("clamps deficit floor at 1200 kcal for low TDEE profiles", () => {
    const res = calculateMacroTargets({
      weight: 42,
      height: 145,
      age: 35,
      gender: "female",
      activity: "sedentary",
      goal: "lose_weight",
    });

    expect(res.calories).toBe(1200);
  });

  it("respects manual targetOverrides when enabled", () => {
    const res = calculateMacroTargets({
      weight: 75,
      targetOverrides: {
        enabled: true,
        calories: 2450,
        protein: 185,
        carbs: 260,
        fats: 75,
      },
    });

    expect(res.isCustom).toBe(true);
    expect(res.calories).toBe(2450);
    expect(res.protein).toBe(185);
    expect(res.carbs).toBe(260);
    expect(res.fats).toBe(75);
  });

  it("handles case-insensitive vitals, explicit 0 overrides, and minimum calorie safety floor", () => {
    const femaleUpper = calculateMacroTargets({
      weight: 55,
      height: 162,
      age: 22,
      gender: "FEMALE",
      activity: "VERY_ACTIVE",
      goal: "MAINTAIN",
    });
    // BMR = 550 + 1012.5 - 110 - 161 = 1291.5; TDEE = 1291.5 * 1.725 = 2227.8
    expect(femaleUpper.calories).toBe(2228);

    const zeroOverride = calculateMacroTargets({
      targetOverrides: {
        enabled: true,
        calories: 0,
        protein: 0,
        carbs: 0,
        fats: 0,
      },
    });
    expect(zeroOverride.calories).toBe(800);
    expect(zeroOverride.protein).toBe(30);
    expect(zeroOverride.carbs).toBe(20);
    expect(zeroOverride.fats).toBe(15);

    const lightweight = calculateMacroTargets({
      weight: 35,
      height: 120,
      age: 90,
      gender: "female",
      activity: "sedentary",
      goal: "maintain",
    });
    expect(lightweight.calories).toBeGreaterThanOrEqual(800);
  });
});
