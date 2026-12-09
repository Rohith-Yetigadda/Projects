import { describe, expect, it } from "vitest";
import { CompassCommandSchema, CompassRequestSchema, DateStrSchema, clampMacroRecord } from "@/shared/schemas";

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
        action: "chat",
        payload: {
          message: "",
          images: [{ base64: "ZmFrZQ==", mimeType: "image/jpeg" }],
        },
      }).success
    ).toBe(true);

    expect(
      CompassRequestSchema.safeParse({
        action: "analyze_plate",
        payload: {
          image: "ZmFrZQ==",
          mimeType: "image/png",
          mealType: "lunch",
          menuItems: ["Dal Tadka", "Jeera Rice"],
        },
      }).success
    ).toBe(true);
  });

  it("rejects unknown actions, impossible calendar dates, unsupported MIME, or empty chat", () => {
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

    expect(
      CompassRequestSchema.safeParse({
        action: "chat",
        payload: { message: "   ", images: [] },
      }).success
    ).toBe(false);

    expect(
      CompassRequestSchema.safeParse({
        action: "analyze_plate",
        payload: { image: "ZmFrZQ==", mimeType: "text/html" },
      }).success
    ).toBe(false);

    expect(DateStrSchema.safeParse("2025-02-29").success).toBe(false);
    expect(DateStrSchema.safeParse("2026-04-31").success).toBe(false);
    expect(DateStrSchema.safeParse("2024-02-29").success).toBe(true);
  });

  it("validates allowed agent command actions and clamps macro bounds safely", () => {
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

    expect(clampMacroRecord({ calories: 99_999, protein: -5, carbs: Infinity, fats: 25 })).toEqual({
      calories: 20_000,
      protein: 0,
      carbs: 0,
      fats: 25,
    });
  });
});
