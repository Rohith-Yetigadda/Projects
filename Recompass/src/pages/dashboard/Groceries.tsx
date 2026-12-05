import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase/config";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { Link } from "react-router-dom";
import {
  Plus,
  Check,
  Trash2,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Package,
  ArrowRight,
  AlertTriangle,
  Wallet,
  Loader2
} from "lucide-react";
import { batchClassifyForPantryWithAI, classifyFoodWithAI, fastClassifyFood, migrateFoodCategory } from "@/lib/geminiClassifier";
import { getCachedData, setCachedData } from "@/lib/dataCache";
import { CategoryDropdown } from "@/components/ui/CategoryDropdown";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { getStockStatus, type PantryItem } from "./Pantry";

type GroceryItem = {
  id: string;
  name: string;
  category: string;
  purchased: boolean;
};

export default function Groceries() {
  const { currentUser, userProfile } = useAuth();
  const cachedItems = getCachedData<GroceryItem[]>("grocery_items");
  const [items, setItems] = useState<GroceryItem[]>(cachedItems || []);
  const [loading, setLoading] = useState(!cachedItems);
  const [addingItem, setAddingItem] = useState(false);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [isTransferringAll, setIsTransferringAll] = useState(false);
  const [newItem, setNewItem] = useState("");
  const [lowPantryItems, setLowPantryItems] = useState<PantryItem[]>([]);
  const [itemToDelete, setItemToDelete] = useState<GroceryItem | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const [sortBy, setSortBy] = useState<"name" | "category">(() => {
    try {
      const saved = localStorage.getItem("groceries_sort_by");
      if (saved === "name" || saved === "category") return saved;
    } catch {}
    return "category";
  });
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">(() => {
    try {
      const saved = localStorage.getItem("groceries_sort_order");
      if (saved === "asc" || saved === "desc") return saved;
    } catch {}
    return "asc";
  });

  // Persist sort preference
  useEffect(() => {
    try {
      localStorage.setItem("groceries_sort_by", sortBy);
      localStorage.setItem("groceries_sort_order", sortOrder);
    } catch {}
  }, [sortBy, sortOrder]);
  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;
    const fetchGroceries = async () => {
      try {
        const [snap, pantrySnap] = await Promise.all([
          getDoc(doc(db, "users", currentUser.uid, "groceries", "current")),
          getDoc(doc(db, "users", currentUser.uid, "pantry", "current"))
        ]);
        if (!isMounted) return;
        if (snap.exists()) {
          const loaded: GroceryItem[] = snap.data().items || [];
          let hadMigrations = false;
          const migrated: GroceryItem[] = loaded.map(item => {
            const newCat = migrateFoodCategory(item.name, item.category);
            if (newCat !== item.category) {
              hadMigrations = true;
              return { ...item, category: newCat };
            }
            return item;
          });
          setItems(migrated);
          setCachedData("grocery_items", migrated);
          if (hadMigrations && currentUser) {
            updateDoc(doc(db, "users", currentUser.uid, "groceries", "current"), {
              items: migrated,
              lastUpdated: new Date().toISOString()
            }).catch(console.error);
          }
        } else {
          await setDoc(doc(db, "users", currentUser.uid, "groceries", "current"), {
            items: [],
            lastUpdated: new Date().toISOString()
          });
          setCachedData("grocery_items", []);
        }

        if (pantrySnap.exists()) {
          const pItems: PantryItem[] = pantrySnap.data().items || [];
          const low = pItems.filter(p => getStockStatus(p) !== "in_stock");
          setLowPantryItems(low);
        }
      } catch (err) {
        console.error("Error fetching groceries & pantry:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchGroceries();
    return () => { isMounted = false; };
  }, [currentUser]);

  // Restock all low-stock pantry items to Groceries
  const handleAddLowPantryToGroceries = () => {
    const unadded = lowPantryItems.filter(
      p => !items.some(g => g.name.toLowerCase() === p.name.toLowerCase() && !g.purchased)
    );
    if (unadded.length === 0) return;

    const toAdd = unadded.map(p => ({
      id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
      name: p.name,
      category: p.category || "Other",
      purchased: false,
    }));
    const updated = [...items, ...toAdd];
    saveItems(updated);
    showNotification(`Added ${toAdd.length} low-stock item(s) from Pantry to Groceries!`);
  };

  const saveItems = async (newItems: GroceryItem[]) => {
    setItems(newItems);
    setCachedData("grocery_items", newItems);
    if (!currentUser) return;
    try {
      await updateDoc(doc(db, "users", currentUser.uid, "groceries", "current"), {
        items: newItems,
        lastUpdated: new Date().toISOString()
      });
    } catch (err) {
      console.error("Error saving groceries:", err);
    }
  };

  // Instant 0ms Add Item Handler with Fast Classification
  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.trim()) return;
    
    const inputStr = newItem.trim();
    // Fast synchronous classification (<1ms)
    const parsed = fastClassifyFood(inputStr);

    const addedId = Date.now().toString();
    const item: GroceryItem = {
      id: addedId,
      name: parsed.name || inputStr,
      category: parsed.category,
      purchased: false,
    };

    const updated = [...items, item];
    saveItems(updated);
    setNewItem("");
    setAddingItem(false);
    showNotification(`Added "${item.name}" • ${item.category}`);

    // Background AI refinement if ambiguous
    if (parsed.category === "Other") {
      classifyFoodWithAI(inputStr).then(aiResult => {
        if (aiResult && aiResult.category !== "Other") {
          setItems(prev => {
            const refined = prev.map(it => it.id === addedId ? { ...it, category: aiResult.category, name: aiResult.name || it.name } : it);
            setCachedData("grocery_items", refined);
            if (currentUser) {
              updateDoc(doc(db, "users", currentUser.uid, "groceries", "current"), {
                items: refined,
                lastUpdated: new Date().toISOString()
              }).catch(console.error);
            }
            return refined;
          });
        }
      }).catch(console.error);
    }
  };

  const handleUpdateCategory = (id: string, newCat: string) => {
    const updated = items.map(item => item.id === id ? { ...item, category: newCat } : item);
    saveItems(updated);
    showNotification(`Category updated to ${newCat}`);
  };

  const togglePurchased = (id: string) => {
    const updated = items.map(item => item.id === id ? { ...item, purchased: !item.purchased } : item);
    saveItems(updated);
  };

  const confirmDeleteItem = () => {
    if (!itemToDelete) return;
    saveItems(items.filter(item => item.id !== itemToDelete.id));
    showNotification(`Removed "${itemToDelete.name}" from groceries`);
    setItemToDelete(null);
  };

  const confirmClearPurchased = () => {
    saveItems(items.filter(item => !item.purchased));
    showNotification("Cleared purchased items");
    setShowClearConfirm(false);
  };

  // Transfer all purchased items to Pantry (with Gemini realistic retail quantity & unit inference)
  const transferPurchasedToPantry = async () => {
    if (!currentUser || isTransferringAll) return;
    const purchasedItems = items.filter(i => i.purchased);
    if (purchasedItems.length === 0) return;

    setIsTransferringAll(true);
    try {
      const [snap, aiClassifiedMap] = await Promise.all([
        getDoc(doc(db, "users", currentUser.uid, "pantry", "current")),
        batchClassifyForPantryWithAI(purchasedItems.map(i => i.name)),
      ]);
      const currentPantry: PantryItem[] = snap.exists() ? (snap.data().items || []) : [];

      let updatedPantry = [...currentPantry];
      purchasedItems.forEach(pItem => {
        const aiEntry = aiClassifiedMap[pItem.name] || fastClassifyFood(pItem.name, 1, "pcs");
        const addQty = aiEntry.quantity || 1;
        const addUnit = aiEntry.unit || "pcs";
        const resolvedName = aiEntry.name || pItem.name;
        const cat = pItem.category && pItem.category !== "Other" ? pItem.category : aiEntry.category;

        const existingIdx = updatedPantry.findIndex(
          p => p.name.toLowerCase() === resolvedName.toLowerCase() || p.name.toLowerCase() === pItem.name.toLowerCase()
        );
        if (existingIdx >= 0) {
          updatedPantry[existingIdx] = {
            ...updatedPantry[existingIdx],
            quantity: (updatedPantry[existingIdx].quantity || 0) + addQty,
            updatedAt: new Date().toISOString()
          };
        } else {
          updatedPantry.unshift({
            id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
            name: resolvedName,
            category: cat,
            quantity: addQty,
            unit: addUnit,
            updatedAt: new Date().toISOString()
          });
        }
      });

      await setDoc(doc(db, "users", currentUser.uid, "pantry", "current"), {
        items: updatedPantry,
        lastUpdated: new Date().toISOString()
      }, { merge: true });
      setCachedData("pantry_items", updatedPantry);

      // Remove purchased from groceries
      const remainingGroceries = items.filter(i => !i.purchased);
      await saveItems(remainingGroceries);
      showNotification(`Transferred ${purchasedItems.length} purchased item(s) to Pantry!`);
    } catch (err) {
      console.error("Error transferring to pantry:", err);
      showNotification("Failed to transfer to pantry.");
    } finally {
      setIsTransferringAll(false);
    }
  };

  // Transfer a single item to Pantry (with Gemini realistic quantity & unit inference)
  const transferSingleToPantry = async (item: GroceryItem) => {
    if (!currentUser || transferringId) return;
    setTransferringId(item.id);
    try {
      const [snap, classified] = await Promise.all([
        getDoc(doc(db, "users", currentUser.uid, "pantry", "current")),
        classifyFoodWithAI(item.name, 1, "pcs", { inferRealisticStock: true }),
      ]);
      const currentPantry: PantryItem[] = snap.exists() ? (snap.data().items || []) : [];

      const addQty = classified.quantity || 1;
      const addUnit = classified.unit || "pcs";
      const resolvedName = classified.name || item.name;
      const cat = item.category && item.category !== "Other" ? item.category : classified.category;

      let updatedPantry = [...currentPantry];
      const existingIdx = updatedPantry.findIndex(
        p => p.name.toLowerCase() === resolvedName.toLowerCase() || p.name.toLowerCase() === item.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        updatedPantry[existingIdx] = {
          ...updatedPantry[existingIdx],
          quantity: (updatedPantry[existingIdx].quantity || 0) + addQty,
          updatedAt: new Date().toISOString()
        };
      } else {
        updatedPantry.unshift({
          id: Date.now().toString(),
          name: resolvedName,
          category: cat,
          quantity: addQty,
          unit: addUnit,
          updatedAt: new Date().toISOString()
        });
      }

      await setDoc(doc(db, "users", currentUser.uid, "pantry", "current"), {
        items: updatedPantry,
        lastUpdated: new Date().toISOString()
      }, { merge: true });
      setCachedData("pantry_items", updatedPantry);

      saveItems(items.filter(i => i.id !== item.id));
      showNotification(`Added ${addQty} ${addUnit} "${resolvedName}" to Pantry!`);
    } catch (err) {
      console.error("Error transferring single item to pantry:", err);
      showNotification("Failed to move item to pantry.");
    } finally {
      setTransferringId(null);
    }
  };

  const handleSort = (field: "name" | "category") => {
    if (sortBy === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setSortOrder("asc");
    }
  };

  if (loading) return (
    <div className="flex-1 flex items-center justify-center min-h-[50vh]">
      <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
    </div>
  );

  const pendingCount = items.filter(i => !i.purchased).length;
  const purchasedCount = items.filter(i => i.purchased).length;
  const unaddedLowPantry = lowPantryItems.filter(
    p => !items.some(g => g.name.toLowerCase() === p.name.toLowerCase() && !g.purchased)
  );

  const sortedItems = [...items].sort((a, b) => {
    if (a.purchased !== b.purchased) return a.purchased ? 1 : -1;

    let comparison = 0;
    if (sortBy === "name") {
      comparison = a.name.localeCompare(b.name);
    } else if (sortBy === "category") {
      comparison = a.category.localeCompare(b.category);
      if (comparison === 0) comparison = a.name.localeCompare(b.name);
    }

    return sortOrder === "asc" ? comparison : -comparison;
  });

  return (
    <div className="w-full max-w-4xl mx-auto space-y-3.5 sm:space-y-5 animate-in fade-in duration-500 pb-2 sm:pb-4">
      
      {/* Toast Notification (clears mobile header bar on <lg) */}
      {notification && (
        <div className="fixed top-16 lg:top-6 right-4 md:right-8 z-50 px-4 py-2.5 rounded-2xl bg-white text-black font-semibold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200 max-w-[calc(100vw-2rem)]">
          <Check className="w-4 h-4 text-emerald-600 stroke-[2.5] shrink-0" />
          <span className="truncate">{notification}</span>
        </div>
      )}

      {/* Editorial Header Area */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-1">
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Shopping &amp; Restock List</span>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">
            Groceries
          </h1>
          <p className="text-xs sm:text-sm font-normal text-white/45 mt-0.5">
            {pendingCount === 0 ? "All items purchased and stocked." : pendingCount === 1 ? "1 item remaining" : `${pendingCount} items remaining`}
          </p>
        </div>
        
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <Link
            to="/app/profile"
            title="Edit Monthly Food & Grocery Budget in Profile"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-emerald-500/[0.08] border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/15 hover:border-emerald-500/30 transition-all text-[11px] sm:text-xs font-bold shadow-sm"
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>₹{userProfile?.budget ? Number(userProfile.budget).toLocaleString('en-IN') : "3,000"}/mo</span>
          </Link>

          <Link
            to="/app/pantry"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/80 text-[11px] sm:text-xs font-bold uppercase tracking-wider hover:bg-white/[0.08] hover:text-white transition-all shadow-sm"
          >
            <Package className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Pantry</span>
          </Link>

          {purchasedCount > 0 && (
            <button 
              onClick={() => setShowClearConfirm(true)}
              className="inline-flex items-center px-3 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] text-white/55 hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              Clear Done
            </button>
          )}
        </div>
      </div>

      {/* Compact Action Banners Grid on Mobile so main list stays close to top */}
      {(unaddedLowPantry.length > 0 || purchasedCount > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-1 gap-2.5">
          {unaddedLowPantry.length > 0 && (
            <div className="rounded-2xl bg-amber-500/[0.08] border border-amber-500/20 p-3 sm:p-4 flex items-center justify-between gap-2.5 shadow-md">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white tracking-tight flex items-center gap-1.5">
                    <span>Restock ({unaddedLowPantry.length} low)</span>
                  </p>
                  <p className="text-[11px] text-white/55 truncate">
                    {unaddedLowPantry.map(p => p.name).join(", ")}
                  </p>
                </div>
              </div>
              <button
                onClick={handleAddLowPantryToGroceries}
                className="h-8 px-3 rounded-xl bg-white text-black font-bold text-[11px] uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] transition-all shadow-sm shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add All</span>
              </button>
            </div>
          )}

          {purchasedCount > 0 && (
            <div className="rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/25 p-3 sm:p-4 flex items-center justify-between gap-2.5 shadow-lg">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white uppercase tracking-wider truncate">
                    {purchasedCount} {purchasedCount === 1 ? "item" : "items"} ready
                  </p>
                  <p className="text-[11px] text-white/50 truncate hidden sm:block">
                    Transfer purchased groceries into your pantry with Gemini stock sizing.
                  </p>
                </div>
              </div>
              <button
                onClick={transferPurchasedToPantry}
                disabled={isTransferringAll}
                className="h-8 sm:h-9 px-3 sm:px-4 rounded-xl bg-white text-black font-bold text-[11px] sm:text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center gap-1.5 shrink-0 shadow-sm cursor-pointer"
              >
                {isTransferringAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>{isTransferringAll ? "Moving..." : "To Pantry"}</span>
                {!isTransferringAll && <ArrowRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Table Bento Container */}
      <div className="rounded-2xl sm:rounded-3xl bg-[#121418] border border-white/[0.06] shadow-2xl">
        
        {/* Quick Add Row */}
        <form onSubmit={handleAddItem} className="flex items-center px-3.5 sm:px-5 h-12 sm:h-14 border-b border-white/[0.06] bg-white/[0.01] hover:bg-white/[0.02] transition-colors focus-within:bg-white/[0.03] gap-2.5 sm:gap-3 rounded-t-2xl sm:rounded-t-3xl">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
            {addingItem ? (
              <div className="w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-white animate-spin" />
            ) : (
              <Plus className="w-4 h-4 text-white/60" />
            )}
          </div>
          <input 
            type="text" 
            placeholder="Add grocery item (e.g. Oats, Eggs, Greek Yogurt)..."
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            disabled={addingItem}
            className="flex-1 min-w-0 bg-transparent border-none focus:outline-none text-xs sm:text-sm font-medium text-white placeholder:text-white/30"
          />
          <button 
            type="submit" 
            disabled={!newItem.trim() || addingItem}
            className="h-8 px-3.5 sm:px-4 rounded-xl bg-white text-black text-xs font-bold uppercase tracking-wider disabled:opacity-30 hover:bg-white/90 active:scale-[0.98] transition-all shrink-0 shadow-sm cursor-pointer"
          >
            {addingItem ? "Adding..." : "Add"}
          </button>
        </form>

        {/* Table Column Sorting Header (Desktop & Tablet) */}
        <div className="hidden sm:grid grid-cols-[48px_1fr_160px_84px] items-center px-4 py-3 bg-white/[0.02] border-b border-white/[0.06] text-[10px] font-bold text-white/40 uppercase tracking-widest">
          <div className="text-center">Done</div>
          <button 
            onClick={() => handleSort("name")}
            className="flex items-center gap-1 hover:text-white transition-colors justify-start uppercase tracking-widest font-bold cursor-pointer"
          >
            <span>Item</span>
            {sortBy === "name" ? (sortOrder === "asc" ? <ChevronUp className="w-3 h-3 text-white" /> : <ChevronDown className="w-3 h-3 text-white" />) : <span className="text-white/20 text-[9px]">↕</span>}
          </button>
          <button 
            onClick={() => handleSort("category")}
            className="flex items-center gap-1 hover:text-white transition-colors justify-start uppercase tracking-widest font-bold cursor-pointer"
          >
            <span>Category</span>
            {sortBy === "category" ? (sortOrder === "asc" ? <ChevronUp className="w-3 h-3 text-white" /> : <ChevronDown className="w-3 h-3 text-white" />) : <span className="text-white/20 text-[9px]">↕</span>}
          </button>
          <div className="text-right pr-2">Actions</div>
        </div>

        {/* Table / List Body */}
        <div className="flex flex-col divide-y divide-white/[0.04]">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 sm:py-20 text-white/30">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                <ShoppingCart className="w-6 h-6 text-white/30" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-white/40">Your grocery list is empty</p>
            </div>
          ) : (
            <>
              {/* Mobile Compact Sort Bar */}
              <div className="sm:hidden flex items-center justify-between px-3.5 py-2 bg-white/[0.015] border-b border-white/[0.04] text-[10px] font-bold text-white/40 uppercase tracking-wider">
                <button onClick={() => handleSort("name")} className="flex items-center gap-1 hover:text-white">
                  <span>Sort Name</span>
                  {sortBy === "name" && (sortOrder === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                </button>
                <button onClick={() => handleSort("category")} className="flex items-center gap-1 hover:text-white">
                  <span>Sort Category</span>
                  {sortBy === "category" && (sortOrder === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                </button>
              </div>

              {sortedItems.map(item => {
                const isMoving = transferringId === item.id;
                return (
                  <div key={item.id}>
                    {/* Mobile Clean Card-Row (Zero clipped badges or colliding actions) */}
                    <div
                      className={`sm:hidden flex items-center gap-2.5 px-3.5 py-2.5 transition-colors ${
                        item.purchased ? "bg-black/20 opacity-70" : ""
                      }`}
                    >
                      <button
                        onClick={() => togglePurchased(item.id)}
                        aria-label={item.purchased ? "Mark not purchased" : "Mark purchased"}
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition-all cursor-pointer ${
                          item.purchased
                            ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
                            : "border-white/25 hover:border-white/50 bg-transparent"
                        }`}
                      >
                        {item.purchased && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <p className={`text-xs font-bold leading-snug break-words ${
                          item.purchased ? "text-white/45 line-through" : "text-white"
                        }`}>
                          {item.name}
                        </p>
                        <div>
                          <CategoryDropdown
                            category={item.category}
                            onChange={(newCat) => handleUpdateCategory(item.id, newCat)}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {item.purchased && (
                          <button
                            onClick={() => transferSingleToPantry(item)}
                            disabled={!!transferringId}
                            className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 hover:bg-emerald-500/20 active:scale-95 transition-all cursor-pointer"
                            title="Move directly to Pantry"
                          >
                            {isMoving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        <button
                          onClick={() => setItemToDelete(item)}
                          className="w-8 h-8 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center text-white/35 hover:text-rose-400 hover:bg-rose-500/10 active:scale-95 transition-all cursor-pointer"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Desktop Grid Row */}
                    <div
                      className={`hidden sm:grid group grid-cols-[48px_1fr_160px_84px] items-center px-4 min-h-[50px] transition-colors hover:bg-white/[0.02] ${
                        item.purchased ? "bg-black/20 opacity-65" : ""
                      }`}
                    >
                      <div className="flex justify-center">
                        <button 
                          onClick={() => togglePurchased(item.id)}
                          className={`w-5 h-5 rounded-lg flex items-center justify-center border transition-all cursor-pointer ${
                            item.purchased 
                              ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400" 
                              : "border-white/20 hover:border-white/40 bg-transparent"
                          }`}
                        >
                          {item.purchased && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                      </div>
                      
                      <div className={`text-sm font-semibold truncate pr-3 ${
                        item.purchased ? "text-white/40 line-through" : "text-white"
                      }`}>
                        {item.name}
                      </div>
                      
                      <div className="flex items-center justify-start min-w-0">
                        <CategoryDropdown
                          category={item.category}
                          onChange={(newCat) => handleUpdateCategory(item.id, newCat)}
                        />
                      </div>
                      
                      <div className="flex items-center justify-end gap-1.5 pr-1">
                        {item.purchased && (
                          <button
                            onClick={() => transferSingleToPantry(item)}
                            disabled={!!transferringId}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white/45 hover:text-emerald-400 hover:bg-emerald-500/10 transition-all cursor-pointer"
                            title="Move directly to Pantry"
                          >
                            {isMoving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        <button 
                          onClick={() => setItemToDelete(item)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/25 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

      </div>

      {/* Delete Item Confirmation Dialog */}
      <ConfirmDialog
        open={!!itemToDelete}
        title="Remove grocery item?"
        description={`Are you sure you want to remove "${itemToDelete?.name}" from your groceries list?`}
        confirmLabel="Remove"
        cancelLabel="Keep"
        variant="danger"
        icon="warning"
        onConfirm={confirmDeleteItem}
        onCancel={() => setItemToDelete(null)}
      />

      {/* Clear Purchased Confirmation Dialog */}
      <ConfirmDialog
        open={showClearConfirm}
        title="Clear purchased items?"
        description="All checked and purchased items will be removed from your groceries list."
        confirmLabel="Clear"
        cancelLabel="Cancel"
        variant="danger"
        icon="warning"
        onConfirm={confirmClearPurchased}
        onCancel={() => setShowClearConfirm(false)}
      />

    </div>
  );
}
