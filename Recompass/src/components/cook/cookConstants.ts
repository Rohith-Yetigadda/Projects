import { ChefHat, Flame, Sparkles, Zap, type LucideIcon } from "lucide-react";

export type CookingSkillLevel = "beginner" | "intermediate" | "masterchef";

export interface CookingMethodOption {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const STANDARD_COOKING_METHODS: CookingMethodOption[] = [
  { id: "any", label: "Any (Hostel)", icon: Zap },
  { id: "induction", label: "Induction Cooktop", icon: Flame },
  { id: "microwave", label: "Microwave", icon: Flame },
  { id: "kettle", label: "Electric Kettle", icon: Flame },
  { id: "sandwich_toaster", label: "Sandwich Toaster / Grill", icon: Flame },
  { id: "pan_tawa", label: "Pan / Tawa", icon: Flame },
  { id: "air_fryer", label: "Air Fryer", icon: Zap },
  { id: "no-cook", label: "No-Cook / Shake", icon: Sparkles },
];

export const COOKING_SKILL_LEVELS = [
  {
    id: "beginner" as CookingSkillLevel,
    label: "Beginner / Zero-Effort",
    subtitle: "Foolproof 1-kettle / 1-bowl recipes, dump & heat, minimal prep",
    badge: "5-8 mins • Zero skill needed",
    icon: Flame,
    color: "text-emerald-400",
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/10",
  },
  {
    id: "intermediate" as CookingSkillLevel,
    label: "Intermediate / Comfortable",
    subtitle: "Standard pan/induction cooking, sautéing, balanced seasoning",
    badge: "10-15 mins • Standard cooking",
    icon: ChefHat,
    color: "text-orange-400",
    border: "border-orange-500/30",
    bg: "bg-orange-500/10",
  },
  {
    id: "masterchef" as CookingSkillLevel,
    label: "Hostel Masterchef",
    subtitle: "Complex flavor layering, gourmet hacks, restaurant-style textures",
    badge: "15-25 mins • Gourmet creativity",
    icon: Sparkles,
    color: "text-purple-400",
    border: "border-purple-500/30",
    bg: "bg-purple-500/10",
  },
];
