import { Color, Icon } from "@raycast/api";
import type { Image } from "@raycast/api";
import { pathToFileURL } from "node:url";
import { codeBlock, escapeMarkdown, inlineCode } from "./core/markdown.ts";
import { SHORTCUTS } from "./shortcuts.ts";
import type { Transfer } from "./raycast.ts";

/** A short description of where a transfer is, such as "Waiting for receiver". */
export function statusLabel(transfer: Transfer): string {
  switch (transfer.status) {
    case "succeeded":
      return transfer.kind === "send" ? "Sent" : "Received";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Timed out";
    case "running":
      switch (transfer.phase) {
        case "preparing":
          return "Compressing";
        case "connecting":
          return transfer.kind === "send" ? "Getting a code" : "Connecting";
        case "waiting":
          return "Waiting for receiver";
        case "transferring":
          return transfer.progress ? `${String(transfer.progress.percent)}%` : "Connected";
        case "confirming":
          return "Waiting for confirmation";
        case "unpacking":
          return "Unpacking";
      }
  }
}

export function statusColor(transfer: Transfer): Color {
  switch (transfer.status) {
    case "succeeded":
      return Color.Green;
    case "failed":
      return Color.Red;
    case "cancelled":
      return Color.SecondaryText;
    case "expired":
      return Color.Yellow;
    case "running":
      return transfer.phase === "waiting" ? Color.Orange : Color.Blue;
  }
}

export function transferIcon(transfer: Transfer): Image.ImageLike {
  return {
    source: transfer.kind === "send" ? Icon.ArrowUpCircle : Icon.ArrowDownCircle,
    tintColor: statusColor(transfer),
  };
}

/** The file or folder name, or a stand-in before it's known. */
export function displayName(transfer: Transfer): string {
  if (transfer.name) return transfer.name;
  if (transfer.kind === "receive") return transfer.text === undefined ? `From ${transfer.code ?? "…"}` : "Message";
  return "…";
}

export function receiveCommand(code: string): string {
  return `wormhole receive ${code}`;
}

/** A text progress bar: ▓▓▓▓▓░░░░░ */
export function progressBar(percent: number, width = 24): string {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * width);
  return "▓".repeat(filled) + "░".repeat(width - filled);
}

function progressMarkdown(transfer: Transfer): string {
  const progress = transfer.progress;
  if (!progress) return "";
  const stats = [
    `${progress.done} of ${progress.total}`,
    progress.rate,
    progress.remaining ? `${progress.remaining} left` : undefined,
  ].filter(Boolean);
  return `\`${progressBar(progress.percent)}\` **${String(progress.percent)}%**\n\n${escapeMarkdown(stats.join(" · "))}`;
}

/** "5 minutes", "1 hour" */
function duration(seconds: number): string {
  if (seconds % 3600 === 0) return seconds === 3600 ? "1 hour" : `${String(seconds / 3600)} hours`;
  if (seconds % 60 === 0) return seconds === 60 ? "1 minute" : `${String(seconds / 60)} minutes`;
  return `${String(seconds)} seconds`;
}

function within(transfer: Transfer): string {
  return transfer.timeoutSeconds ? ` within ${duration(transfer.timeoutSeconds)}` : "";
}

/** Markdown for a QR code image, sized to fit beside the metadata. */
function qrMarkdown(path: string | undefined): string {
  if (!path) return "";
  return `![QR code for the wormhole code](${pathToFileURL(path).href}?raycast-width=220&raycast-height=220)`;
}

/**
 * When a running transfer stops: it gives up if the other computer doesn't connect within the
 * Give Up After setting it started with, but once data is moving it runs until it's done.
 */
function timeoutNote(transfer: Transfer): string {
  const send = transfer.kind === "send";
  if (transfer.phase === "transferring" || transfer.phase === "confirming" || transfer.phase === "unpacking") {
    return "Now that it has started, it runs until it's done.";
  }
  const setting = `**Give Up After** in the extension's preferences, ${SHORTCUTS.preferences.label}`;
  if (!transfer.timeoutSeconds) {
    return send
      ? `It waits until someone enters the code, or you cancel it with ${SHORTCUTS.cancel.label} (${setting} is set to never).`
      : `It waits until the sender connects, or you cancel it with ${SHORTCUTS.cancel.label} (${setting} is set to never).`;
  }
  const limit = duration(transfer.timeoutSeconds);
  return send
    ? `It gives up if nobody enters the code within ${limit} (${setting}).`
    : `It gives up if the sender doesn't connect within ${limit} (${setting}).`;
}

