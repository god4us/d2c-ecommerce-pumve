export function generateIdempotencyKey(): string {
  if (typeof globalThis !== "undefined" && typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const part = () => Math.random().toString(16).slice(2, 10);
  return `pmv-${Date.now().toString(16)}-${part()}-${part()}`;
}
