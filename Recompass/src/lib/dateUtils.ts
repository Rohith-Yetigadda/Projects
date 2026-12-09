export type MealSlot = "breakfast" | "lunch" | "dinner" | "snacks";

export function getLocalDateStr(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isValidDateStr(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T12:00:00");
  return !Number.isNaN(parsed.getTime()) && getLocalDateStr(parsed) === value;
}

export function parseLocalDateStr(dateStr: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(dateStr + "T12:00:00");
    if (!Number.isNaN(d.getTime()) && getLocalDateStr(d) === dateStr) return d;
  }
  return new Date();
}

export function shiftLocalDateStr(dateStr: string, deltaDays: number): string {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateStr(d);
}

export function formatRelativeDateLabel(dateStr: string, todayStr: string = getLocalDateStr()): string {
  if (dateStr === todayStr) return "Today";
  if (dateStr === shiftLocalDateStr(todayStr, -1)) return "Yesterday";
  const d = parseLocalDateStr(dateStr);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function resolveMealSlotForHour(decimalHour: number): MealSlot {
  if (decimalHour < 11) return "breakfast";
  if (decimalHour < 16.5) return "lunch";
  if (decimalHour < 18) return "snacks";
  return "dinner";
}

export function getCurrentUpcomingMeal(now: Date = new Date()): MealSlot {
  const hour = now.getHours();
  const min = now.getMinutes();
  const decimalHour = hour + min / 60;
  if (decimalHour < 11) return "breakfast";
  if (decimalHour < 16.5) return "lunch";
  return "dinner";
}

export function getCurrentMealIndex(now: Date = new Date()): 0 | 1 | 2 {
  const hour = now.getHours();
  const min = now.getMinutes();
  const decimalHour = hour + min / 60;
  if (decimalHour < 11) return 0;
  if (decimalHour < 16.5) return 1;
  return 2;
}

export function getTodayDayName(d: Date = new Date()): string {
  return d.toLocaleDateString("en-US", { weekday: "long" });
}

export function getRecentDateStrings(count = 7): string[] {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.min(366, Math.floor(count))) : 7;
  const baseDate = new Date();
  const out: string[] = [];
  for (let i = safeCount - 1; i >= 0; i--) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - i, 12);
    out.push(getLocalDateStr(d));
  }
  return out;
}
