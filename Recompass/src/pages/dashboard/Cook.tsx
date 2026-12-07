import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Package,
  ShoppingCart,
  Sparkles,
  Trash2,
} from "lucide-react";
import { IngredientSelector } from "@/components/cook/IngredientSelector";
import { RecipeCard } from "@/components/cook/RecipeCard";
import { RecipeModal } from "@/components/cook/RecipeModal";
import type { CookingSkillLevel } from "@/components/cook/cookConstants";
import { useAuth } from "@/hooks/useAuth";
import { getLocalDateStr, shiftLocalDateStr } from "@/lib/dateUtils";
import { applyPantryDeductions, getRecipePantryImpact } from "@/lib/pantryDeduction";
import { getStockStatus } from "@/lib/pantryHelpers";
import {
  clearCachedGeneratedRecipes,
  generateCookRecipesAI,
  getCookPreferences,
  readCachedGeneratedRecipes,
  readLocalCookPreferences,
  saveCookPreferences,
  writeCachedGeneratedRecipes,
} from "@/services/cookService";
import { addRestockItemsToGroceries } from "@/services/groceriesService";
import { getDailyLog, saveDailyLog } from "@/services/logService";
import { getPantryItems, savePantryItems } from "@/services/pantryService";
import type { MealType } from "@/types/nutrition";
import type { PantryItem, Recipe, StockStatus } from "@/types/pantry";

