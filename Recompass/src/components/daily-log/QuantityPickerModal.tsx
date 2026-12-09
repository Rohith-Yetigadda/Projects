import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import {
  cleanFoodName,
  cleanLoggedMealTitle,
  getCachedMacroEstimate,
  getCachedPortionProfile,
  inferFoodPortionDefaults,
  parseQuantityMultiplier,
} from "@/lib/portionClassifier";
import { estimateFoodMacrosAI, getFoodPortionProfileAI } from "@/services/logService";
import type { FoodPortionProfile, MacroTotals } from "@/types/nutrition";

interface QuantityPickerModalProps {
  foodName: string;
  onConfirm: (quantity: string, precalculatedMacros?: MacroTotals & { name?: string }) => void;
  onCancel: () => void;
}

export function QuantityPickerModal({ foodName, onConfirm, onCancel }: QuantityPickerModalProps) {
  useEscapeClose(true, onCancel);

  const cleaned = cleanFoodName(foodName) || foodName.trim().slice(0, 120) || "Food";
  const initialCached = getCachedPortionProfile(cleaned);
  const initialProfile = initialCached || inferFoodPortionDefaults(cleaned);
  const initialQty = initialProfile.defaultQuantity || initialProfile.presets[0] || "1 serving";

  const [profile, setProfile] = useState<FoodPortionProfile>(initialProfile);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(!initialCached);
  const [custom, setCustom] = useState("");
  const [selected, setSelected] = useState<string>(initialQty);
  const [liveMacros, setLiveMacros] = useState<(MacroTotals & { name?: string }) | null>(() => {
    if (initialCached?.estimatedMacros) {
      return getCachedMacroEstimate(`${initialQty} ${cleaned}`) || initialCached.estimatedMacros;
    }
    return null;
  });
  const [estimating, setEstimating] = useState(false);
  const [macroError, setMacroError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeReqRef = useRef(0);
  const userModifiedRef = useRef(false);
  const cachedOnMountRef = useRef(Boolean(initialCached?.estimatedMacros));
  const selectedRef = useRef(selected);
  const customRef = useRef(custom);

  useEffect(() => {
    selectedRef.current = selected;
    customRef.current = custom;
  }, [selected, custom]);

  useEffect(() => {
    if (cachedOnMountRef.current && retryNonce === 0) return;

    let cancelled = false;
    getFoodPortionProfileAI(cleaned)
      .then(p => {
        if (cancelled) return;
        setProfile(p);
        setIsLoadingProfile(false);
        setMacroError(null);
        if (!userModifiedRef.current) {
          const def = p.defaultQuantity || p.presets[0] || "1 serving";
          setSelected(prev => ((p.presets || []).includes(prev) ? prev : def));
          if (p.estimatedMacros) {
            setLiveMacros({ ...p.estimatedMacros, name: (p.cleanName || cleaned).toUpperCase() });
          }
        } else if (p.estimatedMacros) {
          const activeChoice = customRef.current.trim() || selectedRef.current;
          if (activeChoice) {
            const baseMult = parseQuantityMultiplier(p.defaultQuantity, cleaned) || 1;
            const targetMult = parseQuantityMultiplier(activeChoice, cleaned) || 1;
            const ratio = targetMult / baseMult;
            setLiveMacros(prev =>
              prev || {
                calories: Math.max(0, Math.round(p.estimatedMacros!.calories * ratio)),
                protein: Math.max(0, Math.round(p.estimatedMacros!.protein * ratio * 10) / 10),
                carbs: Math.max(0, Math.round(p.estimatedMacros!.carbs * ratio * 10) / 10),
                fats: Math.max(0, Math.round(p.estimatedMacros!.fats * ratio * 10) / 10),
              }
            );
          }
        }
      })
      .catch(err => {
        if (cancelled) return;
        setIsLoadingProfile(false);
        if (!userModifiedRef.current) {
          const msg = String(err?.message || "");
          setMacroError(
            msg === "INVALID_FOOD"
              ? "Could not recognize this item as food."
              : msg && !/PORTION_PROFILE_FAILED|MISSING_ESTIMATED_MACROS|Request failed/i.test(msg)
              ? msg
              : "Failed to estimate macros from Gemini. Tap retry."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cleaned, retryNonce]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const confirmLockRef = useRef(false);

  const scaleFromDefault = (targetQty: string, baseProfile: FoodPortionProfile) => {
    if (!baseProfile.estimatedMacros) return null;
    const baseMult = parseQuantityMultiplier(baseProfile.defaultQuantity, cleaned) || 1;
    const targetMult = parseQuantityMultiplier(targetQty, cleaned) || 1;
    const ratio = targetMult / baseMult;
    return {
      calories: Math.max(0, Math.round(baseProfile.estimatedMacros.calories * ratio)),
      protein: Math.max(0, Math.round(baseProfile.estimatedMacros.protein * ratio * 10) / 10),
      carbs: Math.max(0, Math.round(baseProfile.estimatedMacros.carbs * ratio * 10) / 10),
      fats: Math.max(0, Math.round(baseProfile.estimatedMacros.fats * ratio * 10) / 10),
    };
  };

  const triggerQuantityEstimate = (
    nextQty: string,
    currentProfile = profile,
    isCustomInput = false
  ) => {
    const trimmed = nextQty.trim();
    if (!trimmed) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const reqId = ++activeReqRef.current;
    const queryStr = `${trimmed} ${cleaned}`;
    const memHit = getCachedMacroEstimate(queryStr);
    if (memHit) {
      setMacroError(null);
      setLiveMacros({ ...memHit, name: cleanLoggedMealTitle(cleaned, true).toUpperCase() });
      setEstimating(false);
      return;
    }

    setMacroError(null);
    const scaled = scaleFromDefault(trimmed, currentProfile);
    if (scaled) {
      setLiveMacros({ ...scaled, name: cleanLoggedMealTitle(cleaned, true).toUpperCase() });
    }

    if (isCustomInput || !scaled) {
      setEstimating(true);
    }

    debounceRef.current = setTimeout(async () => {
      try {
        const macros = await estimateFoodMacrosAI(cleaned, trimmed);
        if (activeReqRef.current === reqId && macros) {
          setLiveMacros({ ...macros, name: cleanLoggedMealTitle(cleaned, true).toUpperCase() });
          setMacroError(null);
        }
      } catch (err: any) {
        if (activeReqRef.current === reqId) {
          const msg = String(err?.message || "");
          if (msg === "INVALID_FOOD" || !currentProfile.estimatedMacros) {
            setMacroError(
              msg === "INVALID_FOOD"
                ? "Could not recognize that item as food."
                : msg && !/request failed with status/i.test(msg)
                ? msg
                : "Failed to reach Gemini. Tap retry."
            );
          }
        }
      } finally {
        if (activeReqRef.current === reqId) setEstimating(false);
      }
    }, 150);
  };

  const handleRetry = () => {
    setMacroError(null);
    const activeQty = custom.trim() || selected;
    if (!profile.estimatedMacros) {
      setIsLoadingProfile(true);
      setRetryNonce(n => n + 1);
    } else if (activeQty) {
      triggerQuantityEstimate(activeQty, profile, Boolean(custom.trim()));
    }
  };

  const confirm = () => {
    if (confirmLockRef.current) return;
    const qty = custom.trim() || selected;
    if (qty && liveMacros && !isLoadingProfile && !estimating && !macroError) {
      confirmLockRef.current = true;
      onConfirm(qty, liveMacros);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Select portion for ${cleaned}`}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[88dvh] overflow-y-auto overscroll-contain bg-[#121418] border border-white/[0.08] rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                Select Portion
              </p>
              {isLoadingProfile && (
                <span className="flex items-center gap-1 text-[9px] text-emerald-400/80 font-mono animate-pulse">
                  <Sparkles className="w-2.5 h-2.5" /> Gemini AI
                </span>
              )}
            </div>
            <p className="text-base font-bold text-white mt-0.5 capitalize break-words">{cleaned}</p>
            <p className="text-[11px] text-white/40 capitalize">{profile.category} portioning</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close portion picker"
            className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/50 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
          <span className="text-white/40 text-[11px] font-medium flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Gemini Macro Estimate</span>
          </span>
          {macroError ? (
            <div className="flex items-center gap-2 text-[11px] text-rose-400">
              <span className="truncate">{macroError}</span>
              <button
                type="button"
                onClick={handleRetry}
                className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold text-[10px] shrink-0"
              >
                Retry
              </button>
            </div>
          ) : isLoadingProfile || !liveMacros ? (
            <span className="text-[11px] text-emerald-400/80 animate-pulse font-mono flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
              <span>Estimating with Gemini...</span>
            </span>
          ) : estimating ? (
            <span className="text-[11px] text-white/40 animate-pulse font-mono flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
              <span>Refining...</span>
            </span>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2 font-mono tabular-nums text-[10px] sm:text-[11px] flex-wrap">
              <span className="font-bold text-white">{liveMacros.calories} kcal</span>
              <span className="text-white/20">&middot;</span>
              <span className="text-orange-400 font-semibold">P {liveMacros.protein}g</span>
              <span className="text-white/20">&middot;</span>
              <span className="text-sky-400 font-semibold">C {liveMacros.carbs}g</span>
              <span className="text-white/20">&middot;</span>
              <span className="text-emerald-400 font-semibold">F {liveMacros.fats}g</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1 min-h-[38px] items-center">
          {profile.presets.map(p => (
            <button
              key={p}
              type="button"
              onClick={() => {
                userModifiedRef.current = true;
                setSelected(p);
                setCustom("");
                triggerQuantityEstimate(p, profile, false);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all border ${
                selected === p && !custom
                  ? "bg-white text-black border-white shadow-sm font-bold scale-[1.02]"
                  : "bg-white/[0.03] text-white/70 border-white/[0.08] hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <input
          type="text"
          maxLength={120}
          aria-label="Custom food quantity"
          placeholder="Or type custom amount (e.g. 150g, 2 pieces)..."
          value={custom}
          onChange={e => {
            const val = e.target.value;
            userModifiedRef.current = true;
            setCustom(val);
            setSelected("");
            if (val.trim()) {
              triggerQuantityEstimate(val, profile, true);
            } else {
              if (debounceRef.current) clearTimeout(debounceRef.current);
              activeReqRef.current += 1;
              setEstimating(false);
              setMacroError(null);
              setLiveMacros(null);
            }
          }}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              confirm();
            }
          }}
          className="w-full bg-white/[0.03] border border-white/[0.08] rounded-2xl px-4 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-all font-medium"
        />

        <button
          type="button"
          onClick={confirm}
          disabled={(!custom.trim() && !selected) || isLoadingProfile || estimating || !liveMacros || !!macroError}
          className="w-full h-11 rounded-full bg-white text-black font-bold text-xs uppercase tracking-wider disabled:opacity-30 hover:bg-white/90 active:scale-[0.99] transition-all shadow-sm flex items-center justify-center gap-2"
        >
          {isLoadingProfile || estimating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Estimating...</span>
            </>
          ) : (
            <span>Confirm Quantity</span>
          )}
        </button>
      </div>
    </div>
  );
}
