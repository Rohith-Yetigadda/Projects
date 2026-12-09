import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  Bookmark,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useDailyLog } from "@/hooks/useDailyLog";
import { useStaples } from "@/hooks/useStaples";
import { useWeeklyMenu } from "@/hooks/useWeeklyMenu";
import {
  getCurrentUpcomingMeal,
  getLocalDateStr,
  parseLocalDateStr,
  shiftLocalDateStr,
} from "@/lib/dateUtils";
import { calculateMacroTargets } from "@/lib/nutritionCalculator";
import { cleanFoodName } from "@/lib/portionClassifier";
import { EditLogItemModal } from "@/components/daily-log/EditLogItemModal";
import { MEAL_CONFIG } from "@/components/daily-log/mealConfig";
import { MealCard } from "@/components/daily-log/MealCard";
import { PhotoConfirmModal } from "@/components/daily-log/PhotoConfirmModal";
import { QuantityPickerModal } from "@/components/daily-log/QuantityPickerModal";
import { StapleMealModal } from "@/components/daily-log/StapleMealModal";
import { StaplesManagerModal } from "@/components/daily-log/StaplesManagerModal";
import { ToastBanner } from "@/components/daily-log/ToastBanner";
import { AppleActivityRing } from "@/components/ui/AppleActivityRing";
import { APPLE_FITNESS_MACRO_PALETTES, getMacroStatusCue, type RingData } from "@/lib/ringUtils";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { MacroEntry, MealType, StapleMeal } from "@/types/nutrition";