export default function Cook() {
  const { currentUser, userProfile } = useAuth();
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);
  const [selectedMethods, setSelectedMethods] = useState<string[]>(["any"]);
  const [customGearList, setCustomGearList] = useState<string[]>([]);
  const [selectedSkill, setSelectedSkill] = useState<CookingSkillLevel>("intermediate");

  const [loadingPantry, setLoadingPantry] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [savedRecipes, setSavedRecipes] = useState<Recipe[]>([]);

  const [activeRecipeTab, setActiveRecipeTab] = useState<"generated" | "saved">("generated");
  const [activeMobileCardIndex, setActiveMobileCardIndex] = useState(0);
  const [isFormCollapsed, setIsFormCollapsed] = useState(true);
  const [activeCookingRecipe, setActiveCookingRecipe] = useState<Recipe | null>(null);

  const recipesSectionRef = useRef<HTMLDivElement>(null);
  const carouselContainerRef = useRef<HTMLDivElement>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [autoDeductPantry, setAutoDeductPantry] = useState(true);
  const [restockAlertItems, setRestockAlertItems] = useState<
    Array<{ id: string; name: string; quantity: number; unit: string; category: string; status: StockStatus }> | null
  >(null);
  const [addedToGroceries, setAddedToGroceries] = useState(false);
  const [addingToGroceries, setAddingToGroceries] = useState(false);

  const [loggingRecipeId, setLoggingRecipeId] = useState<string | null>(null);
  const [loggedStatus, setLoggedStatus] = useState<{ [recipeId: string]: string }>({});
  const [logSlotChoice, setLogSlotChoice] = useState<"auto" | MealType>("auto");
  const [logDateChoice, setLogDateChoice] = useState<"today" | "yesterday">("today");

  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;

    Promise.resolve().then(() => {
      if (!isMounted) return;
      const cachedGenerated = readCachedGeneratedRecipes(currentUser.uid);
      setRecipes(cachedGenerated);
      if (cachedGenerated.length > 0) setIsFormCollapsed(true);

      const localPrefs = readLocalCookPreferences(currentUser.uid);
      setSavedRecipes(localPrefs.savedRecipes);
      setCustomGearList(localPrefs.customGear);

      getCookPreferences(currentUser.uid).then(prefs => {
        if (!isMounted) return;
        setSavedRecipes(prefs.savedRecipes);
        setCustomGearList(prefs.customGear);
      });
    });

    return () => { isMounted = false; };
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;
    getPantryItems(currentUser.uid)
      .then(items => {
        if (!isMounted) return;
        const stocked = items.filter(i => i.quantity > 0);
        setPantryItems(stocked);
        setSelectedIngredients(stocked.map(i => i.name));
      })
      .catch(err => console.error("Error fetching pantry for recipes:", err))
      .finally(() => {
        if (isMounted) setLoadingPantry(false);
      });
    return () => { isMounted = false; };
  }, [currentUser]);

  const toggleSaveRecipe = (recipe: Recipe) => {
    if (!currentUser) return;
    setSavedRecipes(prev => {
      const exists = prev.some(
        r => r.id === recipe.id || r.title.toLowerCase() === recipe.title.toLowerCase()
      );
      const updated = exists
        ? prev.filter(r => r.id !== recipe.id && r.title.toLowerCase() !== recipe.title.toLowerCase())
        : [recipe, ...prev];
      saveCookPreferences(currentUser.uid, { savedRecipes: updated }).catch(() => {});
      return updated;
    });
  };

  const isRecipeSaved = (recipeId: string, title: string) =>
    savedRecipes.some(r => r.id === recipeId || r.title.toLowerCase() === title.toLowerCase());

  const handleClearGeneratedRecipes = () => {
    setRecipes([]);
    if (currentUser) clearCachedGeneratedRecipes(currentUser.uid);
  };

  const scrollToRecipeIndex = (index: number) => {
    setActiveMobileCardIndex(index);
    const container = carouselContainerRef.current;
    if (!container) return;
    const cards = container.querySelectorAll<HTMLElement>("[data-recipe-card]");
    const card = cards[index];
    if (!card) return;
    const targetScrollLeft =
      container.scrollLeft +
      (card.getBoundingClientRect().left - container.getBoundingClientRect().left) -
      (container.clientWidth - card.clientWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetScrollLeft), behavior: "smooth" });
  };

  const handleCarouselScroll = () => {
    const container = carouselContainerRef.current;
    if (!container) return;
    const cards = container.querySelectorAll<HTMLElement>("[data-recipe-card]");
    if (cards.length === 0) return;
    const containerCenter = container.getBoundingClientRect().left + container.offsetWidth / 2;
    let closestIndex = 0;
    let closestDist = Infinity;
    cards.forEach((card, idx) => {
      const rect = card.getBoundingClientRect();
      const dist = Math.abs(containerCenter - (rect.left + rect.width / 2));
      if (dist < closestDist) {
        closestDist = dist;
        closestIndex = idx;
      }
    });
    setActiveMobileCardIndex(closestIndex);
  };

  const toggleMethod = (id: string) => {
    if (id === "any") {
      setSelectedMethods(["any"]);
      return;
    }
    const withoutAny = selectedMethods.filter(m => m !== "any");
    if (withoutAny.includes(id)) {
      const remaining = withoutAny.filter(m => m !== id);
      setSelectedMethods(remaining.length === 0 ? ["any"] : remaining);
    } else {
      setSelectedMethods([...withoutAny, id]);
    }
  };

  const handleAddCustomGear = (gear: string) => {
    if (!currentUser || customGearList.includes(gear)) return;
    const updated = [...customGearList, gear];
    setCustomGearList(updated);
    saveCookPreferences(currentUser.uid, { customGear: updated }).catch(() => {});
    setSelectedMethods([...selectedMethods.filter(m => m !== "any"), gear]);
  };

  const handleRemoveCustomGear = (gear: string, e: MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) return;
    const updated = customGearList.filter(g => g !== gear);
    setCustomGearList(updated);
    saveCookPreferences(currentUser.uid, { customGear: updated }).catch(() => {});
    const remainingSelected = selectedMethods.filter(m => m !== gear);
    setSelectedMethods(remainingSelected.length === 0 ? ["any"] : remainingSelected);
  };

  const handleGenerateRecipes = async () => {
    if (selectedIngredients.length === 0) {
      setErrorMsg("Please select at least 1 ingredient from your pantry.");
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    try {
      const effectiveMethods = selectedMethods.includes("any")
        ? ["any standard hostel equipment", ...customGearList]
        : selectedMethods;

      const selectedPantryData = selectedIngredients.map(name => {
        const found = pantryItems.find(p => p.name.toLowerCase() === name.toLowerCase());
        return found
          ? { id: found.id, name: found.name, quantity: found.quantity, unit: found.unit, category: found.category }
          : { id: name, name, quantity: 1, unit: "pcs", category: "Other" };
      });

      const received = await generateCookRecipesAI({
        pantryItems: selectedPantryData,
        goal: userProfile?.goal || "high protein nutrition",
        diet: userProfile?.diet || "eggetarian",
        methods: effectiveMethods,
        skillLevel: selectedSkill,
      });

      const stampedRecipes = received.map((r, idx) => ({
        ...r,
        id: `${r.id || "recipe"}_${Date.now()}_${idx}`,
      }));

      setRecipes(stampedRecipes);
      setActiveRecipeTab("generated");
      setActiveMobileCardIndex(0);
      setIsFormCollapsed(true);
      if (currentUser) writeCachedGeneratedRecipes(currentUser.uid, stampedRecipes);

      setTimeout(() => {
        recipesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    } catch (err) {
      console.error("Error generating recipes:", err);
      setErrorMsg("Failed to generate recipes. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const handleAddLowStockToGroceries = async () => {
    if (!currentUser || !restockAlertItems?.length) return;
    setAddingToGroceries(true);
    try {
      const addedCount = await addRestockItemsToGroceries(currentUser.uid, restockAlertItems);
      setAddedToGroceries(true);
      if (addedCount === 0) {
        setErrorMsg(null);
      }
    } catch (err) {
      console.error("Error adding low stock items to groceries:", err);
    } finally {
      setAddingToGroceries(false);
    }
  };

  const handleLogMeal = async (recipe: Recipe) => {
    if (!currentUser) return;
    setLoggingRecipeId(recipe.id);
    try {
      const today = getLocalDateStr();
      const targetDate = logDateChoice === "yesterday" ? shiftLocalDateStr(today, -1) : today;
      const currentHour = new Date().getHours();
      let mealType: MealType = logSlotChoice === "auto" ? "snacks" : logSlotChoice;
      if (logSlotChoice === "auto") {
        if (currentHour >= 6 && currentHour < 11) mealType = "breakfast";
        else if (currentHour >= 11 && currentHour < 16) mealType = "lunch";
        else if (currentHour >= 18 && currentHour < 23) mealType = "dinner";
      }

      const dayLog = await getDailyLog(currentUser.uid, targetDate);
      const entry = {
        id: Date.now().toString(),
        name: recipe.title.toUpperCase(),
        quantity: "1 serving",
        calories: Math.round(recipe.macros.calories || 0),
        protein: Math.round(recipe.macros.protein || 0),
        carbs: Math.round(recipe.macros.carbs || 0),
        fats: Math.round(recipe.macros.fats || 0),
        loggedAt: new Date().toISOString(),
      };
      await saveDailyLog(currentUser.uid, targetDate, {
        ...dayLog,
        [mealType]: [...(dayLog[mealType] || []), entry],
      });

      let deductedSummary = "";
      if (autoDeductPantry && pantryItems.length > 0) {
        try {
          const impacts = getRecipePantryImpact(recipe.ingredients, pantryItems, recipe.pantryDeductions);
          const updatedPantry = applyPantryDeductions(pantryItems, impacts);
          const newlyLow = updatedPantry.filter(p => {
            const status = getStockStatus(p);
            const impact = impacts.find(imp => imp.matchedItem?.id === p.id);
            return impact && impact.deductQuantity > 0 && (status === "low_stock" || status === "depleted");
          });

          await savePantryItems(currentUser.uid, updatedPantry);
          setPantryItems(updatedPantry.filter(i => i.quantity > 0));
          const deductedCount = impacts.filter(i => i.matchedItem && i.deductQuantity > 0).length;
          if (deductedCount > 0) {
            deductedSummary = ` • Deducted ${deductedCount} item${deductedCount > 1 ? "s" : ""}`;
          }
          if (newlyLow.length > 0) {
            setRestockAlertItems(
              newlyLow.map(p => ({
                id: p.id,
                name: p.name,
                quantity: p.quantity,
                unit: p.unit,
                category: String(p.category),
                status: getStockStatus(p),
              }))
            );
            setAddedToGroceries(false);
          }
        } catch (pantryErr) {
          console.error("Failed auto-deducting pantry:", pantryErr);
        }
      }

      setLoggedStatus(prev => ({
        ...prev,
        [recipe.id]: `Logged to ${mealType.toUpperCase()}${deductedSummary}`,
      }));
    } catch (err) {
      console.error("Error logging recipe meal:", err);
    } finally {
      setLoggingRecipeId(null);
    }
  };

  const displayedRecipes = activeRecipeTab === "generated" ? recipes : savedRecipes;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 animate-in fade-in duration-500 pb-2 sm:pb-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-2.5">
            <ChefHat className="w-3 h-3 text-orange-400" />
            <span>Recipe Engine</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">
            Cook
          </h1>
          <p className="text-sm font-normal text-white/45 mt-1.5">
            Pick ingredients from your pantry to generate high-protein hostel meals in seconds.
          </p>
        </div>

        <Link
          to="/app/pantry"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/80 text-xs font-bold uppercase tracking-wider hover:bg-white/[0.08] hover:text-white transition-all shadow-sm self-start sm:self-auto"
        >
          <Package className="w-3.5 h-3.5 text-orange-400" />
          <span>Pantry</span>
        </Link>
      </div>

      <IngredientSelector
        pantryItems={pantryItems}
        loadingPantry={loadingPantry}
        selectedIngredients={selectedIngredients}
        selectedMethods={selectedMethods}
        customGearList={customGearList}
        selectedSkill={selectedSkill}
        autoDeductPantry={autoDeductPantry}
        hasRecipes={recipes.length > 0}
        isCollapsed={isFormCollapsed}
        generating={generating}
        errorMsg={errorMsg}
        onSetCollapsed={setIsFormCollapsed}
        onToggleIngredient={name =>
          setSelectedIngredients(prev =>
            prev.includes(name) ? prev.filter(i => i !== name) : [...prev, name]
          )
        }
        onSelectAll={() => setSelectedIngredients(pantryItems.map(i => i.name))}
        onDeselectAll={() => setSelectedIngredients([])}
        onAddCustomIngredient={name =>
          setSelectedIngredients(prev => (prev.includes(name) ? prev : [...prev, name]))
        }
        onToggleMethod={toggleMethod}
        onAddCustomGear={handleAddCustomGear}
        onRemoveCustomGear={handleRemoveCustomGear}
        onSelectSkill={setSelectedSkill}
        onToggleAutoDeduct={() => setAutoDeductPantry(p => !p)}
        onGenerate={handleGenerateRecipes}
      />

      {(recipes.length > 0 || savedRecipes.length > 0) && (
        <div ref={recipesSectionRef} className="space-y-3 pt-2 scroll-mt-6">
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center bg-white/[0.03] p-1 rounded-2xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setActiveRecipeTab("generated");
                  setActiveMobileCardIndex(0);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeRecipeTab === "generated"
                    ? "bg-orange-500 text-black shadow-md shadow-orange-500/20 font-extrabold"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Recipes ({recipes.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveRecipeTab("saved");
                  setActiveMobileCardIndex(0);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeRecipeTab === "saved"
                    ? "bg-orange-500 text-black shadow-md shadow-orange-500/20 font-extrabold"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Saved ({savedRecipes.length})</span>
              </button>
            </div>

            {activeRecipeTab === "generated" && recipes.length > 0 && (
              <button
                type="button"
                onClick={handleClearGeneratedRecipes}
                className="px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-rose-500/10 text-white/40 hover:text-rose-400 border border-white/[0.06] hover:border-rose-500/30 transition-all text-xs font-semibold flex items-center gap-1.5"
                title="Clear generated recipes"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-white/45 pb-1 pt-0.5">
            <span className="text-[11px] sm:text-xs leading-snug line-clamp-2 sm:line-clamp-none">
              {activeRecipeTab === "generated"
                ? `Tailored for ${selectedSkill.toUpperCase()} skill • ${
                    selectedMethods.includes("any") ? "All hostel equipment" : selectedMethods.join(", ")
                  }`
                : "Your bookmarked hostel meals"}
            </span>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
              <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5">
                {(["today", "yesterday"] as const).map(dKey => (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => setLogDateChoice(dKey)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-all cursor-pointer ${
                      logDateChoice === dKey ? "bg-white text-black" : "text-white/50 hover:text-white"
                    }`}
                  >
                    {dKey}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5">
                {(["auto", "breakfast", "lunch", "snacks", "dinner"] as const).map(slot => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setLogSlotChoice(slot)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-all cursor-pointer ${
                      logSlotChoice === slot ? "bg-white text-black" : "text-white/50 hover:text-white"
                    }`}
                  >
                    {slot === "breakfast" ? "B'fast" : slot}
                  </button>
                ))}
              </div>

              {displayedRecipes.length > 1 && (
                <div className="flex md:hidden items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-bold text-orange-400">
                    {activeMobileCardIndex + 1}/{displayedRecipes.length}
                  </span>
                  <div className="flex items-center bg-white/[0.04] border border-white/[0.08] rounded-xl p-0.5">
                    <button
                      type="button"
                      onClick={() => scrollToRecipeIndex(Math.max(0, activeMobileCardIndex - 1))}
                      disabled={activeMobileCardIndex === 0}
                      className="p-1 rounded-lg text-white/70 hover:text-white disabled:opacity-25 transition-all"
                      aria-label="Previous recipe"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        scrollToRecipeIndex(Math.min(displayedRecipes.length - 1, activeMobileCardIndex + 1))
                      }
                      disabled={activeMobileCardIndex >= displayedRecipes.length - 1}
                      className="p-1 rounded-lg text-white/70 hover:text-white disabled:opacity-25 transition-all"
                      aria-label="Next recipe"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {restockAlertItems && restockAlertItems.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-amber-500/[0.08] border border-amber-500/20 p-4 shadow-xl animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight flex items-center gap-2">
                      <span>Pantry Restock Alert</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        {restockAlertItems.length} low
                      </span>
                    </h3>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {restockAlertItems.map(item => (
                        <span
                          key={item.id}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 ${
                            item.quantity <= 0
                              ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                              : "bg-amber-500/10 border-amber-500/30 text-amber-300"
                          }`}
                        >
                          <span>
                            {item.name} ({item.quantity <= 0 ? "Out" : `${item.quantity} ${item.unit}`})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAddLowStockToGroceries}
                  disabled={addingToGroceries || addedToGroceries}
                  className="px-4 py-2 rounded-full bg-white text-black text-xs font-bold uppercase tracking-wider hover:bg-white/90 disabled:opacity-60 transition-all shrink-0 self-end sm:self-center flex items-center gap-1.5"
                >
                  {addedToGroceries ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Added to Groceries</span>
                    </>
                  ) : addingToGroceries ? (
                    <span>Adding...</span>
                  ) : (
                    <>
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Add to Groceries</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {displayedRecipes.length === 0 ? (
            <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-8 text-center max-w-md mx-auto my-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center mx-auto mb-3">
                {activeRecipeTab === "saved" ? <Bookmark className="w-6 h-6" /> : <ChefHat className="w-6 h-6" />}
              </div>
              <h3 className="text-base font-bold text-white mb-1">
                {activeRecipeTab === "saved" ? "No Saved Recipes Yet" : "No Recipes Generated Yet"}
              </h3>
              <p className="text-xs text-white/50 leading-relaxed mb-4">
                {activeRecipeTab === "saved"
                  ? "Tap the bookmark icon on any recipe to save it here for later."
                  : 'Select your ingredients above and tap "Generate Recipes" to create high-protein hostel meals.'}
              </p>
            </div>
          ) : (
            <div
              ref={carouselContainerRef}
              onScroll={handleCarouselScroll}
              className="flex md:grid md:grid-cols-2 lg:grid-cols-3 items-stretch gap-4 pb-4 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
            >
              {displayedRecipes.map(recipe => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  impacts={getRecipePantryImpact(recipe.ingredients, pantryItems, recipe.pantryDeductions)}
                  saved={isRecipeSaved(recipe.id, recipe.title)}
                  loggedMessage={loggedStatus[recipe.id]}
                  isLogging={loggingRecipeId === recipe.id}
                  logDateChoice={logDateChoice}
                  logSlotChoice={logSlotChoice}
                  onToggleSave={toggleSaveRecipe}
                  onViewSteps={setActiveCookingRecipe}
                  onLogMeal={handleLogMeal}
                />
              ))}
              <div className="w-1 shrink-0 md:hidden pointer-events-none" />
            </div>
          )}

          {displayedRecipes.length > 1 && (
            <div className="flex md:hidden items-center justify-center gap-1.5 pt-1 pb-2">
              {displayedRecipes.map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => scrollToRecipeIndex(idx)}
                  aria-label={`View recipe ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === activeMobileCardIndex ? "w-5 bg-orange-400" : "w-1.5 bg-white/25 hover:bg-white/40"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <RecipeModal
        recipe={activeCookingRecipe}
        impacts={
          activeCookingRecipe
            ? getRecipePantryImpact(
                activeCookingRecipe.ingredients,
                pantryItems,
                activeCookingRecipe.pantryDeductions
              )
            : []
        }
        saved={
          activeCookingRecipe ? isRecipeSaved(activeCookingRecipe.id, activeCookingRecipe.title) : false
        }
        isLogging={activeCookingRecipe ? loggingRecipeId === activeCookingRecipe.id : false}
        loggedMessage={activeCookingRecipe ? loggedStatus[activeCookingRecipe.id] : undefined}
        onClose={() => setActiveCookingRecipe(null)}
        onToggleSave={toggleSaveRecipe}
        onLogMeal={handleLogMeal}
      />
    </div>
  );
}
