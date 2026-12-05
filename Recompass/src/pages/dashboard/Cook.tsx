import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase/config";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { Link } from "react-router-dom";
import {
  ChefHat,
  Sparkles,
  Flame,
  Clock,
  Package,
  Check,
  BookOpen,
  Lightbulb,
  Zap,
  Info,
  ShoppingCart,
  AlertTriangle,
  X,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Trash2
} from "lucide-react";
import type { PantryItem, StockStatus } from "./Pantry";
import { getStockStatus } from "./Pantry";
import { getRecipePantryImpact, applyPantryDeductions, type PantryDeduction } from "@/lib/pantryDeduction";
import { setCachedData, clearCachedData } from "@/lib/dataCache";
import { getLocalDateStr, shiftLocalDateStr } from "@/lib/dateUtils";

type Recipe = {
  id: string;
  title: string;
  tag?: string;
  time: string;
  method: string;
  difficulty: string;
  gearSettings?: string;
  ingredients: string[];
  pantryDeductions?: PantryDeduction[];
  instructions: string[];
  hostelHack: string;
  macros: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
  };
};

const STANDARD_COOKING_METHODS = [
  { id: "any", label: "Any (Hostel)", icon: Zap },
  { id: "induction", label: "Induction Cooktop", icon: Flame },
  { id: "microwave", label: "Microwave", icon: Flame },
  { id: "kettle", label: "Electric Kettle", icon: Flame },
  { id: "sandwich_toaster", label: "Sandwich Toaster / Grill", icon: Flame },
  { id: "pan_tawa", label: "Pan / Tawa", icon: Flame },
  { id: "air_fryer", label: "Air Fryer", icon: Zap },
  { id: "no-cook", label: "No-Cook / Shake", icon: Sparkles },
];

export type CookingSkillLevel = "beginner" | "intermediate" | "masterchef";

const COOKING_SKILL_LEVELS = [
  {
    id: "beginner" as CookingSkillLevel,
    label: "Beginner / Zero-Effort",
    subtitle: "Foolproof 1-kettle / 1-bowl recipes, dump & heat, minimal prep",
    badge: "5-8 mins • Zero skill needed",
    icon: Flame,
    color: "text-emerald-400",
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/10"
  },
  {
    id: "intermediate" as CookingSkillLevel,
    label: "Intermediate / Comfortable",
    subtitle: "Standard pan/induction cooking, sautéing, balanced seasoning",
    badge: "10-15 mins • Standard cooking",
    icon: ChefHat,
    color: "text-orange-400",
    border: "border-orange-500/30",
    bg: "bg-orange-500/10"
  },
  {
    id: "masterchef" as CookingSkillLevel,
    label: "Hostel Masterchef",
    subtitle: "Complex flavor layering, gourmet hacks, restaurant-style textures",
    badge: "15-25 mins • Gourmet creativity",
    icon: Sparkles,
    color: "text-purple-400",
    border: "border-purple-500/30",
    bg: "bg-purple-500/10"
  }
];

