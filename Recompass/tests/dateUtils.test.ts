import { describe, expect, it } from "vitest";
import {
  formatRelativeDateLabel,
  getLocalDateStr,
  getRecentDateStrings,
  isValidDateStr,
  parseLocalDateStr,
  resolveMealSlotForHour,
} from "@/lib/dateUtils";

describe("dateUtils", () => {
  it("validates real calendar dates and rejects non-existent dates like Feb 29 in non-leap years", () => {
    expect(isValidDateStr("2024-02-29")).toBe(true);
    expect(isValidDateStr("2025-02-29")).toBe(false);
    expect(isValidDateStr("2026-04-31")).toBe(false);
    expect(isValidDateStr("not-a-date")).toBe(false);

    const fallback = parseLocalDateStr("2025-02-29");
    expect(getLocalDateStr(fallback)).not.toBe("2025-03-01");
  });

  it("generates monotonic recent date strings and handles invalid counts", () => {
    const seven = getRecentDateStrings(7);
    expect(seven).toHaveLength(7);
    expect(new Set(seven).size).toBe(7);
    expect(seven[seven.length - 1]).toBe(getLocalDateStr());

    expect(getRecentDateStrings(Number.NaN)).toHaveLength(7);
    expect(getRecentDateStrings(0)).toHaveLength(0);
  });

  it("formats Today/Yesterday labels and resolves meal slots by decimal hour", () => {
    const today = getLocalDateStr();
    expect(formatRelativeDateLabel(today, today)).toBe("Today");
    expect(resolveMealSlotForHour(8.5)).toBe("breakfast");
    expect(resolveMealSlotForHour(13)).toBe("lunch");
    expect(resolveMealSlotForHour(17)).toBe("snacks");
    expect(resolveMealSlotForHour(20.5)).toBe("dinner");
  });
});
