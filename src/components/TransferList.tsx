import { Action, Alert, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useTransfers } from "../hooks/useTransfers.ts";
import { displayName, statusColor, statusLabel, transferIcon } from "../lib/present.ts";
import { cancelAllTransfers, removeTransfer } from "../lib/raycast.ts";
import type { Transfer } from "../lib/raycast.ts";
import { TransferActions } from "./TransferActions.tsx";
import { TransferDetail } from "./TransferDetail.tsx";

function TransferItem({ transfer, refresh, all }: { transfer: Transfer; refresh: () => void; all: Transfer[] }) {
  const finished = all.filter((t) => t.status !== "running");
  const runningCount = all.filter((t) => t.status === "running").length;

  async function cancelAll() {
    const confirmed = await confirmAlert({
      title: `Cancel ${runningCount === 1 ? "1 transfer" : `${String(runningCount)} transfers`}?`,
      message: "Codes that haven't been used yet stop working, and transfers in progress stop.",
      icon: Icon.XMarkCircle,
      primaryAction: { title: "Cancel All", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Them" },
    });
    if (!confirmed) return;
    const count = cancelAllTransfers();
    refresh();
    await showToast({ style: Toast.Style.Success, title: `Cancelled ${String(count)}` });
  }

  return (
    <List.Item
      title={displayName(transfer)}
      subtitle={transfer.code}
      icon={transferIcon(transfer)}
      keywords={[transfer.code ?? "", transfer.kind]}
      accessories={[
        { tag: { value: statusLabel(transfer), color: statusColor(transfer) } },
        { date: new Date(transfer.finishedAt ?? transfer.createdAt) },
      ]}
      actions={
        <TransferActions
          transfer={transfer}
          onChange={refresh}
          primary={
            <>
              <Action.Push title="Show Details" icon={Icon.Sidebar} target={<TransferDetail id={transfer.id} />} />
              {runningCount > 0 && (
                <Action
                  title="Cancel All Transfers"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
                  onAction={() => void cancelAll()}
                />
              )}
              {finished.length > 0 && (
                <Action
                  title="Clear Finished Transfers"
                  icon={Icon.Eraser}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.RemoveAll}
                  onAction={() => {
                    for (const t of finished) removeTransfer(t);
                    refresh();
                  }}
                />
              )}
            </>
          }
        />
      }
    />
  );
}

/** Transfers in progress, then finished ones. Pass `ids` to show only those. */
export function TransferList({ ids }: { ids?: string[] }) {
  const [transfers, refresh] = useTransfers();
  const shown = ids ? transfers.filter((t) => ids.includes(t.id)) : transfers;
  const running = shown.filter((t) => t.status === "running");
  const finished = shown.filter((t) => t.status !== "running");

  return (
    <List searchBarPlaceholder="Search by name or code">
      <List.EmptyView
        icon={Icon.ArrowUpCircle}
        title="No transfers"
        description="Use Send Files or Receive Files to start one."
      />
      <List.Section title="In Progress">
        {running.map((t) => (
          <TransferItem key={t.id} transfer={t} refresh={refresh} all={shown} />
        ))}
      </List.Section>
      <List.Section title="Finished">
        {finished.map((t) => (
          <TransferItem key={t.id} transfer={t} refresh={refresh} all={shown} />
        ))}
      </List.Section>
    </List>
  );
}
