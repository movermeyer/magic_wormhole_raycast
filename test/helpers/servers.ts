/**
 * A local Magic Wormhole mailbox server and transit relay for the integration tests, so they never
 * use the public servers. Both listen on 127.0.0.1 only. `npm run test:integration` provides
 * `twistd` and the server plugins (see tools/wormhole/requirements.in).
 */
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const HOST = "127.0.0.1";

async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, HOST);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

async function accepting(port: number): Promise<boolean> {
  const socket = connect(port, HOST);
  try {
    await Promise.race([once(socket, "connect"), sleep(1000).then(() => Promise.reject(new Error("timeout")))]);
    return true;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}

async function startTwistd(dir: string, name: string, args: string[], port: number): Promise<ChildProcess> {
  const child = spawn("twistd", ["--nodaemon", "--pidfile=", `--logfile=${join(dir, `${name}.log`)}`, ...args], {
    cwd: dir,
    stdio: "ignore",
  });
  const exited = once(child, "exit").then(() => {
    throw new Error(`${name} exited; see ${join(dir, `${name}.log`)}`);
  });
  const spawnError = once(child, "error").then(([error]: unknown[]) => {
    throw error instanceof Error ? error : new Error(String(error));
  });
  const ready = (async () => {
    const deadline = Date.now() + 30_000;
    while (!(await accepting(port))) {
      if (Date.now() > deadline) throw new Error(`${name} didn't start listening on port ${String(port)}`);
      await sleep(100);
    }
  })();
  try {
    await Promise.race([ready, exited, spawnError]);
  } catch (error) {
    child.kill();
    throw error;
  }
  return child;
}

export interface LocalServers {
  /** wormhole options that point at the local servers. */
  globalArgs: string[];
  /** The mailbox server's log, which shows each client that connects. */
  mailboxLog: string;
  stop: () => void;
}

/** Starts a mailbox server and a transit relay, writing their state and logs into `dir`. */
export async function startLocalServers(dir: string): Promise<LocalServers> {
  const mailboxPort = await freePort();
  const relayPort = await freePort();
  const mailbox = await startTwistd(
    dir,
    "mailbox",
    [
      "wormhole-mailbox",
      `--port=tcp:${String(mailboxPort)}:interface=${HOST}`,
      `--channel-db=${join(dir, "mailbox.sqlite")}`,
    ],
    mailboxPort,
  );
  let relay: ChildProcess;
  try {
    relay = await startTwistd(
      dir,
      "relay",
      ["transitrelay", `--port=tcp:${String(relayPort)}:interface=${HOST}`],
      relayPort,
    );
  } catch (error) {
    mailbox.kill();
    throw error;
  }
  return {
    globalArgs: [
      "--relay-url",
      `ws://${HOST}:${String(mailboxPort)}/v1`,
      "--transit-helper",
      `tcp:${HOST}:${String(relayPort)}`,
    ],
    mailboxLog: join(dir, "mailbox.log"),
    stop: () => {
      mailbox.kill();
      relay.kill();
    },
  };
}
