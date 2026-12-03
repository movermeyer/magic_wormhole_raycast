import { showToast, Toast } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { useEffect } from "react";
import { TransferDetail } from "./components/TransferDetail.tsx";
import { TransferList } from "./components/TransferList.tsx";

/** Sent by Quick Send Finder Selection to show the transfers it started. */
export interface TransfersLaunchContext {
  ids?: string[];
  /** How many codes Quick Send copied to the clipboard. */
  copiedCodes?: number;
}

function launchContext(context: unknown): TransfersLaunchContext {
  if (typeof context !== "object" || context === null) return {};
  const { ids, copiedCodes } = context as Record<string, unknown>;
  return {
    ...(Array.isArray(ids) ? { ids: ids.filter((id): id is string => typeof id === "string") } : {}),
    ...(typeof copiedCodes === "number" ? { copiedCodes } : {}),
  };
}

export default function Command(props: LaunchProps) {
  const { ids, copiedCodes = 0 } = launchContext(props.launchContext);

  useEffect(() => {
    if (copiedCodes === 0) return;
    void showToast({
      style: Toast.Style.Success,
      title: copiedCodes === 1 ? "Code copied" : `Copied ${String(copiedCodes)} codes`,
    });
  }, [copiedCodes]);

  const [only] = ids ?? [];
  if (ids?.length === 1 && only) return <TransferDetail id={only} />;
  return <TransferList {...(ids ? { ids } : {})} />;
}
