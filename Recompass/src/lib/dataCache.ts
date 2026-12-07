// SWR (Stale-While-Revalidate) In-Memory & LocalStorage Client Cache for Recompass
const memoryCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_PREFIX = "recompass_cache_";

const USER_LOCAL_PREFIXES = [
  CACHE_PREFIX,
  "recompass_",
  "pantry_sort_",
  "groceries_sort_",
];

const USER_SESSION_PREFIXES = ["recompass_", "daily_guidance_", "compass_"];

export function getCachedData<T>(key: string, maxAgeMs = 1000 * 60 * 30): T | null {
  const mem = memoryCache.get(key);
  if (mem && Date.now() - mem.timestamp < maxAgeMs) {
    return mem.data as T;
  }

  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (Date.now() - parsed.timestamp < maxAgeMs || !maxAgeMs)) {
        memoryCache.set(key, { data: parsed.data, timestamp: parsed.timestamp });
        return parsed.data as T;
      }
    }
  } catch {
    // Ignore malformed storage entries
  }

  return null;
}

export function setCachedData<T>(key: string, data: T): void {
  const timestamp = Date.now();
  memoryCache.set(key, { data, timestamp });
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ data, timestamp }));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearCachedData(key: string): void {
  memoryCache.delete(key);
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
  } catch {
    // Ignore storage removal errors
  }
}

export function clearAllCachedData(): void {
  memoryCache.clear();
  try {
    const localKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && USER_LOCAL_PREFIXES.some(prefix => k.startsWith(prefix))) {
        localKeys.push(k);
      }
    }
    localKeys.forEach(k => localStorage.removeItem(k));
  } catch {
    // Ignore localStorage cleanup errors
  }

  try {
    const sessionKeys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && USER_SESSION_PREFIXES.some(prefix => k.startsWith(prefix))) {
        sessionKeys.push(k);
      }
    }
    sessionKeys.forEach(k => sessionStorage.removeItem(k));
  } catch {
    // Ignore sessionStorage cleanup errors
  }
}
