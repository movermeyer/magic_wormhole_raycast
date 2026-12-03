import { Alert, confirmAlert, Icon } from "@raycast/api";

/** How many transfers, in words: "1 transfer" or "3 transfers". */
export function transferCount(count: number): string {
  return count === 1 ? "1 transfer" : `${String(count)} transfers`;
}

/** Asks before cancelling every running transfer. */
export function confirmCancelAll(count: number): Promise<boolean> {
  return confirmAlert({
    title: `Cancel ${transferCount(count)}?`,
    message: "Codes that haven't been used yet stop working, and transfers in progress stop.",
    icon: Icon.XMarkCircle,
    primaryAction: { title: "Cancel All", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Keep Them" },
  });
}
