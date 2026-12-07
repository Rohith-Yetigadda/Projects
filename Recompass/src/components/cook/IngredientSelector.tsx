import { useState, type FormEvent, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { Check, ChefHat, ChevronDown, ChevronUp, Info, Package, Sparkles, X } from "lucide-react";
import type { PantryItem } from "@/types/pantry";
import {
  COOKING_SKILL_LEVELS,
  STANDARD_COOKING_METHODS,
  type CookingSkillLevel,
} from "./cookConstants";

interface IngredientSelectorProps {
  pantryItems: PantryItem[];
  loadingPantry: boolean;
  selectedIngredients: string[];
  selectedMethods: string[];
  customGearList: string[];
  selectedSkill: CookingSkillLevel;
  autoDeductPantry: boolean;
  hasRecipes: boolean;
  isCollapsed: boolean;
  generating: boolean;
  errorMsg: string | null;
  onSetCollapsed: (collapsed: boolean) => void;
  onToggleIngredient: (name: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onAddCustomIngredient: (name: string) => void;
  onToggleMethod: (id: string) => void;
  onAddCustomGear: (gear: string) => void;
  onRemoveCustomGear: (gear: string, e: MouseEvent) => void;
  onSelectSkill: (skill: CookingSkillLevel) => void;
  onToggleAutoDeduct: () => void;
  onGenerate: () => void;
}

export function IngredientSelector({
  pantryItems,
  loadingPantry,
  selectedIngredients,
  selectedMethods,
  customGearList,
  selectedSkill,
  autoDeductPantry,
  hasRecipes,
  isCollapsed,
  generating,
  errorMsg,
  onSetCollapsed,
  onToggleIngredient,
  onSelectAll,
  onDeselectAll,
  onAddCustomIngredient,
  onToggleMethod,
  onAddCustomGear,
  onRemoveCustomGear,
  onSelectSkill,
  onToggleAutoDeduct,
  onGenerate,
}: IngredientSelectorProps) {
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [customIngredient, setCustomIngredient] = useState("");
  const [newCustomGear, setNewCustomGear] = useState("");

  const handleIngredientSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!customIngredient.trim()) return;
    onAddCustomIngredient(customIngredient.trim());
    setCustomIngredient("");
  };

  const handleGearSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newCustomGear.trim()) return;
    onAddCustomGear(newCustomGear.trim());
    setNewCustomGear("");
  };

  if (hasRecipes && isCollapsed) {
    return (
      <div className="rounded-2xl bg-[#121418] border border-white/[0.08] p-3 sm:p-3.5 flex items-center justify-between gap-2.5 shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-white truncate">
                {selectedIngredients.length} Items
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.04] text-white/60 border border-white/[0.06] uppercase tracking-wider font-semibold shrink-0">
                {selectedSkill}
              </span>
            </div>
            <p className="text-[11px] text-white/40 truncate mt-0.5">
              Gear: {selectedMethods.includes("any") ? "All gear" : selectedMethods.join(", ")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSetCollapsed(false)}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/80 hover:text-white text-xs font-semibold border border-white/[0.08] transition-all flex items-center gap-1"
          >
            <span>Refine</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-white text-black hover:bg-white/90 text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-40"
          >
            {generating ? (
              <div className="w-3 h-3 rounded-full border-2 border-black/30 border-t-black animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
            )}
            <span>Reroll</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-5 sm:p-6 shadow-2xl space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">
            1
          </span>
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Select Available Ingredients
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSelectAll}
            className="text-[11px] font-semibold text-white/50 hover:text-white transition-colors"
          >
            All
          </button>
          <span className="text-white/20">•</span>
          <button
            type="button"
            onClick={onDeselectAll}
            className="text-[11px] font-semibold text-white/50 hover:text-white transition-colors"
          >
            Clear
          </button>
          <span className="text-[11px] font-medium text-orange-400/90 ml-1">
            ({selectedIngredients.length})
          </span>
          {hasRecipes && (
            <button
              type="button"
              onClick={() => onSetCollapsed(true)}
              className="ml-2 text-xs text-white/40 hover:text-white flex items-center gap-0.5 border border-white/[0.08] px-2 py-0.5 rounded-lg"
            >
              <span>Hide</span>
              <ChevronUp className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div>
        {loadingPantry ? (
          <div className="py-4 flex items-center justify-center text-white/30 text-xs">
            Loading your pantry...
          </div>
        ) : pantryItems.length === 0 ? (
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div>
              <p className="text-xs font-semibold text-white/80">Your pantry is empty</p>
              <p className="text-[11px] text-white/40 mt-0.5">
                Add items in your Pantry or type custom ingredients below.
              </p>
            </div>
            <Link
              to="/app/pantry"
              className="px-4 py-1.5 rounded-full bg-white text-black font-bold text-[11px] uppercase tracking-wider hover:bg-white/90 transition-all shrink-0"
            >
              Stock Pantry
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {(showAllIngredients ? pantryItems : pantryItems.slice(0, 8)).map(item => {
                const isSelected = selectedIngredients.includes(item.name);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onToggleIngredient(item.name)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                      isSelected
                        ? "bg-orange-500/15 border-orange-500/40 text-white font-semibold shadow-sm hover:bg-orange-500/20"
                        : "bg-white/[0.02] text-white/50 border-white/[0.06] hover:text-white/80 hover:border-white/15"
                    }`}
                  >
                    <span className="truncate max-w-[130px]">{item.name}</span>
                    <span className={`text-[10px] ${isSelected ? "text-orange-300/80" : "text-white/35"}`}>
                      ({item.quantity} {item.unit})
                    </span>
                    {isSelected && <Check className="w-3 h-3 text-orange-400 stroke-[3] shrink-0" />}
                  </button>
                );
              })}

              {pantryItems.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllIngredients(!showAllIngredients)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-orange-400 bg-orange-500/10 border border-orange-500/20 hover:bg-orange-500/20 transition-all"
                >
                  {showAllIngredients ? "Show Less" : `+ ${pantryItems.length - 8} More`}
                </button>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleIngredientSubmit} className="mt-3 flex items-center gap-2 max-w-md">
          <input
            type="text"
            aria-label="Add custom ingredient"
            placeholder="+ Add extra item (e.g. Sriracha, Mayo, Maggi)..."
            value={customIngredient}
            onChange={e => setCustomIngredient(e.target.value)}
            className="flex-1 h-8 px-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-white/20 transition-all"
          />
          <button
            type="submit"
            disabled={!customIngredient.trim()}
            className="h-8 px-3 rounded-xl bg-white/[0.06] text-white/80 hover:text-white text-xs font-semibold disabled:opacity-30 border border-white/[0.08] transition-all"
          >
            Add
          </button>
        </form>
      </div>

      <div className="border-t border-white/[0.06] pt-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">
              2
            </span>
            Cooking Gear
          </h3>
          <span className="text-[11px] font-medium text-white/40">
            {selectedMethods.includes("any")
              ? customGearList.length > 0
                ? `Any (includes ${customGearList.length} custom)`
                : "Any gear"
              : `${selectedMethods.length} selected`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STANDARD_COOKING_METHODS.map(method => {
            const Icon = method.icon;
            const isSelected = selectedMethods.includes(method.id);
            return (
              <button
                key={method.id}
                type="button"
                onClick={() => onToggleMethod(method.id)}
                className={`px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                  isSelected
                    ? "bg-orange-500/15 border-orange-500/40 text-orange-300 shadow-sm shadow-orange-500/10"
                    : "bg-white/[0.02] border-white/[0.06] text-white/50 hover:text-white hover:border-white/15"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0 text-orange-400/80" />
                  <span className="text-xs font-bold tracking-tight truncate">{method.label}</span>
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-orange-400 stroke-[2.5] shrink-0" />}
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-white/[0.04]">
          {customGearList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {customGearList.map(gear => {
                const isDirectlySelected = selectedMethods.includes(gear);
                const isAnySelected = selectedMethods.includes("any");
                const isActive = isDirectlySelected || isAnySelected;
                return (
                  <div
                    key={gear}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1 ${
                      isDirectlySelected
                        ? "bg-orange-500/15 border-orange-500/40 text-orange-200"
                        : isAnySelected
                        ? "bg-orange-500/10 border-orange-500/25 text-orange-300/80 hover:bg-orange-500/20"
                        : "bg-white/[0.02] text-white/50 border-white/[0.06] hover:text-white"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleMethod(gear)}
                      title={
                        isAnySelected ? "Auto-included in 'Any' (click to isolate)" : "Click to select"
                      }
                      className="flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{gear}</span>
                      {isActive && <Check className="w-3 h-3 text-orange-400 stroke-[3]" />}
                    </button>
                    <button
                      type="button"
                      onClick={e => onRemoveCustomGear(gear, e)}
                      className="ml-0.5 text-white/35 hover:text-rose-400 transition-colors p-0.5 cursor-pointer"
                      title="Remove custom gear"
                      aria-label={`Remove ${gear}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleGearSubmit} className="flex items-center gap-2 max-w-md">
            <input
              type="text"
              aria-label="Add custom cooking gear"
              placeholder="+ Add custom gear (e.g. Rice Cooker, Egg Boiler)..."
              value={newCustomGear}
              onChange={e => setNewCustomGear(e.target.value)}
              className="flex-1 h-8 px-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-white/20 transition-all"
            />
            <button
              type="submit"
              disabled={!newCustomGear.trim()}
              className="h-8 px-3 rounded-xl bg-white/[0.06] text-white/80 hover:text-white text-xs font-semibold disabled:opacity-30 border border-white/[0.08] transition-all shrink-0"
            >
              Add
            </button>
          </form>
        </div>
      </div>

      <div className="border-t border-white/[0.06] pt-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">
              3
            </span>
            Cooking Skill
          </h3>
        </div>

        <div className="flex rounded-2xl bg-white/[0.03] p-1 border border-white/[0.08]">
          {COOKING_SKILL_LEVELS.map(skill => {
            const isSelected = selectedSkill === skill.id;
            const label =
              skill.id === "beginner"
                ? "Beginner"
                : skill.id === "intermediate"
                ? "Comfortable"
                : "Masterchef";
            return (
              <button
                key={skill.id}
                type="button"
                onClick={() => onSelectSkill(skill.id)}
                className={`flex-1 py-2 px-1 text-center rounded-xl text-xs font-bold transition-all ${
                  isSelected
                    ? "bg-orange-500 text-black shadow-md shadow-orange-500/20 font-extrabold"
                    : "text-white/50 hover:text-white"
                }`}
              >
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-white/45 text-center mt-2 italic">
          {COOKING_SKILL_LEVELS.find(s => s.id === selectedSkill)?.subtitle}
        </p>
      </div>

      <div className="border-t border-white/[0.06] pt-4 space-y-3">
        <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                autoDeductPantry ? "bg-emerald-500/10 text-emerald-400" : "bg-white/[0.04] text-white/40"
              }`}
            >
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>Auto-deduct Pantry</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    autoDeductPantry ? "bg-emerald-500/15 text-emerald-400" : "bg-white/[0.06] text-white/40"
                  }`}
                >
                  {autoDeductPantry ? "ENABLED" : "OFF"}
                </span>
              </div>
              <p className="text-[11px] text-white/40 truncate">
                Automatically depletes used quantities from your pantry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleAutoDeduct}
            aria-label="Toggle automatic pantry deduction"
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              autoDeductPantry ? "bg-emerald-500" : "bg-white/10"
            }`}
            role="switch"
            aria-checked={autoDeductPantry}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                autoDeductPantry ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={onGenerate}
          disabled={generating || selectedIngredients.length === 0}
          className="w-full py-3.5 px-6 rounded-2xl bg-white text-black font-extrabold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.99] disabled:opacity-40 transition-all flex items-center justify-center gap-2 shadow-lg"
        >
          {generating ? (
            <>
              <div className="w-4 h-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />
              <span>Generating Recipes...</span>
            </>
          ) : (
            <>
              <ChefHat className="w-4 h-4 text-orange-600" />
              <span>Generate Recipes</span>
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-medium flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
