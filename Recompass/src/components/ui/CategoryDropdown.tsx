import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { FOOD_CATEGORIES, type FoodCategory } from "@/lib/geminiClassifier";

interface CategoryDropdownProps {
  category: string;
  onChange: (newCategory: FoodCategory) => void;
  className?: string;
}

export const getCategoryBadgeStyle = (cat: string) => {
  switch (cat) {
    case "Protein": return "text-orange-400 bg-orange-400/10 border-orange-400/20";
    case "Produce": return "text-emerald-400 bg-emerald-400/10 border-emerald-400/20";
    case "Dairy": return "text-amber-400 bg-amber-400/10 border-amber-400/20";
    case "Snacks": return "text-rose-400 bg-rose-400/10 border-rose-400/20";
    case "Supplements": return "text-purple-400 bg-purple-400/10 border-purple-400/20";
    case "Grains": return "text-yellow-200 bg-yellow-200/10 border-yellow-200/20";
    case "Spreads": return "text-amber-500 bg-amber-500/10 border-amber-500/20";
    case "Spices": return "text-orange-300 bg-orange-300/10 border-orange-300/20";
    case "Oils": return "text-yellow-400 bg-yellow-400/10 border-yellow-400/20";
    default: return "text-white/60 bg-white/5 border-white/10";
  }
};

export const getCategoryDot = (cat: string) => {
  switch (cat) {
    case "Protein": return "bg-orange-400";
    case "Produce": return "bg-emerald-400";
    case "Dairy": return "bg-amber-400";
    case "Snacks": return "bg-rose-400";
    case "Supplements": return "bg-purple-400";
    case "Grains": return "bg-yellow-200";
    case "Spreads": return "bg-amber-500";
    case "Spices": return "bg-orange-300";
    case "Oils": return "bg-yellow-400";
    default: return "bg-white/40";
  }
};

export const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  category,
  onChange,
  className = ""
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const MENU_WIDTH = 176; // w-44
  const ESTIMATED_HEIGHT = 330;

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < ESTIMATED_HEIGHT && rect.top > spaceBelow;
    const top = placeAbove ? rect.top - 6 : rect.bottom + 6;
    const preferredLeft = rect.right - MENU_WIDTH;
    const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - MENU_WIDTH - 8));
    setCoords({ top, left, placeAbove });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [isOpen, updatePosition]);

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      {/* Dynamic Sized & Centered Pill Button */}
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!isOpen) updatePosition();
          setIsOpen(!isOpen);
        }}
        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-all cursor-pointer select-none hover:brightness-110 active:scale-95 ${getCategoryBadgeStyle(category)}`}
        title="Click to change category"
      >
        <span className="text-center whitespace-nowrap">{category}</span>
        <ChevronDown
          className={`w-2.5 h-2.5 opacity-50 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Portal Popover (never clips inside overflow-hidden or off-screen left/bottom) */}
      {isOpen &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: MENU_WIDTH,
              transform: coords.placeAbove ? "translateY(-100%)" : undefined,
            }}
            className="z-[150] rounded-2xl bg-[#14161b] border border-white/[0.12] shadow-[0_16px_40px_rgba(0,0,0,0.85)] p-1.5 flex flex-col gap-0.5 backdrop-blur-2xl max-h-72 overflow-y-auto no-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 py-1 text-[9px] font-bold text-white/30 uppercase tracking-widest border-b border-white/[0.06] mb-1">
              Category
            </div>
            {FOOD_CATEGORIES.map((cat) => {
              const isSelected = cat.toLowerCase() === category.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    onChange(cat);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-[11px] font-bold uppercase tracking-wider transition-all ${
                    isSelected
                      ? "bg-white/[0.10] text-white"
                      : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${getCategoryDot(cat)}`} />
                    <span>{cat}</span>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
