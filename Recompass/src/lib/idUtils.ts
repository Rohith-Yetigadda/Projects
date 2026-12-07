export function createClientId(prefix = ""): string {
  const core =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return prefix ? `${prefix}${core}` : core;
}
