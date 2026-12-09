import { useMemo, useRef, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import { cleanLoggedMealTitle, getQuickPortionPresets, parseQuantityMultiplier } from "@/lib/portionClassifier";
import { estimateFoodMacrosAI } from "@/services/logService";
import type { MacroEntry, MealType } from "@/types/nutrition";

interface EditLogItemModalProps {
  item: MacroEntry;
  mealType: MealType;
  onSave: (updated: MacroEntry) => void;
  onDelete: () => void;
  onCancel: () => void;
}

export function EditLogItemModal({
  item,
  mealType,
  onSave,
  onDelete,
  onCancel,
}: EditLogItemModalProps) {
  useEscapeClose(true, onCancel);

  const [name, setName] = useState(() =>
    item.quantity ? cleanLoggedMealTitle(item.name, true).toUpperCase() : item.name
  );
  const cleanInitialQuantity = useMemo(() => {
    if (!item.quantity) return "1 serving";
    if (item.quantity.length > 25 || item.quantity.includes(",")) return "1 serving";
    return item.quantity;
  }, [item.quantity]);

  const [quantity, setQuantity] = useState(cleanInitialQuantity);
  const [calories, setCalories] = useState(item.calories.toString());
  const [protein, setProtein] = useState(item.protein.toString());
  const [carbs, setCarbs] = useState(item.carbs.toString());
  const [fats, setFats] = useState(item.fats.toString());
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(false);

  const portionInfo = useMemo(() => getQuickPortionPresets(name), [name]);

  const handleSelectPreset = (preset: string) => {
    const prevMult = parseQuantityMultiplier(quantity, name) || 1;
    const newMult = parseQuantityMultiplier(preset, name) || 1;
    const ratio = newMult / prevMult;
    setQuantity(preset);
    if (ratio > 0 && isFinite(ratio)) {
      const curCal = Number(calories);
      const curPro = Number(protein);
      const curCar = Number(carbs);
      const curFat = Number(fats);
      if (Number.isFinite(curCal) && curCal > 0) {
        setCalories(Math.max(0, Math.round(curCal * ratio)).toString());
      }
      if (Number.isFinite(curPro) && curPro >= 0) {
        setProtein((Math.max(0, Math.round(curPro * ratio * 10) / 10)).toString());
      }
      if (Number.isFinite(curCar) && curCar >= 0) {
        setCarbs((Math.max(0, Math.round(curCar * ratio * 10) / 10)).toString());
      }
      if (Number.isFinite(curFat) && curFat >= 0) {
        setFats((Math.max(0, Math.round(curFat * ratio * 10) / 10)).toString());
      }
    }
  };

  const handleRecalculate = async () => {
    if (!name.trim()) {
      setError("Enter a food name first.");
      return;
    }
    setRecalculating(true);
    setError(null);
    try {
      const cleanQty = quantity.length > 25 ? "1 serving" : quantity.trim();
      const macros = await estimateFoodMacrosAI(name.trim(), cleanQty, false);
      setCalories(macros.calories.toString());
      setProtein(macros.protein.toString());
      setCarbs(macros.carbs.toString());
      setFats(macros.fats.toString());
      const cleanedTitle = cleanLoggedMealTitle(macros.name || name.trim(), Boolean(cleanQty));
      if (cleanedTitle) setName(cleanedTitle.toUpperCase());
    } catch (e: any) {
      setError(
        e?.message === "INVALID_FOOD"
          ? "Couldn't recognize that food item. Adjust macros manually."
          : "AI recalculation failed. Please try again or edit manually."
      );
    } finally {
      setRecalculating(false);
    }
  };

  const handleSave = () => {
    const cleanedName = name.trim();
    if (!cleanedName) {
      setError("Food name cannot be empty.");
      return;
    }
    if (savedRef.current) return;
    savedRef.current = true;
    const calNum = Number(calories);
    const proNum = Number(protein);
    const carbNum = Number(carbs);
    const fatNum = Number(fats);
    onSave({
      ...item,
      name: cleanedName.slice(0, 120).toUpperCase(),
      quantity: quantity.trim().length > 25 ? "1 serving" : quantity.trim() || "1 serving",
      calories: Math.max(0, Math.min(20_000, Number.isFinite(calNum) ? Math.round(calNum) : 0)),
      protein: Math.max(0, Math.min(2_000, Number.isFinite(proNum) ? Math.round(proNum * 10) / 10 : 0)),
      carbs: Math.max(0, Math.min(3_000, Number.isFinite(carbNum) ? Math.round(carbNum * 10) / 10 : 0)),
      fats: Math.max(0, Math.min(1_000, Number.isFinite(fatNum) ? Math.round(fatNum * 10) / 10 : 0)),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${item.name}`}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[88dvh] overflow-y-auto overscroll-contain bg-[#121418] border border-white/[0.08] rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">
              Edit Food Record
            </p>
            <p className="text-base font-bold text-white mt-0.5 capitalize">{mealType}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close edit food modal"
            className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="space-y-3.5">
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40 block mb-1">
              Item Description
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-white/30"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                Portion / Serving
              </label>
              {portionInfo.category && (
                <span className="text-[10px] text-white/35 font-medium uppercase tracking-wider">
                  {portionInfo.category}
                </span>
              )}
            </div>
            <input
              type="text"
              value={quantity}
              onChange={e => setQuantity(e.target.value)}
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-white/30"
              placeholder="e.g. 1 ladle, 1 paddle, 1 cup, 1 serving"
            />
            {portionInfo.presets && portionInfo.presets.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {portionInfo.presets.map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all ${
                      quantity === preset
                        ? "bg-white text-black shadow-sm"
                        : "bg-white/[0.04] text-white/60 hover:text-white hover:bg-white/[0.08] border border-white/[0.06]"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleRecalculate}
            disabled={recalculating}
            className="w-full py-2.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/80 text-xs font-semibold hover:bg-white/[0.08] hover:text-white disabled:opacity-50 transition-all flex items-center justify-center gap-1.5"
          >
            {recalculating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            )}
            Recalculate with AI
          </button>

          <div className="grid grid-cols-4 gap-2 pt-1">
            <div className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-2 text-center">
              <label className="text-[9px] font-semibold uppercase text-white/40 block mb-0.5">Kcal</label>
              <input
                type="number"
                value={calories}
                onChange={e => setCalories(e.target.value)}
                className="w-full bg-transparent text-center text-xs font-sans font-bold text-white focus:outline-none"
              />
            </div>
            <div className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-2 text-center">
              <label className="text-[9px] font-semibold uppercase text-orange-400/70 block mb-0.5">
                Pro (g)
              </label>
              <input
                type="number"
                value={protein}
                onChange={e => setProtein(e.target.value)}
                className="w-full bg-transparent text-center text-xs font-sans font-bold text-orange-400 focus:outline-none"
              />
            </div>
            <div className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-2 text-center">
              <label className="text-[9px] font-semibold uppercase text-sky-400/70 block mb-0.5">
                Carb (g)
              </label>
              <input
                type="number"
                value={carbs}
                onChange={e => setCarbs(e.target.value)}
                className="w-full bg-transparent text-center text-xs font-sans font-bold text-sky-400 focus:outline-none"
              />
            </div>
            <div className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-2 text-center">
              <label className="text-[9px] font-semibold uppercase text-emerald-400/70 block mb-0.5">
                Fat (g)
              </label>
              <input
                type="number"
                value={fats}
                onChange={e => setFats(e.target.value)}
                className="w-full bg-transparent text-center text-xs font-sans font-bold text-emerald-400 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onDelete}
            className="px-4 py-2.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-full bg-white text-black text-xs font-bold uppercase tracking-wider hover:bg-white/90 active:scale-[0.99] transition-all shadow-sm"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}
