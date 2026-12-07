import { useCallback, useEffect, useMemo, useState } from "react";
import { getCachedData } from "@/lib/dataCache";
import { getLatestSavedMenu } from "@/services/menuService";
import { isDemoModeActive } from "@/services/demoStore";
import type { MealPlan, SavedMenu } from "@/types/menu";

export function useWeeklyMenu(uid?: string) {
  const cached = !isDemoModeActive() ? getCachedData<SavedMenu>("saved_mess_menu") : null;
  const [savedMenu, setSavedMenu] = useState<SavedMenu | null>(cached || null);
  const [loading, setLoading] = useState(!cached);

  const reload = useCallback(async () => {
    if (!uid) return;
    try {
      const data = await getLatestSavedMenu(uid);
      setSavedMenu(data);
    } catch (err) {
      console.error("[useWeeklyMenu] Failed loading menu:", err);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    let cancelled = false;
    if (!uid) {
      Promise.resolve().then(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    getLatestSavedMenu(uid)
      .then(data => {
        if (!cancelled) setSavedMenu(data);
      })
      .catch(err => console.error("[useWeeklyMenu] Failed loading menu:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  const allMenus: MealPlan[] = useMemo(() => savedMenu?.extractedData || [], [savedMenu]);

  const getMenuForDay = useCallback(
    (dayName: string): MealPlan | null => {
      if (allMenus.length === 0) return null;
      return (
        allMenus.find(d => d.day?.trim().toLowerCase() === dayName.trim().toLowerCase()) ||
        allMenus[0] ||
        null
      );
    },
    [allMenus]
  );

  return { savedMenu, allMenus, loading, reload, getMenuForDay };
}
