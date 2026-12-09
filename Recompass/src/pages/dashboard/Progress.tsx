import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell
} from "recharts";
import { TrendingUp, Activity, Flame, Sparkles, CheckCircle2, Pencil, Scale, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { getCachedData, setCachedData } from "@/lib/dataCache";
import { getLocalDateStr, parseLocalDateStr, shiftLocalDateStr } from "@/lib/dateUtils";
import { calculateMacroTargets } from "@/lib/nutritionCalculator";
import { isDemoModeActive } from "@/services/demoStore";
import { getLogsForDates, getWeightHistory, recordWeightCheckin } from "@/services/progressService";
import { AppleActivityRing } from "@/components/ui/AppleActivityRing";
import { APPLE_FITNESS_MACRO_PALETTES, type RingData } from "@/lib/ringUtils";

type DailyProgressItem = {
  date: string;
  dayName: string;
  dateStr: string;
  calories: number;
  target: number;
  protein: number;
  carbs: number;
  fats: number;
  rings: RingData[];
};

type ChartWeightEntry = {
  date: string;
  label: string;
  weight: number;
};

type RawWeightEntry = {
  date: string;
  weight: number;
};

function formatWeightChartList(raw: RawWeightEntry[], startStr?: string, endStr?: string): ChartWeightEntry[] {
  const windowed =
    startStr && endStr ? raw.filter(w => w.date >= startStr && w.date <= endStr) : [];
  const source = windowed.length >= 2 ? windowed : raw.slice(-14);
  return source.map(w => ({
    date: w.date,
    label: parseLocalDateStr(w.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    weight: Number(w.weight),
  }));
}

function buildDayRings(
  idx: number,
  totals: { calories: number; protein: number; carbs: number; fats: number },
  targets: { calories: number; protein: number; carbs: number; fats: number }
): RingData[] {
  return [
    {
      id: `ring_cal_${idx}`,
      label: "Calories",
      current: totals.calories,
      target: targets.calories,
      unit: "kcal",
      ...APPLE_FITNESS_MACRO_PALETTES.calories,
    },
    {
      id: `ring_pro_${idx}`,
      label: "Protein",
      current: totals.protein,
      target: targets.protein,
      unit: "g",
      ...APPLE_FITNESS_MACRO_PALETTES.protein,
    },
    {
      id: `ring_carb_${idx}`,
      label: "Carbs",
      current: totals.carbs,
      target: targets.carbs,
      unit: "g",
      ...APPLE_FITNESS_MACRO_PALETTES.carbs,
    },
    {
      id: `ring_fat_${idx}`,
      label: "Fats",
      current: totals.fats,
      target: targets.fats,
      unit: "g",
      ...APPLE_FITNESS_MACRO_PALETTES.fats,
    },
  ];
}

export default function Progress() {
  const { currentUser, userProfile, refreshProfile } = useAuth();
  const [weekOffset, setWeekOffset] = useState(0);
  const uidPrefix = currentUser?.uid || "anon";
  const initialEndDate = getLocalDateStr();
  const initialCacheKey = `${uidPrefix}:progress_w_${initialEndDate}`;
  const cachedProgress = !isDemoModeActive()
    ? getCachedData<{ chartData: DailyProgressItem[]; stats: any; targetCals: number; targetPro: number }>(initialCacheKey)
    : null;
  const cachedWeights = !isDemoModeActive() ? getCachedData<RawWeightEntry[]>(`${uidPrefix}:weight_history_v2`) : null;
  const [loading, setLoading] = useState(!cachedProgress);
  const [weekLoading, setWeekLoading] = useState(false);
  const [chartData, setChartData] = useState<DailyProgressItem[]>(cachedProgress?.chartData || []);
  const [targetCalories, setTargetCalories] = useState(cachedProgress?.targetCals || 2000);
  const [targetProtein, setTargetProtein] = useState(cachedProgress?.targetPro || 120);
  const [stats, setStats] = useState(cachedProgress?.stats || { avgCals: 0, avgPro: 0, activeDays: 0 });
  const [chartTab, setChartTab] = useState<"calories" | "protein" | "weight">("calories");
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);
  const [allWeights, setAllWeights] = useState<RawWeightEntry[]>(cachedWeights || []);
  const [weightHistory, setWeightHistory] = useState<ChartWeightEntry[]>(() =>
    cachedWeights ? formatWeightChartList(cachedWeights) : []
  );
  const [weightInput, setWeightInput] = useState<string>(() => (userProfile?.weight ? String(userProfile.weight) : ""));
  const [weightError, setWeightError] = useState<string | null>(null);
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSaved, setWeightSaved] = useState(false);

  const chartWrapperRef = useRef<HTMLDivElement>(null);
  const weightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isTooltipDismissed, setIsTooltipDismissed] = useState(false);

  useEffect(() => {
    return () => {
      if (weightTimerRef.current) clearTimeout(weightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (chartWrapperRef.current && !chartWrapperRef.current.contains(e.target as Node)) {
        setIsTooltipDismissed(true);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;
    const baseTodayStr = getLocalDateStr();
    const endDateStr = shiftLocalDateStr(baseTodayStr, -(weekOffset * 7));
    const startDateStr = shiftLocalDateStr(endDateStr, -6);
    const weekCacheKey = `${currentUser.uid}:progress_w_${endDateStr}`;

    const fetchWeek = async () => {
      const cacheHit = !isDemoModeActive()
        ? getCachedData<{ chartData: DailyProgressItem[]; stats: any; targetCals: number; targetPro: number }>(weekCacheKey)
        : null;
      if (cacheHit && isMounted) {
        setChartData(cacheHit.chartData);
        setStats(cacheHit.stats);
        setTargetCalories(cacheHit.targetCals);
        setTargetProtein(cacheHit.targetPro);
        setLoading(false);
      } else if (isMounted) {
        setWeekLoading(true);
      }

      try {
        const calc = calculateMacroTargets(userProfile);
        const targetCals = calc.calories;
        const targetPro = calc.protein;
        const targetCarbs = calc.carbs;
        const targetFats = calc.fats;

        if (isMounted) {
          setTargetCalories(targetCals);
          setTargetProtein(targetPro);
          setSelectedDayIdx(null);
        }

        const dateItems: { dateStr: string; displayDate: string; dayName: string }[] = [];
        for (let i = 6; i >= 0; i--) {
          const dateStr = shiftLocalDateStr(endDateStr, -i);
          const d = parseLocalDateStr(dateStr);
          const displayDate = d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
          const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
          dateItems.push({ dateStr, displayDate, dayName });
        }

        const [weightsRaw, dayLogs] = await Promise.all([
          getWeightHistory(currentUser.uid),
          getLogsForDates(currentUser.uid, dateItems.map(item => item.dateStr)),
        ]);

        if (!isMounted) return;

        if (weightsRaw.length > 0) {
          setAllWeights(weightsRaw);
          setWeightHistory(formatWeightChartList(weightsRaw, startDateStr, endDateStr));
          if (!isDemoModeActive()) setCachedData(`${currentUser.uid}:weight_history_v2`, weightsRaw);
          setWeightInput(prev => (prev !== "" ? prev : String(weightsRaw[weightsRaw.length - 1].weight)));
        } else if (userProfile?.weight) {
          const parsed = parseFloat(String(userProfile.weight));
          if (!isNaN(parsed) && parsed >= 30) {
            setWeightInput(prev => (prev !== "" ? prev : String(parsed)));
          }
        }

        let totalCals = 0;
        let totalPro = 0;
        let daysActive = 0;
        const targetsObj = { calories: targetCals, protein: targetPro, carbs: targetCarbs, fats: targetFats };

        const data: DailyProgressItem[] = dayLogs.map((lData, idx) => {
          const { displayDate, dayName, dateStr } = dateItems[idx];
          const allMeals = [
            ...(lData.breakfast || []),
            ...(lData.lunch || []),
            ...(lData.dinner || []),
            ...(lData.snacks || []),
          ];
          const hasMeals = allMeals.length > 0;
          const cals = hasMeals
            ? allMeals.reduce((s, it) => s + Math.max(0, Number(it.calories) || 0), 0)
            : Math.max(0, Number(lData.totals?.calories) || 0);
          const pro = hasMeals
            ? allMeals.reduce((s, it) => s + Math.max(0, Number(it.protein) || 0), 0)
            : Math.max(0, Number(lData.totals?.protein) || 0);
          const carbs = hasMeals
            ? allMeals.reduce((s, it) => s + Math.max(0, Number(it.carbs) || 0), 0)
            : Math.max(0, Number(lData.totals?.carbs) || 0);
          const fats = hasMeals
            ? allMeals.reduce((s, it) => s + Math.max(0, Number(it.fats) || 0), 0)
            : Math.max(0, Number(lData.totals?.fats) || 0);
          if (cals > 0 || hasMeals) {
            totalCals += cals;
            totalPro += pro;
            daysActive++;
          }

          return {
            date: displayDate,
            dayName,
            dateStr,
            calories: Math.round(cals),
            target: targetCals,
            protein: Math.round(pro),
            carbs: Math.round(carbs),
            fats: Math.round(fats),
            rings: buildDayRings(idx, { calories: cals, protein: pro, carbs, fats }, targetsObj),
          };
        });

        const newStats = {
          avgCals: daysActive ? Math.round(totalCals / daysActive) : 0,
          avgPro: daysActive ? Math.round(totalPro / daysActive) : 0,
          activeDays: daysActive,
        };

        setChartData(data);
        setStats(newStats);
        if (!isDemoModeActive()) {
          setCachedData(weekCacheKey, { chartData: data, stats: newStats, targetCals, targetPro });
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (isMounted) {
          setLoading(false);
          setWeekLoading(false);
        }
      }
    };

    void fetchWeek();
    return () => { isMounted = false; };
  }, [currentUser, userProfile, weekOffset]);

  const handleLogWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || savingWeight) return;
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 30 || val > 220) {
      setWeightError("Enter a weight between 30 and 220 kg.");
      return;
    }

    setWeightError(null);
    setSavingWeight(true);
    setWeightSaved(false);
    try {
      const todayDate = getLocalDateStr();
      const updatedRaw = await recordWeightCheckin(currentUser.uid, todayDate, val, allWeights);
      setAllWeights(updatedRaw);
      const endDateStr = shiftLocalDateStr(todayDate, -(weekOffset * 7));
      const startDateStr = shiftLocalDateStr(endDateStr, -6);
      setWeightHistory(formatWeightChartList(updatedRaw, startDateStr, endDateStr));
      await refreshProfile();
      setWeightSaved(true);
      if (weightTimerRef.current) clearTimeout(weightTimerRef.current);
      weightTimerRef.current = setTimeout(() => setWeightSaved(false), 2500);
    } catch (err) {
      console.error("Failed to save weight entry:", err);
      setWeightError("Failed to save weight check-in. Please retry.");
    } finally {
      setSavingWeight(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
      </div>
    );
  }

  const hasLoggedDays = stats.activeDays > 0;
  const calDiff = hasLoggedDays ? stats.avgCals - targetCalories : 0;
  const calPercent = hasLoggedDays ? Math.round((stats.avgCals / Math.max(1, targetCalories)) * 100) : 0;
  const latestWeight = weightHistory.length > 0
    ? weightHistory[weightHistory.length - 1].weight
    : (parseFloat(String(userProfile?.weight || 0)) || null);
  const weightDelta = weightHistory.length >= 2
    ? Math.round((weightHistory[weightHistory.length - 1].weight - weightHistory[0].weight) * 10) / 10
    : null;

  const rangeLabel = (() => {
    if (chartData.length < 7) return weekOffset === 0 ? "Last 7 Days" : `${weekOffset}w ago`;
    const first = parseLocalDateStr(chartData[0].dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const last = parseLocalDateStr(chartData[6].dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${first} – ${last}`;
  })();

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 sm:space-y-7 animate-in fade-in duration-500 pb-2 sm:pb-4">
      
      {/* Editorial Header & Quick Weight Check-In */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-1.5">
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Macro &amp; Body Trends</span>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">
            Weekly Performance
          </h1>
          <p className="text-xs sm:text-sm font-normal text-white/45 mt-0.5">
            7-day metabolic intake, Activity rings, and bodyweight trajectory.
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5 self-start sm:self-auto">
          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleLogWeight} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#121418] border border-white/[0.08]">
              <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <input
                type="number"
                step="any"
                min="30"
                max="220"
                value={weightInput}
                onChange={(e) => {
                  setWeightInput(e.target.value);
                  setWeightError(null);
                }}
                placeholder={latestWeight ? String(latestWeight) : "70.0"}
                aria-label="Log bodyweight in kg"
                className="w-12 bg-transparent text-xs font-bold text-white text-center focus:outline-none tabular-nums"
              />
              <span className="text-[10px] text-white/40 font-semibold">kg</span>
              <button
                type="submit"
                disabled={savingWeight || !weightInput}
                className="px-2.5 py-1 rounded-full bg-white text-black text-[10px] font-bold uppercase tracking-wider hover:bg-white/90 disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                {weightSaved ? <Check className="w-3 h-3 text-emerald-600 stroke-[3]" /> : null}
                <span>{weightSaved ? "Logged" : savingWeight ? "..." : "Log"}</span>
              </button>
            </form>
            <div className="px-3 py-1.5 rounded-full bg-[#121418] border border-white/[0.08] text-[11px] sm:text-xs font-semibold text-white/70">
              Target: <span className="text-white font-sans font-bold">{targetCalories}</span> kcal &middot; <span className="text-orange-400 font-bold">{targetProtein}g</span> P
            </div>
          </div>
          {weightError && (
            <p className="text-[11px] text-rose-400 font-medium px-1">{weightError}</p>
          )}
        </div>
      </div>

      {/* Apple Health 7-Day Activity Ring Streak Strip */}
      <div className="rounded-3xl bg-[#121418] border border-white/[0.08] p-3.5 sm:p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 sm:mb-4 border-b border-white/[0.06] pb-2.5 sm:pb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-500" />
            <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">7-Day Rings</h2>
            {weekLoading && (
              <span className="text-[10px] text-white/40 font-mono animate-pulse">Loading...</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {weekOffset > 0 && (
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-[10px] font-bold text-white/80 hover:text-white transition-colors"
              >
                This Week
              </button>
            )}
            <div className="flex items-center gap-1 bg-white/[0.03] border border-white/[0.08] rounded-full px-1 py-0.5">
              <button
                type="button"
                onClick={() => setWeekOffset(w => w + 1)}
                aria-label="Previous week"
                className="w-7 h-7 flex items-center justify-center rounded-full text-white/60 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono font-semibold text-white/75 px-1.5 whitespace-nowrap">
                {rangeLabel}
              </span>
              <button
                type="button"
                onClick={() => setWeekOffset(w => Math.max(0, w - 1))}
                disabled={weekOffset === 0}
                aria-label="Next week"
                className="w-7 h-7 flex items-center justify-center rounded-full text-white/60 hover:text-white hover:bg-white/[0.08] disabled:opacity-25 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* 7-Day Ring Bar (scales down smoothly on 360px phones -> zero overflow!) */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {chartData.map((d, idx) => {
            const isSelected = selectedDayIdx === idx;
            const hasData = d.calories > 0;
            return (
              <button
                key={d.dateStr}
                onClick={() => setSelectedDayIdx(isSelected ? null : idx)}
                className={`flex flex-col items-center justify-between px-1 py-1.5 sm:p-3 rounded-xl sm:rounded-2xl transition-all cursor-pointer min-w-0 ${
                  isSelected
                    ? "bg-white/[0.08] border border-white/25 shadow-lg scale-[1.03]"
                    : "bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.04] hover:border-white/10"
                }`}
              >
                <span className={`text-[9px] sm:text-xs font-bold uppercase ${
                  isSelected ? "text-white" : "text-white/45"
                }`}>
                  {d.dayName.slice(0, 3)}
                </span>

                <div className="my-1 sm:my-1.5 shrink-0 flex items-center justify-center">
                  <AppleActivityRing
                    rings={d.rings}
                    size={40}
                    strokeWidth={8}
                    ringGap={3}
                    className="w-7 h-7 sm:w-10 sm:h-10"
                  />
                </div>

                <span className={`text-[9px] sm:text-[10px] font-sans tabular-nums font-bold truncate max-w-full ${
                  hasData ? (isSelected ? "text-emerald-400" : "text-white/80") : "text-white/25"
                }`}>
                  {hasData ? `${d.calories}` : "—"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Day Inspector Popover */}
        {selectedDayIdx !== null && chartData[selectedDayIdx] && (
          <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-3 animate-in fade-in duration-200">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>{chartData[selectedDayIdx].date}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60">
                  {chartData[selectedDayIdx].calories} / {chartData[selectedDayIdx].target} kcal
                </span>
              </p>
              <p className="text-[11px] text-white/45 font-sans mt-0.5">
                P: <strong className="text-orange-400">{chartData[selectedDayIdx].protein}g</strong> &middot; 
                C: <strong className="text-sky-400">{chartData[selectedDayIdx].carbs}g</strong> &middot; 
                F: <strong className="text-emerald-400">{chartData[selectedDayIdx].fats}g</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/app/log?date=${chartData[selectedDayIdx].dateStr}`}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-black bg-white hover:bg-white/90 px-3 py-1 rounded-full transition-colors"
              >
                <Pencil className="w-3 h-3" />
                <span>{chartData[selectedDayIdx].calories > 0 ? "Edit Log" : "Log Meals"}</span>
              </Link>
              <button
                onClick={() => setSelectedDayIdx(null)}
                className="text-[10px] text-white/40 hover:text-white px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.06] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bento Metric Cards (High-Density Mobile 3-Column Bento Row) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {/* Calories Bento */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#121418] border border-white/[0.06] p-3 sm:p-5 relative overflow-hidden flex flex-col justify-between group hover:border-white/[0.12] transition-all">
          <div className="flex items-center justify-between mb-1.5 sm:mb-2">
            <span className="text-[9px] sm:text-[10px] font-bold text-white/40 uppercase tracking-wider sm:tracking-widest truncate">Avg Cals</span>
            <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/70 shrink-0">
              <Flame className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white/80" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-lg sm:text-2xl md:text-3xl font-extrabold font-sans tracking-tight text-white tabular-nums">
                {hasLoggedDays ? stats.avgCals : "—"}
              </span>
              {hasLoggedDays && <span className="text-[10px] sm:text-xs text-white/40 font-sans font-medium hidden sm:inline">kcal</span>}
            </div>
            <div className="mt-1 sm:mt-2 flex items-center gap-1.5 flex-wrap">
              <span className={`inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-sans font-bold ${
                !hasLoggedDays
                  ? "bg-white/[0.05] text-white/40 border border-white/10"
                  : Math.abs(calDiff) <= 100 
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" 
                  : calDiff > 100 
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30" 
                  : "bg-blue-500/15 text-blue-300 border border-blue-500/30"
              }`}>
                {!hasLoggedDays ? "No logs" : calDiff > 0 ? `+${calDiff}` : calDiff}
              </span>
              {hasLoggedDays && (
                <span className="text-[9px] sm:text-[10px] text-white/40 font-medium hidden sm:inline">{calPercent}% target</span>
              )}
            </div>
          </div>
        </div>

        {/* Protein Bento */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#121418] border border-white/[0.06] p-3 sm:p-5 relative overflow-hidden flex flex-col justify-between group hover:border-white/[0.12] transition-all">
          <div className="flex items-center justify-between mb-1.5 sm:mb-2">
            <span className="text-[9px] sm:text-[10px] font-bold text-white/40 uppercase tracking-wider sm:tracking-widest truncate">Avg Protein</span>
            <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
              <Activity className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-lg sm:text-2xl md:text-3xl font-extrabold font-sans tracking-tight text-orange-400 tabular-nums">
                {hasLoggedDays ? stats.avgPro : "—"}
              </span>
              {hasLoggedDays && <span className="text-[10px] sm:text-xs text-white/40 font-sans font-medium">g</span>}
            </div>
            <div className="mt-1 sm:mt-2 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-sans font-bold bg-orange-500/15 text-orange-400 border border-orange-500/30">
                {hasLoggedDays ? `${Math.round((stats.avgPro / Math.max(1, targetProtein)) * 100)}%` : "No logs"}
              </span>
              <span className="text-[9px] sm:text-[10px] text-white/40 font-medium hidden sm:inline">Goal: {targetProtein}g</span>
            </div>
          </div>
        </div>

        {/* Active Days Bento */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#121418] border border-white/[0.06] p-3 sm:p-5 relative overflow-hidden flex flex-col justify-between group hover:border-white/[0.12] transition-all">
          <div className="flex items-center justify-between mb-1.5 sm:mb-2">
            <span className="text-[9px] sm:text-[10px] font-bold text-white/40 uppercase tracking-wider sm:tracking-widest truncate">Cadence</span>
            <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <TrendingUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-lg sm:text-2xl md:text-3xl font-extrabold font-sans tracking-tight text-white tabular-nums">
                {stats.activeDays}
              </span>
              <span className="text-[10px] sm:text-xs text-white/40 font-sans font-medium">/ 7d</span>
            </div>
            <div className="mt-1 sm:mt-2 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-semibold bg-white/[0.06] text-white/80 border border-white/10">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-400" />
                {Math.round((stats.activeDays / 7) * 100)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Segmented Chart Card (Eliminates 60% of Vertical Scroll) */}
      <div 
        ref={chartWrapperRef}
        onPointerDown={() => setIsTooltipDismissed(false)}
        onMouseMove={() => setIsTooltipDismissed(false)}
        onTouchStart={() => setIsTooltipDismissed(false)}
        onMouseLeave={() => setIsTooltipDismissed(true)}
        className="rounded-3xl bg-[#121418] border border-white/[0.06] p-5 sm:p-7 shadow-xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              {chartTab === "calories"
                ? "Calorie Intake vs Metabolic Target"
                : chartTab === "protein"
                ? "Daily Protein Distribution"
                : "Bodyweight Trajectory"}
            </h2>
            <p className="text-xs text-white/40 mt-0.5">
              {chartTab === "calories" 
                ? "Daily logged calories plotted against your metabolic target line" 
                : chartTab === "protein"
                ? `Tracking protein intake against daily target of ${targetProtein}g`
                : weightDelta !== null
                ? `Latest ${latestWeight} kg (${weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg across logged entries)`
                : "Log bodyweight above to visualize your rolling progress"}
            </p>
          </div>
          
          {/* Segmented Chart Selector Pill */}
          <div className="flex items-center p-1 rounded-2xl bg-white/[0.03] border border-white/[0.08] self-start sm:self-auto">
            <button
              onClick={() => setChartTab("calories")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                chartTab === "calories"
                  ? "bg-white text-black font-bold shadow-md"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Calories</span>
            </button>
            <button
              onClick={() => setChartTab("protein")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                chartTab === "protein"
                  ? "bg-white text-black font-bold shadow-md"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Protein</span>
            </button>
            <button
              onClick={() => setChartTab("weight")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                chartTab === "weight"
                  ? "bg-white text-black font-bold shadow-md"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Weight</span>
            </button>
          </div>
        </div>

        {chartTab === "calories" ? (
          <div className="h-[250px] sm:h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCals" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34d399" stopOpacity={0.25}/>
                    <stop offset="90%" stopColor="#34d399" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                <XAxis 
                  dataKey="dayName" 
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false} 
                  dy={8} 
                />
                <YAxis 
                  width={40}
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={10} 
                  tickLine={false} 
                  axisLine={false} 
                />
                <Tooltip 
                  active={isTooltipDismissed ? false : undefined}
                  isAnimationActive={true}
                  animationDuration={250}
                  animationEasing="ease-out"
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.date || ""}
                  wrapperStyle={{ 
                    transition: "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.15s ease",
                    pointerEvents: "none",
                    outline: "none"
                  }}
                  contentStyle={{ 
                    backgroundColor: '#161920', 
                    borderColor: 'rgba(255,255,255,0.1)', 
                    borderRadius: '16px', 
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                    padding: '12px 16px'
                  }}
                  itemStyle={{ color: '#fff', fontSize: '12px', fontWeight: 600 }}
                  labelStyle={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                  cursor={{ stroke: 'rgba(255,255,255,0.15)', strokeWidth: 1, strokeDasharray: '3 3' }}
                />
                <Area 
                  type="monotone" 
                  dataKey="target" 
                  stroke="rgba(255,255,255,0.25)" 
                  strokeWidth={1.5}
                  strokeDasharray="4 4" 
                  fill="none" 
                  name="Target"
                />
                <Area 
                  type="monotone" 
                  dataKey="calories" 
                  stroke="#34d399" 
                  strokeWidth={2.5}
                  fillOpacity={1} 
                  fill="url(#colorCals)" 
                  name="Calories"
                  activeDot={{ r: 5, fill: '#34d399', stroke: '#121418', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : chartTab === "protein" ? (
          <div className="h-[250px] sm:h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                <XAxis 
                  dataKey="dayName" 
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false} 
                  dy={8} 
                />
                <YAxis 
                  width={36}
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={10} 
                  tickLine={false} 
                  axisLine={false} 
                />
                <Tooltip 
                  active={isTooltipDismissed ? false : undefined}
                  isAnimationActive={true}
                  animationDuration={250}
                  animationEasing="ease-out"
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.date || ""}
                  wrapperStyle={{ 
                    transition: "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.15s ease",
                    pointerEvents: "none",
                    outline: "none"
                  }}
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  contentStyle={{ 
                    backgroundColor: '#161920', 
                    borderColor: 'rgba(255,255,255,0.1)', 
                    borderRadius: '16px', 
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                    padding: '12px 16px'
                  }}
                  itemStyle={{ color: '#fb923c', fontSize: '12px', fontWeight: 600 }}
                  labelStyle={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                />
                <Bar dataKey="protein" radius={[8, 8, 0, 0]} name="Protein (g)" maxBarSize={36}>
                  {chartData.map((entry, index) => {
                    const metTarget = entry.protein >= targetProtein * 0.9;
                    return (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={entry.protein > 0 ? (metTarget ? '#fb923c' : 'rgba(251, 146, 60, 0.35)') : 'transparent'} 
                        className="transition-colors duration-200"
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : weightHistory.length === 0 ? (
          <div className="h-[230px] flex flex-col items-center justify-center text-center px-4 rounded-2xl bg-white/[0.02] border border-dashed border-white/[0.08]">
            <Scale className="w-8 h-8 text-sky-400/70 mb-2" />
            <p className="text-sm font-bold text-white">No bodyweight check-ins yet</p>
            <p className="text-xs text-white/45 mt-1 max-w-sm">
              Enter your current weight in the quick log pill above to start tracking your rolling bodyweight trend and keeping metabolic targets accurate.
            </p>
          </div>
        ) : (
          <div className="h-[250px] sm:h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <AreaChart data={weightHistory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.28}/>
                    <stop offset="90%" stopColor="#38bdf8" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                <XAxis 
                  dataKey="label" 
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false} 
                  dy={8} 
                />
                <YAxis 
                  width={44}
                  domain={["dataMin - 1", "dataMax + 1"]}
                  tickFormatter={(v) => Number(v).toFixed(1)}
                  stroke="rgba(255,255,255,0.35)" 
                  fontSize={10} 
                  tickLine={false} 
                  axisLine={false} 
                />
                <Tooltip 
                  active={isTooltipDismissed ? false : undefined}
                  isAnimationActive={false}
                  wrapperStyle={{ pointerEvents: "none", outline: "none" }}
                  cursor={{ stroke: "rgba(255,255,255,0.15)", strokeWidth: 1, strokeDasharray: "3 3" }}
                  contentStyle={{ 
                    backgroundColor: '#161920', 
                    borderColor: 'rgba(255,255,255,0.1)', 
                    borderRadius: '16px', 
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                    padding: '12px 16px'
                  }}
                  itemStyle={{ color: '#38bdf8', fontSize: '12px', fontWeight: 600 }}
                  labelStyle={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                />
                <Area 
                  type="monotone" 
                  dataKey="weight" 
                  stroke="#38bdf8" 
                  strokeWidth={2.5}
                  fillOpacity={1} 
                  fill="url(#colorWeight)" 
                  name="Weight (kg)"
                  activeDot={{ r: 5, fill: '#38bdf8', stroke: '#121418', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

    </div>
  );
}
