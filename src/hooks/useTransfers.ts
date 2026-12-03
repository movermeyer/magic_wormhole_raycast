import { useCallback, useEffect, useState } from "react";
import { getTransfer, listTransfers } from "../lib/raycast.ts";
import type { Transfer } from "../lib/raycast.ts";

const POLL_MS = 500;

/** Calls `read` now and every POLL_MS while `active` says to keep going. */
function usePolling<T>(read: () => T, active: (value: T) => boolean): [T, () => void] {
  const [value, setValue] = useState<T>(read);
  const refresh = useCallback(() => {
    const next = read();
    // Keep the same object when nothing changed, so React doesn't render again.
    setValue((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [read]);

  const keepGoing = active(value);
  useEffect(() => {
    if (!keepGoing) return undefined;
    const timer = setInterval(refresh, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [keepGoing, refresh]);

  return [value, refresh];
}

/** One transfer, kept up to date while it runs. */
export function useTransfer(id: string): [Transfer | undefined, () => void] {
  const read = useCallback(() => getTransfer(id), [id]);
  return usePolling(read, (transfer) => transfer?.status === "running");
}

/** All transfers, kept up to date. */
export function useTransfers(): [Transfer[], () => void] {
  return usePolling(listTransfers, () => true);
}