export default function Cook() {
  const { currentUser, userProfile } = useAuth();
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);
  const [customIngredient, setCustomIngredient] = useState("");
  
  // Equipment & Skill States
  const [selectedMethods, setSelectedMethods] = useState<string[]>(["any"]);
  const [customGearList, setCustomGearList] = useState<string[]>(() => {
    try {
      const uidKey = currentUser ? `recompass_custom_gear_${currentUser.uid}` : "recompass_custom_gear";
      const saved = localStorage.getItem(uidKey) || localStorage.getItem("recompass_custom_gear");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [newCustomGear, setNewCustomGear] = useState("");
  const [selectedSkill, setSelectedSkill] = useState<CookingSkillLevel>("intermediate");
  
  const [loadingPantry, setLoadingPantry] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [savedRecipes, setSavedRecipes] = useState<Recipe[]>([]);

  useEffect(() => {
    if (!currentUser) {
      setRecipes([]);
      setSavedRecipes([]);
      setCustomGearList([]);
      return;
    }
    try {
      const genSaved = localStorage.getItem(`recompass_generated_recipes_${currentUser.uid}`);
      const loadedRecipes: Recipe[] = genSaved ? JSON.parse(genSaved) : [];
      setRecipes(loadedRecipes);
      if (loadedRecipes.length > 0) {
        setIsFormCollapsed(true);
      }
      const saved = localStorage.getItem(`recompass_saved_recipes_${currentUser.uid}`);
      if (saved) setSavedRecipes(JSON.parse(saved));

      const gear = localStorage.getItem(`recompass_custom_gear_${currentUser.uid}`) || localStorage.getItem("recompass_custom_gear");
      if (gear) setCustomGearList(JSON.parse(gear));
    } catch {
      setRecipes([]);
    }

    // Also hydrate savedRecipes & customGear from Firestore for cross-device durability
    getDoc(doc(db, "users", currentUser.uid, "cook", "preferences"))
      .then(snap => {
        if (!snap.exists()) return;
        const d = snap.data();
        if (Array.isArray(d.savedRecipes)) {
          setSavedRecipes(prev => {
            if (d.savedRecipes.length === 0 && prev.length > 0) return prev;
            try { localStorage.setItem(`recompass_saved_recipes_${currentUser.uid}`, JSON.stringify(d.savedRecipes)); } catch {}
            return d.savedRecipes;
          });
        }
        if (Array.isArray(d.customGear)) {
          setCustomGearList(prev => {
            const merged = Array.from(new Set([...prev, ...d.customGear]));
            try { localStorage.setItem(`recompass_custom_gear_${currentUser.uid}`, JSON.stringify(merged)); } catch {}
            return merged;
          });
        }
      })
      .catch(() => {});
  }, [currentUser]);

  const [activeRecipeTab, setActiveRecipeTab] = useState<"generated" | "saved">("generated");
  const [activeMobileCardIndex, setActiveMobileCardIndex] = useState(0);
  const [isFormCollapsed, setIsFormCollapsed] = useState(true);
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [activeCookingRecipe, setActiveCookingRecipe] = useState<Recipe | null>(null);

  const recipesSectionRef = useRef<HTMLDivElement>(null);
  const carouselContainerRef = useRef<HTMLDivElement>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Synergy States: Auto-deduct & Low-Stock Alerts
  const [autoDeductPantry, setAutoDeductPantry] = useState(true);
  const [restockAlertItems, setRestockAlertItems] = useState<{ id: string; name: string; quantity: number; unit: string; category: string; status: StockStatus }[] | null>(null);
  const [addedToGroceries, setAddedToGroceries] = useState(false);
  const [addingToGroceries, setAddingToGroceries] = useState(false);

  // Meal logging states
  const [loggingRecipeId, setLoggingRecipeId] = useState<string | null>(null);
  const [loggedStatus, setLoggedStatus] = useState<{ [recipeId: string]: string }>({});
  const [logSlotChoice, setLogSlotChoice] = useState<"auto" | "breakfast" | "lunch" | "snacks" | "dinner">("auto");
  const [logDateChoice, setLogDateChoice] = useState<"today" | "yesterday">("today");

  // Recipe helpers: save for later, expand steps, clear
  const toggleSaveRecipe = (recipe: Recipe) => {
    setSavedRecipes(prev => {
      const exists = prev.some(r => r.id === recipe.id || r.title.toLowerCase() === recipe.title.toLowerCase());
      let updated: Recipe[];
      if (exists) {
        updated = prev.filter(r => r.id !== recipe.id && r.title.toLowerCase() !== recipe.title.toLowerCase());
      } else {
        updated = [recipe, ...prev];
      }
      try {
        const key = currentUser ? `recompass_saved_recipes_${currentUser.uid}` : "recompass_saved_recipes";
        localStorage.setItem(key, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to persist saved recipes", e);
      }
      if (currentUser) {
        setDoc(doc(db, "users", currentUser.uid, "cook", "preferences"), {
          savedRecipes: updated,
          lastUpdated: new Date().toISOString(),
        }, { merge: true }).catch(() => {});
      }
      return updated;
    });
  };

  const isRecipeSaved = (recipeId: string, title: string) => {
    return savedRecipes.some(r => r.id === recipeId || r.title.toLowerCase() === title.toLowerCase());
  };

  const handleClearGeneratedRecipes = () => {
    setRecipes([]);
    try {
      const key = currentUser ? `recompass_generated_recipes_${currentUser.uid}` : "recompass_generated_recipes";
      localStorage.removeItem(key);
      localStorage.removeItem("recompass_generated_recipes");
    } catch {}
  };

  const scrollToRecipeIndex = (index: number) => {
    setActiveMobileCardIndex(index);
    if (carouselContainerRef.current) {
      const container = carouselContainerRef.current;
      const cards = container.querySelectorAll<HTMLElement>("[data-recipe-card]");
      if (cards[index]) {
        const card = cards[index];
        const containerRect = container.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const currentScrollLeft = container.scrollLeft;
        const targetScrollLeft = currentScrollLeft + (cardRect.left - containerRect.left) - (container.clientWidth - card.clientWidth) / 2;
        container.scrollTo({ left: Math.max(0, targetScrollLeft), behavior: "smooth" });
      }
    }
  };

  const handleCarouselScroll = () => {
    if (!carouselContainerRef.current) return;
    const container = carouselContainerRef.current;
    const cards = container.querySelectorAll<HTMLElement>("[data-recipe-card]");
    if (!cards || cards.length === 0) return;
    const containerCenter = container.getBoundingClientRect().left + container.offsetWidth / 2;
    let closestIndex = 0;
    let closestDist = Infinity;
    cards.forEach((card, idx) => {
      const rect = card.getBoundingClientRect();
      const cardCenter = rect.left + rect.width / 2;
      const dist = Math.abs(containerCenter - cardCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestIndex = idx;
      }
    });
    setActiveMobileCardIndex(closestIndex);
  };

  // 1. Fetch Pantry Items
  useEffect(() => {
    if (!currentUser) return;
    const fetchPantry = async () => {
      try {
        const snap = await getDoc(doc(db, "users", currentUser.uid, "pantry", "current"));
        if (snap.exists()) {
          const items: PantryItem[] = snap.data().items || [];
          const stocked = items.filter(i => i.quantity > 0);
          setPantryItems(stocked);
          // By default, select all available stocked items
          setSelectedIngredients(stocked.map(i => i.name));
        }
      } catch (err) {
        console.error("Error fetching pantry for recipes:", err);
      } finally {
        setLoadingPantry(false);
      }
    };
    fetchPantry();
  }, [currentUser]);

  // Toggle ingredient selection
  const toggleIngredient = (name: string) => {
    if (selectedIngredients.includes(name)) {
      setSelectedIngredients(selectedIngredients.filter(i => i !== name));
    } else {
      setSelectedIngredients([...selectedIngredients, name]);
    }
  };

  const handleSelectAll = () => {
    setSelectedIngredients(pantryItems.map(i => i.name));
  };

  const handleDeselectAll = () => {
    setSelectedIngredients([]);
  };

  // Add custom ingredient
  const handleAddCustomIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customIngredient.trim()) return;
    const name = customIngredient.trim();
    if (!selectedIngredients.includes(name)) {
      setSelectedIngredients([...selectedIngredients, name]);
    }
    setCustomIngredient("");
  };

  // Cooking Method Selection & Custom Gear Handlers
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

  const handleAddCustomGear = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCustomGear.trim();
    if (!trimmed) return;
    if (!customGearList.includes(trimmed)) {
      const updated = [...customGearList, trimmed];
      setCustomGearList(updated);
      try {
        const key = currentUser ? `recompass_custom_gear_${currentUser.uid}` : "recompass_custom_gear";
        localStorage.setItem(key, JSON.stringify(updated));
      } catch {}
      if (currentUser) {
        setDoc(doc(db, "users", currentUser.uid, "cook", "preferences"), {
          customGear: updated,
          lastUpdated: new Date().toISOString(),
        }, { merge: true }).catch(() => {});
      }
      const withoutAny = selectedMethods.filter(m => m !== "any");
      setSelectedMethods([...withoutAny, trimmed]);
    }
    setNewCustomGear("");
  };

  const handleRemoveCustomGear = (gear: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customGearList.filter(g => g !== gear);
    setCustomGearList(updated);
    try {
      const key = currentUser ? `recompass_custom_gear_${currentUser.uid}` : "recompass_custom_gear";
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {}
    if (currentUser) {
      setDoc(doc(db, "users", currentUser.uid, "cook", "preferences"), {
        customGear: updated,
        lastUpdated: new Date().toISOString(),
      }, { merge: true }).catch(() => {});
    }
    const remainingSelected = selectedMethods.filter(m => m !== gear);
    setSelectedMethods(remainingSelected.length === 0 ? ["any"] : remainingSelected);
  };

  // Generate Recipes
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

      // Prepare detailed pantry inventory for Gemini so it knows the exact units (g, ml, pcs, packs, jar)
      const selectedPantryData = selectedIngredients.map(name => {
        const found = pantryItems.find(p => p.name.toLowerCase() === name.toLowerCase());
        return found
          ? { id: found.id, name: found.name, quantity: found.quantity, unit: found.unit, category: found.category }
          : { id: name, name, quantity: 1, unit: "pcs", category: "Other" };
      });

      const res = await fetch("/api/compass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_recipes",
          payload: {
            ingredients: selectedIngredients,
            pantryItems: selectedPantryData,
            goal: userProfile?.goal || "high protein nutrition",
            diet: userProfile?.diet || "eggetarian",
            methods: effectiveMethods,
            skillLevel: selectedSkill
          }
        })
      });

      const data = await res.json();

      let received: Recipe[] = [];
      if (Array.isArray(data)) {
        received = data;
      } else if (data.recipes && Array.isArray(data.recipes)) {
        received = data.recipes;
      } else {
        throw new Error("Invalid recipe format returned from AI.");
      }

      // Stamp unique IDs so expanded state or keys don't clash across rerolls
      const stampedRecipes = received.map((r, idx) => ({
        ...r,
        id: `${r.id || 'recipe'}_${Date.now()}_${idx}`
      }));

      setRecipes(stampedRecipes);
      setActiveRecipeTab("generated");
      setActiveMobileCardIndex(0);
      setIsFormCollapsed(true);
      try {
        const key = currentUser ? `recompass_generated_recipes_${currentUser.uid}` : "recompass_generated_recipes";
        localStorage.setItem(key, JSON.stringify(stampedRecipes));
      } catch (err) {
        console.warn("Failed to persist recipes to localStorage:", err);
      }

      // Auto-scroll down to first row of generated recipes
      setTimeout(() => {
        recipesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    } catch (err: any) {
      console.error("Error generating recipes:", err);
      setErrorMsg("Failed to generate recipes. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  // Add Low-Stock Pantry Items to Groceries
  const handleAddLowStockToGroceries = async () => {
    if (!currentUser || !restockAlertItems || restockAlertItems.length === 0) return;
    setAddingToGroceries(true);
    try {
      const snap = await getDoc(doc(db, "users", currentUser.uid, "groceries", "current"));
      const currentGroceries: any[] = snap.exists() ? (snap.data().items || []) : [];

      let updated = [...currentGroceries];
      let addedCount = 0;
      restockAlertItems.forEach(item => {
        const exists = updated.some(g => g.name.toLowerCase() === item.name.toLowerCase() && !g.purchased);
        if (!exists) {
          updated.push({
            id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
            name: item.name,
            category: item.category || "Other",
            purchased: false
          });
          addedCount++;
        }
      });

      await setDoc(doc(db, "users", currentUser.uid, "groceries", "current"), {
        items: updated,
        lastUpdated: new Date().toISOString()
      });
      setCachedData("grocery_items", updated);
      setAddedToGroceries(true);
    } catch (gErr) {
      console.error("Error adding low stock items to groceries:", gErr);
    } finally {
      setAddingToGroceries(false);
    }
  };

  // Direct Log Meal to Today's Daily Log & Auto-Deduct from Pantry
  const handleLogMeal = async (recipe: Recipe) => {
    if (!currentUser) return;
    setLoggingRecipeId(recipe.id);

    try {
      const today = getLocalDateStr();
      const targetDate = logDateChoice === "yesterday" ? shiftLocalDateStr(today, -1) : today;
      const currentHour = new Date().getHours();
      
      // Smart infer meal type based on hour unless user selected an explicit slot
      let mealType = logSlotChoice === "auto" ? "snacks" : logSlotChoice;
      if (logSlotChoice === "auto") {
        if (currentHour >= 6 && currentHour < 11) mealType = "breakfast";
        else if (currentHour >= 11 && currentHour < 16) mealType = "lunch";
        else if (currentHour >= 18 && currentHour < 23) mealType = "dinner";
      }

      const logRef = doc(db, "users", currentUser.uid, "logs", targetDate);
      const logSnap = await getDoc(logRef);

      const logData = logSnap.exists()
        ? logSnap.data()
        : { breakfast: [], lunch: [], dinner: [], snacks: [], totals: { calories: 0, protein: 0, carbs: 0, fats: 0 } };

      const mealEntry = {
        id: Date.now().toString(),
        name: recipe.title.toUpperCase(),
        quantity: "1 serving",
        calories: Math.round(recipe.macros.calories || 0),
        protein: Math.round(recipe.macros.protein || 0),
        carbs: Math.round(recipe.macros.carbs || 0),
        fats: Math.round(recipe.macros.fats || 0)
      };

      const updatedMealList = [...(logData[mealType] || []), mealEntry];
      logData[mealType] = updatedMealList;

      // Recalculate totals
      const allMeals = [
        ...(logData.breakfast || []),
        ...(logData.lunch || []),
        ...(logData.dinner || []),
        ...(logData.snacks || [])
      ];

      logData.totals = allMeals.reduce(
        (acc: any, item: any) => ({
          calories: acc.calories + (Number(item.calories) || 0),
          protein: acc.protein + (Number(item.protein) || 0),
          carbs: acc.carbs + (Number(item.carbs) || 0),
          fats: acc.fats + (Number(item.fats) || 0),
        }),
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      );

      await setDoc(logRef, logData);
      setCachedData("daily_log_" + targetDate, {
        breakfast: logData.breakfast || [],
        lunch: logData.lunch || [],
        dinner: logData.dinner || [],
        snacks: logData.snacks || [],
      });
      clearCachedData("progress_7_days_v2");

      // Handle Pantry Deductions & Low-Stock Alerts
      let deductedSummary = "";
      if (autoDeductPantry && pantryItems.length > 0) {
        const impacts = getRecipePantryImpact(recipe.ingredients, pantryItems, recipe.pantryDeductions);
        const updatedPantry = applyPantryDeductions(pantryItems, impacts);
        
        // Find items that are now low stock or depleted
        const newlyLowOrDepleted = updatedPantry.filter(p => {
          const status = getStockStatus(p);
          const impact = impacts.find(imp => imp.matchedItem?.id === p.id);
          return impact && impact.deductQuantity > 0 && (status === "low_stock" || status === "depleted");
        });

        try {
          await setDoc(doc(db, "users", currentUser.uid, "pantry", "current"), {
            items: updatedPantry,
            lastUpdated: new Date().toISOString()
          });
          setCachedData("pantry_items", updatedPantry);
          setPantryItems(updatedPantry.filter(i => i.quantity > 0)); // Update in-memory state

          const deductedCount = impacts.filter(i => i.matchedItem && i.deductQuantity > 0).length;
          if (deductedCount > 0) {
            deductedSummary = ` • Deducted ${deductedCount} item${deductedCount > 1 ? "s" : ""}`;
          }

          if (newlyLowOrDepleted.length > 0) {
            setRestockAlertItems(newlyLowOrDepleted.map(p => ({
              id: p.id,
              name: p.name,
              quantity: p.quantity,
              unit: p.unit,
              category: p.category,
              status: getStockStatus(p)
            })));
            setAddedToGroceries(false);
          }
        } catch (pErr) {
          console.error("Error updating pantry on recipe log:", pErr);
        }
      }

      setLoggedStatus(prev => ({ ...prev, [recipe.id]: `Logged to ${mealType.toUpperCase()}${deductedSummary}` }));
    } catch (err) {
      console.error("Error logging recipe meal:", err);
    } finally {
      setLoggingRecipeId(null);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 animate-in fade-in duration-500 pb-2 sm:pb-4">
      
      {/* Editorial Header */}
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

      {/* Main Ingredient Selector Bento / Collapsed Bar */}
      {recipes.length > 0 && isFormCollapsed ? (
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
              onClick={() => setIsFormCollapsed(false)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/80 hover:text-white text-xs font-semibold border border-white/[0.08] transition-all flex items-center gap-1"
            >
              <span>Refine</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleGenerateRecipes}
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
      ) : (
        <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-5 sm:p-6 shadow-2xl space-y-5">
          {/* Header of Bento */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">1</span>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Select Available Ingredients
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[11px] font-semibold text-white/50 hover:text-white transition-colors"
              >
                All
              </button>
              <span className="text-white/20">•</span>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="text-[11px] font-semibold text-white/50 hover:text-white transition-colors"
              >
                Clear
              </button>
              <span className="text-[11px] font-medium text-orange-400/90 ml-1">
                ({selectedIngredients.length})
              </span>
              {recipes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsFormCollapsed(true)}
                  className="ml-2 text-xs text-white/40 hover:text-white flex items-center gap-0.5 border border-white/[0.08] px-2 py-0.5 rounded-lg"
                >
                  <span>Hide</span>
                  <ChevronUp className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Step 1: Pick Ingredients */}
          <div>
            {loadingPantry ? (
              <div className="py-4 flex items-center justify-center text-white/30 text-xs">
                Loading your pantry...
              </div>
            ) : pantryItems.length === 0 ? (
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                <div>
                  <p className="text-xs font-semibold text-white/80">Your pantry is empty</p>
                  <p className="text-[11px] text-white/40 mt-0.5">Add items in your Pantry or type custom ingredients below.</p>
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
                        onClick={() => toggleIngredient(item.name)}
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

            {/* Add custom ingredient form */}
            <form onSubmit={handleAddCustomIngredient} className="mt-3 flex items-center gap-2 max-w-md">
              <input
                type="text"
                placeholder="+ Add extra item (e.g. Sriracha, Mayo, Maggi)..."
                value={customIngredient}
                onChange={(e) => setCustomIngredient(e.target.value)}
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

          {/* Step 2: Hostel Cooking Gear + Custom Appliances */}
          <div className="border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">2</span>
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

            {/* Preset Gear Grid (Compact on Mobile) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STANDARD_COOKING_METHODS.map(method => {
                const Icon = method.icon;
                const isSelected = selectedMethods.includes(method.id);
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => toggleMethod(method.id)}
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

            {/* Custom Gear Chips & Input */}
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
                          onClick={() => toggleMethod(gear)}
                          title={isAnySelected ? `Auto-included in 'Any' (click to isolate)` : `Click to select`}
                          className="flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>{gear}</span>
                          {isActive && <Check className="w-3 h-3 text-orange-400 stroke-[3]" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleRemoveCustomGear(gear, e)}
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

              <form onSubmit={handleAddCustomGear} className="flex items-center gap-2 max-w-md">
                <input
                  type="text"
                  placeholder="+ Add custom gear (e.g. Rice Cooker, Egg Boiler)..."
                  value={newCustomGear}
                  onChange={(e) => setNewCustomGear(e.target.value)}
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

          {/* Step 3: Cooking Skill Level (Segmented Control) */}
          <div className="border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white font-bold">3</span>
                Cooking Skill
              </h3>
            </div>

            <div className="flex rounded-2xl bg-white/[0.03] p-1 border border-white/[0.08]">
              {COOKING_SKILL_LEVELS.map(skill => {
                const isSelected = selectedSkill === skill.id;
                const label = skill.id === "beginner" ? "Beginner" : skill.id === "intermediate" ? "Comfortable" : "Masterchef";
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => setSelectedSkill(skill.id)}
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

          {/* Step 4: Settings & Action */}
          <div className="border-t border-white/[0.06] pt-4 space-y-3">
            {/* Auto-deduct toggle row */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  autoDeductPantry ? "bg-emerald-500/10 text-emerald-400" : "bg-white/[0.04] text-white/40"
                }`}>
                  <Package className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>Auto-deduct Pantry</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                      autoDeductPantry ? "bg-emerald-500/15 text-emerald-400" : "bg-white/[0.06] text-white/40"
                    }`}>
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
                onClick={() => setAutoDeductPantry(!autoDeductPantry)}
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

            {/* Primary Action Button */}
            <button
              onClick={handleGenerateRecipes}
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
      )}

      {/* Generated & Saved Recipes Section */}
      {(recipes.length > 0 || savedRecipes.length > 0) && (
        <div ref={recipesSectionRef} className="space-y-3 pt-2 scroll-mt-6">
          {/* Top Row: Tab Switcher & Clear Button */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {/* Left: Tab Switcher */}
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

            {/* Right: Clear button */}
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

          {/* Subheader info + Target Meal Slot + Mobile Stepper */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-white/45 pb-1 pt-0.5">
            <span className="text-[11px] sm:text-xs leading-snug line-clamp-2 sm:line-clamp-none">
              {activeRecipeTab === "generated"
                ? `Tailored for ${selectedSkill.toUpperCase()} skill • ${selectedMethods.includes("any") ? "All hostel equipment" : selectedMethods.join(", ")}`
                : "Your bookmarked hostel meals"}
            </span>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
              {/* Target Date Selector */}
              <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5">
                {(["today", "yesterday"] as const).map(dKey => (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => setLogDateChoice(dKey)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-all cursor-pointer ${
                      logDateChoice === dKey
                        ? "bg-white text-black"
                        : "text-white/50 hover:text-white"
                    }`}
                  >
                    {dKey}
                  </button>
                ))}
              </div>

              {/* Target Meal Slot Selector */}
              <div className="flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.08] rounded-xl p-0.5">
                {(["auto", "breakfast", "lunch", "snacks", "dinner"] as const).map(slot => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setLogSlotChoice(slot)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-all cursor-pointer ${
                      logSlotChoice === slot
                        ? "bg-white text-black"
                        : "text-white/50 hover:text-white"
                    }`}
                  >
                    {slot === "breakfast" ? "B'fast" : slot}
                  </button>
                ))}
              </div>

              {/* Mobile Carousel Stepper & Indicators */}
              {(activeRecipeTab === "generated" ? recipes : savedRecipes).length > 1 && (
                <div className="flex md:hidden items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-bold text-orange-400">
                    {activeMobileCardIndex + 1}/{(activeRecipeTab === "generated" ? recipes : savedRecipes).length}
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
                      onClick={() => {
                        const maxIdx = (activeRecipeTab === "generated" ? recipes : savedRecipes).length - 1;
                        scrollToRecipeIndex(Math.min(maxIdx, activeMobileCardIndex + 1));
                      }}
                      disabled={activeMobileCardIndex >= (activeRecipeTab === "generated" ? recipes : savedRecipes).length - 1}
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

          {/* Restock Alert Banner (surfaced prominently above recipe cards when triggered!) */}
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
                          <span>{item.name} ({item.quantity <= 0 ? "Out" : `${item.quantity} ${item.unit}`})</span>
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
                  {addedToGroceries ? <><Check className="w-3.5 h-3.5 text-emerald-600" /><span>Added to Groceries</span></> : addingToGroceries ? <span>Adding...</span> : <><ShoppingCart className="w-3.5 h-3.5" /><span>Add to Groceries</span></>}
                </button>
              </div>
            </div>
          )}

          {/* If Saved tab is selected but empty */}
          {activeRecipeTab === "saved" && savedRecipes.length === 0 && (
            <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-8 text-center max-w-md mx-auto my-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center mx-auto mb-3">
                <Bookmark className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white mb-1">No Saved Recipes Yet</h3>
              <p className="text-xs text-white/50 leading-relaxed mb-4">
                Tap the bookmark icon on any recipe to save it here for later. You can access and log your favorite meals anytime!
              </p>
              {recipes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveRecipeTab("generated")}
                  className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white text-white hover:text-black font-bold text-xs transition-all border border-white/10"
                >
                  Browse Generated Recipes
                </button>
              )}
            </div>
          )}

          {/* If Generated tab is empty */}
          {activeRecipeTab === "generated" && recipes.length === 0 && (
            <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-8 text-center max-w-md mx-auto my-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center mx-auto mb-3">
                <ChefHat className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white mb-1">No Recipes Generated Yet</h3>
              <p className="text-xs text-white/50 leading-relaxed">
                Select your ingredients above and tap "Generate Recipes" to create custom high-protein hostel meals.
              </p>
            </div>
          )}

          {/* Recipes Display: Responsive Grid on iPad/Desktop + Smooth Snap Carousel on Phone */}
          {((activeRecipeTab === "generated" && recipes.length > 0) || (activeRecipeTab === "saved" && savedRecipes.length > 0)) && (
            <div
              ref={carouselContainerRef}
              onScroll={handleCarouselScroll}
              className="flex md:grid md:grid-cols-2 lg:grid-cols-3 items-stretch gap-4 pb-4 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
            >
              {(activeRecipeTab === "generated" ? recipes : savedRecipes).map(recipe => {
                const impacts = getRecipePantryImpact(recipe.ingredients, pantryItems, recipe.pantryDeductions);
                const saved = isRecipeSaved(recipe.id, recipe.title);

                return (
                  <div
                    key={recipe.id}
                    data-recipe-card
                    id={`recipe-card-${recipe.id}`}
                    className="w-[84vw] max-w-[350px] sm:w-[70vw] md:w-auto md:max-w-none shrink-0 snap-center rounded-3xl bg-[#121418] border border-white/[0.06] p-4 sm:p-5 flex flex-col justify-between hover:border-white/15 transition-all shadow-xl"
                  >
                    <div>
                      {/* Header: Badge Pills + Save for Later Button */}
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

                        {/* Save for Later Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSaveRecipe(recipe);
                          }}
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

                      {/* Recipe Title */}
                      <h3 className="text-base font-extrabold text-white tracking-tight font-sans mb-3 leading-snug">
                        {recipe.title}
                      </h3>

                      {/* Macros Row */}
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

                      {/* Ingredients with Pantry Stock Impact */}
                      <div className="space-y-1.5 mb-4">
                        <div className="flex items-center justify-between text-[10px] font-bold text-white/40 uppercase tracking-widest">
                          <span>Ingredients</span>
                          <span className="text-white/30 lowercase">pantry stock</span>
                        </div>
                        <ul className="text-xs text-white/70 space-y-1.5">
                          {impacts.map((imp, idx) => (
                            <li key={idx} className="flex items-center justify-between gap-2 py-0.5 border-b border-white/[0.02] last:border-0">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <span className="text-orange-400 font-bold shrink-0">•</span>
                                <span className="text-xs text-white/80 font-medium leading-tight break-words">{imp.ingredientStr}</span>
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

                      {/* Cooking Mode Instructions Trigger Button */}
                      <div className="mb-4">
                        <button
                          type="button"
                          onClick={() => setActiveCookingRecipe(recipe)}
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

                    {/* Log Meal Button */}
                    <div className="pt-3 border-t border-white/[0.06]">
                      {loggedStatus[recipe.id] ? (
                        <div className="w-full py-2.5 px-3 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold text-xs flex items-center justify-center gap-1.5 text-center leading-tight">
                          <Check className="w-3.5 h-3.5 stroke-[3] shrink-0" />
                          <span>{loggedStatus[recipe.id]}</span>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleLogMeal(recipe)}
                          disabled={loggingRecipeId === recipe.id}
                          className="w-full py-2.5 rounded-full bg-white/[0.06] hover:bg-white text-white hover:text-black font-bold text-xs uppercase tracking-wider border border-white/[0.1] hover:border-transparent transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
                        >
                          {loggingRecipeId === recipe.id ? (
                            <>
                              <div className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                              <span>Logging...</span>
                            </>
                          ) : (
                            <>
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>
                                Log to {logDateChoice === "yesterday" ? "Yesterday" : "Today"} &middot; {logSlotChoice === "auto" ? "Auto Slot" : logSlotChoice.charAt(0).toUpperCase() + logSlotChoice.slice(1)}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                  </div>
                );
              })}
              {/* Right padding spacer so card 6 never gets cut off */}
              <div className="w-1 shrink-0 md:hidden pointer-events-none" />
            </div>
          )}

          {/* Mobile Carousel Swipe Indicators */}
          {(activeRecipeTab === "generated" ? recipes : savedRecipes).length > 1 && (
            <div className="flex md:hidden items-center justify-center gap-1.5 pt-1 pb-2">
              {(activeRecipeTab === "generated" ? recipes : savedRecipes).map((r, idx) => (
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

      {/* Step-by-Step Cooking Mode Modal */}
      {activeCookingRecipe && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:pb-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setActiveCookingRecipe(null)}
        >
          <div 
            className="relative w-full max-w-xl max-h-[78vh] sm:max-h-[85vh] rounded-3xl bg-[#121418] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-6 border-b border-white/[0.08] flex items-start justify-between gap-3 bg-white/[0.02]">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  {activeCookingRecipe.tag && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                      {activeCookingRecipe.tag}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/20 text-[10px] font-bold text-orange-400 uppercase tracking-wider flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {activeCookingRecipe.time}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold text-white/60 uppercase tracking-wider">
                    {activeCookingRecipe.method}
                  </span>
                </div>
                <h2 className="text-base sm:text-xl font-extrabold text-white tracking-tight leading-snug">
                  {activeCookingRecipe.title}
                </h2>
                {/* Macro Strip */}
                <div className="flex items-center gap-2 sm:gap-3 pt-1 text-[11px] sm:text-xs">
                  <span className="text-white font-bold">{activeCookingRecipe.macros.calories} kcal</span>
                  <span className="text-orange-400 font-bold">• {activeCookingRecipe.macros.protein}g protein</span>
                  <span className="text-cyan-400 font-medium">• {activeCookingRecipe.macros.carbs}g carbs</span>
                  <span className="text-amber-400 font-medium">• {activeCookingRecipe.macros.fats}g fat</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveCookingRecipe(null)}
                className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-6 space-y-5 sm:space-y-6">
              {/* Ingredients Checklist */}
              <div>
                <h3 className="text-xs font-bold text-white/50 uppercase tracking-wider mb-2.5">
                  Ingredients Needed
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {getRecipePantryImpact(activeCookingRecipe.ingredients, pantryItems, activeCookingRecipe.pantryDeductions).map((imp, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between text-xs">
                      <span className="text-white/90 font-medium truncate mr-2">{imp.ingredientStr}</span>
                      {imp.matchedItem ? (
                        <span className="text-[10px] text-emerald-400 font-semibold shrink-0">
                          ✓ {imp.remainingDisplay}
                        </span>
                      ) : (
                        <span className="text-[10px] text-white/35 shrink-0">
                          not stocked
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Step-by-Step Instructions */}
              <div>
                <h3 className="text-xs font-bold text-white/50 uppercase tracking-wider mb-3">
                  Step-by-Step Instructions
                </h3>
                <ol className="space-y-2.5 sm:space-y-3">
                  {activeCookingRecipe.instructions.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.02] border border-white/[0.04]">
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

              {/* Hostel Hack */}
              {activeCookingRecipe.hostelHack && (
                <div className="p-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/20 flex items-start gap-3">
                  <Lightbulb className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider block">Hostel Pro Hack</span>
                    <p className="text-xs text-amber-200/90 leading-relaxed mt-1 font-sans">
                      {activeCookingRecipe.hostelHack}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-white/[0.08] flex items-center justify-between gap-3 bg-[#0e1014] shrink-0">
              <button
                type="button"
                onClick={() => toggleSaveRecipe(activeCookingRecipe)}
                className={`h-11 px-4 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all shrink-0 ${
                  isRecipeSaved(activeCookingRecipe.id, activeCookingRecipe.title)
                    ? "bg-orange-500/20 border-orange-500/40 text-orange-400"
                    : "bg-white/[0.04] border-white/[0.08] text-white/70 hover:text-white"
                }`}
              >
                <Bookmark className={`w-4 h-4 ${isRecipeSaved(activeCookingRecipe.id, activeCookingRecipe.title) ? "fill-orange-400" : ""}`} />
                <span className="hidden sm:inline">Save</span>
              </button>

              <button
                type="button"
                onClick={() => handleLogMeal(activeCookingRecipe)}
                disabled={loggingRecipeId === activeCookingRecipe.id}
                className="flex-1 h-11 rounded-xl bg-white text-black font-extrabold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-40"
              >
                {loggingRecipeId === activeCookingRecipe.id ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />
                    <span>Logging Meal...</span>
                  </>
                ) : loggedStatus[activeCookingRecipe.id] ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                    <span className="truncate">{loggedStatus[activeCookingRecipe.id]}</span>
                  </>
                ) : (
                  <>
                    <BookOpen className="w-4 h-4" />
                    <span>Log to Today's Meals</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