/** Shown while a transfer runs: it doesn't need Raycast, and when it stops. */
function backgroundNote(transfer: Transfer): string {
  return `_You can close Raycast: the transfer keeps going in the background. ${timeoutNote(transfer)} See all transfers with ${SHORTCUTS.allTransfers.label}._`;
}

/** Where to start the transfer again: the Send Again or Try Again action. */
function again(transfer: Transfer): string {
  const action = transfer.kind === "send" ? "Send Again" : "Try Again";
  return `**${action}** (${SHORTCUTS.again.label})`;
}

/**
 * The body of a transfer's detail page. Everything from the other computer is escaped.
 * `qrPath` is the QR code image for a send's code.
 */
export function transferMarkdown(transfer: Transfer, qrPath?: string): string {
  const name = escapeMarkdown(displayName(transfer));
  const size = transfer.size ? ` (${escapeMarkdown(transfer.size)})` : "";
  const code = transfer.code;

  if (transfer.kind === "send") {
    switch (transfer.status) {
      case "succeeded":
        return `# Sent\n\n**${name}**${size} arrived on the other computer.`;
      case "cancelled":
        return `# Cancelled\n\nStopped sending **${name}**. ${again(transfer)} sends it with a new code.`;
      case "expired":
        return `# Timed out\n\nNobody received **${name}**${within(transfer)}, so the code no longer works. ${again(transfer)} sends it with a new code.`;
      case "failed":
        return `# Sending failed\n\nCouldn't send **${name}**. ${again(transfer)} tries again with a new code.\n\n${codeBlock(transfer.error ?? "")}`;
      case "running":
        if (!code) {
          const doing = transfer.phase === "preparing" ? "Compressing the folder…" : "Getting a code…";
          return `# ${doing}\n\nSending **${name}**${size}.\n\n${backgroundNote(transfer)}`;
        }
        if (transfer.phase === "waiting") {
          return [
            `# ${inlineCode(code)}`,
            "Give this code to the receiver, or scan this:",
            qrMarkdown(qrPath),
            `Sending **${name}**${size}.`,
            backgroundNote(transfer),
          ].join("\n\n");
        }
        return [
          `# Sending ${name}`,
          transfer.phase === "confirming" ? "Sent. Waiting for the receiver to confirm…" : progressMarkdown(transfer),
          `Code: ${inlineCode(code)}`,
          backgroundNote(transfer),
        ].join("\n\n");
    }
  }

  switch (transfer.status) {
    case "succeeded":
      if (transfer.text !== undefined) return `# Message received\n\n${codeBlock(transfer.text)}`;
      return `# Received\n\n**${name}**${size} is in ${escapeMarkdown(transfer.directory ?? "")}.`;
    case "cancelled":
      return `# Cancelled\n\nStopped receiving ${inlineCode(code ?? "")}. ${again(transfer)} receives it, if the sender is still waiting.`;
    case "expired":
      return `# Timed out\n\nNo sender connected with ${inlineCode(code ?? "")}${within(transfer)}. Use ${again(transfer)} when the sender is ready.`;
    case "failed":
      return `# Receiving failed\n\n${again(transfer)} tries the code again.\n\n${codeBlock(transfer.error ?? "")}`;
    case "running":
      if (transfer.phase === "connecting") {
        return `# Connecting…\n\nWaiting for the sender of ${inlineCode(code ?? "")}.\n\n${backgroundNote(transfer)}`;
      }
      return [
        `# Receiving ${name}`,
        transfer.phase === "unpacking" ? "Unpacking the folder…" : progressMarkdown(transfer),
        backgroundNote(transfer),
      ].join("\n\n");
  }
}
