import { BookOpen, Bookmark, Check, Clock, Lightbulb, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import type { PantryImpactItem } from "@/lib/pantryDeduction";
import type { MealType } from "@/types/nutrition";
import type { Recipe } from "@/types/pantry";

interface RecipeModalProps {
  recipe: Recipe | null;
  impacts: PantryImpactItem[];
  saved: boolean;
  isLogging: boolean;
  loggedMessage?: string;
  logDateChoice: "today" | "yesterday";
  logSlotChoice: "auto" | MealType;
  onChangeLogDate: (choice: "today" | "yesterday") => void;
  onChangeLogSlot: (slot: "auto" | MealType) => void;
  onClose: () => void;
  onToggleSave: (recipe: Recipe) => void;
  onLogMeal: (recipe: Recipe) => void;
}

export function RecipeModal({
  recipe,
  impacts,
  saved,
  isLogging,
  loggedMessage,
  logDateChoice,
  logSlotChoice,
  onChangeLogDate,
  onChangeLogSlot,
  onClose,
  onToggleSave,
  onLogMeal,
}: RecipeModalProps) {
  useEscapeClose(Boolean(recipe), onClose);

  if (!recipe) return null;

  const slotLabel =
    logSlotChoice === "auto"
      ? "Auto Meal"
      : `${logSlotChoice.charAt(0).toUpperCase()}${logSlotChoice.slice(1)}`;
  const targetLabel = `${logDateChoice === "yesterday" ? "Yesterday" : "Today"} · ${slotLabel}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cooking instructions for ${recipe.title}`}
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl max-h-[85dvh] rounded-3xl bg-[#121418] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-4 sm:p-6 border-b border-white/[0.08] flex items-start justify-between gap-3 bg-white/[0.02]">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              {recipe.tag && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                  {recipe.tag}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/20 text-[10px] font-bold text-orange-400 uppercase tracking-wider flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {recipe.time}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold text-white/60 uppercase tracking-wider">
                {recipe.method}
              </span>
            </div>
            <h2 className="text-base sm:text-xl font-extrabold text-white tracking-tight leading-snug">
              {recipe.title}
            </h2>
            <div className="flex items-center gap-2 sm:gap-3 pt-1 text-[11px] sm:text-xs">
              <span className="text-white font-bold">{recipe.macros.calories} kcal</span>
              <span className="text-orange-400 font-bold">• {recipe.macros.protein}g protein</span>
              <span className="text-cyan-400 font-medium">• {recipe.macros.carbs}g carbs</span>
              <span className="text-amber-400 font-medium">• {recipe.macros.fats}g fat</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe steps"
            className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-6 space-y-5 sm:space-y-6">
          <div>
            <h3 className="text-xs font-bold text-white/50 uppercase tracking-wider mb-2.5">
              Ingredients Needed
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {impacts.map((imp, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between text-xs"
                >
                  <span className="text-white/90 font-medium truncate mr-2">{imp.ingredientStr}</span>
                  {imp.matchedItem ? (
                    <span className="text-[10px] text-emerald-400 font-semibold shrink-0">
                      ✓ {imp.remainingDisplay}
                    </span>
                  ) : (
                    <span className="text-[10px] text-white/35 shrink-0">not stocked</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold text-white/50 uppercase tracking-wider mb-3">
              Step-by-Step Instructions
            </h3>
            <ol className="space-y-2.5 sm:space-y-3">
              {recipe.instructions.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.02] border border-white/[0.04]"
                >
                  <span className="w-6 h-6 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="text-xs sm:text-sm text-white/90 leading-relaxed font-sans font-medium">
                    {step}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          {recipe.hostelHack && (
            <div className="p-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/20 flex items-start gap-3">
              <Lightbulb className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider block">
                  Hostel Pro Hack
                </span>
                <p className="text-xs text-amber-200/90 leading-relaxed mt-1 font-sans">
                  {recipe.hostelHack}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 border-t border-white/[0.08] space-y-3 bg-[#0e1014] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5">
              {(["today", "yesterday"] as const).map(dKey => (
                <button
                  key={dKey}
                  type="button"
                  onClick={() => onChangeLogDate(dKey)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize transition-all ${
                    logDateChoice === dKey ? "bg-white text-black" : "text-white/50 hover:text-white"
                  }`}
                >
                  {dKey}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5 overflow-x-auto no-scrollbar">
              {(["auto", "breakfast", "lunch", "snacks", "dinner"] as const).map(slot => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onChangeLogSlot(slot)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize transition-all whitespace-nowrap ${
                    logSlotChoice === slot ? "bg-white text-black" : "text-white/50 hover:text-white"
                  }`}
                >
                  {slot === "breakfast" ? "B'fast" : slot}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onToggleSave(recipe)}
              aria-label={saved ? "Unsave recipe" : "Save recipe"}
              className={`h-11 px-4 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all shrink-0 ${
                saved
                  ? "bg-orange-500/20 border-orange-500/40 text-orange-400"
                  : "bg-white/[0.04] border-white/[0.08] text-white/70 hover:text-white"
              }`}
            >
              <Bookmark className={`w-4 h-4 ${saved ? "fill-orange-400" : ""}`} />
              <span className="hidden sm:inline">Save</span>
            </button>

            <button
              type="button"
              onClick={() => onLogMeal(recipe)}
              disabled={isLogging}
              className="flex-1 h-11 rounded-xl bg-white text-black font-extrabold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-40"
            >
              {isLogging ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />
                  <span>Logging Meal...</span>
                </>
              ) : loggedMessage ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                  <span className="truncate">{loggedMessage}</span>
                </>
              ) : (
                <>
                  <BookOpen className="w-4 h-4" />
                  <span>Log to {targetLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