export default function DailyLog() {
  const { currentUser, userProfile } = useAuth();
  const { hash } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mealParam = searchParams.get("meal") as MealType | null;
  const dateParam = searchParams.get("date");

  const [toast, setToast] = useState<{ message: string; tone?: "success" | "warning" } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (message: string, tone: "success" | "warning" = "warning", duration = 3500) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ message, tone });
      toastTimerRef.current = setTimeout(() => setToast(null), duration);
    },
    []
  );

  const handleDateParamChange = useCallback(
    (nextDate: string) => {
      const todayNow = getLocalDateStr();
      const nextParams = new URLSearchParams(searchParams);
      if (nextDate === todayNow) nextParams.delete("date");
      else nextParams.set("date", nextDate);
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const {
    today,
    selectedDate,
    isViewingToday,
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
  } = useDailyLog(currentUser?.uid, dateParam, handleDateParamChange, showToast);

  const { getMenuForDay } = useWeeklyMenu(currentUser?.uid);
  const menu = useMemo(() => getMenuForDay(dayName), [getMenuForDay, dayName]);
  const { staples, loading: staplesLoading, upsertStaple, removeStaple } = useStaples(
    currentUser?.uid
  );

  const [picker, setPicker] = useState<{
    mealType: MealType;
    foodName: string;
    isCustom?: boolean;
  } | null>(null);
  const [editingEntry, setEditingEntry] = useState<{ mealType: MealType; item: MacroEntry } | null>(
    null
  );
  const [isStaplesManagerOpen, setIsStaplesManagerOpen] = useState(false);
  const [staplesTargetMeal, setStaplesTargetMeal] = useState<MealType | null>(null);
  const [isStapleModalOpen, setIsStapleModalOpen] = useState(false);
  const [editingStaple, setEditingStaple] = useState<StapleMeal | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<{
    mealType: MealType;
    item: MacroEntry;
  } | null>(null);
  const [stapleToDelete, setStapleToDelete] = useState<StapleMeal | null>(null);
  const [mealFilterOverride, setMealFilterOverride] = useState<{
    param: string | null;
    value: MealType | "all";
  } | null>(null);
  const [expandedEmptyMeals, setExpandedEmptyMeals] = useState<Partial<Record<MealType, boolean>>>({});

  const defaultMealFilter: MealType | "all" =
    mealParam && ["breakfast", "lunch", "dinner", "snacks"].includes(mealParam) ? mealParam : "all";
  const activeMealFilter =
    mealFilterOverride && mealFilterOverride.param === mealParam
      ? mealFilterOverride.value
      : defaultMealFilter;
  const setActiveMealFilter = useCallback(
    (next: MealType | "all") => {
      setMealFilterOverride({ param: mealParam, value: next });
    },
    [mealParam]
  );

  const handleSelectDate = useCallback(
    (nextDate: string) => {
      setPicker(null);
      setEditingEntry(null);
      setEntryToDelete(null);
      selectDate(nextDate);
    },
    [selectDate]
  );

  const upcomingMeal = useMemo(() => getCurrentUpcomingMeal(), []);
  const targets = useMemo(() => calculateMacroTargets(userProfile), [userProfile]);
  const selectedDateObj = useMemo(() => parseLocalDateStr(selectedDate), [selectedDate]);

  useEffect(() => {
    if (!loading && mealParam && ["breakfast", "lunch", "dinner", "snacks"].includes(mealParam)) {
      const timer = setTimeout(() => {
        document.getElementById(mealParam)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [loading, mealParam]);

  useEffect(() => {
    if (!loading && hash) {
      setTimeout(() => {
        document
          .getElementById(hash.replace("#", ""))
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }, [loading, hash]);

  const handleSaveStaple = async (stapleToSave: StapleMeal) => {
    await upsertStaple(stapleToSave);
    setIsStapleModalOpen(false);
    setEditingStaple(null);
  };

  const handleDeleteStaple = async (id: string) => {
    await removeStaple(id);
    setIsStapleModalOpen(false);
    setEditingStaple(null);
  };

  const ringData: RingData[] = useMemo(
    () => [
      {
        id: "calories",
        label: "Calories",
        current: totals.calories,
        target: targets.calories,
        unit: "kcal",
        ...APPLE_FITNESS_MACRO_PALETTES.calories,
      },
      {
        id: "protein",
        label: "Protein",
        current: totals.protein,
        target: targets.protein,
        unit: "g",
        ...APPLE_FITNESS_MACRO_PALETTES.protein,
      },
      {
        id: "carbs",
        label: "Carbs",
        current: totals.carbs,
        target: targets.carbs,
        unit: "g",
        ...APPLE_FITNESS_MACRO_PALETTES.carbs,
      },
      {
        id: "fats",
        label: "Fats",
        current: totals.fats,
        target: targets.fats,
        unit: "g",
        ...APPLE_FITNESS_MACRO_PALETTES.fats,
      },
    ],
    [totals, targets]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5 w-full min-w-0 pb-2 sm:pb-4">
      {picker && (
        <QuantityPickerModal
          key={`${picker.mealType}:${picker.foodName}`}
          foodName={picker.foodName}
          onConfirm={(qty, macros) => {
            setPicker(null);
            logWithQuantity(picker.mealType, picker.foodName, qty, picker.isCustom, macros);
          }}
          onCancel={() => setPicker(null)}
        />
      )}

      {photoItems && (
        <PhotoConfirmModal
          items={photoItems.items}
          hasMenu={photoItems.hasMenu}
          menuItems={photoItems.menuItems}
          onConfirm={confirmPhotoItems}
          onCancel={() => setPhotoItems(null)}
        />
      )}

      {editingEntry && (
        <EditLogItemModal
          item={editingEntry.item}
          mealType={editingEntry.mealType}
          onSave={updated => {
            const targetMeal = editingEntry.mealType;
            setEditingEntry(null);
            updateItem(targetMeal, updated).catch(console.error);
          }}
          onDelete={() => {
            const targetMeal = editingEntry.mealType;
            const targetId = editingEntry.item.id;
            setEditingEntry(null);
            removeItem(targetMeal, targetId).catch(console.error);
          }}
          onCancel={() => setEditingEntry(null)}
        />
      )}

      {isStapleModalOpen && (
        <StapleMealModal
          key={editingStaple?.id || staplesTargetMeal || "new-staple"}
          staple={editingStaple}
          isOpen={isStapleModalOpen}
          defaultMealType={staplesTargetMeal || "any"}
          onClose={() => {
            setIsStapleModalOpen(false);
            setEditingStaple(null);
          }}
          onSave={handleSaveStaple}
          onDelete={handleDeleteStaple}
        />
      )}

      <StaplesManagerModal
        isOpen={isStaplesManagerOpen}
        onClose={() => {
          setIsStaplesManagerOpen(false);
          setStaplesTargetMeal(null);
        }}
        staples={staples}
        loading={staplesLoading}
        targetMeal={staplesTargetMeal}
        dayLog={log}
        onSwitchToManageAll={() => setStaplesTargetMeal(null)}
        onAddStaple={() => {
          setEditingStaple(null);
          setIsStapleModalOpen(true);
        }}
        onEditStaple={staple => {
          setEditingStaple(staple);
          setIsStapleModalOpen(true);
        }}
        onDeleteStaple={staple => setStapleToDelete(staple)}
        onLogStaple={logStaple}
        loggingKey={loggingStapleKey}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {/* Page Header & Global Staples Trigger */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 w-full min-w-0">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-1.5">
            <Sparkles className={`w-3 h-3 ${isViewingToday ? "text-emerald-400" : "text-amber-400"}`} />
            <span>{isViewingToday ? "Daily Intake" : "Past Log"}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tightest font-sans truncate">
            Nutrition Log
          </h1>
          <p className="text-xs text-white/45 mt-0.5 truncate">
            {selectedDateObj.toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: selectedDateObj.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
            })}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setStaplesTargetMeal(null);
            setIsStaplesManagerOpen(true);
          }}
          className="shrink-0 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 rounded-2xl bg-[#121418] border border-white/[0.08] hover:border-amber-400/40 hover:bg-white/[0.04] text-white transition-all group active:scale-[0.98]"
          title="Manage permanent custom staples & recipes"
        >
          <Bookmark className="w-4 h-4 text-amber-400 fill-amber-400/20 group-hover:scale-110 transition-transform shrink-0" />
          <div className="text-left">
            <p className="text-xs font-bold leading-tight flex items-center gap-1.5">
              <span>My Staples</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 font-semibold border border-amber-400/20">
                {staples.length}
              </span>
            </p>
            <p className="text-[9px] text-white/40 hidden sm:block">Custom Recipes</p>
          </div>
        </button>
      </div>

      {/* Compact Date Switcher */}
      <div
        className={`rounded-2xl border p-1.5 flex items-center justify-between gap-1.5 transition-all ${
          isViewingToday ? "bg-[#121418] border-white/[0.08]" : "bg-amber-500/[0.06] border-amber-500/25"
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectDate(shiftLocalDateStr(selectedDate, -1))}
          aria-label="Previous day"
          className="w-9 h-9 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center text-white/70 hover:text-white active:scale-95 transition-all shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <label className="relative flex-1 min-w-0 flex items-center justify-center gap-2 h-9 px-3 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer select-none">
          {dateLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />
          ) : (
            <Calendar
              className={`w-3.5 h-3.5 shrink-0 ${isViewingToday ? "text-emerald-400" : "text-amber-400"}`}
            />
          )}
          <span className="text-xs font-bold text-white truncate">
            {isViewingToday || relativeDateLabel === "Yesterday"
              ? `${relativeDateLabel} · ${selectedDateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
              : relativeDateLabel}
          </span>
          {!isViewingToday && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/25 shrink-0">
              Editing Past Log
            </span>
          )}
          <input
            type="date"
            aria-label="Choose date to log or edit"
            max={today}
            value={selectedDate}
            onChange={e => {
              if (e.target.value) handleSelectDate(e.target.value);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
          />
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isViewingToday && (
            <button
              type="button"
              onClick={() => handleSelectDate(today)}
              className="h-9 px-2.5 sm:px-3 rounded-xl bg-white text-black text-[11px] font-bold hover:bg-white/90 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSelectDate(shiftLocalDateStr(selectedDate, 1))}
            disabled={isViewingToday}
            aria-label="Next day"
            className="w-9 h-9 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center text-white/70 hover:text-white disabled:opacity-25 disabled:pointer-events-none active:scale-95 transition-all shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Apple Activity Rings Card */}
      <div className="rounded-3xl bg-[#121418] border border-white/[0.08] p-4 sm:p-6 shadow-xl relative w-full min-w-0 overflow-hidden">
        <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
          <div className="shrink-0 flex flex-col items-center justify-center">
            <AppleActivityRing rings={ringData} size={120} strokeWidth={10} ringGap={3.5} loading={dateLoading} />
            <span className="text-[10px] font-mono font-semibold uppercase tracking-widest text-white/35 mt-2">
              Cal &middot; Pro &middot; Carb &middot; Fat
            </span>
          </div>

          <div className="flex-1 w-full space-y-4">
            <div className="flex items-baseline justify-between border-b border-white/[0.06] pb-3">
              <div>
                <p className="text-3xl sm:text-4xl font-black font-sans tracking-tight text-white tabular-nums">
                  {Math.round(totals.calories)}
                  <span className="text-xs sm:text-sm font-normal text-white/40 ml-1">/ {targets.calories} kcal</span>
                </p>
                <p className="text-[10px] uppercase tracking-wider font-bold text-white/40 mt-0.5">
                  Active Energy Logged
                </p>
              </div>
                <span
                  className={`text-xs font-bold font-mono px-2.5 py-1 rounded-full ${
                    Math.round(totals.calories) - Math.round(targets.calories) > 0
                      ? "bg-rose-500/15 text-rose-400 border border-rose-500/25"
                      : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  }`}
                >
                  {Math.round(totals.calories) - Math.round(targets.calories) > 0
                    ? `+${Math.round(totals.calories) - Math.round(targets.calories)} over`
                    : `${Math.max(0, Math.round(targets.calories) - Math.round(totals.calories))} left`}
                </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {[
                { key: "protein", label: "Protein", current: totals.protein, target: targets.protein, color: "text-orange-400", bar: "bg-orange-400" },
                { key: "carbs", label: "Carbs", current: totals.carbs, target: targets.carbs, color: "text-sky-400", bar: "bg-sky-400" },
                { key: "fats", label: "Fats", current: totals.fats, target: targets.fats, color: "text-emerald-400", bar: "bg-emerald-400" },
              ].map(m => {
                const cue = getMacroStatusCue(m.key, m.current, m.target);
                return (
                  <div key={m.label} className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-2 sm:p-2.5 space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="text-white/40 uppercase tracking-wider font-bold text-[9px] truncate">{m.label}</span>
                      <span className={`text-[9px] font-mono font-bold inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded-md shrink-0 ${cue.colorClasses}`}>
                        <span>{cue.arrow}</span>
                        <span>{cue.pct}%</span>
                      </span>
                    </div>
                    <p className={`text-sm sm:text-base font-extrabold font-sans tabular-nums ${m.color}`}>
                      {Math.round(m.current)}
                      <span className="text-[10px] font-normal text-white/40">/{m.target}g</span>
                    </p>
                    <div className="h-1 bg-white/[0.06] rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${m.bar}`} style={{ width: `${Math.min(100, cue.pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Segmented Meal Filter Tabs */}
      <div className="w-full max-w-full min-w-0 grid grid-cols-5 gap-1 p-1 rounded-2xl bg-[#121418] border border-white/[0.06]">
        {[
          { key: "all" as const, fullLabel: "All Meals", shortLabel: "All", icon: UtensilsCrossed },
          { key: "breakfast" as const, fullLabel: "Breakfast", shortLabel: "B'fast", icon: Coffee },
          { key: "lunch" as const, fullLabel: "Lunch", shortLabel: "Lunch", icon: Sun },
          { key: "dinner" as const, fullLabel: "Dinner", shortLabel: "Dinner", icon: Moon },
          { key: "snacks" as const, fullLabel: "Snacks", shortLabel: "Snacks", icon: Sparkles },
        ].map(tab => {
          const isActive = activeMealFilter === tab.key;
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveMealFilter(tab.key)}
              className={`w-full flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1 sm:px-2 rounded-xl text-xs font-semibold transition-all select-none ${
                isActive ? "bg-white text-black shadow-md font-bold" : "text-white/60 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <TabIcon className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-black" : "text-white/50"}`} />
              <span className="hidden md:inline truncate">{tab.fullLabel}</span>
              <span className="md:hidden truncate">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Meal Sections */}
      {MEAL_CONFIG.filter(({ key }) => activeMealFilter === "all" || activeMealFilter === key).map(meta => {
        const loggedItems = log[meta.key] || [];
        const rawMenuItems: string[] =
          meta.key !== "snacks" && menu ? menu[meta.key as "breakfast" | "lunch" | "dinner"] || [] : [];
        const cleanedMenuItems = Array.from(new Set(rawMenuItems.map(cleanFoodName).filter(Boolean)));
        const alreadyLogged = new Set(loggedItems.map(i => cleanFoodName(i.name).toUpperCase()));
        const quickChips = cleanedMenuItems.filter(item => !alreadyLogged.has(item.toUpperCase()));

        return (
          <MealCard
            key={meta.key}
            meta={meta}
            loggedItems={loggedItems}
            quickChips={quickChips}
            activeMealFilter={activeMealFilter}
            upcomingMeal={upcomingMeal}
            expandedEmpty={Boolean(expandedEmptyMeals[meta.key])}
            onExpandEmpty={() =>
              setExpandedEmptyMeals(prev => ({ ...prev, [meta.key]: true }))
            }
            onCollapseEmpty={() =>
              setExpandedEmptyMeals(prev => ({ ...prev, [meta.key]: false }))
            }
            estimating={estimating}
            analyzing={analyzing}
            dateLoading={dateLoading}
            onOpenStaples={meal => {
              setStaplesTargetMeal(meal);
              setIsStaplesManagerOpen(true);
            }}
            onPhotoPicked={(meal, file) => handlePhotoSelect(meal, file, menu)}
            onEditItem={(meal, item) => setEditingEntry({ mealType: meal, item })}
            onSaveAsStaple={(meal, item) => {
              setEditingStaple({
                id: "staple_" + Date.now(),
                name: item.name,
                recipe: item.quantity ? `${item.quantity} ${item.name}` : item.name,
                portionSize: item.quantity && item.quantity.length <= 25 ? item.quantity : "1 serving",
                mealType: meal,
                calories: item.calories,
                protein: item.protein,
                carbs: item.carbs,
                fats: item.fats,
                createdAt: new Date().toISOString(),
              });
              setIsStapleModalOpen(true);
            }}
            onRequestDeleteItem={(meal, item) => setEntryToDelete({ mealType: meal, item })}
            onOpenPicker={(meal, foodName, isCustom) => setPicker({ mealType: meal, foodName, isCustom })}
            onDirectCustomLog={(meal, foodName, quantity) =>
              logWithQuantity(meal, foodName, quantity, true)
            }
          />
        );
      })}

      <ConfirmDialog
        open={!!entryToDelete}
        title="Remove logged food?"
        description={
          entryToDelete
            ? `Are you sure you want to remove "${entryToDelete.item.name}" from ${entryToDelete.mealType} (${relativeDateLabel})?`
            : ""
        }
        confirmLabel="Remove"
        cancelLabel="Keep"
        variant="danger"
        icon="warning"
        onConfirm={() => {
          if (entryToDelete) {
            const target = entryToDelete;
            setEntryToDelete(null);
            removeItem(target.mealType, target.item.id).catch(console.error);
          }
        }}
        onCancel={() => setEntryToDelete(null)}
      />

      <ConfirmDialog
        open={!!stapleToDelete}
        title="Delete custom staple?"
        description={
          stapleToDelete ? `Are you sure you want to permanently delete "${stapleToDelete.name}"?` : ""
        }
        confirmLabel="Delete"
        cancelLabel="Keep"
        variant="danger"
        icon="warning"
        onConfirm={() => {
          if (stapleToDelete) {
            const targetId = stapleToDelete.id;
            setStapleToDelete(null);
            handleDeleteStaple(targetId).catch(console.error);
          }
        }}
        onCancel={() => setStapleToDelete(null)}
      />
    </div>
  );
}
