import type { ReactNode } from "react";

export interface RingData {
  id: string;
  label: string;
  current: number;
  target: number;
  unit?: string;
  gradientStart: string;
  gradientEnd: string;
  trackColor: string;
  icon?: ReactNode;
}

export interface MacroCue {
  pct: number;
  arrow: string;
  label: string;
  shortCue: string;
  colorClasses: string;
  isGood: boolean;
}

export function getMacroStatusCue(key: string, current: number, target: number): MacroCue {
  const safeCurrent = Number.isFinite(current) ? Math.max(0, current) : 0;
  const safeTarget = Number.isFinite(target) && target > 0 ? target : 1;
  const pct = Math.round((safeCurrent / safeTarget) * 100);

  if (key === "calories") {
    if (pct > 110) {
      return {
        pct,
        arrow: "↑",
        label: "Over Budget",
        shortCue: "Over",
        colorClasses: "bg-rose-500/15 text-rose-400 border border-rose-500/30",
        isGood: false,
      };
    }
    if (pct > 100) {
      return {
        pct,
        arrow: "↑",
        label: "Slight Surplus",
        shortCue: "Surplus",
        colorClasses: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
        isGood: false,
      };
    }
    if (pct >= 85) {
      return {
        pct,
        arrow: "✓",
        label: "On Target",
        shortCue: "Good",
        colorClasses: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
        isGood: true,
      };
    }
    return {
      pct,
      arrow: "↓",
      label: "Under Budget",
      shortCue: "Left",
      colorClasses: "bg-sky-500/15 text-sky-400 border border-sky-500/30",
      isGood: true,
    };
  }

  if (key === "protein") {
    if (pct >= 100) {
      return {
        pct,
        arrow: pct > 100 ? "↑" : "✓",
        label: "Optimal",
        shortCue: "Good",
        colorClasses: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
        isGood: true,
      };
    }
    if (pct >= 80) {
      return {
        pct,
        arrow: "↑",
        label: "On Track",
        shortCue: "Track",
        colorClasses: "bg-sky-500/15 text-sky-400 border border-sky-500/30",
        isGood: true,
      };
    }
    return {
      pct,
      arrow: "↓",
      label: "Low Protein",
      shortCue: "Low",
      colorClasses: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
      isGood: false,
    };
  }

  if (pct > 115) {
    return {
      pct,
      arrow: "↑",
      label: "High",
      shortCue: "High",
      colorClasses: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
      isGood: false,
    };
  }
  if (pct >= 75) {
    return {
      pct,
      arrow: "✓",
      label: "Balanced",
      shortCue: "Good",
      colorClasses: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
      isGood: true,
    };
  }
  return {
    pct,
    arrow: "↓",
    label: "Low",
    shortCue: "Low",
    colorClasses: "bg-white/[0.04] text-white/50 border border-white/[0.08]",
    isGood: true,
  };
}

export const APPLE_FITNESS_MACRO_PALETTES = {
  calories: {
    gradientStart: "#FF2442",
    gradientEnd: "#FF0055",
    trackColor: "#FF2442",
  },
  protein: {
    gradientStart: "#FFA000",
    gradientEnd: "#FF5E00",
    trackColor: "#FFA000",
  },
  carbs: {
    gradientStart: "#00F5FF",
    gradientEnd: "#0099FF",
    trackColor: "#00F5FF",
  },
  fats: {
    gradientStart: "#00FF87",
    gradientEnd: "#00E676",
    trackColor: "#00FF87",
  },
};
