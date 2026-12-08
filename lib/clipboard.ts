/**
 * Clipboard helper with safe fallback signaling (issue #9).
 * Never throws, never logs, and never mutates the copied string (preserves #r=...&s=...).
 */
export type CopyResult = "copied" | "fallback";

export async function copyTextWithFallback(
  text: string,
  clipboard?: Pick<Clipboard, "writeText"> | null,
): Promise<CopyResult> {
  const api = clipboard === undefined ? globalThis.navigator?.clipboard : clipboard;
  if (!api || typeof api.writeText !== "function") return "fallback";
  try {
    await api.writeText(text);
    return "copied";
  } catch {
    return "fallback";
  }
}
