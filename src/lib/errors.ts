import { openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { OptionsError } from "./raycast.ts";

/** The message to show for an error, without its type name. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Says a transfer couldn't start. If the wormhole options in the preferences were the problem,
 * offers to open them.
 */
export async function showStartFailure(title: string, error: unknown): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: errorMessage(error),
    ...(error instanceof OptionsError
      ? { primaryAction: { title: "Open Extension Preferences", onAction: () => void openExtensionPreferences() } }
      : {}),
  });
}
