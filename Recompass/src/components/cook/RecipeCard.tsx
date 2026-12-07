import { AlertTriangle, BookOpen, Bookmark, Check, ChevronRight, Clock } from "lucide-react";
import type { PantryImpactItem } from "@/lib/pantryDeduction";
import type { Recipe } from "@/types/pantry";

interface RecipeCardProps {
  recipe: Recipe;
  impacts: PantryImpactItem[];
  saved: boolean;
  loggedMessage?: string;
  isLogging: boolean;
  logDateChoice: "today" | "yesterday";
  logSlotChoice: "auto" | "breakfast" | "lunch" | "snacks" | "dinner";
  onToggleSave: (recipe: Recipe) => void;
  onViewSteps: (recipe: Recipe) => void;
  onLogMeal: (recipe: Recipe) => void;
}

export function RecipeCard({
  recipe,
  impacts,
  saved,
  loggedMessage,
  isLogging,
  logDateChoice,
  logSlotChoice,
  onToggleSave,
  onViewSteps,
  onLogMeal,
}: RecipeCardProps) {
  return (
    <div
      data-recipe-card
      id={`recipe-card-${recipe.id}`}
      className="w-[84vw] max-w-[350px] sm:w-[70vw] md:w-auto md:max-w-none shrink-0 snap-center rounded-3xl bg-[#121418] border border-white/[0.06] p-4 sm:p-5 flex flex-col justify-between hover:border-white/15 transition-all shadow-xl"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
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

          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onToggleSave(recipe);
            }}
            aria-label={saved ? `Remove ${recipe.title} from saved recipes` : `Save ${recipe.title}`}
            className={`p-2 rounded-xl border transition-all shrink-0 ${
              saved
                ? "bg-orange-500/15 border-orange-500/40 text-orange-400 shadow-sm shadow-orange-500/10"
                : "bg-white/[0.03] border-white/[0.08] text-white/40 hover:text-white hover:border-white/20"
            }`}
            title={saved ? "Saved to your cookbook" : "Save for later"}
          >
            <Bookmark className={`w-3.5 h-3.5 ${saved ? "fill-orange-400" : ""}`} />
          </button>
        </div>

        <h3 className="text-base font-extrabold text-white tracking-tight font-sans mb-3 leading-snug">
          {recipe.title}
        </h3>

        <div className="grid grid-cols-4 gap-1 p-2.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] mb-4 text-center">
          <div>
            <div className="text-sm font-extrabold text-white font-sans tracking-tight">
              {recipe.macros.calories}
            </div>
            <div className="text-[9px] font-bold text-white/35 uppercase">Kcal</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-orange-400 font-sans tracking-tight">
              {recipe.macros.protein}g
            </div>
            <div className="text-[9px] font-bold text-white/35 uppercase">Protein</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-cyan-400 font-sans tracking-tight">
              {recipe.macros.carbs}g
            </div>
            <div className="text-[9px] font-bold text-white/35 uppercase">Carbs</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-amber-400 font-sans tracking-tight">
              {recipe.macros.fats}g
            </div>
            <div className="text-[9px] font-bold text-white/35 uppercase">Fat</div>
          </div>
        </div>

        <div className="space-y-1.5 mb-4">
          <div className="flex items-center justify-between text-[10px] font-bold text-white/40 uppercase tracking-widest">
            <span>Ingredients</span>
            <span className="text-white/30 lowercase">pantry stock</span>
          </div>
          <ul className="text-xs text-white/70 space-y-1.5">
            {impacts.map((imp, idx) => (
              <li
                key={idx}
                className="flex items-center justify-between gap-2 py-0.5 border-b border-white/[0.02] last:border-0"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="text-orange-400 font-bold shrink-0">•</span>
                  <span className="text-xs text-white/80 font-medium leading-tight break-words">
                    {imp.ingredientStr}
                  </span>
                </div>
                {imp.matchedItem ? (
                  imp.willDeplete ? (
                    <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      <span>Depletes</span>
                    </span>
                  ) : imp.willBeLowStock || imp.statusAfter === "low_stock" ? (
                    <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      <span>Low ({imp.remainingDisplay})</span>
                    </span>
                  ) : (
                    <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400/90 border border-emerald-500/20 font-medium">
                      ✓ {imp.remainingDisplay}
                    </span>
                  )
                ) : (
                  <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.03] text-white/35 border border-white/[0.06]">
                    not stocked
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="mb-4">
          <button
            type="button"
            onClick={() => onViewSteps(recipe)}
            className="w-full flex items-center justify-between text-xs font-semibold py-2.5 px-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] text-white/80 hover:text-white transition-all group"
          >
            <span className="flex items-center gap-2">
              <BookOpen className="w-3.5 h-3.5 text-orange-400" />
              <span>{recipe.instructions.length} Step Instructions</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] text-orange-400 font-bold group-hover:translate-x-0.5 transition-transform">
              <span>View Steps</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </div>

      <div className="pt-3 border-t border-white/[0.06]">
        {loggedMessage ? (
          <div className="w-full py-2.5 px-3 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold text-xs flex items-center justify-center gap-1.5 text-center leading-tight">
            <Check className="w-3.5 h-3.5 stroke-[3] shrink-0" />
            <span>{loggedMessage}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onLogMeal(recipe)}
            disabled={isLogging}
            className="w-full py-2.5 rounded-full bg-white/[0.06] hover:bg-white text-white hover:text-black font-bold text-xs uppercase tracking-wider border border-white/[0.1] hover:border-transparent transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
          >
            {isLogging ? (
              <>
                <div className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Logging...</span>
              </>
            ) : (
              <>
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  Log to {logDateChoice === "yesterday" ? "Yesterday" : "Today"} &middot;{" "}
                  {logSlotChoice === "auto"
                    ? "Auto Slot"
                    : logSlotChoice.charAt(0).toUpperCase() + logSlotChoice.slice(1)}
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
