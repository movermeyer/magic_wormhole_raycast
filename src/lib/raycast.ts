import { environment, getPreferenceValues } from "@raycast/api";
import { join } from "node:path";
import { parseOptions } from "./core/options.ts";
import { expandHome, findWormhole, transferPath } from "./core/paths.ts";
import * as core from "./core/transfers.ts";
import type { Transfer, TransferConfig, TransferRecord } from "./core/transfers.ts";

export type { Phase, Progress, Status, Transfer } from "./core/transfers.ts";
export { OptionsError } from "./core/options.ts";
export { WormholeNotFoundError } from "./core/transfers.ts";

/**
 * Settings for transfers, read from the extension's preferences each time. The wormhole options
 * are left out: they're only needed to start a transfer (see launchConfig).
 */
export function transferConfig(): TransferConfig {
  const preferences = getPreferenceValues<Preferences>();
  return {
    root: join(environment.supportPath, "transfers"),
    wrapper: join(environment.assetsPath, "transfer.sh"),
    wormhole: findWormhole(preferences.wormholePath),
    path: transferPath(),
    globalArgs: [],
    sendArgs: [],
    receiveArgs: [],
    notify: preferences.notify,
    timeoutSeconds: Number.parseInt(preferences.timeout, 10) || 0,
  };
}

export function wormholeInstalled(): boolean {
  return transferConfig().wormhole !== undefined;
}

export function downloadDirectory(): string {
  return expandHome(getPreferenceValues<Preferences>().downloadDirectory.trim() || "~/Downloads");
}

export function copyCodeWhenSending(): boolean {
  return getPreferenceValues<Preferences>().copyCode;
}

/**
 * transferConfig with the wormhole options from the preferences. Throws an OptionsError if they
 * can't be used, so a mistake there shows when a transfer starts, and nowhere else.
 */
function launchConfig(): TransferConfig {
  const preferences = getPreferenceValues<Preferences>();
  return {
    ...transferConfig(),
    globalArgs: parseOptions(preferences.wormholeOptions, "wormhole", "wormhole Options"),
    sendArgs: parseOptions(preferences.sendOptions, "send", "Send Options"),
    receiveArgs: parseOptions(preferences.receiveOptions, "receive", "Receive Options"),
  };
}

export const startSend = (item: string): Transfer => core.startSend(launchConfig(), item);
export const startReceive = (code: string, directory: string): Transfer =>
  core.startReceive(launchConfig(), code, directory);
export const getTransfer = (id: string): Transfer | undefined => core.getTransfer(transferConfig(), id);
export const listTransfers = (): Transfer[] => core.listTransfers(transferConfig());
export const cancelTransfer = (transfer: TransferRecord): void => {
  core.cancelTransfer(transferConfig(), transfer);
};
export const removeTransfer = (transfer: Transfer): void => {
  core.removeTransfer(transferConfig(), transfer);
};
export const cancelAllTransfers = (): number => core.cancelAllTransfers(transferConfig());
export const qrImage = (transfer: Transfer): string | undefined => core.qrImage(transferConfig(), transfer);
