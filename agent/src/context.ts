// The crawler emits nested objects and lists with optional fields. Remove
// empty containers after their children, keeping false, zero and source text.
function populated(value: unknown): unknown {
  if (value == null || value === "") return undefined;
  if (Array.isArray(value)) {
    const items = value.map(populated).filter(item => item !== undefined);
    return items.length ? items : undefined;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value)
      .map(([key, item]) => [key, populated(item)] as const)
      .filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

export function prepareContext(key: string, text: string, limit: number): string {
  if (!key.endsWith(".json")) return text.slice(0, limit);
  const bio = populated(JSON.parse(text));
  if (!bio || typeof bio !== "object" || Array.isArray(bio)) {
    throw new Error("Expected a non-empty bio object");
  }
  const compact = JSON.stringify(bio);
  // A character slice would silently drop facts and leave malformed JSON.
  if (compact.length > limit) throw new Error("Bio exceeds context limit");
  return compact;
}
