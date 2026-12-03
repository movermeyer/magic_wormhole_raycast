import { Clipboard, Detail, Icon, showToast, Toast } from "@raycast/api";
import { useEffect, useRef } from "react";
import { useTransfer } from "../hooks/useTransfers.ts";
import { displayName, statusColor, statusLabel, transferMarkdown } from "../lib/present.ts";
import { copyCodeWhenSending, qrImage } from "../lib/raycast.ts";
import { TransferActions } from "./TransferActions.tsx";

/** A transfer's page: the code to give the receiver, then progress and the result. */
export function TransferDetail({ id }: { id: string }) {
  const [transfer, refresh] = useTransfer(id);
  const copied = useRef(false);

  const code = transfer?.kind === "send" ? transfer.code : undefined;
  useEffect(() => {
    if (!code || copied.current || !copyCodeWhenSending()) return;
    copied.current = true;
    void Clipboard.copy(code).then(() =>
      showToast({ style: Toast.Style.Success, title: "Code copied", message: code }),
    );
  }, [code]);

  if (!transfer) return <Detail markdown="# Not found\n\nThis transfer was removed from the list." />;

  const { progress } = transfer;
  const qrPath = transfer.status === "running" ? qrImage(transfer) : undefined;
  return (
    <Detail
      markdown={transferMarkdown(transfer, qrPath)}
      navigationTitle={transfer.kind === "send" ? "Send Files" : "Receive Files"}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={statusLabel(transfer)} color={statusColor(transfer)} />
          </Detail.Metadata.TagList>
          {transfer.code && <Detail.Metadata.Label title="Code" text={transfer.code} icon={Icon.Key} />}
          <Detail.Metadata.Label
            title={transfer.isDirectory ? "Folder" : transfer.text === undefined ? "File" : "Message"}
            text={displayName(transfer)}
            icon={transfer.isDirectory ? Icon.Folder : Icon.Document}
          />
          {transfer.size && <Detail.Metadata.Label title="Size" text={transfer.size} />}
          {progress && <Detail.Metadata.Separator />}
          {progress && <Detail.Metadata.Label title="Transferred" text={`${progress.done} of ${progress.total}`} />}
          {progress?.rate && <Detail.Metadata.Label title="Speed" text={progress.rate} icon={Icon.Gauge} />}
          {progress?.remaining && (
            <Detail.Metadata.Label title="Time Left" text={progress.remaining} icon={Icon.Clock} />
          )}
          <Detail.Metadata.Separator />
          {transfer.kind === "send" && transfer.item && <Detail.Metadata.Label title="Path" text={transfer.item} />}
          {transfer.kind === "receive" && transfer.directory && (
            <Detail.Metadata.Label title="Save To" text={transfer.receivedPath ?? transfer.directory} />
          )}
          <Detail.Metadata.Label title="Started" text={new Date(transfer.createdAt).toLocaleString()} />
          {transfer.finishedAt !== undefined && (
            <Detail.Metadata.Label title="Finished" text={new Date(transfer.finishedAt).toLocaleString()} />
          )}
        </Detail.Metadata>
      }
      actions={<TransferActions transfer={transfer} onChange={refresh} qrPath={qrPath} inDetail />}
    />
  );
}
