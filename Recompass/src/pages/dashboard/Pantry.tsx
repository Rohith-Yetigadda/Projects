import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "react-router-dom";
import {
  Package,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  ChefHat,
  Search,
  Sparkles,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Check
} from "lucide-react";
import { classifyFoodWithAI, fastClassifyFood, FOOD_CATEGORIES } from "@/lib/geminiClassifier";
import { getCachedData } from "@/lib/dataCache";
import { getSmartStep, getStockStatus } from "@/lib/pantryHelpers";
import { isDemoModeActive } from "@/services/demoStore";
import { addRestockItemsToGroceries } from "@/services/groceriesService";
import { getPantryItems, savePantryItems } from "@/services/pantryService";
import { CategoryDropdown } from "@/components/ui/CategoryDropdown";
import { UnitDropdown } from "@/components/ui/UnitDropdown";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { createClientId } from "@/lib/idUtils";
import type { PantryItem } from "@/types/pantry";

const CATEGORIES = [
  "All",
  ...FOOD_CATEGORIES
];

const STARTER_STASH: Omit<PantryItem, "id">[] = [
  { name: "Eggs", category: "Protein", quantity: 6, unit: "pcs" },
  { name: "Peanut Butter", category: "Spreads", quantity: 350, unit: "g" },
  { name: "Rolled Oats", category: "Grains", quantity: 500, unit: "g" },
  { name: "Whey Protein", category: "Supplements", quantity: 15, unit: "scoops" },
  { name: "Milk", category: "Dairy", quantity: 1000, unit: "ml" },
  { name: "Bananas", category: "Produce", quantity: 4, unit: "pcs" },
];

