import { useState, type MouseEvent } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { cleanLoggedMealTitle } from "@/lib/portionClassifier";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import { estimateFoodMacrosAI } from "@/services/logService";

interface PhotoConfirmModalProps {
  items: any[];
  hasMenu?: boolean;
  menuItems?: string[];
  onConfirm: (items: any[]) => void;
  onCancel: () => void;
}

export function PhotoConfirmModal({
  items,
  hasMenu = false,
  menuItems = [],
  onConfirm,
  onCancel,
}: PhotoConfirmModalProps) {
  useEscapeClose(true, onCancel);

  const [localItems, setLocalItems] = useState(items);
  const [checked, setChecked] = useState<boolean[]>(items.map(() => true));
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editVals, setEditVals] = useState({ name: "", quantity: "" });
  const [isEstimating, setIsEstimating] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const toggle = (i: number) => {
    if (editingIdx !== null) return;
    setChecked(prev => prev.map((v, idx) => (idx === i ? !v : v)));
  };

  const selected = localItems.filter((_, i) => checked[i]);

  const startEdit = (e: MouseEvent, i: number) => {
    e.stopPropagation();
    setEditingIdx(i);
    setEditVals({ name: localItems[i].name, quantity: localItems[i].quantity });
  };

  const saveEdit = async (e: MouseEvent, i: number) => {
    e.stopPropagation();
    if (editVals.name === localItems[i].name && editVals.quantity === localItems[i].quantity) {
      setEditingIdx(null);
      return;
    }
    setIsEstimating(true);
    try {
      const newMacros = await estimateFoodMacrosAI(editVals.name, editVals.quantity);
      const finalName = cleanLoggedMealTitle(
        String(newMacros.name || editVals.name).trim(),
        Boolean(editVals.quantity.trim())
      ).toUpperCase();
      const matchedMenuFlag = hasMenu
        ? menuItems.some(m => {
            const lm = m.toLowerCase();
            const lf = finalName.toLowerCase();
            return lf === lm || lf.includes(lm) || lm.includes(lf);
          })
        : undefined;
      const newItems = [...localItems];
      newItems[i] = {
        ...newItems[i],
        quantity: editVals.quantity,
        ...newMacros,
        ...(hasMenu ? { matchedFromMenu: matchedMenuFlag } : {}),
      };
      setLocalItems(newItems);
      setEditingIdx(null);
    } catch (err: any) {
      setEditError(
        err?.message === "INVALID_FOOD"
          ? "Could not recognize that dish. Try another name."
          : "AI estimation failed. Please retry."
      );
    } finally {
      setIsEstimating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm detected food items"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm bg-[#121418] border border-white/[0.08] rounded-3xl p-6 space-y-4 shadow-2xl flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between flex-shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">
              Plate Recognition
            </p>
            <p className="text-base font-bold text-white mt-0.5">Confirm Detected Items</p>
            {hasMenu && (
              <p className="text-[11px] text-emerald-400/80 mt-0.5">Compared against your mess menu</p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close photo confirmation"
            className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {editError && (
          <p className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex-shrink-0">
            {editError}
          </p>
        )}

        <div className="space-y-2.5 overflow-y-auto flex-1 pr-1">
          {localItems.map((item, i) => (
            <div
              key={i}
              className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border transition-all ${
                checked[i] ? "border-white/[0.12] bg-white/[0.04]" : "border-white/[0.04] bg-transparent opacity-40"
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(i)}
                aria-label={`Toggle ${item.name}`}
                className={`w-5 h-5 rounded-lg border flex-shrink-0 flex items-center justify-center transition-colors ${
                  checked[i] ? "border-white bg-white text-black" : "border-white/20 bg-transparent"
                }`}
              >
                {checked[i] && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </button>

              {editingIdx === i ? (
                <div className="flex-1 flex flex-col gap-2 min-w-0">
                  <input
                    type="text"
                    value={editVals.name}
                    onChange={e => setEditVals(p => ({ ...p, name: e.target.value }))}
                    className="w-full bg-white/[0.05] border border-white/20 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-white/40"
                    placeholder="Food name"
                    disabled={isEstimating}
                  />
                  <input
                    type="text"
                    value={editVals.quantity}
                    onChange={e => setEditVals(p => ({ ...p, quantity: e.target.value }))}
                    className="w-full bg-white/[0.05] border border-white/20 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-white/40"
                    placeholder="Quantity"
                    disabled={isEstimating}
                  />
                  <div className="flex justify-end gap-2 mt-1">
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setEditingIdx(null);
                      }}
                      className="px-3 py-1 rounded-full bg-white/[0.06] text-xs font-semibold text-white/70 hover:text-white"
                      disabled={isEstimating}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={e => saveEdit(e, i)}
                      className="px-3 py-1 rounded-full bg-white text-xs font-bold text-black"
                      disabled={isEstimating}
                    >
                      {isEstimating ? <Loader2 className="w-3 h-3 animate-spin" /> : "Save"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => toggle(i)}>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-bold text-white break-words leading-snug">{item.name}</p>
                    {hasMenu && item.matchedFromMenu === true && (
                      <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                        Mess Menu
                      </span>
                    )}
                    {hasMenu && item.matchedFromMenu === false && (
                      <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 shrink-0">
                        Off-Menu
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/40 font-sans mt-0.5 leading-snug">
                    {item.quantity ? `${item.quantity.length > 25 ? "1 serving" : item.quantity} · ` : ""}
                    {item.calories} kcal · P {item.protein}g · C {item.carbs}g · F {item.fats}g
                  </p>
                </div>
              )}

              {editingIdx !== i && (
                <button
                  type="button"
                  onClick={e => startEdit(e, i)}
                  aria-label={`Edit ${item.name}`}
                  className="p-1.5 shrink-0 text-white/30 hover:text-white transition-colors rounded-lg hover:bg-white/[0.05]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onConfirm(selected)}
          disabled={selected.length === 0 || isEstimating}
          className="w-full h-11 rounded-full bg-white text-black font-bold text-xs uppercase tracking-wider disabled:opacity-30 hover:bg-white/90 active:scale-[0.99] transition-all flex-shrink-0 flex items-center justify-center gap-2 shadow-sm"
        >
          {isEstimating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            `Log ${selected.length} item${selected.length !== 1 ? "s" : ""}`
          )}
        </button>
      </div>
    </div>
  );
}
