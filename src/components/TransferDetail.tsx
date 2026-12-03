import { Clipboard, Detail, Icon, showToast, Toast } from "@raycast/api";
import type { Image } from "@raycast/api";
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
  const nameTitle = transfer.isDirectory ? "Folder" : transfer.text === undefined ? "File" : "Message";
  const nameIcon = transfer.isDirectory ? Icon.Folder : Icon.Document;
  return (
    <Detail
      markdown={transferMarkdown(transfer, qrPath)}
      navigationTitle={transfer.kind === "send" ? "Send Files" : "Receive Files"}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={statusLabel(transfer)} color={statusColor(transfer)} />
          </Detail.Metadata.TagList>
          {transfer.code && <CopyTag title="Code" value={transfer.code} icon={Icon.Key} />}
          {transfer.name ? (
            <CopyTag title={nameTitle} value={transfer.name} icon={nameIcon} />
          ) : (
            <Detail.Metadata.Label title={nameTitle} text={displayName(transfer)} icon={nameIcon} />
          )}
          {transfer.size && <Detail.Metadata.Label title="Size" text={transfer.size} />}
          {progress && <Detail.Metadata.Separator />}
          {progress && <Detail.Metadata.Label title="Transferred" text={`${progress.done} of ${progress.total}`} />}
          {progress?.rate && <Detail.Metadata.Label title="Speed" text={progress.rate} icon={Icon.Gauge} />}
          {progress?.remaining && (
            <Detail.Metadata.Label title="Time Left" text={progress.remaining} icon={Icon.Clock} />
          )}
          <Detail.Metadata.Separator />
          {transfer.kind === "send" && transfer.item && <CopyTag title="Path" value={transfer.item} />}
          {transfer.kind === "receive" && transfer.directory && (
            <CopyTag title="Save To" value={transfer.receivedPath ?? transfer.directory} />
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

/**
 * A metadata row whose value copies to the clipboard when clicked. Raycast's metadata labels
 * can't be clicked, but tags can, so the value is shown as a single tag.
 */
function CopyTag({ title, value, icon }: { title: string; value: string; icon?: Image.ImageLike }) {
  return (
    <Detail.Metadata.TagList title={title}>
      <Detail.Metadata.TagList.Item
        text={value}
        icon={icon}
        onAction={() =>
          void Clipboard.copy(value).then(() =>
            showToast({ style: Toast.Style.Success, title: `${title} copied`, message: value }),
          )
        }
      />
    </Detail.Metadata.TagList>
  );
}
