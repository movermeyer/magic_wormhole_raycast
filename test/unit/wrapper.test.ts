/**
 * Runs transfers through assets/transfer.sh with a stand-in for `wormhole`, to test what the
 * extension does around it: arguments, moving received items into place, cleanup and cancelling.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  cancelTransfer,
  getTransfer,
  listTransfers,
  removeTransfer,
  startReceive,
  startSend,
  WormholeNotFoundError,
} from "../../src/lib/core/transfers.ts";
import type { Transfer, TransferConfig } from "../../src/lib/core/transfers.ts";
import { fakeWormhole, tempDir, testConfig, waitFor } from "../helpers/config.ts";

describe("transfers run through the wrapper", () => {
  let dir: string;
  let cleanup: () => void;
  let config: TransferConfig;
  let downloads: string;
  let argsFile: string;

  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
    config = testConfig(join(dir, "state"), fakeWormhole(dir));
    downloads = join(dir, "Downloads");
    mkdirSync(downloads);
    argsFile = join(dir, "args");
    process.env["FAKE_ARGS"] = argsFile;
    for (const key of ["FAKE_ITEM", "FAKE_STATUS", "FAKE_SLEEP", "FAKE_STDOUT", "FAKE_STDERR", "FAKE_EARLY_STDERR"]) {
      Reflect.deleteProperty(process.env, key);
    }
  });
  afterEach(() => {
    for (const transfer of listTransfers(config)) removeTransfer(config, transfer);
    cleanup();
  });

  const finished = (id: string) => () => {
    const transfer = getTransfer(config, id);
    return transfer && transfer.status !== "running" ? transfer : undefined;
  };
  const args = () => readFileSync(argsFile, "utf8").trimEnd().split("\n");

  async function receive(item: string, status = "0"): Promise<Transfer> {
    process.env["FAKE_ITEM"] = item;
    process.env["FAKE_STATUS"] = status;
    return waitFor(finished(startReceive(config, "7-crossover-clockwork", downloads).id));
  }

  it("passes items and codes after --, so they can't be read as options", async () => {
    const item = join(dir, "--help");
    writeFileSync(item, "");
    await waitFor(finished(startSend(config, item).id));
    assert.deepEqual(args(), ["send", "--qr", "--", item]);

    await receive("");
    assert.deepEqual(args(), ["receive", "--accept-file", "--", "7-crossover-clockwork"]);
  });

  it("puts each set of options in its place", async () => {
    config.globalArgs = ["--relay-url", "ws://example.invalid/v1"];
    config.sendArgs = ["--code-length", "4"];
    config.receiveArgs = ["--hide-progress"];
    const item = join(dir, "x");
    await waitFor(finished(startSend(config, item).id));
    assert.deepEqual(args(), [
      "--relay-url",
      "ws://example.invalid/v1",
      "send",
      "--qr",
      "--code-length",
      "4",
      "--",
      item,
    ]);

    await waitFor(finished(startReceive(config, "7-a-b", downloads).id));
    assert.deepEqual(args(), [
      "--relay-url",
      "ws://example.invalid/v1",
      "receive",
      "--accept-file",
      "--hide-progress",
      "--",
      "7-a-b",
    ]);
  });

  it("moves a received file into place, numbering it if the name is taken", async () => {
    const first = await receive(`it's "a" $file.txt`);
    assert.equal(first.status, "succeeded");
    assert.equal(first.receivedPath, join(downloads, `it's "a" $file.txt`));

    const second = await receive(`it's "a" $file.txt`);
    assert.equal(second.receivedPath, join(downloads, `it's "a" $file 2.txt`));
    const third = await receive(`it's "a" $file.txt`);
    assert.equal(third.receivedPath, join(downloads, `it's "a" $file 3.txt`));
    assert.equal(readFileSync(join(downloads, `it's "a" $file 3.txt`), "utf8"), "contents");
  });

  it("numbers folders and dotfiles without splitting the name", async () => {
    await receive("my.folder/");
    const folder = await receive("my.folder/");
    assert.equal(folder.receivedPath, join(downloads, "my.folder 2"));
    assert.equal(folder.isDirectory, undefined); // only known from wormhole's output

    await receive(".env");
    const dotfile = await receive(".env");
    assert.equal(dotfile.receivedPath, join(downloads, ".env 2"));
  });

  it("leaves nothing behind in the download folder", async () => {
    await receive("a.txt");
    await receive("b.txt", "1");
    assert.deepEqual(readdirSync(downloads).sort(), ["a.txt"]);
  });

  it("reports a failed receive and deletes the partial download", async () => {
    process.env["FAKE_STDERR"] = "ERROR: something went wrong";
    const failed = await receive("partial.bin", "1");
    assert.equal(failed.status, "failed");
    assert.equal(failed.error, "ERROR: something went wrong");
    assert.equal(failed.staging && existsSync(failed.staging), false);
  });

  it("shows a received text message", async () => {
    process.env["FAKE_STDOUT"] = "![x](https://example.com/x.png)";
    const message = await receive("");
    assert.equal(message.text, "![x](https://example.com/x.png)");
    assert.equal(message.receivedPath, undefined);
  });

  it("cancels a running transfer and deletes the partial download", async () => {
    process.env["FAKE_SLEEP"] = "30";
    const started = startReceive(config, "7-a-b", downloads);
    await waitFor(() => (existsSync(argsFile) ? true : undefined));
    assert.equal(getTransfer(config, started.id)?.status, "running");

    cancelTransfer(config, started);
    const cancelled = await waitFor(finished(started.id));
    assert.equal(cancelled.status, "cancelled");
    await waitFor(() => (started.staging && !existsSync(started.staging) ? true : undefined));
    assert.deepEqual(readdirSync(downloads), []);
  });

  it("gives up when the other computer doesn't connect in time", async () => {
    config.timeoutSeconds = 1;
    process.env["FAKE_SLEEP"] = "30";
    process.env["FAKE_EARLY_STDERR"] = "Wormhole code is: 7-a-b";
    const send = startSend(config, join(dir, "x"));
    const expired = await waitFor(finished(send.id));
    assert.equal(expired.status, "expired");
    assert.equal(expired.timeoutSeconds, 1);

    const receive = startReceive(config, "7-a-b", downloads);
    assert.equal((await waitFor(finished(receive.id))).status, "expired");
    await waitFor(() => (receive.staging && !existsSync(receive.staging) ? true : undefined));
  });

  it("doesn't time out a transfer that has started", async () => {
    config.timeoutSeconds = 1;
    process.env["FAKE_SLEEP"] = "3";
    process.env["FAKE_EARLY_STDERR"] = "Sending (<-127.0.0.1:1234)..";
    const send = startSend(config, join(dir, "x"));
    assert.equal((await waitFor(finished(send.id))).status, "succeeded");
  });

  it("doesn't count time spent compressing a folder", async () => {
    config.timeoutSeconds = 1;
    process.env["FAKE_SLEEP"] = "3";
    process.env["FAKE_EARLY_STDERR"] = "Building zipfile..";
    const send = startSend(config, join(dir, "x"));
    assert.equal((await waitFor(finished(send.id))).status, "succeeded");
  });

  it("doesn't mark a finished transfer as cancelled", async () => {
    const done = await receive("a.txt");
    cancelTransfer(config, done);
    assert.equal(getTransfer(config, done.id)?.status, "succeeded");
  });

  it("lists transfers newest first, and removes them without touching received files", async () => {
    const first = await receive("a.txt");
    const second = await receive("b.txt");
    assert.deepEqual(
      listTransfers(config).map((t) => t.id),
      [second.id, first.id],
    );
    removeTransfer(config, first);
    assert.deepEqual(
      listTransfers(config).map((t) => t.id),
      [second.id],
    );
    assert.ok(existsSync(join(downloads, "a.txt")));
  });

  it("fails clearly when wormhole isn't installed", () => {
    assert.throws(() => startSend({ ...config, wormhole: undefined }, "/x"), WormholeNotFoundError);
    assert.throws(() => startReceive({ ...config, wormhole: undefined }, "7-a", downloads), WormholeNotFoundError);
    assert.deepEqual(readdirSync(downloads), []);
  });
});
