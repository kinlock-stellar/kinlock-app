/** State for the saved-claim-links list (kept out of the .tsx so it holds markup only). */
import { useCallback, useEffect, useState } from "react";
import {
  browserStore,
  exportClaimLinks,
  listClaimLinks,
  removeClaimLink,
  type SavedClaimLink,
} from "@/lib/claim-links";
import { t } from "@/lib/i18n/messages";

export function useSavedClaimLinks() {
  const [available, setAvailable] = useState(true);
  const [links, setLinks] = useState<SavedClaimLink[]>([]);
  const [copiedLockId, setCopiedLockId] = useState<string | null>(null);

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
    // Clipboard permission can be denied (or unavailable on plain http). The link stays in
    // the list, so a failed copy must not reject and break the page; the sender can still
    // select it by hand.
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedLockId(link.lockId);
    } catch {
      setCopiedLockId(null);
    }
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

  return { available, links, copiedLockId, copy, remove, exportAll };
}
