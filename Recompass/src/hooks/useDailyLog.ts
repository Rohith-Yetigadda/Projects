import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCachedData } from "@/lib/dataCache";
import {
  formatRelativeDateLabel,
  getLocalDateStr,
  isValidDateStr,
  parseLocalDateStr,
} from "@/lib/dateUtils";
import { cleanFoodName, cleanLoggedMealTitle, parseCustomFoodInput, sanitizeMacros } from "@/lib/portionClassifier";
import {
  EMPTY_DAY_LOG,
  analyzePlatePhotoAI,
  estimateFoodMacrosAI,
  getDailyLog,
  recalculateDayTotals,
  saveDailyLog,
} from "@/services/logService";
import { isDemoModeActive } from "@/services/demoStore";
import type { DayLog, MacroEntry, MealType, StapleMeal } from "@/types/nutrition";
import type { MealPlan } from "@/types/menu";

export interface PhotoAnalysisPromptState {
  mealType: MealType;
  items: any[];
  hasMenu: boolean;
  menuItems: string[];
}

export function sanitizeLogEntries(rawLog: DayLog): DayLog {
  const sanitizeList = (list: MacroEntry[] = []) =>
    (list || []).map(entry => {
      if (!entry) return entry;
      const cleanQty =
        entry.quantity && (entry.quantity.length > 25 || entry.quantity.includes(","))
          ? "1 serving"
          : entry.quantity;
      const cleanName = entry.name
        ? cleanLoggedMealTitle(entry.name, Boolean(cleanQty)).toUpperCase()
        : entry.name;
      if (cleanQty !== entry.quantity || cleanName !== entry.name) {
        return { ...entry, quantity: cleanQty, name: cleanName };
      }
      return entry;
    });

  return {
    date: rawLog.date,
    breakfast: sanitizeList(rawLog.breakfast),
    lunch: sanitizeList(rawLog.lunch),
    dinner: sanitizeList(rawLog.dinner),
    snacks: sanitizeList(rawLog.snacks),
    totals: rawLog.totals,
  };
}

