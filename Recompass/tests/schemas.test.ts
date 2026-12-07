import { describe, expect, it } from "vitest";
import { CompassCommandSchema, CompassRequestSchema, clampMacroRecord } from "@/shared/schemas";

describe("shared zod schemas", () => {
  it("accepts valid chat, menu extraction, and plate analysis requests", () => {
    expect(
      CompassRequestSchema.safeParse({
        action: "chat",
        payload: { message: "Log 2 boiled eggs for breakfast" },
      }).success
    ).toBe(true);

    expect(
      CompassRequestSchema.safeParse({
        action: "analyze_plate",
        payload: {
          image: "ZmFrZQ==",
          mealType: "lunch",
          menuItems: ["Dal Tadka", "Jeera Rice"],
        },
      }).success
    ).toBe(true);
  });

  it("rejects unknown actions or malformed payloads", () => {
    expect(
      CompassRequestSchema.safeParse({
        action: "delete_database",
        payload: {},
      }).success
    ).toBe(false);

    expect(
      CompassRequestSchema.safeParse({
        action: "estimate_macros",
        payload: { foodName: "   " },
      }).success
    ).toBe(false);
  });

  it("validates allowed agent command actions and clamps macro bounds", () => {
    expect(
      CompassCommandSchema.safeParse({
        action: "LOG_MEAL",
        data: { meal: "lunch", name: "Dal Tadka" },
      }).success
    ).toBe(true);

    expect(
      CompassCommandSchema.safeParse({
        action: "EXEC_ARBITRARY_SQL",
        data: {},
      }).success
    ).toBe(false);

    expect(clampMacroRecord({ calories: 420.6, protein: 28.44, carbs: 45, fats: 12.19 })).toEqual({
      calories: 421,
      protein: 28.4,
      carbs: 45,
      fats: 12.2,
    });
  });
});
