import {
  Bookmark,
  ChefHat,
  Package,
  ShoppingCart,
  Sparkles,
  Target,
  UtensilsCrossed,
} from "lucide-react";
import type { AgentAction } from "@/types/chat";

export function AgentActionCard({ action }: { action: AgentAction }) {
  const iconConfig = {
    nutrition: {
      icon: UtensilsCrossed,
      color: "text-emerald-400",
      bg: "bg-emerald-400/10",
      border: "border-emerald-400/20",
    },
    pantry: {
      icon: Package,
      color: "text-blue-400",
      bg: "bg-blue-400/10",
      border: "border-blue-400/20",
    },
    groceries: {
      icon: ShoppingCart,
      color: "text-amber-400",
      bg: "bg-amber-400/10",
      border: "border-amber-400/20",
    },
    profile: {
      icon: Target,
      color: "text-purple-400",
      bg: "bg-purple-400/10",
      border: "border-purple-400/20",
    },
    menu: {
      icon: ChefHat,
      color: "text-rose-400",
      bg: "bg-rose-400/10",
      border: "border-rose-400/20",
    },
    staples: {
      icon: Bookmark,
      color: "text-amber-300",
      bg: "bg-amber-300/10",
      border: "border-amber-300/20",
    },
  }[action.store] || {
    icon: Sparkles,
    color: "text-white/70",
    bg: "bg-white/[0.05]",
    border: "border-white/[0.08]",
  };

  const Icon = iconConfig.icon;
  const isError = action.status === "error";

  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 flex items-start gap-3 shadow-md mt-2.5 transition-all hover:bg-white/[0.05] animate-in fade-in zoom-in-95 duration-200">
      <div
        className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center border ${iconConfig.bg} ${iconConfig.border}`}
      >
        <Icon className={`w-4 h-4 ${iconConfig.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-white tracking-tight">{action.title}</p>
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
              isError
                ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isError ? "bg-rose-400" : "bg-emerald-400 animate-pulse"
              }`}
            />
            {isError ? "Failed" : "Verified"}
          </span>
        </div>
        <p className="text-[11px] text-white/60 font-sans mt-0.5 leading-relaxed">
          {action.description}
        </p>
      </div>
    </div>
  );
}
