import { doc, getDoc, setDoc } from "firebase/firestore";
import { clearCachedData, setCachedData } from "@/lib/dataCache";
import { db } from "@/lib/firebase/config";
import type { DayLog, WeightEntry } from "@/types/nutrition";
import { getDemoState, isDemoUserId } from "./demoStore";
import { EMPTY_DAY_LOG, recalculateDayTotals } from "./logService";

export async function getWeightHistory(uid: string): Promise<WeightEntry[]> {
  if (isDemoUserId(uid)) {
    return structuredClone(getDemoState().weights);
  }
  const snap = await getDoc(doc(db, "users", uid, "weights", "history"));
  if (!snap.exists() || !Array.isArray(snap.data()?.entries)) return [];
  return (snap.data().entries as any[])
    .filter(w => w?.date && typeof w?.weight === "number")
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export async function getLogsForDates(
  uid: string,
  dateStrs: string[]
): Promise<DayLog[]> {
  if (isDemoUserId(uid)) {
    const logsMap = getDemoState().logs;
    return dateStrs.map(dateStr =>
      logsMap[dateStr] ? structuredClone(logsMap[dateStr]) : { ...EMPTY_DAY_LOG, date: dateStr }
    );
  }

  const snaps = await Promise.all(
    dateStrs.map(dateStr => getDoc(doc(db, "users", uid, "logs", dateStr)))
  );
  return snaps.map((snap, idx) => {
    if (!snap.exists()) return { ...EMPTY_DAY_LOG, date: dateStrs[idx] };
    const data = snap.data() as DayLog;
    return {
      date: dateStrs[idx],
      breakfast: data.breakfast || [],
      lunch: data.lunch || [],
      dinner: data.dinner || [],
      snacks: data.snacks || [],
      totals: data.totals || recalculateDayTotals(data),
    };
  });
}

export async function recordWeightCheckin(
  uid: string,
  dateStr: string,
  weightKg: number,
  currentWeights: WeightEntry[]
): Promise<WeightEntry[]> {
  const rounded = Math.round(weightKg * 10) / 10;
  const updated = [
    ...currentWeights.filter(w => w.date !== dateStr),
    { date: dateStr, weight: rounded },
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  if (isDemoUserId(uid)) {
    getDemoState().weights = updated;
    getDemoState().profile = { ...getDemoState().profile, weight: rounded };
    return updated;
  }

  await Promise.all([
    setDoc(
      doc(db, "users", uid, "weights", "history"),
      { entries: updated, lastUpdated: new Date().toISOString() },
      { merge: true }
    ),
    setDoc(doc(db, "users", uid, "profile", "main"), { weight: rounded }, { merge: true }),
  ]);

  const formattedForCache = updated.slice(-14).map(w => ({
    date: w.date,
    label: new Date(w.date + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    weight: w.weight,
  }));
  setCachedData("weight_history_v1", formattedForCache);
  clearCachedData("progress_7_days_v2");
  return updated;
}
