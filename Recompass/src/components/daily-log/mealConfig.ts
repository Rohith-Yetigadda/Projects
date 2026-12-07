import { Coffee, Moon, Sparkles, Sun, type LucideIcon } from "lucide-react";
import type { MealType } from "@/types/nutrition";

export interface MealMeta {
  key: MealType;
  label: string;
  icon: LucideIcon;
  color: string;
  bg: string;
  border: string;
}

export const MEAL_CONFIG: MealMeta[] = [
  {
    key: "breakfast",
    label: "Breakfast",
    icon: Coffee,
    color: "text-amber-400",
    bg: "bg-amber-400/10",
    border: "border-amber-400/20",
  },
  {
    key: "lunch",
    label: "Lunch",
    icon: Sun,
    color: "text-emerald-400",
    bg: "bg-emerald-400/10",
    border: "border-emerald-400/20",
  },
  {
    key: "dinner",
    label: "Dinner",
    icon: Moon,
    color: "text-blue-400",
    bg: "bg-blue-400/10",
    border: "border-blue-400/20",
  },
  {
    key: "snacks",
    label: "Snacks",
    icon: Sparkles,
    color: "text-purple-400",
    bg: "bg-purple-400/10",
    border: "border-purple-400/20",
  },
];
