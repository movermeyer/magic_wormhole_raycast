import { Action, ActionPanel, Icon, Keyboard, openExtensionPreferences, useNavigation } from "@raycast/api";
import { cancelTransfer, removeTransfer, startReceive, startSend } from "../lib/raycast.ts";
import type { Transfer } from "../lib/raycast.ts";
import { receiveCommand } from "../lib/present.ts";
import { SHORTCUTS } from "../lib/shortcuts.ts";
import { TransferDetail } from "./TransferDetail.tsx";
import { TransferList } from "./TransferList.tsx";
import { showStartFailure } from "../lib/errors.ts";

interface Props {
  transfer: Transfer;
  /** Called after the transfer changes, to read it again. */
  onChange: () => void;
  /** Shown first, as the primary action. */
  primary?: React.ReactNode;
  /** Whether these actions are on the transfer's own detail page. */
  inDetail?: boolean;
  /** The QR code image for a send's code, if shown. */
  qrPath?: string | undefined;
}

export function TransferActions({ transfer, onChange, primary, inDetail = false, qrPath }: Props) {
  const { push, pop } = useNavigation();
  const { code, item, receivedPath, text, directory } = transfer;
  const running = transfer.status === "running";

  function again() {
    try {
      const next = item ? startSend(item) : startReceive(code ?? "", directory ?? "");
      push(<TransferDetail id={next.id} />);
    } catch (error) {
      void showStartFailure("Couldn't start", error);
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        {code && transfer.kind === "send" && <Action.CopyToClipboard title="Copy Code" content={code} />}
        {code && transfer.kind === "send" && (
          <Action.CopyToClipboard
            title="Copy Receive Command"
            content={receiveCommand(code)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        {qrPath && <Action.CopyToClipboard title="Copy QR Code" content={{ file: qrPath }} />}
        {text !== undefined && <Action.CopyToClipboard title="Copy Message" content={text} />}
        {receivedPath && <Action.Open title="Open" target={receivedPath} />}
        {receivedPath && <Action.ShowInFinder path={receivedPath} />}
        {item && transfer.kind === "send" && <Action.ShowInFinder title="Show Item in Finder" path={item} />}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {!running && transfer.kind === "send" && item && (
          <Action title="Send Again" icon={Icon.ArrowClockwise} shortcut={SHORTCUTS.again.shortcut} onAction={again} />
        )}
        {!running && transfer.kind === "receive" && transfer.status !== "succeeded" && code && directory && (
          <Action title="Try Again" icon={Icon.ArrowClockwise} shortcut={SHORTCUTS.again.shortcut} onAction={again} />
        )}
        {running && (
          <Action
            title="Cancel Transfer"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => {
              cancelTransfer(transfer);
              onChange();
            }}
          />
        )}
        {!running && (
          <Action
            title="Remove from List"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => {
              removeTransfer(transfer);
              if (inDetail) pop();
              else onChange();
            }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {inDetail && (
          <Action.Push
            title="Show All Transfers"
            icon={Icon.List}
            shortcut={SHORTCUTS.allTransfers.shortcut}
            target={<TransferList />}
          />
        )}
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          shortcut={SHORTCUTS.preferences.shortcut}
          onAction={() => void openExtensionPreferences()}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
