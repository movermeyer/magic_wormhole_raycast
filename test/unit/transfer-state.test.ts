import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { parseError, parseProgress, readTransfer } from "../../src/lib/core/transfers.ts";
import type { TransferConfig, TransferRecord } from "../../src/lib/core/transfers.ts";
import { tempDir, testConfig } from "../helpers/config.ts";

// Output captured from magic-wormhole 0.25.0.
const SEND_WAITING = `Sending 3.0 MB file named 'big.bin'
Wormhole code is: 2-october-stopwatch
On the other computer, please run:

wormhole receive 2-october-stopwatch

`;
const SEND_PROGRESS = `${SEND_WAITING}Sending (<-192.168.1.120:54118)..
\r  0%|          | 0.00/3.00M [00:00<?, ?B/s]\r 45%|████▌     | 1.35M/3.00M [00:01<00:01, 1.2MB/s]`;
const SEND_CONFIRMING = `${SEND_PROGRESS}\r100%|██████████| 3.00M/3.00M [00:00<00:00, 218MB/s]
File sent.. waiting for confirmation
`;
const SEND_DIRECTORY = `Building zipfile..
Sending directory (232 Bytes compressed) named 'dir1'
Wormhole code is: 8-monument-tapeworm
`;
const RECEIVE_DIRECTORY = `Receiving directory (232 Bytes) into: 'dir1'/
2 files, 6 Bytes (uncompressed)
Receiving (->tcp:192.168.1.120:54078)..
\r  0%|          | 0.00/232 [00:00<?, ?B/s]\r100%|██████████| 232/232 [00:00<00:00, 1.80kB/s]
Unpacking zipfile..
`;
const RECEIVE_BAD_CODE = `ERROR:  Key confirmation failed. Either you or your correspondent
typed the code wrong, or a would-be man-in-the-middle attacker guessed
incorrectly. Try sending the file again.
`;

describe("parseProgress", () => {
  it("reads the last progress bar", () => {
    assert.deepEqual(parseProgress(SEND_PROGRESS), {
      percent: 45,
      done: "1.35MB",
      total: "3.00MB",
      rate: "1.2MB/s",
      remaining: "00:01",
    });
  });

  it("leaves out unknown speed and time", () => {
    assert.deepEqual(parseProgress("  0%|          | 0.00/3.00M [00:00<?, ?B/s]"), {
      percent: 0,
      done: "0.00B",
      total: "3.00MB",
    });
  });

  it("returns undefined without a progress bar", () => {
    assert.equal(parseProgress(SEND_WAITING), undefined);
  });

  it("stays fast on hostile input", () => {
    const start = performance.now();
    parseProgress(`1%|${"|".repeat(5000)}${"[".repeat(5000)}${" ".repeat(5000)}`);
    parseProgress(`1%|| a/${"[".repeat(20_000)}`);
    assert.ok(performance.now() - start < 200);
  });
});

describe("parseError", () => {
  it("starts at wormhole's error message", () => {
    assert.match(parseError(`Some noise\n${RECEIVE_BAD_CODE}`, "1"), /^ERROR: {2}Key confirmation failed/);
  });

  it("falls back to the exit status", () => {
    assert.equal(parseError("", "3\n"), "wormhole exited with status 3");
    assert.equal(parseError("", undefined), "The transfer stopped unexpectedly.");
  });
});

