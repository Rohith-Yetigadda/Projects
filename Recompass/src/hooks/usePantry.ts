import { useCallback, useEffect, useState } from "react";
import { getCachedData } from "@/lib/dataCache";
import { getPantryItems, savePantryItems } from "@/services/pantryService";
import { isDemoModeActive } from "@/services/demoStore";
import type { PantryItem } from "@/types/pantry";

export function usePantry(uid?: string) {
  const cached = !isDemoModeActive() ? getCachedData<PantryItem[]>("pantry_items") : null;
  const [items, setItems] = useState<PantryItem[]>(cached || []);
  const [loading, setLoading] = useState(!cached);

  const reload = useCallback(async () => {
    if (!uid) return;
    try {
      const data = await getPantryItems(uid);
      setItems(data);
    } catch (err) {
      console.error("[usePantry] Failed loading pantry:", err);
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

    getPantryItems(uid)
      .then(data => {
        if (!cancelled) setItems(data);
      })
      .catch(err => console.error("[usePantry] Failed loading pantry:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  const persist = useCallback(
    async (next: PantryItem[]) => {
      setItems(next);
      if (uid) {
        await savePantryItems(uid, next);
      }
    },
    [uid]
  );

  return { items, loading, reload, persist, setItems };
}
