import { useRef, useState } from "react";
import { Bookmark, Camera, ChevronDown, Loader2, Plus, Trash2 } from "lucide-react";
import { cleanFoodName, cleanLoggedMealTitle, parseCustomFoodInput } from "@/lib/portionClassifier";
import type { MacroEntry, MealType } from "@/types/nutrition";
import type { MealMeta } from "./mealConfig";

interface MealCardProps {
  meta: MealMeta;
  loggedItems: MacroEntry[];
  quickChips: string[];
  activeMealFilter: MealType | "all";
  upcomingMeal: MealType;
  expandedEmpty?: boolean;
  onExpandEmpty?: () => void;
  onCollapseEmpty?: () => void;
  estimating: string | null;
  analyzing: MealType | null;
  dateLoading: boolean;
  onOpenStaples: (mealType: MealType) => void;
  onPhotoPicked: (mealType: MealType, file: File) => void;
  onEditItem: (mealType: MealType, item: MacroEntry) => void;
  onSaveAsStaple: (mealType: MealType, item: MacroEntry) => void;
  onRequestDeleteItem: (mealType: MealType, item: MacroEntry) => void;
  onOpenPicker: (mealType: MealType, foodName: string, isCustom?: boolean) => void;
  onDirectCustomLog: (mealType: MealType, foodName: string, quantity: string) => void;
}

