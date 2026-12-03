import { showHUD } from "@raycast/api";
import { confirmCancelAll, transferCount } from "./lib/cancel.ts";
import { cancelAllTransfers, listTransfers } from "./lib/raycast.ts";

/** Cancels every running transfer, after asking. */
export default async function Command() {
  const running = listTransfers().filter((transfer) => transfer.status === "running").length;
  if (running === 0) {
    await showHUD("No transfers are running");
    return;
  }
  if (!(await confirmCancelAll(running))) return;
  // Some may have finished while the alert was open, so report how many were actually cancelled.
  const cancelled = cancelAllTransfers();
  await showHUD(cancelled === 0 ? "No transfers are running" : `Cancelled ${transferCount(cancelled)}`);
}
