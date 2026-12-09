import { useCallback, useEffect, useRef, useState } from "react";
import { getCachedData } from "@/lib/dataCache";
import { getStaples, saveStaples } from "@/services/staplesService";
import { isDemoModeActive } from "@/services/demoStore";
import type { StapleMeal } from "@/types/nutrition";

export function useStaples(uid?: string) {
  const cached = !isDemoModeActive() ? getCachedData<StapleMeal[]>("user_staples") : null;
  const [staples, setStaples] = useState<StapleMeal[]>(cached || []);
  const staplesRef = useRef<StapleMeal[]>(cached || []);
  useEffect(() => {
    staplesRef.current = staples;
  }, [staples]);
  const [loading, setLoading] = useState(!cached);

  const reload = useCallback(async () => {
    if (!uid) return;
    try {
      const items = await getStaples(uid);
      staplesRef.current = items;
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
        if (!cancelled) {
          staplesRef.current = items;
          setStaples(items);
        }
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
      const current = staplesRef.current;
      const exists = current.some(s => s.id === staple.id);
      const updated = (exists
        ? current.map(s => (s.id === staple.id ? staple : s))
        : [staple, ...current]
      ).slice(0, 150);
      staplesRef.current = updated;
      setStaples(updated);
      await saveStaples(uid, updated);
    },
    [uid]
  );

  const removeStaple = useCallback(
    async (id: string) => {
      if (!uid) return;
      const updated = staplesRef.current.filter(s => s.id !== id);
      staplesRef.current = updated;
      setStaples(updated);
      await saveStaples(uid, updated);
    },
    [uid]
  );

  return { staples, loading, reload, upsertStaple, removeStaple, setStaples };
}
