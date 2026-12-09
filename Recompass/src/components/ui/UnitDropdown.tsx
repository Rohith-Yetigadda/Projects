import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { ALLOWED_UNITS } from "@/lib/unitOptions";

interface UnitDropdownProps {
  unit: string;
  onChange: (newUnit: string) => void;
  className?: string;
  disabled?: boolean;
  allowAuto?: boolean;
}

export const UnitDropdown: React.FC<UnitDropdownProps> = ({
  unit,
  onChange,
  className = "",
  disabled = false,
  allowAuto = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const MENU_WIDTH = 176; // w-44
  const ESTIMATED_HEIGHT = 240;

  const unitOptions = allowAuto
    ? [{ value: "auto", label: "Auto", desc: "smart detect unit" }, ...ALLOWED_UNITS]
    : ALLOWED_UNITS;

  const normalized = (unit || (allowAuto ? "auto" : "pcs")).toLowerCase().trim();
  const currentUnit = unitOptions.find(u => u.value.toLowerCase() === normalized) || {
    value: unit,
    label: unit,
    desc: ""
  };

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setIsOpen(false);
      return;
    }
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
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={(e) => {
          e.stopPropagation();
          if (!isOpen) updatePosition();
          setIsOpen(!isOpen);
        }}
        className={`inline-flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-white/80 hover:text-white text-xs font-semibold tracking-wide transition-all select-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
          isOpen ? "border-white/30 bg-white/[0.08] text-white" : ""
        }`}
        title="Select measurement unit"
      >
        <span>{currentUnit.label}</span>
        <ChevronDown
          className={`w-3 h-3 text-white/40 transition-transform duration-200 shrink-0 ${
            isOpen ? "rotate-180 text-white/80" : ""
          }`}
        />
      </button>

      {/* Portal Popover */}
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
            className="z-[150] rounded-2xl bg-[#14161b] border border-white/[0.12] shadow-[0_16px_40px_rgba(0,0,0,0.85)] p-1.5 flex flex-col gap-0.5 backdrop-blur-2xl max-h-60 overflow-y-auto no-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 py-1 text-[9px] font-bold text-white/30 uppercase tracking-widest border-b border-white/[0.06] mb-1">
              Measurement Unit
            </div>
            {unitOptions.map((u) => {
              const isSelected = u.value.toLowerCase() === normalized;
              return (
                <button
                  key={u.value}
                  type="button"
                  onClick={() => {
                    onChange(u.value);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-[11px] font-bold transition-all ${
                    isSelected
                      ? "bg-white/[0.10] text-white"
                      : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-sans font-bold text-white">{u.label}</span>
                    {u.desc && <span className="text-[9px] font-normal text-white/40">{u.desc}</span>}
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[2.5] shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
