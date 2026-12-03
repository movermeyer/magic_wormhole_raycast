/**
 * Transfers run `wormhole` as a detached process, so they keep going after Raycast closes its
 * window or unloads the command. Each transfer gets a folder under `TransferConfig.root`:
 *
 *   transfer.json   what was started (see TransferRecord)
 *   stdout.log      wormhole's standard output: a received text message
 *   stderr.log      wormhole's messages: the code, progress bars, errors
 *   exit-status     written by the wrapper script (assets/transfer.sh) when wormhole exits
 *   received-path   where a received file or folder ended up
 *   cancelled       written when the transfer is cancelled
 *
 * The state of a transfer (code, progress, result) is read back from these files.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { uptime } from "node:os";
import { basename, join } from "node:path";
import { extractTerminalQr, qrPng } from "./qr.ts";

export interface TransferConfig {
  /** Folder that holds one folder per transfer. */
  root: string;
  /** Path to assets/transfer.sh. */
  wrapper: string;
  /** Path to the wormhole program, or undefined if it isn't installed. */
  wormhole: string | undefined;
  /** PATH for the transfer process. */
  path: string;
  /** Options that go before the subcommand, such as --relay-url. */
  globalArgs: string[];
  /** Options that go after `send`, such as --code-length. */
  sendArgs: string[];
  /** Options that go after `receive`. */
  receiveArgs: string[];
  /** Show a notification when a transfer finishes. */
  notify: boolean;
  /**
   * Give up if the other computer hasn't connected within this many seconds (0: never). Once the
   * transfer starts, it runs until it's done.
   */
  timeoutSeconds: number;
}

export type Kind = "send" | "receive";

/** What was started. Saved as transfer.json. */
export interface TransferRecord {
  id: string;
  kind: Kind;
  createdAt: number;
  /** Process ID of the wrapper shell, which leads the transfer's process group. */
  pid: number;
  /** Send: the file or folder being sent. */
  item?: string;
  /** Receive: the code entered. */
  code?: string;
  /** Receive: the folder the item is saved in. */
  directory?: string;
  /** Receive: hidden folder in `directory` that wormhole writes into before the item is moved into place. */
  staging?: string;
  /** TransferConfig.timeoutSeconds when the transfer started. */
  timeoutSeconds?: number;
}

/** "expired": the other computer didn't connect within the timeout. */
export type Status = "running" | "succeeded" | "failed" | "cancelled" | "expired";

export type Phase =
  | "preparing" // send: zipping a folder
  | "connecting" // send: getting a code; receive: finding the sender
  | "waiting" // send: has a code, waiting for the receiver
  | "transferring"
  | "confirming" // send: sent, waiting for the receiver to confirm
  | "unpacking"; // receive: unzipping a folder

export interface Progress {
  percent: number;
  done: string;
  total: string;
  rate?: string;
  remaining?: string;
}

export interface Transfer extends TransferRecord {
  status: Status;
  phase: Phase;
  /** File or folder name, once known. */
  name?: string;
  isDirectory?: boolean;
  /** Size as wormhole prints it, such as "3.0 MB". */
  size?: string;
  progress?: Progress;
  /** Receive: the received file or folder. */
  receivedPath?: string;
  /** Receive: a received text message. */
  text?: string;
  error?: string;
  finishedAt?: number;
}

export class WormholeNotFoundError extends Error {
  constructor() {
    super("wormhole not found. Install it with: brew install magic-wormhole");
    this.name = "WormholeNotFoundError";
  }
}

/** Finished transfers older than this are deleted when the list is read. */
export const KEEP_FOR_MS = 30 * 24 * 60 * 60 * 1000;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function transferDir(config: TransferConfig, id: string): string {
  // Ids are always UUIDs; anything else could point outside the root folder.
  if (!ID.test(id)) throw new Error(`Invalid transfer id: ${id}`);
  return join(config.root, id);
}

