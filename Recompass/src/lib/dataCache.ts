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

function cloneCacheValue<T>(val: T): T {
  try {
    if (typeof structuredClone === "function") return structuredClone(val);
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}

export function getCachedData<T>(key: string, maxAgeMs = 1000 * 60 * 30): T | null {
  if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return null;
  const mem = memoryCache.get(key);
  if (mem && Date.now() - mem.timestamp < maxAgeMs) {
    return cloneCacheValue(mem.data as T);
  }

  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === "object" &&
        typeof parsed.timestamp === "number" &&
        "data" in parsed &&
        Date.now() - parsed.timestamp < maxAgeMs
      ) {
        memoryCache.set(key, { data: parsed.data, timestamp: parsed.timestamp });
        return cloneCacheValue(parsed.data as T);
      }
    }
  } catch {
    // Ignore malformed storage entries
  }

  return null;
}

export function setCachedData<T>(key: string, data: T): void {
  const timestamp = Date.now();
  const safeCopy = cloneCacheValue(data);
  memoryCache.set(key, { data: safeCopy, timestamp });
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ data: safeCopy, timestamp }));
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

export function clearCachedMatching(substring: string): void {
  if (!substring) return;
  for (const key of Array.from(memoryCache.keys())) {
    if (key.includes(substring)) memoryCache.delete(key);
  }
  try {
    const fullMatch = CACHE_PREFIX;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(fullMatch) && k.slice(fullMatch.length).includes(substring)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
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