export function useDailyLog(
  uid: string | undefined,
  dateParam: string | null,
  onDateParamChange: (date: string) => void,
  showToast: (msg: string, tone?: "success" | "warning", duration?: number) => void
) {
  const today = getLocalDateStr();
  const resolvedDateFromParam = isValidDateStr(dateParam) && dateParam <= today ? dateParam : today;
  const selectedDate = dateParam ? resolvedDateFromParam : today;

  const selectedDateRef = useRef<string>(selectedDate);
  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  const cachedInitial = !isDemoModeActive()
    ? getCachedData<DayLog>("daily_log_" + selectedDate)
    : null;

  const [log, setLog] = useState<DayLog>(() =>
    cachedInitial ? sanitizeLogEntries(cachedInitial) : EMPTY_DAY_LOG
  );
  const logRef = useRef<DayLog>(log);
  const [loading, setLoading] = useState(!cachedInitial);
  const [dateLoading, setDateLoading] = useState(false);
  const dateLoadingRef = useRef(false);

  useEffect(() => {
    logRef.current = log;
    dateLoadingRef.current = dateLoading;
  }, [log, dateLoading]);
  const [estimating, setEstimating] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<MealType | null>(null);
  const analyzingRef = useRef<MealType | null>(null);
  const [loggingStapleKey, setLoggingStapleKey] = useState<string | null>(null);
  const [photoItems, setPhotoItems] = useState<PhotoAnalysisPromptState | null>(null);

  const selectedDateObj = useMemo(() => parseLocalDateStr(selectedDate), [selectedDate]);
  const dayName = useMemo(
    () => selectedDateObj.toLocaleDateString("en-US", { weekday: "long" }),
    [selectedDateObj]
  );
  const relativeDateLabel = useMemo(
    () => formatRelativeDateLabel(selectedDate, today),
    [selectedDate, today]
  );

  useEffect(() => {
    let cancelled = false;
    const targetDate = selectedDate;

    Promise.resolve().then(async () => {
      if (cancelled) return;
      if (!uid) {
        setLoading(false);
        return;
      }

      const cached = !isDemoModeActive() ? getCachedData<DayLog>("daily_log_" + targetDate) : null;
      if (cached) {
        setLog(sanitizeLogEntries(cached));
        setDateLoading(false);
      } else {
        setLog(EMPTY_DAY_LOG);
        setDateLoading(true);
      }

      try {
        const fetched = await getDailyLog(uid, targetDate);
        if (cancelled || targetDate !== selectedDateRef.current) return;
        setLog(sanitizeLogEntries(fetched));
      } catch (err) {
        console.error("[useDailyLog] Load failed:", err);
      } finally {
        if (!cancelled && targetDate === selectedDateRef.current) {
          setDateLoading(false);
        }
        if (!cancelled) setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uid, selectedDate]);

  const selectDate = useCallback(
    (nextDate: string) => {
      if (!isValidDateStr(nextDate) || nextDate > today) return;
      setPhotoItems(null);
      selectedDateRef.current = nextDate;
      onDateParamChange(nextDate);
    },
    [today, onDateParamChange]
  );

  const persist = useCallback(
    async (nextLog: DayLog, targetDate: string = selectedDateRef.current) => {
      if (!uid) return;
      await saveDailyLog(uid, targetDate, nextLog);
    },
    [uid]
  );

  const logWithQuantity = useCallback(
    async (
      mealType: MealType,
      foodName: string,
      quantity: string,
      isCustom = false,
      precalculatedMacros?: {
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        name?: string;
      }
    ) => {
      if (dateLoadingRef.current) return;
      const targetDate = selectedDateRef.current;
      let finalFood = foodName;
      let finalQty = quantity;

      if (isCustom && !finalQty) {
        const parsed = parseCustomFoodInput(foodName);
        if (parsed.quantity) {
          finalQty = parsed.quantity;
          finalFood = parsed.foodName;
        }
      }

      if (precalculatedMacros && precalculatedMacros.calories >= 0) {
        const resolvedTitle = cleanLoggedMealTitle(
          precalculatedMacros.name || finalFood,
          Boolean((finalQty || "").trim())
        );
        const { name: _omit, ...macroValues } = precalculatedMacros;
        const entry: MacroEntry = {
          id: Date.now().toString() + Math.random().toString(36).slice(2, 5),
          name: (resolvedTitle || finalFood).toUpperCase(),
          quantity: finalQty || "1 serving",
          loggedAt: new Date().toISOString(),
          ...macroValues,
        };
        const latest = logRef.current;
        const newLog = { ...latest, [mealType]: [...(latest[mealType] || []), entry].slice(-100) };
        logRef.current = newLog;
        if (targetDate === selectedDateRef.current) setLog(newLog);
        try {
          await persist(newLog, targetDate);
        } catch (err) {
          console.error("[useDailyLog.logWithQuantity] Save failed:", err);
          showToast("Couldn't save meal entry. Please retry.", "warning", 3000);
        }
        return;
      }

      setEstimating(mealType + ":" + foodName);
      try {
        const macros = await estimateFoodMacrosAI(finalFood, finalQty, isCustom);
        const resolvedTitle = cleanLoggedMealTitle(
          macros.name || finalFood,
          Boolean((finalQty || "").trim())
        );
        const entry: MacroEntry = {
          id: Date.now().toString() + Math.random().toString(36).slice(2, 5),
          name: (resolvedTitle || finalFood).toUpperCase(),
          quantity: finalQty || "1 serving",
          calories: macros.calories,
          protein: macros.protein,
          carbs: macros.carbs,
          fats: macros.fats,
          loggedAt: new Date().toISOString(),
        };
        const latest = logRef.current;
        const newLog = { ...latest, [mealType]: [...(latest[mealType] || []), entry].slice(-100) };
        logRef.current = newLog;
        if (targetDate === selectedDateRef.current) setLog(newLog);
        await persist(newLog, targetDate);
      } catch (e: any) {
        console.error("[useDailyLog.logWithQuantity] Error:", e);
        if (e?.message === "INVALID_FOOD") {
          showToast("Couldn't recognize that as food. Try being more specific!", "warning", 3500);
        } else {
          showToast("Couldn't reach Gemini to estimate macros. Please try again.", "warning", 3500);
        }
      } finally {
        setEstimating(null);
      }
    },
    [persist, showToast]
  );

  const updateItem = useCallback(
    async (mealType: MealType, updated: MacroEntry) => {
      if (dateLoadingRef.current) return;
      const targetDate = selectedDateRef.current;
      const latest = logRef.current;
      const newLog = {
        ...latest,
        [mealType]: (latest[mealType] || []).map(i => (i.id === updated.id ? updated : i)),
      };
      logRef.current = newLog;
      if (targetDate === selectedDateRef.current) setLog(newLog);
      await persist(newLog, targetDate);
    },
    [persist]
  );

  const removeItem = useCallback(
    async (mealType: MealType, id: string) => {
      if (dateLoadingRef.current) return;
      const targetDate = selectedDateRef.current;
      const latest = logRef.current;
      const newLog = { ...latest, [mealType]: (latest[mealType] || []).filter(i => i.id !== id) };
      logRef.current = newLog;
      if (targetDate === selectedDateRef.current) setLog(newLog);
      await persist(newLog, targetDate);
    },
    [persist]
  );

  const logStaple = useCallback(
    async (targetMeal: MealType, staple: StapleMeal) => {
      if (dateLoadingRef.current) return;
      const targetDate = selectedDateRef.current;
      const logKey = `${targetMeal}:${staple.id}`;
      setLoggingStapleKey(logKey);
      try {
        const entry: MacroEntry = {
          id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
          name: staple.name,
          quantity: staple.portionSize || "1 serving",
          calories: staple.calories,
          protein: staple.protein,
          carbs: staple.carbs,
          fats: staple.fats,
          loggedAt: new Date().toISOString(),
        };
        const latest = logRef.current;
        const newLog = { ...latest, [targetMeal]: [...(latest[targetMeal] || []), entry].slice(-100) };
        logRef.current = newLog;
        if (targetDate === selectedDateRef.current) setLog(newLog);
        await persist(newLog, targetDate);
        showToast(
          `Logged ${staple.name} to ${targetMeal.charAt(0).toUpperCase() + targetMeal.slice(1)}`,
          "success",
          2400
        );
      } catch (err) {
        console.error("[useDailyLog.logStaple] Error:", err);
        showToast("Failed to log staple. Please try again.", "warning", 3000);
      } finally {
        setLoggingStapleKey(null);
      }
    },
    [persist, showToast]
  );

  const handlePhotoSelect = useCallback(
    (mealType: MealType, file: File, menu: MealPlan | null) => {
      if (analyzingRef.current) return;
      analyzingRef.current = mealType;
      setAnalyzing(mealType);
      const slotMenuRaw =
        mealType !== "snacks" && menu
          ? menu[mealType] || []
          : menu
          ? [...(menu.breakfast || []), ...(menu.lunch || []), ...(menu.dinner || [])]
          : [];
      const expectedMenuItems = Array.from(new Set(slotMenuRaw.map(cleanFoodName).filter(Boolean)));

      const finishPhotoError = (msg: string) => {
        showToast(msg, "warning", 4500);
        analyzingRef.current = null;
        setAnalyzing(null);
      };

      const runAnalysis = async (base64: string, mimeType: string) => {
        try {
          if (!base64) {
            finishPhotoError("Could not read this image file. Please try another photo.");
            return;
          }
          const result = await analyzePlatePhotoAI(base64, mimeType, {
            mealType,
            dayName,
            menuItems: expectedMenuItems,
          });
          if (result.items && result.items.length > 0) {
            setPhotoItems({
              mealType,
              items: result.items,
              hasMenu: expectedMenuItems.length > 0,
              menuItems: expectedMenuItems,
            });
          } else if (result.error === "NETWORK_ERROR") {
            showToast("Failed to analyze image with Gemini. Please try again!", "warning", 4500);
          } else {
            showToast(
              "No food detected in this photo. Please upload a clear photo of your meal or plate!",
              "warning",
              4500
            );
          }
        } catch (err) {
          console.error("[useDailyLog.handlePhotoSelect] Error:", err);
          showToast("Failed to analyze image. Please try again with a clearer photo!", "warning", 4500);
        } finally {
          analyzingRef.current = null;
          setAnalyzing(null);
        }
      };

      const readRawFile = () => {
        const reader = new FileReader();
        reader.onload = ev =>
          runAnalysis(((ev.target?.result as string) || "").split(",")[1] || "", file.type || "image/jpeg");
        reader.onerror = () => finishPhotoError("Unable to read image file from disk.");
        reader.readAsDataURL(file);
      };

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        if (!img.width || !img.height) {
          readRawFile();
          return;
        }
        const maxDim = 768;
        const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL("image/jpeg", 0.75);
          runAnalysis(compressed.split(",")[1] || "", "image/jpeg");
        } else {
          readRawFile();
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        readRawFile();
      };
      img.src = objectUrl;
    },
    [dayName, showToast]
  );

  const confirmPhotoItems = useCallback(
    async (items: any[]) => {
      if (!photoItems || dateLoadingRef.current) return;
      const targetDate = selectedDateRef.current;
      const { mealType } = photoItems;
      const entries: MacroEntry[] = items.map(item => ({
        id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
        name: cleanLoggedMealTitle(String(item.name || "MEAL"), true).trim().toUpperCase(),
        quantity: item.quantity || "1 serving",
        loggedAt: new Date().toISOString(),
        ...sanitizeMacros({
          calories: Number(item.calories) || 0,
          protein: Number(item.protein) || 0,
          carbs: Number(item.carbs) || 0,
          fats: Number(item.fats) || 0,
        }),
      }));
      const latest = logRef.current;
      const newLog = { ...latest, [mealType]: [...(latest[mealType] || []), ...entries].slice(-100) };
      logRef.current = newLog;
      if (targetDate === selectedDateRef.current) setLog(newLog);
      try {
        await persist(newLog, targetDate);
        setPhotoItems(null);
      } catch (err) {
        console.error("[useDailyLog.confirmPhotoItems] Save failed:", err);
        showToast("Couldn't save detected meals. Please try again.", "warning", 3500);
      }
    },
    [photoItems, persist, showToast]
  );

  const totals = useMemo(() => recalculateDayTotals(log), [log]);

  return {
    today,
    selectedDate,
    isViewingToday: selectedDate === today,
    dayName,
    relativeDateLabel,
    log,
    totals,
    loading,
    dateLoading,
    estimating,
    analyzing,
    loggingStapleKey,
    photoItems,
    setPhotoItems,
    selectDate,
    logWithQuantity,
    updateItem,
    removeItem,
    logStaple,
    handlePhotoSelect,
    confirmPhotoItems,
  };
}
