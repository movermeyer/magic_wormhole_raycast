import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { expandHome, findWormhole } from "../../src/lib/core/paths.ts";
import { tempDir } from "../helpers/config.ts";

describe("expandHome", () => {
  it("expands a leading ~", () => {
    assert.equal(expandHome("~"), homedir());
    assert.equal(expandHome("~/Downloads"), join(homedir(), "Downloads"));
  });

  it("leaves other paths alone", () => {
    assert.equal(expandHome("/tmp/~x"), "/tmp/~x");
    assert.equal(expandHome("~other/x"), "~other/x");
  });
});

describe("findWormhole", () => {
  let dir: string;
  let cleanup: () => void;
  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
  });
  afterEach(() => {
    cleanup();
  });

  function makeProgram(name: string, mode: number): string {
    const path = join(dir, name);
    writeFileSync(path, "#!/bin/sh\n");
    chmodSync(path, mode);
    return path;
  }

  it("finds wormhole on the search path", () => {
    const path = makeProgram("wormhole", 0o755);
    assert.equal(findWormhole(undefined, `/nonexistent:${dir}`), path);
    assert.equal(findWormhole("  ", dir), path);
  });

  it("skips files that aren't executable, and relative folders", () => {
    makeProgram("wormhole", 0o644);
    assert.equal(findWormhole(undefined, dir), undefined);
    assert.equal(findWormhole(undefined, "."), undefined);
  });

  it("uses the configured path only if it's an absolute path to a program", () => {
    const path = makeProgram("my-wormhole", 0o755);
    assert.equal(findWormhole(path, "/nonexistent"), path);
    assert.equal(findWormhole("my-wormhole", dir), undefined);
    assert.equal(findWormhole(join(dir, "missing"), dir), undefined);
  });
});