describe("readTransfer", () => {
  let config: TransferConfig;
  let cleanup: () => void;
  beforeEach(() => {
    const temp = tempDir();
    cleanup = temp.cleanup;
    config = testConfig(temp.dir, undefined);
  });
  afterEach(() => {
    cleanup();
  });

  function fixture(record: Partial<TransferRecord>, files: Record<string, string>): TransferRecord {
    const full: TransferRecord = { id: randomUUID(), kind: "send", createdAt: Date.now(), pid: 1, ...record };
    const dir = join(config.root, full.id);
    mkdirSync(dir, { recursive: true });
    for (const [name, contents] of Object.entries(files)) writeFileSync(join(dir, name), contents);
    return full;
  }

  const running = () => true;
  const stopped = () => false;

  it("follows a send through its phases", () => {
    const record = fixture({ item: "/x/big.bin" }, { "stderr.log": "" });
    assert.equal(readTransfer(config, record, running).phase, "connecting");

    writeFileSync(join(config.root, record.id, "stderr.log"), SEND_WAITING);
    const waiting = readTransfer(config, record, running);
    assert.equal(waiting.phase, "waiting");
    assert.equal(waiting.code, "2-october-stopwatch");
    assert.equal(waiting.name, "big.bin");
    assert.equal(waiting.size, "3.0 MB");

    writeFileSync(join(config.root, record.id, "stderr.log"), SEND_PROGRESS);
    const sending = readTransfer(config, record, running);
    assert.equal(sending.phase, "transferring");
    assert.equal(sending.progress?.percent, 45);

    writeFileSync(join(config.root, record.id, "stderr.log"), SEND_CONFIRMING);
    assert.equal(readTransfer(config, record, running).phase, "confirming");

    writeFileSync(join(config.root, record.id, "exit-status"), "0\n");
    const sent = readTransfer(config, record, stopped);
    assert.equal(sent.status, "succeeded");
    assert.equal(sent.progress, undefined);
    assert.ok(sent.finishedAt);
  });

  it("reads a folder send", () => {
    const record = fixture({ item: "/x/dir1" }, { "stderr.log": SEND_DIRECTORY });
    const transfer = readTransfer(config, record, running);
    assert.equal(transfer.isDirectory, true);
    assert.equal(transfer.size, "232 Bytes");
  });

  it("reads a received folder", () => {
    const record = fixture(
      { kind: "receive", code: "8-monument-tapeworm", directory: "/d" },
      { "stderr.log": RECEIVE_DIRECTORY },
    );
    const unpacking = readTransfer(config, record, running);
    assert.equal(unpacking.phase, "unpacking");
    assert.equal(unpacking.name, "dir1");
    assert.equal(unpacking.isDirectory, true);

    writeFileSync(join(config.root, record.id, "exit-status"), "0\n");
    writeFileSync(join(config.root, record.id, "received-path"), "/d/dir1 2");
    const done = readTransfer(config, record, stopped);
    assert.equal(done.status, "succeeded");
    assert.equal(done.receivedPath, "/d/dir1 2");
    assert.equal(done.name, "dir1 2");
    assert.equal(done.text, undefined);
  });

  it("only uses the base name the sender gives", () => {
    const record = fixture(
      { kind: "receive", code: "1-a" },
      { "stderr.log": "Receiving file (1 Bytes) into: '../../etc/passwd'\n" },
    );
    assert.equal(readTransfer(config, record, running).name, "passwd");
  });

  it("reads a received text message", () => {
    const record = fixture(
      { kind: "receive", code: "3-a-b" },
      { "stderr.log": "", "stdout.log": "hello\nthere\n", "exit-status": "0\n" },
    );
    const transfer = readTransfer(config, record, stopped);
    assert.equal(transfer.status, "succeeded");
    assert.equal(transfer.text, "hello\nthere");
  });

  it("reports failures with wormhole's error", () => {
    const record = fixture(
      { kind: "receive", code: "3-a-b" },
      { "stderr.log": RECEIVE_BAD_CODE, "exit-status": "1\n" },
    );
    const transfer = readTransfer(config, record, stopped);
    assert.equal(transfer.status, "failed");
    assert.match(transfer.error ?? "", /Key confirmation failed/);
  });

  it("treats a vanished process as failed", () => {
    const record = fixture({}, { "stderr.log": SEND_WAITING });
    assert.equal(readTransfer(config, record, stopped).status, "failed");
  });

  it("treats a cancelled transfer as cancelled, but a success stays a success", () => {
    const record = fixture({}, { "stderr.log": SEND_WAITING, cancelled: "" });
    assert.equal(readTransfer(config, record, stopped).status, "cancelled");
    writeFileSync(join(config.root, record.id, "exit-status"), "0\n");
    assert.equal(readTransfer(config, record, stopped).status, "succeeded");
  });

  it("refuses ids that aren't UUIDs", () => {
    assert.throws(() => readTransfer(config, { id: "../x", kind: "send", createdAt: 0, pid: 1 }, stopped));
  });
});
