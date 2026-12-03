import { Clipboard, getSelectedFinderItems, launchCommand, LaunchType, showHUD } from "@raycast/api";
import type { TransfersLaunchContext } from "./transfers.tsx";
import { setTimeout as sleep } from "node:timers/promises";
import { getTransfer, startSend, wormholeInstalled } from "./lib/raycast.ts";
import type { Transfer } from "./lib/raycast.ts";
import { errorMessage } from "./lib/errors.ts";

/** How long to wait for wormhole to get codes from the server. */
const CODE_TIMEOUT_MS = 30_000;

/**
 * Sends the items selected in Finder, copies their codes and opens Wormhole Transfers on them.
 * The transfers keep going after this command ends.
 */
export default async function Command() {
  if (!wormholeInstalled()) {
    await showHUD("Magic Wormhole isn't installed. Run: brew install magic-wormhole");
    return;
  }

  let items: string[];
  try {
    items = (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    items = [];
  }
  if (items.length === 0) {
    await showHUD("Select files or folders in Finder first");
    return;
  }

  let transfers: Transfer[];
  try {
    transfers = items.map((item) => startSend(item));
  } catch (error) {
    await showHUD(`Couldn't start sending: ${errorMessage(error)}`);
    return;
  }

  const deadline = Date.now() + CODE_TIMEOUT_MS;
  const waiting = (t: Transfer) => t.status === "running" && !t.code;
  while (transfers.some(waiting) && Date.now() < deadline) {
    await sleep(250);
    transfers = transfers.map((t) => getTransfer(t.id) ?? t);
  }

  // Copy the codes, as before: one code, or one "name: code" line per item.
  const withCodes = transfers.filter((t): t is Transfer & { code: string } => t.code !== undefined);
  const [only] = withCodes;
  if (only) {
    await Clipboard.copy(
      withCodes.length === 1 ? only.code : withCodes.map((t) => `${t.name ?? ""}: ${t.code}`).join("\n"),
    );
  }

  // Then show the transfers, as Send Files does: one transfer's page, or a list of several.
  const context: TransfersLaunchContext = { ids: transfers.map((t) => t.id), copiedCodes: withCodes.length };
  await launchCommand({ name: "transfers", type: LaunchType.UserInitiated, context });
}