function launch(
  config: TransferConfig,
  record: Omit<TransferRecord, "createdAt" | "pid">,
  args: string[],
  cwd: string,
  messages: { done: string; failed: string; expired: string },
): Transfer {
  if (!config.wormhole) throw new WormholeNotFoundError();

  const dir = transferDir(config, record.id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stdout = openSync(join(dir, "stdout.log"), "w", 0o600);
  const stderr = openSync(join(dir, "stderr.log"), "w", 0o600);
  try {
    // No shell parses these arguments: the wrapper runs them as "$@".
    const child = spawn("/bin/sh", [config.wrapper, record.id, config.wormhole, ...config.globalArgs, ...args], {
      cwd,
      detached: true,
      stdio: ["ignore", stdout, stderr],
      env: {
        ...process.env,
        PATH: config.path,
        PYTHONUNBUFFERED: "1",
        PYTHONIOENCODING: "utf-8",
        WH_DIR: dir,
        WH_STAGING: record.staging ?? "",
        WH_DEST: record.directory ?? "",
        WH_NOTIFY: config.notify ? "1" : "",
        WH_DONE_MSG: messages.done,
        WH_FAILED_MSG: messages.failed,
        WH_EXPIRED_MSG: messages.expired,
        WH_TIMEOUT: String(Math.max(0, Math.floor(config.timeoutSeconds))),
      },
    });
    child.on("error", () => undefined);
    child.unref();
    if (child.pid === undefined) throw new Error("Could not start wormhole");

    const full: TransferRecord = {
      ...record,
      createdAt: Date.now(),
      pid: child.pid,
      timeoutSeconds: config.timeoutSeconds,
    };
    writeFileSync(join(dir, "transfer.json"), JSON.stringify(full, null, 2), { mode: 0o600 });
    return readTransfer(config, full);
  } finally {
    closeSync(stdout);
    closeSync(stderr);
  }
}

/** Starts `wormhole send` for one file or folder. */
export function startSend(config: TransferConfig, item: string): Transfer {
  const name = basename(item);
  // "--" so that an item whose name starts with "-" isn't read as an option.
  return launch(
    config,
    { id: randomUUID(), kind: "send", item },
    ["send", "--qr", ...config.sendArgs, "--", item],
    config.root,
    {
      done: `Sent "${name}"`,
      failed: `Sending "${name}" failed`,
      expired: `Nobody received "${name}" in time. The code no longer works.`,
    },
  );
}

/** Starts `wormhole receive` for a code, saving into `directory`. */
export function startReceive(config: TransferConfig, code: string, directory: string): Transfer {
  const id = randomUUID();
  // wormhole refuses to overwrite an existing file, so it receives into an empty folder and the
  // wrapper moves the item into `directory`, adding a number to the name if it's taken.
  const staging = join(directory, `.wormhole-${id}`);
  mkdirSync(staging, { recursive: true, mode: 0o700 });
  try {
    return launch(
      config,
      { id, kind: "receive", code, directory, staging },
      ["receive", "--accept-file", ...config.receiveArgs, "--", code],
      staging,
      {
        done: "Received a message",
        failed: `Receiving ${code} failed`,
        expired: `No sender connected with ${code} in time`,
      },
    );
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

function readOptional(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function mtime(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Reads the start and end of a log. Progress bars can make it long, but only those parts matter. */
export function readLog(path: string, head = 8 * 1024, tail = 32 * 1024): string {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return "";
  }
  try {
    const size = statSync(path).size;
    if (size <= head + tail) return readFileSync(fd, "utf8");
    const first = Buffer.alloc(head);
    const last = Buffer.alloc(tail);
    readSync(fd, first, 0, head, 0);
    readSync(fd, last, 0, tail, size - tail);
    return `${first.toString("utf8")}\n${last.toString("utf8")}`;
  } finally {
    closeSync(fd);
  }
}

/**
 * Whether the transfer's wrapper process is still running. Checks the process's command line
 * for the transfer id, so a process ID reused by something else is never mistaken for it.
 */
export function isRunning(record: TransferRecord): boolean {
  // A transfer started before the last restart has stopped.
  if (record.createdAt < Date.now() - uptime() * 1000) return false;
  try {
    const command = execFileSync("/bin/ps", ["-o", "command=", "-p", String(record.pid)], {
      encoding: "utf8",
      timeout: 2000,
    });
    return command.includes(record.id);
  } catch {
    return false; // ps exits with an error when there's no such process.
  }
}

// A tqdm progress line, such as: " 45%|████▌     | 1.35M/3.00M [00:01<00:01, 1.2MB/s]"
const PROGRESS = /^\s*(\d{1,3})%\|[^|]*\|\s*([^\s/]+)\/([^\s[]+)\s*\[[^<\]]*<([^,\]]*),([^\]]*)\]/;
const CODE = /^Wormhole code is: (\S+)/m;
const SEND_FILE = /^Sending (.+?) file named '.*'$/m;
const SEND_DIRECTORY = /^Sending directory \((.+?) compressed\) named '.*'$/m;
const RECEIVE_ITEM = /^Receiving (file|directory) \((.+?)\) into: '(.*?)'\/?$/m;
const ERROR_START = /^(?:ERROR|Error|[\w.]*Error\b|Traceback)/;

function withUnit(value: string): string {
  return /^[\d.]+[kMGTP]?$/.test(value) ? `${value}B` : value;
}

export function parseProgress(log: string): Progress | undefined {
  const lines = log.split(/[\r\n]+/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = PROGRESS.exec(lines[i] ?? "");
    if (!match) continue;
    const [, percent = "0", done = "", total = "", remaining = "", rate = ""] = match;
    return {
      percent: Math.min(100, parseInt(percent, 10)),
      done: withUnit(done),
      total: withUnit(total),
      ...(rate.trim() && !rate.trim().startsWith("?") ? { rate: rate.trim() } : {}),
      ...(remaining.trim() && remaining.trim() !== "?" ? { remaining: remaining.trim() } : {}),
    };
  }
  return undefined;
}

export function parseError(log: string, exitStatus: string | undefined): string {
  const lines = log
    .split(/[\r\n]+/)
    .map((line) => line.trimEnd())
    .filter((line) => line && !PROGRESS.test(line));
  const start = lines.findIndex((line) => ERROR_START.test(line));
  const text = (start >= 0 ? lines.slice(start) : lines.slice(-6)).join("\n").trim();
  if (text) return text.length > 1200 ? `…${text.slice(-1200)}` : text;
  return exitStatus ? `wormhole exited with status ${exitStatus.trim()}` : "The transfer stopped unexpectedly.";
}

/** Works out a transfer's current state from its files. */
export function readTransfer(
  config: TransferConfig,
  record: TransferRecord,
  running: (record: TransferRecord) => boolean = isRunning,
): Transfer {
  const dir = transferDir(config, record.id);
  // Check the process before reading its files: the wrapper writes exit-status before it exits,
  // so if it has stopped by now, everything it will ever write is already there.
  const alive = running(record);
  const log = readLog(join(dir, "stderr.log"));
  const exitStatus = readOptional(join(dir, "exit-status"));
  const cancelledAt = mtime(join(dir, "cancelled"));
  const timedOutAt = mtime(join(dir, "timed-out"));
  const stopped = exitStatus !== undefined || !alive;

  let status: Status;
  let finishedAt: number | undefined;
  if (exitStatus?.trim() === "0") {
    status = "succeeded";
    finishedAt = mtime(join(dir, "exit-status"));
  } else if (cancelledAt !== undefined) {
    status = "cancelled";
    finishedAt = cancelledAt;
  } else if (timedOutAt !== undefined && stopped) {
    status = "expired";
    finishedAt = timedOutAt;
  } else if (stopped) {
    status = "failed";
    finishedAt = mtime(join(dir, "exit-status")) ?? mtime(join(dir, "stderr.log"));
  } else {
    status = "running";
  }

  const transfer: Transfer = { ...record, status, phase: "connecting" };
  if (finishedAt !== undefined) transfer.finishedAt = finishedAt;

  if (record.kind === "send") {
    if (record.item) transfer.name = basename(record.item);
    const code = CODE.exec(log)?.[1];
    if (code) transfer.code = code;
    const file = SEND_FILE.exec(log);
    const directory = SEND_DIRECTORY.exec(log);
    if (file?.[1]) {
      transfer.size = file[1];
      transfer.isDirectory = false;
    } else if (directory?.[1]) {
      transfer.size = directory[1];
      transfer.isDirectory = true;
    }
    if (!code) transfer.phase = log.includes("Building zipfile") ? "preparing" : "connecting";
    else if (log.includes("File sent..")) transfer.phase = "confirming";
    else if (/^Sending \(/m.test(log)) transfer.phase = "transferring";
    else transfer.phase = "waiting";
  } else {
    const item = RECEIVE_ITEM.exec(log);
    if (item) {
      transfer.isDirectory = item[1] === "directory";
      if (item[2]) transfer.size = item[2];
      if (item[3]) transfer.name = basename(item[3]);
      transfer.phase = log.includes("Unpacking zipfile") ? "unpacking" : "transferring";
    }
    const receivedPath = readOptional(join(dir, "received-path"));
    if (receivedPath) {
      transfer.receivedPath = receivedPath;
      transfer.name = basename(receivedPath);
    } else if (status === "succeeded") {
      const text = readOptional(join(dir, "stdout.log"));
      if (text !== undefined) transfer.text = text.replace(/\n$/, "");
    }
  }

  if (status === "running") {
    const progress = parseProgress(log);
    if (progress) transfer.progress = progress;
  }
  if (status === "failed") transfer.error = parseError(log, exitStatus);
  return transfer;
}

function readRecord(config: TransferConfig, id: string): TransferRecord | undefined {
  if (!ID.test(id)) return undefined;
  const json = readOptional(join(transferDir(config, id), "transfer.json"));
  if (!json) return undefined;
  try {
    const record = JSON.parse(json) as Partial<TransferRecord>;
    if (record.id !== id || typeof record.pid !== "number" || typeof record.createdAt !== "number") return undefined;
    return record as TransferRecord;
  } catch {
    return undefined;
  }
}

export function getTransfer(config: TransferConfig, id: string): Transfer | undefined {
  const record = readRecord(config, id);
  return record ? readTransfer(config, record) : undefined;
}

/** All transfers, newest first. Deletes finished ones older than KEEP_FOR_MS. */
export function listTransfers(config: TransferConfig): Transfer[] {
  let ids: string[];
  try {
    ids = readdirSync(config.root);
  } catch {
    return [];
  }
  const transfers: Transfer[] = [];
  for (const id of ids) {
    const record = readRecord(config, id);
    if (!record) continue;
    const transfer = readTransfer(config, record);
    if (transfer.status !== "running" && (transfer.finishedAt ?? record.createdAt) < Date.now() - KEEP_FOR_MS) {
      removeTransfer(config, transfer);
      continue;
    }
    transfers.push(transfer);
  }
  return transfers.sort((a, b) => b.createdAt - a.createdAt);
}

/** Stops a running transfer. The other computer sees it fail. */
export function cancelTransfer(config: TransferConfig, transfer: TransferRecord): void {
  const dir = transferDir(config, transfer.id);
  if (existsSync(join(dir, "exit-status")) || !isRunning(transfer)) return;
  if (existsSync(dir)) writeFileSync(join(dir, "cancelled"), "", { mode: 0o600 });
  try {
    // The wrapper shell leads its own process group, which includes wormhole.
    process.kill(-transfer.pid, "SIGTERM");
  } catch {
    // Already finished.
  }
}

/** Deletes a transfer from the list, cancelling it first if it's running. Received files are kept. */
export function removeTransfer(config: TransferConfig, transfer: Transfer): void {
  if (transfer.status === "running") cancelTransfer(config, transfer);
  rmSync(transferDir(config, transfer.id), { recursive: true, force: true });
  // The staging folder is empty or gone after a successful receive, unless moving the item failed.
  if (transfer.staging && !transfer.receivedPath?.startsWith(transfer.staging)) {
    rmSync(transfer.staging, { recursive: true, force: true });
  }
}

/** Cancels every running transfer. Returns how many there were. */
export function cancelAllTransfers(config: TransferConfig): number {
  const running = listTransfers(config).filter((transfer) => transfer.status === "running");
  for (const transfer of running) cancelTransfer(config, transfer);
  return running.length;
}

/**
 * The QR code that `wormhole send --qr` printed for a send's code, as a PNG in the transfer's
 * folder, for phone apps to scan. Undefined until wormhole has printed it.
 */
export function qrImage(config: TransferConfig, transfer: Transfer): string | undefined {
  if (transfer.kind !== "send" || !transfer.code) return undefined;
  const dir = transferDir(config, transfer.id);
  const path = join(dir, "qr.png");
  if (!existsSync(path)) {
    const matrix = extractTerminalQr(readLog(join(dir, "stderr.log")));
    if (!matrix) return undefined;
    // Written under another name first, so a reader never sees half a file.
    const partial = join(dir, `qr.${randomUUID()}.png`);
    writeFileSync(partial, qrPng(matrix), { mode: 0o600 });
    renameSync(partial, path);
  }
  return path;
}