export function MealCard({
  meta,
  loggedItems,
  quickChips,
  activeMealFilter,
  upcomingMeal,
  expandedEmpty: controlledExpandedEmpty,
  onExpandEmpty,
  onCollapseEmpty,
  estimating,
  analyzing,
  dateLoading,
  onOpenStaples,
  onPhotoPicked,
  onEditItem,
  onSaveAsStaple,
  onRequestDeleteItem,
  onOpenPicker,
  onDirectCustomLog,
}: MealCardProps) {
  const { key, label, icon: Icon, color, bg, border } = meta;
  const fileRef = useRef<HTMLInputElement>(null);
  const [customText, setCustomText] = useState("");
  const [localExpandedEmpty, setLocalExpandedEmpty] = useState(false);
  const expandedEmpty = controlledExpandedEmpty ?? localExpandedEmpty;

  const mealKcal = loggedItems.reduce((s, i) => s + i.calories, 0);
  const isEmptyInactiveOnMobile =
    activeMealFilter === "all" &&
    loggedItems.length === 0 &&
    key !== upcomingMeal &&
    !expandedEmpty;

  const submitCustomInput = () => {
    const text = customText.trim();
    if (!text || dateLoading) return;
    const parsed = parseCustomFoodInput(text);
    const hasMeasurement = /\d+\s*(g|gm|gms|gram|grams|ml|l|ltr|kg)\b/i.test(text);
    const hasPortionCount =
      /\b(\d+|half|one|two|three|four|five)\s*(box|boxes|packet|packets|plate|plates|piece|pieces|slice|slices|scoop|scoops|tbsp|tsp|cup|cups|serving|servings|ladle|ladles|glass|glasses|roti|rotis|chapati|chapatis|egg|eggs)\b/i.test(
        text
      );
    const isComplexMeal =
      text.length > 25 || text.split(/\s+/).length > 3 || /\b(with|and|from|plus|\+)\b/i.test(text);

    if (hasMeasurement || hasPortionCount || isComplexMeal) {
      onDirectCustomLog(key, parsed.foodName || text, parsed.quantity);
    } else {
      onOpenPicker(key, text.toUpperCase(), true);
    }
    setCustomText("");
  };

  return (
    <div
      id={key}
      className="rounded-3xl bg-[#121418] border border-white/[0.06] p-3.5 sm:p-5 md:p-6 space-y-3 sm:space-y-4 scroll-mt-24 group hover:border-white/[0.12] transition-all"
    >
      <div className="flex items-center gap-2.5 sm:gap-3">
        <div
          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-2xl flex items-center justify-center border shrink-0 ${bg} ${border}`}
        >
          <Icon className={`w-4 h-4 ${color}`} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white tracking-tight">{label}</p>
          {mealKcal > 0 ? (
            <p className="text-[11px] font-sans font-medium text-white/40">{Math.round(mealKcal)} kcal</p>
          ) : isEmptyInactiveOnMobile ? (
            <p className="text-[10px] text-white/35 sm:hidden">
              {quickChips.length > 0 ? `${quickChips.length} menu options` : "Empty slot"}
            </p>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isEmptyInactiveOnMobile && (
            <button
              type="button"
              onClick={() => {
                setLocalExpandedEmpty(true);
                onExpandEmpty?.();
              }}
              className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-black text-[11px] font-bold transition-all active:scale-95"
            >
              <Plus className="w-3 h-3" />
              <span>Log</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenStaples(key)}
            aria-label={`Log saved staples to ${label}`}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:border-amber-400/30 hover:text-white text-xs font-semibold transition-all"
            title={`Log saved staples to ${label}`}
          >
            <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden min-[380px]:inline">Staples</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={analyzing === key}
            aria-label={`Analyze ${label} photo`}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-all ${
              analyzing === key
                ? "border-white/10 text-white/30 bg-transparent"
                : "border-white/[0.08] bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {analyzing === key ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span className="hidden min-[380px]:inline">
              {analyzing === key ? "Analyzing..." : "Photo"}
            </span>
          </button>
          {activeMealFilter === "all" &&
            loggedItems.length === 0 &&
            key !== upcomingMeal &&
            expandedEmpty && (
              <button
                type="button"
                onClick={() => {
                  setLocalExpandedEmpty(false);
                  onCollapseEmpty?.();
                }}
                aria-label="Collapse empty meal slot"
                className="sm:hidden w-7 h-7 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white"
              >
                <ChevronDown className="w-3.5 h-3.5 rotate-180" />
              </button>
            )}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            ref={fileRef}
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) onPhotoPicked(key, f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div
        className={
          isEmptyInactiveOnMobile ? "hidden sm:block space-y-3.5 sm:space-y-4" : "space-y-3.5 sm:space-y-4"
        }
      >
        {loggedItems.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {loggedItems.map(item => (
              <div
                key={item.id}
                className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3 py-2.5 rounded-2xl hover:bg-white/[0.02] border-b border-white/[0.04] last:border-0 transition-colors group/item"
              >
                <button
                  type="button"
                  onClick={() => onEditItem(key, item)}
                  className="flex-1 text-left cursor-pointer min-w-0"
                >
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <p className="text-xs font-semibold text-white group-hover/item:text-emerald-400 transition-colors break-words leading-snug">
                      {item.quantity ? cleanLoggedMealTitle(item.name, true).toUpperCase() : item.name}
                    </p>
                    {item.quantity && (
                      <span className="text-[10px] text-white/50 font-medium bg-white/[0.04] border border-white/[0.06] px-2 py-0.5 rounded-full whitespace-nowrap">
                        {item.quantity.length > 25 ? "1 serving" : item.quantity}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/40 font-sans mt-0.5">
                    {item.calories} kcal &middot; P {item.protein}g &middot; C {item.carbs}g &middot; F{" "}
                    {item.fats}g
                  </p>
                </button>

                <div className="flex items-center gap-0.5 sm:gap-1 opacity-75 sm:opacity-60 group-hover/item:opacity-100 transition-opacity shrink-0">
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onSaveAsStaple(key, item);
                    }}
                    title="Save as permanent daily staple"
                    aria-label={`Save ${item.name} as staple`}
                    className="text-white/35 hover:text-amber-400 transition-colors p-1.5 rounded-lg hover:bg-amber-400/10"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteItem(key, item)}
                    title="Delete item"
                    aria-label={`Delete ${item.name}`}
                    className="text-white/35 hover:text-rose-400 transition-colors p-1.5 rounded-lg hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {quickChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-0.5">
            {quickChips.map(item => {
              const cleanedItem = cleanFoodName(item);
              const chipKey = key + ":" + cleanedItem;
              const isLoading = estimating === chipKey;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => onOpenPicker(key, cleanedItem)}
                  disabled={!!estimating || dateLoading}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full border text-[11px] sm:text-xs font-medium transition-all max-w-full ${
                    isLoading
                      ? "border-white/10 text-white/30"
                      : "border-white/[0.08] bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:border-white/20 hover:text-white"
                  }`}
                >
                  {isLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  ) : (
                    <Plus className="w-3 h-3 text-white/40 shrink-0" />
                  )}
                  <span className="truncate">{cleanedItem}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <input
            type="text"
            aria-label={`Add custom food to ${label}`}
            placeholder="Add custom item (e.g. 2 chapatis, 1 glass milk, 2 ladles dal)..."
            value={customText}
            onChange={e => setCustomText(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) submitCustomInput();
            }}
            className="flex-1 min-w-0 bg-white/[0.03] border border-white/[0.08] rounded-full px-4 py-2.5 text-xs text-white placeholder-white/35 focus:outline-none focus:border-white/25 transition-all"
          />
          <button
            type="button"
            onClick={submitCustomInput}
            disabled={!!estimating || dateLoading}
            className="px-5 py-2.5 bg-white text-black rounded-full text-xs font-bold uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] disabled:opacity-40 transition-all flex items-center gap-1.5 shadow-sm"
          >
            {estimating?.startsWith(key + ":") ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
            ) : null}
            <span>Add</span>
          </button>
        </div>
      </div>
    </div>
  );
}
