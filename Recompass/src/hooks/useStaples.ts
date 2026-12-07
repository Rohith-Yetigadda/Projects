import { useCallback, useEffect, useState } from "react";
import { getCachedData } from "@/lib/dataCache";
import { getStaples, saveStaples } from "@/services/staplesService";
import { isDemoModeActive } from "@/services/demoStore";
import type { StapleMeal } from "@/types/nutrition";

export function useStaples(uid?: string) {
  const cached = !isDemoModeActive() ? getCachedData<StapleMeal[]>("user_staples") : null;
  const [staples, setStaples] = useState<StapleMeal[]>(cached || []);
  const [loading, setLoading] = useState(!cached);

  const reload = useCallback(async () => {
    if (!uid) return;
    try {
      const items = await getStaples(uid);
      setStaples(items);
    } catch (err) {
      console.error("[useStaples] Failed loading staples:", err);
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

    getStaples(uid)
      .then(items => {
        if (!cancelled) setStaples(items);
      })
      .catch(err => console.error("[useStaples] Failed loading staples:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  const upsertStaple = useCallback(
    async (staple: StapleMeal) => {
      if (!uid) return;
      const exists = staples.some(s => s.id === staple.id);
      const updated = exists
        ? staples.map(s => (s.id === staple.id ? staple : s))
        : [staple, ...staples];
      setStaples(updated);
      await saveStaples(uid, updated);
    },
    [uid, staples]
  );

  const removeStaple = useCallback(
    async (id: string) => {
      if (!uid) return;
      const updated = staples.filter(s => s.id !== id);
      setStaples(updated);
      await saveStaples(uid, updated);
    },
    [uid, staples]
  );

  return { staples, loading, reload, upsertStaple, removeStaple, setStaples };
}
