import { Bookmark, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import type { DayLog, MealType, StapleMeal } from "@/types/nutrition";
import { MEAL_CONFIG } from "./mealConfig";

interface StaplesManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  staples: StapleMeal[];
  loading?: boolean;
  targetMeal?: MealType | null;
  dayLog?: DayLog;
  onSwitchToManageAll?: () => void;
  onAddStaple: () => void;
  onEditStaple: (staple: StapleMeal) => void;
  onDeleteStaple: (staple: StapleMeal) => void;
  onLogStaple: (mealType: MealType, staple: StapleMeal) => void;
  loggingKey: string | null;
}

export function StaplesManagerModal({
  isOpen,
  onClose,
  staples,
  loading,
  targetMeal,
  dayLog,
  onSwitchToManageAll,
  onAddStaple,
  onEditStaple,
  onDeleteStaple,
  onLogStaple,
  loggingKey,
}: StaplesManagerModalProps) {
  useEscapeClose(isOpen, onClose);

  if (!isOpen) return null;

  const targetMeta = targetMeal ? MEAL_CONFIG.find(m => m.key === targetMeal) : null;
  const TargetIcon = targetMeta?.icon || Bookmark;

  const orderedStaples = targetMeal
    ? [
        ...staples.filter(s => s.mealType === targetMeal || s.mealType === "any"),
        ...staples.filter(s => s.mealType !== targetMeal && s.mealType !== "any"),
      ]
    : staples;

  const firstOtherIdx = targetMeal
    ? orderedStaples.findIndex(s => s.mealType !== targetMeal && s.mealType !== "any")
    : -1;

  const countLoggedInTarget = (staple: StapleMeal): number => {
    if (!targetMeal || !dayLog) return 0;
    const targetName = staple.name.trim().toUpperCase();
    return (dayLog[targetMeal] || []).filter(
      entry => entry.name.trim().toUpperCase() === targetName
    ).length;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={targetMeta ? `${targetMeta.label} Staples` : "My Daily Staples"}
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#121418] border border-white/[0.08] rounded-3xl max-w-xl w-full p-4 sm:p-6 space-y-3 sm:space-y-4 max-h-[88vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2.5 shrink-0">
          <div className="min-w-0 flex-1">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[9px] sm:text-[10px] font-bold tracking-wider uppercase mb-1 ${
                targetMeta
                  ? `${targetMeta.bg} ${targetMeta.border} ${targetMeta.color}`
                  : "bg-amber-400/10 border-amber-400/20 text-amber-400"
              }`}
            >
              <TargetIcon
                className={`w-3 h-3 shrink-0 ${
                  targetMeta ? targetMeta.color : "text-amber-400 fill-amber-400/20"
                }`}
              />
              <span>{targetMeta ? `Log to ${targetMeta.label}` : "Permanent Custom Foods"}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {targetMeta ? `${targetMeta.label} Staples` : "My Daily Staples"}
            </h2>
            <p className="text-[11px] sm:text-xs text-white/40 mt-0.5 leading-snug">
              {targetMeta
                ? `Tap a saved staple to log it straight into ${targetMeta.label}`
                : "Saved across weekly menus \u2022 1-tap log to any meal"}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {targetMeta && onSwitchToManageAll && (
              <button
                type="button"
                onClick={onSwitchToManageAll}
                className="px-2.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/65 hover:text-white hover:bg-white/[0.08] text-[10px] sm:text-[11px] font-semibold transition-all whitespace-nowrap"
              >
                All Meals
              </button>
            )}
            <button
              type="button"
              onClick={onAddStaple}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-full bg-white text-black text-[11px] sm:text-xs font-bold uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-1 shadow-sm whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Add</span>
              <span className="hidden sm:inline">Add Food</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close staples"
              className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-2.5 pr-0.5">
          {loading && orderedStaples.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-white/40">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
              <p className="text-xs">Loading custom staples...</p>
            </div>
          ) : orderedStaples.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.08] p-6 sm:p-8 text-center space-y-3">
              <p className="text-sm font-medium text-white/60">No daily staples saved yet.</p>
              <p className="text-xs text-white/35 max-w-sm mx-auto leading-relaxed">
                Add your daily protein shakes, custom oats, or recurring snacks once. They stay saved forever, even when you upload a new mess menu.
              </p>
              <button
                type="button"
                onClick={onAddStaple}
                className="mt-2 px-4 py-2 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-semibold text-white/80 hover:text-white hover:bg-white/[0.08] transition-all"
              >
                + Create First Staple
              </button>
            </div>
          ) : (
            orderedStaples.map((staple, idx) => {
              const targetCount = countLoggedInTarget(staple);
              const isLoggingTarget = targetMeal ? loggingKey === `${targetMeal}:${staple.id}` : false;
              const showOtherDivider = Boolean(targetMeal && firstOtherIdx > 0 && idx === firstOtherIdx);

              return (
                <div key={staple.id} className="space-y-2">
                  {showOtherDivider && (
                    <div className="pt-2 pb-0.5 flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-white/30">
                        Other Meal Staples
                      </span>
                      <div className="flex-1 h-px bg-white/[0.06]" />
                    </div>
                  )}
                  <div className="rounded-2xl bg-white/[0.02] border border-white/[0.06] p-3 sm:p-4 flex flex-col justify-between hover:border-white/[0.12] hover:bg-white/[0.03] transition-all group/card w-full min-w-0 overflow-hidden">
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs sm:text-sm font-bold text-white group-hover/card:text-amber-300 transition-colors break-words leading-snug">
                              {staple.name}
                            </p>
                            {targetCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                                <Check className="w-2.5 h-2.5" />
                                Logged{targetCount > 1 ? ` ×${targetCount}` : ""}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1">
                            <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/65">
                              {staple.portionSize || "1 serving"}
                            </span>
                            <span className="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06] text-white/45">
                              {staple.mealType === "any" ? "Any Meal" : staple.mealType}
                            </span>
                          </div>
                          {staple.recipe && (
                            <p className="text-[11px] sm:text-xs text-white/45 mt-1.5 leading-snug line-clamp-2 sm:line-clamp-none break-words">
                              {staple.recipe}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditStaple(staple)}
                            title="Edit staple & recipe"
                            aria-label="Edit staple"
                            className="text-white/40 hover:text-white p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteStaple(staple)}
                            title="Delete staple"
                            aria-label="Delete staple"
                            className="text-white/40 hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-2 text-xs font-sans">
                        <span className="font-bold text-white mr-0.5">
                          {Math.round(staple.calories)}{" "}
                          <span className="text-[10px] font-normal text-white/40">kcal</span>
                        </span>
                        <span className="text-orange-400 font-semibold bg-orange-400/10 px-2 py-0.5 rounded-full border border-orange-400/20 text-[10px] sm:text-[11px]">
                          P {staple.protein}g
                        </span>
                        <span className="text-emerald-400 font-semibold bg-emerald-400/10 px-2 py-0.5 rounded-full border border-emerald-400/20 text-[10px] sm:text-[11px]">
                          C {staple.carbs}g
                        </span>
                        <span className="text-blue-400 font-semibold bg-blue-400/10 px-2 py-0.5 rounded-full border border-blue-400/20 text-[10px] sm:text-[11px]">
                          F {staple.fats}g
                        </span>
                      </div>
                    </div>

                    {targetMeal && targetMeta ? (
                      <div className="pt-2.5 mt-2.5 border-t border-white/[0.04]">
                        <button
                          type="button"
                          onClick={() => onLogStaple(targetMeal, staple)}
                          disabled={!!loggingKey}
                          className={`w-full py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                            targetCount > 0
                              ? "bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20"
                              : "bg-white text-black hover:bg-white/90 shadow-sm"
                          }`}
                        >
                          {isLoggingTarget ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {targetCount > 0 ? `Add Another to ${targetMeta.label}` : `Log to ${targetMeta.label}`}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 sm:flex sm:flex-wrap sm:items-center gap-1.5 pt-2.5 mt-2.5 border-t border-white/[0.04]">
                        <span className="col-span-4 sm:col-span-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-white/35 sm:mr-1">
                          Log to
                        </span>
                        {(["breakfast", "lunch", "snacks", "dinner"] as MealType[]).map(mKey => {
                          const isPreferred = staple.mealType === mKey;
                          const isLogging = loggingKey === `${mKey}:${staple.id}`;
                          return (
                            <button
                              key={mKey}
                              type="button"
                              onClick={() => onLogStaple(mKey, staple)}
                              disabled={!!loggingKey}
                              title={`1-tap log to ${mKey}`}
                              className={`justify-center px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-full text-[10px] font-bold uppercase tracking-wide sm:tracking-wider transition-all flex items-center gap-1 min-w-0 whitespace-nowrap ${
                                isPreferred
                                  ? "bg-amber-400/15 border border-amber-400/30 text-amber-300 hover:bg-amber-400/25 shadow-sm"
                                  : "bg-white/[0.03] border border-white/[0.06] text-white/60 hover:bg-white/[0.08] hover:text-white"
                              }`}
                            >
                              {isLogging ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                              ) : (
                                <Plus className="w-2.5 h-2.5 shrink-0" />
                              )}
                              <span className="truncate">
                                {mKey === "breakfast" ? "B'fast" : mKey.charAt(0).toUpperCase() + mKey.slice(1)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-2 border-t border-white/[0.06] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/70 hover:text-white text-xs font-semibold transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