export default function Pantry() {
  const { currentUser } = useAuth();
  const cachedItems = !isDemoModeActive() ? getCachedData<PantryItem[]>("pantry_items") : null;
  const [items, setItems] = useState<PantryItem[]>(cachedItems || []);
  const itemsRef = useRef<PantryItem[]>(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const [loading, setLoading] = useState(!cachedItems);
  const [addingItem, setAddingItem] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<PantryItem | null>(null);
  
  // Direct quantity editing state
  const [editingQuantities, setEditingQuantities] = useState<{ [id: string]: string }>({});
  
  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [filterLowStockOnly, setFilterLowStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"name" | "quantity" | "category">(() => {
    try {
      const saved = localStorage.getItem("pantry_sort_by");
      if (saved === "name" || saved === "quantity" || saved === "category") return saved;
    } catch {}
    return "name";
  });
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">(() => {
    try {
      const saved = localStorage.getItem("pantry_sort_order");
      if (saved === "asc" || saved === "desc") return saved;
    } catch {}
    return "asc";
  });

  // Persist sort preference
  useEffect(() => {
    try {
      localStorage.setItem("pantry_sort_by", sortBy);
      localStorage.setItem("pantry_sort_order", sortOrder);
    } catch {}
  }, [sortBy, sortOrder]);

  // New Item State ("auto" displays Auto until explicitly picked so unit inference never lies)
  const [newName, setNewName] = useState("");
  const [newQuantity, setNewQuantity] = useState("1");
  const [newUnit, setNewUnit] = useState("auto");

  // Notification Toast / Message
  const [notification, setNotification] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restockLockRef = useRef(false);

  const showNotification = (msg: string) => {
    setNotification(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setNotification(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;
    const fetchPantry = async () => {
      try {
        const loaded = await getPantryItems(currentUser.uid);
        if (!isMounted) return;
        setItems(loaded);
      } catch (err) {
        console.error("Error fetching pantry:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchPantry();
    return () => { isMounted = false; };
  }, [currentUser]);

  const savePantry = async (newItems: PantryItem[]) => {
    setItems(newItems);
    if (!currentUser) return;
    try {
      await savePantryItems(currentUser.uid, newItems);
    } catch (err) {
      console.error("Error saving pantry:", err);
    }
  };

  // Instant 0ms Add Item Handler with Fast Classification
  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || addingItem) return;

    const rawInput = newName.trim().slice(0, 120);
    const parsedNum = parseFloat(newQuantity);
    const fallbackQty = Number.isFinite(parsedNum) && parsedNum >= 0 ? Math.min(100_000, parsedNum) : 1;

    // 1. Instant Synchronous Classification (<1ms), respecting user's explicit unit pick
    const isExplicitUnit = newUnit !== "auto";
    const baseUnit = isExplicitUnit ? newUnit : "pcs";
    const parsed = fastClassifyFood(rawInput, fallbackQty, baseUnit, isExplicitUnit);

    const existingIndex = itemsRef.current.findIndex(
      i => i.name.toLowerCase() === parsed.name.toLowerCase()
    );

    const convertDeltaForExisting = (existingUnit: string, addQty: number, addUnit: string): number => {
      const eu = existingUnit.toLowerCase().trim();
      const au = addUnit.toLowerCase().trim();
      if (eu === au) return addQty;
      if (eu === "g" && au === "kg") return addQty * 1000;
      if (eu === "kg" && au === "g") return addQty / 1000;
      if (eu === "ml" && (au === "l" || au === "ltr")) return addQty * 1000;
      if ((eu === "l" || eu === "ltr") && au === "ml") return addQty / 1000;
      return addQty;
    };

    let updated: PantryItem[];
    const addedId = createClientId();
    let targetItemId = addedId;
    if (existingIndex >= 0) {
      const existingItem = itemsRef.current[existingIndex];
      targetItemId = existingItem.id;
      const convertedAdd = convertDeltaForExisting(existingItem.unit, parsed.quantity, parsed.unit);
      const nextQty = Math.min(100_000, Math.round((existingItem.quantity + convertedAdd) * 100) / 100);
      updated = itemsRef.current.map((item, idx) =>
        idx === existingIndex
          ? {
              ...item,
              quantity: nextQty,
              category: parsed.category !== "Other" ? parsed.category : item.category,
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      const displayAddedQty = Math.round(convertedAdd * 100) / 100;
      showNotification(`Added +${displayAddedQty} ${existingItem.unit} to ${existingItem.name}`);
    } else {
      const newItem: PantryItem = {
        id: addedId,
        name: parsed.name,
        category: parsed.category,
        quantity: parsed.quantity,
        unit: parsed.unit,
        updatedAt: new Date().toISOString(),
      };
      updated = [newItem, ...itemsRef.current];
      showNotification(`Added "${newItem.name}" (${parsed.quantity} ${parsed.unit}) • ${parsed.category}`);
    }

    // Instant UI update (<1ms)
    itemsRef.current = updated;
    void savePantry(updated);
    setNewName("");
    setNewQuantity("1");
    setNewUnit("auto");
    setAddingItem(false);

    // 2. If category was ambiguous or composite/unrecognized, refine in background with Gemini AI
    const shouldInferStock = parsed.category === "Other" && !/^\d/.test(rawInput) && fallbackQty === 1 && !isExplicitUnit;
    if (parsed.category === "Other" || /\b(butter chicken|and|with|&)\b/i.test(rawInput)) {
      classifyFoodWithAI(rawInput, fallbackQty, baseUnit, { inferRealisticStock: shouldInferStock }).then(aiResult => {
        if (aiResult && aiResult.category !== "Other") {
          const latest = itemsRef.current;
          if (!latest.some(it => it.id === targetItemId)) return;
          const refined = latest.map(it =>
            it.id === targetItemId
              ? {
                  ...it,
                  category: aiResult.category,
                  name: aiResult.name || it.name,
                  ...(shouldInferStock && aiResult.unit && existingIndex < 0
                    ? { unit: aiResult.unit, quantity: aiResult.quantity || it.quantity }
                    : {}),
                }
              : it
          );
          itemsRef.current = refined;
          setItems(refined);
          if (currentUser) {
            savePantryItems(currentUser.uid, refined).catch(console.error);
          }
        }
      }).catch(console.error);
    }
  };

  // Adjust Quantity via Steppers
  const handleAdjustQuantity = (id: string, delta: number) => {
    setEditingQuantities(prev => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    const updated = items.map(item => {
      if (item.id === id) {
        const nextQty = Math.min(100_000, Math.max(0, Math.round((item.quantity + delta) * 100) / 100));
        return { ...item, quantity: nextQty, updatedAt: new Date().toISOString() };
      }
      return item;
    });
    savePantry(updated);
  };

  // Direct Input Quantity Change (while user is typing)
  const handleQuantityInputChange = (id: string, value: string) => {
    setEditingQuantities(prev => ({ ...prev, [id]: value }));
  };

  // Direct Input Quantity Save (on blur or enter)
  const handleQuantityInputBlur = (id: string) => {
    const val = editingQuantities[id];
    if (val === undefined) return;
    const parsed = Math.max(0, parseFloat(val) || 0);
    const updated = items.map(item => item.id === id ? { ...item, quantity: parsed, updatedAt: new Date().toISOString() } : item);
    savePantry(updated);
    setEditingQuantities(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  // Update Category on direct badge click
  const handleUpdateCategory = (id: string, newCat: string) => {
    const updated = items.map(item => item.id === id ? { ...item, category: newCat, updatedAt: new Date().toISOString() } : item);
    savePantry(updated);
    showNotification(`Category updated to ${newCat}`);
  };

  // Confirm and Execute Delete Item
  const confirmDeleteItem = () => {
    if (!itemToDelete) return;
    savePantry(items.filter(i => i.id !== itemToDelete.id));
    showNotification(`Removed ${itemToDelete.name} from pantry`);
    setItemToDelete(null);
  };

  const handleAddToGroceries = async (item: PantryItem) => {
    if (!currentUser) return;
    try {
      const added = await addRestockItemsToGroceries(currentUser.uid, [
        { name: item.name, category: item.category },
      ]);
      if (added === 0) {
        showNotification(`"${item.name}" is already on your groceries list!`);
      } else {
        showNotification(`Added "${item.name}" to Groceries!`);
      }
    } catch (err) {
      console.error("Error adding to groceries:", err);
      showNotification("Failed to add to groceries.");
    }
  };

  const handleRestockAllLow = async () => {
    if (!currentUser || restockLockRef.current) return;
    const lowStockItems = items.filter(i => getStockStatus(i) !== "in_stock");
    if (lowStockItems.length === 0) return;

    restockLockRef.current = true;
    try {
      const added = await addRestockItemsToGroceries(
        currentUser.uid,
        lowStockItems.map(i => ({ name: i.name, category: i.category }))
      );
      if (added === 0) {
        showNotification("All low-stock items are already in your groceries list.");
      } else {
        showNotification(`Added ${added} low-stock item(s) to Groceries!`);
      }
    } catch (err) {
      console.error("Error restocking low items:", err);
      showNotification("Failed to add low-stock items to groceries.");
    } finally {
      restockLockRef.current = false;
    }
  };

  // Load Starter Stash
  const handleLoadStarterStash = () => {
    const initialized: PantryItem[] = STARTER_STASH.map((s, idx) => ({
      ...s,
      id: `${Date.now()}-${idx}`,
      updatedAt: new Date().toISOString()
    }));
    savePantry([...initialized, ...items]);
    showNotification("Loaded Starter Pantry!");
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
      </div>
    );
  }

  // Summary Metrics (Clean & Accurate: Only genuine protein sources)
  const lowStockCount = items.filter(i => getStockStatus(i) !== "in_stock").length;

  const isActualProteinStaple = (item: PantryItem): boolean => {
    const cat = (item.category || "").toLowerCase();
    const name = (item.name || "").toLowerCase();

    // Explicit non-protein supplements should NEVER count as protein staples
    if (/\b(creatine|pre[- ]?workout|multivitamin|vitamin|fish[- ]?oil|omega|ashwagandha|zinc|magnesium|caffeine|melatonin|electrolyte|bcaa|eaa|glutamine)\b/i.test(name)) {
      return false;
    }

    // If categorized as Protein
    if (cat === "protein") return true;

    // If categorized under other groups (e.g. Supplements, Dairy, Spreads), verify it is genuinely a protein food
    if (/\b(protein|whey|casein|isolate|plant protein|egg|eggs|egg white|paneer|tofu|soya|soy chunks|chicken|fish|tuna|meat|greek yogurt|cottage cheese)\b/i.test(name)) {
      return true;
    }

    return false;
  };

  const proteinCount = items.filter(isActualProteinStaple).length;

  // Filtered & Sorted Items
  const filteredItems = items.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = activeCategory === "All" || item.category === activeCategory;
    const matchesLowStock = filterLowStockOnly ? getStockStatus(item) !== "in_stock" : true;
    return matchesSearch && matchesCategory && matchesLowStock;
  });

  const sortedItems = [...filteredItems].sort((a, b) => {
    let cmp = 0;
    if (sortBy === "name") {
      cmp = a.name.localeCompare(b.name);
    } else if (sortBy === "quantity") {
      cmp = a.quantity - b.quantity;
    } else if (sortBy === "category") {
      cmp = a.category.localeCompare(b.category);
    }
    return sortOrder === "asc" ? cmp : -cmp;
  });

  return (
    <div className="w-full max-w-4xl mx-auto space-y-3.5 sm:space-y-5 animate-in fade-in duration-500 pb-2 sm:pb-4">
      
      {/* Toast Notification (clears mobile header & notch) */}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top,0px)+4.75rem)] lg:top-6 left-1/2 -translate-x-1/2 z-[200] px-4 py-2.5 rounded-2xl bg-[#0f1713]/95 border border-emerald-500/35 text-emerald-200 font-semibold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200 max-w-[92%] sm:max-w-md backdrop-blur-xl"
        >
          <Check className="w-4 h-4 text-emerald-400 stroke-[2.5] shrink-0" />
          <span className="truncate">{notification}</span>
        </div>
      )}

      {/* High-Density Header on Mobile */}
      <div className="flex items-start sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-1">
            <Package className="w-3 h-3 text-orange-400" />
            <span>Food &amp; Inventory</span>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">
            Pantry
          </h1>
          <p className="text-xs sm:text-sm font-normal text-white/45 mt-0.5 hidden sm:block">
            Track your food inventory, protein staples, and ingredients.
          </p>
        </div>

        {/* Clean Header Action Pills */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            to="/app/cook"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/80 text-xs font-bold uppercase tracking-wider hover:bg-white/[0.08] hover:text-white transition-all shadow-sm"
          >
            <ChefHat className="w-3.5 h-3.5 text-orange-400" />
            <span>Cook</span>
          </Link>
          <Link
            to="/app/groceries"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/70 text-xs font-bold uppercase tracking-wider hover:bg-white/[0.08] hover:text-white transition-all"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Groceries</span>
          </Link>
        </div>
      </div>

      {/* High-Density Minimal Metric Ribbon & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 px-0.5">
        
        {/* Metric Badges */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.06] text-[11px] font-semibold text-white/70">
            <strong className="text-white font-sans">{items.length}</strong> items
          </span>
          <span className="px-2.5 py-1 rounded-full bg-orange-500/10 border border-orange-500/20 text-[11px] font-semibold text-orange-400">
            <strong className="text-orange-300 font-sans">{proteinCount}</strong> protein
          </span>
          {lowStockCount > 0 ? (
            <button
              onClick={handleRestockAllLow}
              className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 transition-all flex items-center gap-1 cursor-pointer"
            >
              <AlertTriangle className="w-3 h-3 text-amber-400" />
              <span>{lowStockCount} low &bull; Restock</span>
            </button>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-400">
              All stocked
            </span>
          )}
        </div>

        {/* Compact Search Bar */}
        <div className="relative min-w-0 sm:min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter pantry..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full sm:w-52 h-8 pl-8 pr-3 rounded-full bg-white/[0.03] border border-white/[0.06] text-xs font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-white/20 transition-all"
          />
        </div>

      </div>

      {/* Category Pills Strip (shows populated categories cleanly, no empty clutter) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        {CATEGORIES.filter(cat => cat === "All" || cat === activeCategory || items.some(i => i.category === cat)).map(category => {
          const catCount = category === "All" ? items.length : items.filter(i => i.category === category).length;
          return (
            <button
              key={category}
              onClick={() => setActiveCategory(category)}
              className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeCategory === category
                  ? "bg-white text-black font-bold shadow-sm"
                  : "bg-white/[0.02] text-white/55 hover:text-white border border-white/[0.05]"
              }`}
            >
              <span>{category}</span>
              {category !== "All" && (
                <span className={`text-[10px] font-mono ${activeCategory === category ? "text-black/60" : "text-white/35"}`}>
                  {catCount}
                </span>
              )}
            </button>
          );
        })}
        {lowStockCount > 0 && (
          <button
            onClick={() => setFilterLowStockOnly(!filterLowStockOnly)}
            className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 border transition-all flex items-center gap-1 cursor-pointer ${
              filterLowStockOnly
                ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                : "bg-white/[0.02] border-white/[0.05] text-white/55 hover:text-white"
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            <span>Low ({lowStockCount})</span>
          </button>
        )}
      </div>

      {/* Main Pantry Table Bento Container with Integrated Responsive Quick-Add */}
      <div className="rounded-2xl sm:rounded-3xl bg-[#121418] border border-white/[0.06] shadow-2xl">
        
        {/* Responsive Quick Add Form: 2 crisp rows on mobile (<sm), 1 inline bar on sm:+ */}
        <form onSubmit={handleAddItem} className="flex flex-col sm:flex-row sm:items-center p-2.5 sm:px-5 sm:py-0 sm:h-14 border-b border-white/[0.06] bg-white/[0.01] hover:bg-white/[0.02] transition-colors focus-within:bg-white/[0.03] gap-2 sm:gap-2.5 rounded-t-2xl sm:rounded-t-3xl">
          <div className="flex items-center gap-2.5 flex-1 min-w-0 h-9 sm:h-full">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
              {addingItem ? (
                <div className="w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-white animate-spin" />
              ) : (
                <Plus className="w-4 h-4 text-white/60" />
              )}
            </div>
            
            <input
              type="text"
              maxLength={120}
              placeholder="Add with AI (e.g. Peanut Butter, 6 Eggs, 500g Oats)..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={addingItem}
              className="flex-1 min-w-0 h-full bg-transparent border-none focus:outline-none text-xs sm:text-sm font-medium text-white placeholder:text-white/35"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-9 sm:pl-0">
            <div className="flex items-center gap-1.5">
              {/* Inline Qty Box */}
              <div className="flex items-center gap-1 shrink-0 bg-white/[0.03] border border-white/[0.08] rounded-xl px-2 py-1">
                <span className="text-[10px] text-white/35 font-semibold uppercase">Qty</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="100000"
                  value={newQuantity}
                  onChange={(e) => setNewQuantity(e.target.value)}
                  disabled={addingItem}
                  className="w-10 bg-transparent border-none text-center text-xs font-bold text-white focus:outline-none"
                />
              </div>

              {/* Luxury Custom Unit Dropdown Popover */}
              <UnitDropdown
                unit={newUnit}
                allowAuto
                onChange={(u) => setNewUnit(u)}
                disabled={addingItem}
              />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={!newName.trim() || addingItem}
              className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-bold uppercase tracking-wider disabled:opacity-30 hover:bg-white/90 active:scale-[0.98] transition-all shrink-0 flex items-center gap-1 shadow-sm cursor-pointer"
            >
              {addingItem ? (
                <span>Adding...</span>
              ) : (
                <span>Add</span>
              )}
            </button>
          </div>
        </form>

        {/* Table Column Sorting Header (Desktop & Tablet) */}
        <div className="hidden sm:grid grid-cols-[1fr_130px_175px_72px] md:grid-cols-[1fr_150px_185px_80px] items-center px-5 py-3 bg-white/[0.02] border-b border-white/[0.06] text-[10px] font-bold text-white/35 uppercase tracking-widest">
          <button 
            onClick={() => {
              if (sortBy === "name") setSortOrder(sortOrder === "asc" ? "desc" : "asc");
              else { setSortBy("name"); setSortOrder("asc"); }
            }}
            className="flex items-center gap-1 hover:text-white/70 transition-colors justify-start uppercase tracking-widest font-bold cursor-pointer"
          >
            <span>Item</span>
            {sortBy === "name" && (sortOrder === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
          </button>
          
          <button 
            onClick={() => {
              if (sortBy === "category") setSortOrder(sortOrder === "asc" ? "desc" : "asc");
              else { setSortBy("category"); setSortOrder("asc"); }
            }}
            className="flex items-center gap-1 hover:text-white/70 transition-colors justify-start uppercase tracking-widest font-bold cursor-pointer"
          >
            <span>Category</span>
            {sortBy === "category" && (sortOrder === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
          </button>

          <div className="text-center">In Stock</div>
          <div className="text-right pr-2">Actions</div>
        </div>

        {/* Empty State */}
        {sortedItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 sm:py-20 px-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
              <Package className="w-6 h-6 text-white/30" />
            </div>
            <h3 className="text-xs font-bold text-white mb-1">
              {items.length === 0 ? "Your pantry is empty" : "No matching items found"}
            </h3>
            <p className="text-[11px] text-white/40 max-w-sm mb-4">
              {items.length === 0
                ? "Track staples like eggs, oats, and protein powder to get AI hostel recipes."
                : "Try clearing your filter or search."}
            </p>

            {items.length === 0 && (
              <button
                onClick={handleLoadStarterStash}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-black font-bold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] transition-all shadow-md cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                <span>Load Starter Pantry</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Touch Cards Layout (sm:hidden) */}
            <div className="flex sm:hidden flex-col divide-y divide-white/[0.04]">
              {sortedItems.map(item => {
                const status = getStockStatus(item);
                const isLow = status === "low_stock";
                const isDepleted = status === "depleted";
                const step = getSmartStep(item.unit, item.category);

                return (
                  <div
                    key={item.id}
                    className={`p-3 space-y-2 transition-colors ${
                      isDepleted ? "bg-rose-500/[0.03] opacity-65" : isLow ? "bg-amber-500/[0.03]" : ""
                    }`}
                  >
                    {/* Top Row: Full Item Name + Status Badges + Action Buttons */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-white font-sans break-words leading-tight">
                          {item.name}
                        </span>
                        {isLow && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[9px] font-bold text-amber-400 uppercase tracking-wider shrink-0">
                            Low
                          </span>
                        )}
                        {isDepleted && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-[9px] font-bold text-rose-400 uppercase tracking-wider shrink-0">
                            Depleted
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleAddToGroceries(item)}
                          className="w-7 h-7 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center text-white/50 hover:text-white transition-all active:scale-95 cursor-pointer"
                          title="Add to Groceries list"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setItemToDelete(item)}
                          className="w-7 h-7 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center text-white/30 hover:text-rose-400 transition-all active:scale-95 cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Bottom Row: Category Dropdown on Left + Inline Touch Stepper on Right */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <CategoryDropdown
                        category={item.category}
                        onChange={(newCat) => handleUpdateCategory(item.id, newCat)}
                      />

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleAdjustQuantity(item.id, -step)}
                          className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white active:scale-95 transition-all cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <div className="flex items-center bg-white/[0.03] border border-white/[0.08] rounded-lg px-2 py-0.5">
                          <input
                            type="number"
                            step={step}
                            min="0"
                            value={editingQuantities[item.id] !== undefined ? editingQuantities[item.id] : item.quantity}
                            onChange={(e) => handleQuantityInputChange(item.id, e.target.value)}
                            onBlur={() => handleQuantityInputBlur(item.id)}
                            className="w-12 text-center font-bold text-xs bg-transparent text-white focus:outline-none"
                          />
                          <span className="text-[10px] text-white/40 font-medium ml-1">{item.unit}</span>
                        </div>
                        <button
                          onClick={() => handleAdjustQuantity(item.id, step)}
                          className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white active:scale-95 transition-all cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table Layout (hidden sm:flex) */}
            <div className="hidden sm:flex flex-col divide-y divide-white/[0.04]">
              {sortedItems.map(item => {
                const status = getStockStatus(item);
                const isLow = status === "low_stock";
                const isDepleted = status === "depleted";
                const step = getSmartStep(item.unit, item.category);

                return (
                  <div
                    key={item.id}
                    className={`grid grid-cols-[1fr_130px_175px_72px] md:grid-cols-[1fr_150px_185px_80px] items-center px-5 min-h-[50px] transition-colors hover:bg-white/[0.02] ${
                      isDepleted ? "bg-rose-500/[0.02] opacity-60" : isLow ? "bg-amber-500/[0.02]" : ""
                    }`}
                  >
                    {/* Name Col */}
                    <div className="min-w-0 pr-3 flex items-center gap-2">
                      <span className="text-xs md:text-sm font-semibold text-white truncate font-sans">
                        {item.name}
                      </span>
                      {isLow && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[9px] font-bold text-amber-400 uppercase tracking-wider shrink-0">
                          Low Stock
                        </span>
                      )}
                      {isDepleted && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-[9px] font-bold text-rose-400 uppercase tracking-wider shrink-0">
                          Depleted
                        </span>
                      )}
                    </div>

                    {/* Category Col */}
                    <div className="flex items-center justify-start">
                      <CategoryDropdown
                        category={item.category}
                        onChange={(newCat) => handleUpdateCategory(item.id, newCat)}
                      />
                    </div>

                    {/* Quantity Stepper */}
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => handleAdjustQuantity(item.id, -step)}
                        className="w-6 h-6 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all shrink-0 cursor-pointer"
                        title={`Decrease by ${step} ${item.unit}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>

                      <div className="flex items-center">
                        <input
                          type="number"
                          step={step}
                          min="0"
                          value={editingQuantities[item.id] !== undefined ? editingQuantities[item.id] : item.quantity}
                          onChange={(e) => handleQuantityInputChange(item.id, e.target.value)}
                          onBlur={() => handleQuantityInputBlur(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            }
                          }}
                          className={`h-7 px-1 text-center font-bold text-xs md:text-sm bg-white/[0.04] border border-white/[0.08] focus:border-white/40 focus:bg-white/[0.08] rounded-lg outline-none transition-all ${
                            (item.unit === "g" || item.unit === "ml") ? "w-14" : "w-11"
                          } ${isDepleted ? "text-rose-400" : isLow ? "text-amber-400" : "text-white"}`}
                          title="Click to directly type quantity"
                        />
                        <span className="text-[10px] text-white/40 ml-1.5 font-medium whitespace-nowrap text-left">
                          {item.unit}
                        </span>
                      </div>

                      <button
                        onClick={() => handleAdjustQuantity(item.id, step)}
                        className="w-6 h-6 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all shrink-0 cursor-pointer"
                        title={`Increase by ${step} ${item.unit}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Action Col */}
                    <div className="flex items-center justify-end gap-1.5 pr-2">
                      <button
                        onClick={() => handleAddToGroceries(item)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-white/30 hover:text-white hover:bg-white/[0.06] transition-all cursor-pointer"
                        title="Add to Groceries list"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => setItemToDelete(item)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-white/20 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                        title="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Delete Item Confirmation Dialog */}
      <ConfirmDialog
        open={!!itemToDelete}
        title="Remove pantry item?"
        description={`Are you sure you want to remove "${itemToDelete?.name}" from your pantry?`}
        confirmLabel="Remove"
        cancelLabel="Keep"
        variant="danger"
        icon="warning"
        onConfirm={confirmDeleteItem}
        onCancel={() => setItemToDelete(null)}
      />

    </div>
  );
}
