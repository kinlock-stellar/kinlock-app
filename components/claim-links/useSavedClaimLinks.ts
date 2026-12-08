/** State for the saved-claim-links list (kept out of the .tsx so it holds markup only). */
import { useCallback, useEffect, useState } from "react";
import {
  browserStore,
  exportClaimLinks,
  listClaimLinks,
  removeClaimLink,
  type SavedClaimLink,
} from "@/lib/claim-links";
import { copyTextWithFallback } from "@/lib/clipboard";
import { t } from "@/lib/i18n/messages";

export function useSavedClaimLinks() {
  const [available, setAvailable] = useState(true);
  const [links, setLinks] = useState<SavedClaimLink[]>([]);
  const [copiedLockId, setCopiedLockId] = useState<string | null>(null);
  const [copyFailedLockId, setCopyFailedLockId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const store = browserStore();
    setAvailable(store !== null);
    setLinks(store ? await listClaimLinks(store) : []);
  }, []);

  useEffect(() => {
    void refresh();
    // Another tab saving a link updates this list too.
    const onStorage = () => void refresh();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  async function copy(link: SavedClaimLink) {
    // Clipboard permission can be denied (or unavailable on plain http). Reveal a
    // selectable fallback field so the sender can copy the claim link manually.
    const result = await copyTextWithFallback(link.url);
    setCopiedLockId(result === "copied" ? link.lockId : null);
    setCopyFailedLockId(result === "fallback" ? link.lockId : null);
  }

  async function remove(lockId: string) {
    const store = browserStore();
    if (!store || !window.confirm(t("claimLinks.confirmRemove"))) return;
    await removeClaimLink(store, lockId);
    await refresh();
  }

  /** Downloads the file locally (a blob URL); nothing is uploaded. */
  async function exportAll() {
    const store = browserStore();
    if (!store) return;
    const url = URL.createObjectURL(
      new Blob([await exportClaimLinks(store)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `kinlock-claim-links-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return { available, links, copiedLockId, copyFailedLockId, copy, remove, exportAll };
}
