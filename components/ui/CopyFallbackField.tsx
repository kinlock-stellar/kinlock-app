"use client";

import { useEffect, useId, useRef } from "react";
import { t } from "@/lib/i18n/messages";

/**
 * Accessible selectable read-only fallback field shown when Clipboard API write
 * permission is denied or unavailable. Never mutates or logs `value`.
 */
export function CopyFallbackField({ value }: { value: string }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  return (
    <div className="flex flex-col gap-1" role="status" aria-live="polite">
      <label htmlFor={id} className="text-sm font-medium">
        {t("clipboard.fallbackPrompt")}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        readOnly
        value={value}
        aria-label={t("clipboard.fallbackLabel")}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
        className="w-full rounded border bg-transparent p-2 font-mono text-sm text-inherit"
      />
    </div>
  );
}
