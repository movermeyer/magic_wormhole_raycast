/**
 * Sends and receives through a real `wormhole`, on this computer, using a mailbox server and
 * transit relay started for the tests on 127.0.0.1: never the public servers.
 *
 * Run with `npm run test:integration`, which provides wormhole and the servers at pinned versions.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { findWormhole } from "../../src/lib/core/paths.ts";
import { extractTerminalQr } from "../../src/lib/core/qr.ts";
import {
  cancelTransfer,
  getTransfer,
  listTransfers,
  qrImage,
  removeTransfer,
  startReceive,
  startSend,
} from "../../src/lib/core/transfers.ts";
import type { Transfer, TransferConfig } from "../../src/lib/core/transfers.ts";
import { tempDir, testConfig, waitFor } from "../helpers/config.ts";
import { startLocalServers } from "../helpers/servers.ts";
import type { LocalServers } from "../helpers/servers.ts";

// Search PATH first, so the wormhole that `npm run test:integration` provides is the one tested.
const wormhole = findWormhole(process.env["WORMHOLE_PATH"], process.env["PATH"]);
const TIMEOUT = 60_000;

describe("real wormhole transfers", { timeout: 180_000 }, () => {
  let servers: LocalServers;
  let serversDir: { dir: string; cleanup: () => void };
  let dir: string;
  let cleanup: () => void;
  let config: TransferConfig;
  let downloads: string;

  before(async () => {
    assert.ok(wormhole, "wormhole not found: run the integration tests with npm run test:integration");
    serversDir = tempDir();
    servers = await startLocalServers(serversDir.dir);
  });
  after(() => {
    servers.stop();
    serversDir.cleanup();
  });

  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
    config = { ...testConfig(join(dir, "state"), wormhole), globalArgs: servers.globalArgs };
    downloads = join(dir, "Downloads");
    mkdirSync(downloads);
  });
  afterEach(() => {
    for (const transfer of listTransfers(config)) removeTransfer(config, transfer);
    cleanup();
  });

  const finished = (id: string) => () => {
    const transfer = getTransfer(config, id);
    return transfer && transfer.status !== "running" ? transfer : undefined;
  };

  async function roundTrip(item: string): Promise<{ sent: Transfer; received: Transfer }> {
    const send = startSend(config, item);
    const code = await waitFor(() => getTransfer(config, send.id)?.code, TIMEOUT);
    assert.equal(getTransfer(config, send.id)?.phase, "waiting");
    const receive = startReceive(config, code, downloads);
    const received = await waitFor(finished(receive.id), TIMEOUT);
    const sent = await waitFor(finished(send.id), TIMEOUT);
    return { sent, received };
  }

  it("sends a file with an awkward name, twice", async () => {
    const item = join(dir, `it's "a" $file.bin`);
    writeFileSync(item, Buffer.alloc(2_000_000, 7));

    const first = await roundTrip(item);
    assert.equal(first.sent.status, "succeeded", first.sent.error);
    assert.equal(first.received.status, "succeeded", first.received.error);
    assert.equal(first.received.size, "2.0 MB");
    assert.deepEqual(readFileSync(join(downloads, `it's "a" $file.bin`)), readFileSync(item));

    const second = await roundTrip(item);
    assert.equal(second.received.receivedPath, join(downloads, `it's "a" $file 2.bin`));

    // Both sides of both transfers went through the local mailbox server.
    const connections = readFileSync(servers.mailboxLog, "utf8").match(/ws client connecting: tcp4:127\.0\.0\.1:/g);
    assert.ok((connections?.length ?? 0) >= 4, "transfers didn't use the local mailbox server");
  });

  it("sends a folder", async () => {
    const folder = join(dir, "folder one");
    mkdirSync(folder);
    writeFileSync(join(folder, "a.txt"), "a");
    const { sent, received } = await roundTrip(folder);
    assert.equal(sent.isDirectory, true);
    assert.equal(received.status, "succeeded", received.error);
    assert.equal(received.isDirectory, true);
    assert.equal(readFileSync(join(downloads, "folder one", "a.txt"), "utf8"), "a");
  });

  it("shows the QR code that wormhole printed", async () => {
    const item = join(dir, "x.txt");
    writeFileSync(item, "x");
    const send = startSend(config, item);
    const code = await waitFor(() => getTransfer(config, send.id)?.code, TIMEOUT);
    const image = await waitFor(() => {
      const transfer = getTransfer(config, send.id);
      return transfer ? qrImage(config, transfer) : undefined;
    }, TIMEOUT);
    assert.deepEqual([...readFileSync(image).subarray(1, 4)], [0x50, 0x4e, 0x47]); // "PNG"

    // The modules match what Python's qrcode package makes, the way magic-wormhole makes them.
    const python = spawnSync(
      "python",
      [
        "-c",
        "import sys, qrcode\nqr = qrcode.QRCode(border=1)\nqr.add_data('wormhole-transfer:' + sys.argv[1])\nqr.make()\nprint('\\n'.join(''.join('1' if m else '0' for m in row) for row in qr.modules))",
        code,
      ],
      { encoding: "utf8" },
    );
    assert.equal(python.status, 0, python.stderr);
    const expected = python.stdout
      .trim()
      .split("\n")
      .map((row) => Array.from(row, (c) => c === "1"));
    const log = readFileSync(join(config.root, send.id, "stderr.log"), "utf8");
    assert.deepEqual(extractTerminalQr(log), expected);
    cancelTransfer(config, send);
  });

  it("cancels a send that's waiting for a receiver", async () => {
    const item = join(dir, "x.txt");
    writeFileSync(item, "x");
    const send = startSend(config, item);
    await waitFor(() => getTransfer(config, send.id)?.code, TIMEOUT);
    cancelTransfer(config, send);
    assert.equal((await waitFor(finished(send.id))).status, "cancelled");
    assert.deepEqual(readdirSync(downloads), []);
  });
});
