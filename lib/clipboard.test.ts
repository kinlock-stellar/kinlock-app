import { describe, expect, it, vi } from "vitest";
import { copyTextWithFallback } from "./clipboard";

describe("copyTextWithFallback", () => {
  const claimLink = "https://kinlock.example/claim/42#r=INV-100&s=abc123def456";

  it("returns copied when navigator.clipboard.writeText resolves without altering the fragment", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const result = await copyTextWithFallback(claimLink, { writeText });
    expect(result).toBe("copied");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(claimLink);
  });

  it("returns fallback when navigator.clipboard.writeText rejects (permission denied)", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    const result = await copyTextWithFallback(claimLink, { writeText });
    expect(result).toBe("fallback");
    expect(writeText).toHaveBeenCalledWith(claimLink);
  });

  it("returns fallback when navigator.clipboard is unavailable (e.g. plain HTTP)", async () => {
    expect(await copyTextWithFallback(claimLink, null)).toBe("fallback");
  });

  it("uses global navigator.clipboard when no override is passed", async () => {
    const original = globalThis.navigator;
    const writeText = vi.fn().mockRejectedValue(new Error("Permission denied"));
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText } },
      configurable: true,
    });
    try {
      const result = await copyTextWithFallback(claimLink);
      expect(result).toBe("fallback");
      expect(writeText).toHaveBeenCalledWith(claimLink);
    } finally {
      Object.defineProperty(globalThis, "navigator", {
        value: original,
        configurable: true,
      });
    }
  });
});
