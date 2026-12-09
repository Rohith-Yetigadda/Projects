import { useState, type FormEvent, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { Check, ChefHat, ChevronDown, ChevronUp, Info, Package, SlidersHorizontal, Sparkles, X } from "lucide-react";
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
  const [showGearAndSkill, setShowGearAndSkill] = useState(false);
  const [customIngredient, setCustomIngredient] = useState("");
  const [newCustomGear, setNewCustomGear] = useState("");

  const handleIngredientSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customIngredient.trim().slice(0, 100);
    if (!cleaned) return;
    onAddCustomIngredient(cleaned);
    setCustomIngredient("");
  };

  const handleGearSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newCustomGear.trim().slice(0, 60);
    if (!cleaned) return;
    onAddCustomGear(cleaned);
    setNewCustomGear("");
  };

  const gearSummary = selectedMethods.includes("any")
    ? "Any Hostel Gear"
    : selectedMethods
        .map(id => STANDARD_COOKING_METHODS.find(m => m.id === id)?.label || id)
        .join(", ");

  const skillLabel =
    COOKING_SKILL_LEVELS.find(s => s.id === selectedSkill)?.label || selectedSkill;

  if (hasRecipes && isCollapsed) {
    return (
      <div className="rounded-2xl bg-[#121418] border border-white/[0.08] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-white truncate">
                {selectedIngredients.length} Ingredients
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.04] text-white/60 border border-white/[0.06] uppercase tracking-wider font-semibold max-w-full truncate">
                {skillLabel}
              </span>
            </div>
            <p className="text-[11px] text-white/45 truncate mt-0.5">{gearSummary}</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSetCollapsed(false)}
            className="h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/80 hover:text-white text-xs font-semibold border border-white/[0.08] transition-all flex items-center gap-1"
          >
            <span>Refine</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating || selectedIngredients.length === 0}
            className="h-9 px-3.5 rounded-xl bg-white text-black hover:bg-white/90 text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-40"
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

  const allChips = [
    ...pantryItems,
    ...selectedIngredients
      .filter(name => !pantryItems.some(p => p.name.toLowerCase() === name.toLowerCase()))
      .map(name => ({ id: `custom-${name}`, name, quantity: null as number | null, unit: "" })),
  ];
  const visibleChips = showAllIngredients ? allChips : allChips.slice(0, 8);
  const hiddenCount = Math.max(0, allChips.length - 8);

  return (
    <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-4 sm:p-6 shadow-xl space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
            Kitchen Ingredients
          </span>
          <span className="text-[11px] font-mono text-orange-400 font-semibold">
            ({selectedIngredients.length})
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          {pantryItems.length > 0 && (
            <div className="flex items-center gap-1.5 text-white/45">
              <button
                type="button"
                onClick={onSelectAll}
                className="px-2 py-1 hover:text-white transition-colors font-semibold"
              >
                All
              </button>
              <span className="text-white/15">&middot;</span>
              <button
                type="button"
                onClick={onDeselectAll}
                className="px-2 py-1 hover:text-white transition-colors font-semibold"
              >
                Clear
              </button>
            </div>
          )}
          {hasRecipes && (
            <button
              type="button"
              onClick={() => onSetCollapsed(true)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white/70 hover:text-white flex items-center gap-1 text-[11px] font-semibold"
            >
              <span>Done</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Ingredient Pills */}
      {loadingPantry ? (
        <div className="flex flex-wrap gap-2 py-1">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-8 w-24 rounded-full bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : allChips.length === 0 ? (
        <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-white/50">
            Add items below or stock your Pantry for 1-tap selection.
          </p>
          <Link
            to="/app/pantry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.05] border border-white/[0.1] text-white/80 text-xs font-semibold hover:bg-white/[0.1] self-start sm:self-auto"
          >
            <Package className="w-3.5 h-3.5 text-orange-400" />
            <span>Open Pantry</span>
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {visibleChips.map(item => {
            const isSelected = selectedIngredients.some(
              s => s.toLowerCase() === item.name.toLowerCase()
            );
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleIngredient(item.name)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 border ${
                  isSelected
                    ? "bg-orange-500/15 border-orange-500/40 text-orange-200 font-semibold"
                    : "bg-white/[0.02] border-white/[0.06] text-white/50 hover:text-white hover:border-white/15"
                }`}
              >
                <span className="truncate max-w-[160px]">{item.name}</span>
                {item.quantity !== null && (
                  <span className="text-[10px] opacity-55">
                    {item.quantity} {item.unit}
                  </span>
                )}
                {isSelected && <Check className="w-3 h-3 text-orange-400 shrink-0" />}
              </button>
            );
          })}
          {!showAllIngredients && hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllIngredients(true)}
              className="px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs font-semibold text-white/60 hover:text-white transition-all"
            >
              +{hiddenCount} more
            </button>
          )}
          {showAllIngredients && allChips.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllIngredients(false)}
              className="px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs font-semibold text-white/50 hover:text-white transition-all"
            >
              Less
            </button>
          )}
        </div>
      )}

      {/* Extra ingredient input */}
      <form onSubmit={handleIngredientSubmit} className="flex gap-2">
        <input
          type="text"
          maxLength={100}
          placeholder="+ Add extra ingredient (e.g. Paneer, Sriracha, Mayo)..."
          value={customIngredient}
          onChange={e => setCustomIngredient(e.target.value)}
          aria-label="Add extra ingredient"
          className="flex-1 min-w-0 bg-white/[0.02] border border-white/[0.06] rounded-xl px-3.5 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/25"
        />
        <button
          type="submit"
          disabled={!customIngredient.trim()}
          className="px-4 py-2 rounded-xl bg-white/[0.06] text-white text-xs font-semibold border border-white/[0.08] hover:bg-white/[0.12] disabled:opacity-30 transition-all shrink-0"
        >
          Add
        </button>
      </form>

      {/* Compact Gear & Skill Bar (Collapsible) */}
      <div className="rounded-2xl bg-white/[0.02] border border-white/[0.05]">
        <button
          type="button"
          onClick={() => setShowGearAndSkill(p => !p)}
          aria-expanded={showGearAndSkill}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span className="text-xs text-white/75 truncate">
              <strong className="font-semibold text-white">{skillLabel}</strong>
              <span className="text-white/40"> &middot; {gearSummary}</span>
            </span>
          </div>
          <span className="text-[11px] font-semibold text-white/50 flex items-center gap-1 shrink-0">
            <span>{showGearAndSkill ? "Hide" : "Customize"}</span>
            {showGearAndSkill ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>

        {showGearAndSkill && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-white/[0.05] space-y-3">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/40 block">
                Cooking Skill
              </span>
              <div className="grid grid-cols-3 gap-1 bg-black/30 p-1 rounded-xl border border-white/[0.06]">
                {COOKING_SKILL_LEVELS.map(level => {
                  const active = selectedSkill === level.id;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => onSelectSkill(level.id)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all text-center ${
                        active ? "bg-white text-black shadow-sm font-bold" : "text-white/55 hover:text-white"
                      }`}
                    >
                      {level.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/40 block">
                Available Gear
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STANDARD_COOKING_METHODS.map(m => {
                  const Icon = m.icon;
                  const active = selectedMethods.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onToggleMethod(m.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5 ${
                        active
                          ? "bg-orange-500/15 border-orange-500/40 text-orange-200 font-semibold"
                          : "bg-white/[0.02] border-white/[0.06] text-white/55 hover:text-white"
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? "text-orange-400" : "text-white/35"}`} />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
                {customGearList.map(gear => {
                  const active = selectedMethods.includes(gear);
                  return (
                    <div
                      key={gear}
                      className={`inline-flex items-center rounded-xl text-xs border transition-all ${
                        active
                          ? "bg-orange-500/15 border-orange-500/40 text-orange-200 font-semibold"
                          : "bg-white/[0.02] border-white/[0.06] text-white/55"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleMethod(gear)}
                        className="pl-3 pr-1.5 py-1.5 text-left"
                      >
                        {gear}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${gear}`}
                        onClick={e => onRemoveCustomGear(gear, e)}
                        className="pr-2.5 pl-1 py-1.5 text-white/40 hover:text-rose-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleGearSubmit} className="flex gap-2 pt-1">
                <input
                  type="text"
                  maxLength={60}
                  placeholder="+ Custom gear (e.g. Rice Cooker, Toaster)..."
                  value={newCustomGear}
                  onChange={e => setNewCustomGear(e.target.value)}
                  aria-label="Add custom cooking gear"
                  className="flex-1 min-w-0 bg-black/30 border border-white/[0.06] rounded-xl px-3 py-1.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/25"
                />
                <button
                  type="submit"
                  disabled={!newCustomGear.trim()}
                  className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] text-white text-xs font-semibold border border-white/[0.08] hover:bg-white/[0.12] disabled:opacity-30 shrink-0"
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Footer: Auto-deduct toggle + Generate CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onToggleAutoDeduct}
          role="switch"
          aria-checked={autoDeductPantry}
          className="flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2.5 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/15 transition-all"
        >
          <span className="text-xs font-semibold text-white/75">
            Auto-deduct from pantry
          </span>
          <span
            className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${
              autoDeductPantry ? "bg-emerald-500" : "bg-white/15"
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm absolute top-0.5 transition-all ${
                autoDeductPantry ? "left-[18px]" : "left-0.5"
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={onGenerate}
          disabled={generating || selectedIngredients.length === 0}
          className="h-11 px-6 rounded-full bg-white text-black font-extrabold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.99] transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-40 sm:min-w-[200px]"
        >
          {generating ? (
            <>
              <div className="w-4 h-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />
              <span>Generating Recipes...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-orange-500" />
              <span>Generate Recipes</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
