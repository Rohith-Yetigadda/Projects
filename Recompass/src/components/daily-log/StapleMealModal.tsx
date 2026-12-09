import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Sparkles, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import { estimateFoodMacrosAI } from "@/services/logService";
import type { MealType, StapleMeal } from "@/types/nutrition";

interface StapleMealModalProps {
  staple: StapleMeal | null;
  isOpen: boolean;
  defaultMealType?: MealType | "any";
  onClose: () => void;
  onSave: (staple: StapleMeal) => void;
  onDelete?: (id: string) => void;
}

const MEAL_OPTIONS: { key: MealType | "any"; label: string }[] = [
  { key: "any", label: "Any Meal" },
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "snacks", label: "Snacks" },
  { key: "dinner", label: "Dinner" },
];

export function StapleMealModal({
  staple,
  isOpen,
  defaultMealType = "any",
  onClose,
  onSave,
  onDelete,
}: StapleMealModalProps) {
  useEscapeClose(isOpen, onClose);

  const [name, setName] = useState(staple?.name || "");
  const [recipe, setRecipe] = useState(staple?.recipe || "");
  const [portionSize, setPortionSize] = useState(staple?.portionSize || "1 serving");
  const [mealType, setMealType] = useState<MealType | "any">(staple?.mealType || defaultMealType);
  const [calories, setCalories] = useState(
    staple?.calories !== undefined ? staple.calories.toString() : ""
  );
  const [protein, setProtein] = useState(
    staple?.protein !== undefined ? staple.protein.toString() : ""
  );
  const [carbs, setCarbs] = useState(
    staple?.carbs !== undefined ? staple.carbs.toString() : ""
  );
  const [fats, setFats] = useState(staple?.fats !== undefined ? staple.fats.toString() : "");
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) savedRef.current = false;
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleCalculateWithAI = async () => {
    const query = recipe.trim() || name.trim();
    if (!query) {
      setError("Please describe the ingredients or recipe first.");
      return;
    }
    setIsCalculating(true);
    setError(null);
    try {
      const macros = await estimateFoodMacrosAI(query, "", true);
      setCalories(macros.calories.toString());
      setProtein(macros.protein.toString());
      setCarbs(macros.carbs.toString());
      setFats(macros.fats.toString());
      if (!name.trim() && macros.name) {
        setName(macros.name);
      }
    } catch (err: any) {
      console.error("[StapleMealModal] AI estimation error:", err);
      setError(
        err?.message === "INVALID_FOOD"
          ? "Couldn't identify foods in this recipe. Try including specific ingredients & weights (e.g. 50g oats, 250ml milk)."
          : "AI calculation failed. You can enter or adjust the macros manually below."
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError("Please provide a name for this custom food.");
      return;
    }
    if (savedRef.current) return;
    savedRef.current = true;
    const calNum = Number(calories);
    const proNum = Number(protein);
    const carbNum = Number(carbs);
    const fatNum = Number(fats);
    const finalStaple: StapleMeal = {
      id: staple?.id || "staple_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: name.trim().slice(0, 120).toUpperCase(),
      recipe: (recipe.trim() || name.trim()).slice(0, 300),
      portionSize: (portionSize.trim() || "1 serving").slice(0, 40),
      mealType,
      calories: Math.max(0, Math.min(20_000, Number.isFinite(calNum) ? Math.round(calNum) : 0)),
      protein: Math.max(0, Math.min(2_000, Number.isFinite(proNum) ? Math.round(proNum * 10) / 10 : 0)),
      carbs: Math.max(0, Math.min(3_000, Number.isFinite(carbNum) ? Math.round(carbNum * 10) / 10 : 0)),
      fats: Math.max(0, Math.min(1_000, Number.isFinite(fatNum) ? Math.round(fatNum * 10) / 10 : 0)),
      createdAt: staple?.createdAt || new Date().toISOString(),
    };
    onSave(finalStaple);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={staple ? "Edit Daily Staple" : "New Daily Staple"}
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#121418] border border-white/[0.08] rounded-3xl p-4 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto overflow-x-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/20 text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1">
              <Sparkles className="w-3 h-3" />
              <span>Custom Food / Recipe</span>
            </div>
            <p className="text-base font-bold text-white">
              {staple ? "Edit Daily Staple" : "New Daily Staple"}
            </p>
            <p className="text-[11px] text-white/40">
              Saved permanently across all weekly menus & loggable in 1 tap.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staple modal"
            className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                Ingredients & Quantities
              </label>
              <span className="text-[10px] text-emerald-400 font-medium">Gemini AI Powered</span>
            </div>
            <textarea
              rows={3}
              value={recipe}
              onChange={e => setRecipe(e.target.value)}
              placeholder="e.g. 1 banana shake with 20g plant protein, 20g peanut butter, 15g honey, 250ml milk"
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl p-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-all resize-none"
            />
            <button
              type="button"
              onClick={handleCalculateWithAI}
              disabled={isCalculating || (!recipe.trim() && !name.trim())}
              className="mt-1.5 w-full py-2.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 text-xs font-bold transition-all flex items-center justify-center gap-2"
            >
              {isCalculating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Calculating with Gemini AI...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Calculate Nutrition with AI</span>
                </>
              )}
            </button>
          </div>

          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40 block mb-1">
              Food / Shake Name
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. BANANA PROTEIN SHAKE"
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-white/30"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                Portion Size Badge
              </label>
              <span className="text-[10px] text-white/30">Clean pill badge in meal log</span>
            </div>
            <input
              type="text"
              value={portionSize}
              onChange={e => setPortionSize(e.target.value)}
              placeholder="e.g. 1 serving, 1 shake, 1 mug (250ml)"
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-white/30"
            />
          </div>

          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40 block mb-1.5">
              Preferred Meal Category
            </label>
            <div className="flex flex-wrap gap-1.5">
              {MEAL_OPTIONS.map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setMealType(opt.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    mealType === opt.key
                      ? "bg-white text-black border-white shadow-sm font-bold"
                      : "bg-white/[0.03] text-white/60 border-white/[0.06] hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                Nutritional Breakdown (Per Serving)
              </label>
              <span className="text-[10px] text-white/30">Manual override available</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: "Calories", unit: "kcal", val: calories, set: setCalories, cls: "text-white", wrap: "border-white/[0.06]", unitCls: "text-white/30", lblCls: "text-white/40" },
                { label: "Protein", unit: "grams", val: protein, set: setProtein, cls: "text-orange-400", wrap: "border-orange-500/20 bg-orange-500/[0.02]", unitCls: "text-orange-400/50", lblCls: "text-orange-400" },
                { label: "Carbs", unit: "grams", val: carbs, set: setCarbs, cls: "text-sky-400", wrap: "border-sky-500/20 bg-sky-500/[0.02]", unitCls: "text-sky-400/50", lblCls: "text-sky-400" },
                { label: "Fats", unit: "grams", val: fats, set: setFats, cls: "text-emerald-400", wrap: "border-emerald-500/20 bg-emerald-500/[0.02]", unitCls: "text-emerald-400/50", lblCls: "text-emerald-400" },
              ].map(field => (
                <div
                  key={field.label}
                  className={`bg-white/[0.02] border rounded-2xl p-2.5 text-center ${field.wrap}`}
                >
                  <label className={`text-[9px] font-semibold uppercase block mb-0.5 ${field.lblCls}`}>
                    {field.label}
                  </label>
                  <input
                    type="number"
                    value={field.val}
                    onChange={e => field.set(e.target.value)}
                    placeholder="0"
                    className={`w-full bg-transparent text-center text-sm font-sans font-bold focus:outline-none ${field.cls}`}
                  />
                  <span className={`text-[9px] ${field.unitCls}`}>{field.unit}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {staple && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(staple.id)}
              className="px-4 py-2.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors shrink-0"
            >
              Delete
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-w-[90px] py-2.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/70 hover:text-white text-xs font-semibold transition-all"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!name.trim()}
            className="flex-1 min-w-[120px] py-2.5 rounded-full bg-white text-black text-xs font-bold uppercase tracking-wider disabled:opacity-40 hover:bg-white/90 active:scale-[0.99] transition-all shadow-sm"
          >
            {staple ? "Update Staple" : "Save Staple"}
          </button>
        </div>
      </div>
    </div>
  );
}
