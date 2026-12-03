import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { transferPath } from "../../src/lib/core/paths.ts";
import type { TransferConfig } from "../../src/lib/core/transfers.ts";

export const WRAPPER = join(import.meta.dirname, "../../assets/transfer.sh");

/** A temporary folder, deleted by the returned cleanup function. */
export function tempDir(): { dir: string; cleanup: () => void } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "wormhole-raycast-test-")));
  return {
    dir,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function testConfig(root: string, wormhole: string | undefined): TransferConfig {
  return {
    root,
    wrapper: WRAPPER,
    wormhole,
    path: transferPath(),
    globalArgs: [],
    sendArgs: [],
    receiveArgs: [],
    notify: false,
    timeoutSeconds: 0,
  };
}

/**
 * Writes a stand-in for `wormhole` that records its arguments and, for `receive`, creates the
 * item named by FAKE_ITEM in the working directory (a folder if it ends in "/"), then exits with
 * FAKE_STATUS. FAKE_EARLY_STDERR is printed first; FAKE_SLEEP makes it wait, to test cancelling and timeouts.
 */
export function fakeWormhole(dir: string): string {
  const path = join(dir, "fake-wormhole");
  writeFileSync(
    path,
    `#!/bin/sh
printf '%s\\n' "$@" > "$FAKE_ARGS"
if [ -n "\${FAKE_EARLY_STDERR:-}" ]; then printf '%s\\n' "$FAKE_EARLY_STDERR" >&2; fi
if [ -n "\${FAKE_SLEEP:-}" ]; then sleep "$FAKE_SLEEP"; fi
case "$FAKE_ITEM" in
  "") ;;
  */) mkdir -p "$FAKE_ITEM" && echo inside > "$FAKE_ITEM/file.txt" ;;
  *) printf 'contents' > "$FAKE_ITEM" ;;
esac
if [ -n "\${FAKE_STDOUT:-}" ]; then printf '%s\\n' "$FAKE_STDOUT"; fi
if [ -n "\${FAKE_STDERR:-}" ]; then printf '%s\\n' "$FAKE_STDERR" >&2; fi
exit "\${FAKE_STATUS:-0}"
`,
  );
  chmodSync(path, 0o755);
  return path;
}

/** Waits until `check` returns a value, or fails after `ms`. */
export async function waitFor<T>(check: () => T | undefined, ms = 10_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error("Timed out waiting");
    await sleep(50);
  }
}
