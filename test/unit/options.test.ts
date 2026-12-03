import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OptionsError, parseOptions, splitOptions } from "../../src/lib/core/options.ts";

describe("splitOptions", () => {
  it("splits on whitespace", () => {
    assert.deepEqual(splitOptions("  --code-length   3\t--hide-progress\n"), ["--code-length", "3", "--hide-progress"]);
    assert.deepEqual(splitOptions(""), []);
    assert.deepEqual(splitOptions("   "), []);
  });

  it("keeps quoted text together", () => {
    assert.deepEqual(splitOptions(`--motd 'a b' --x "c d"`), ["--motd", "a b", "--x", "c d"]);
    assert.deepEqual(splitOptions(`'' ""`), ["", ""]);
    assert.deepEqual(splitOptions(`a'b c'd`), ["ab cd"]);
  });

  it("handles backslashes like a shell", () => {
    assert.deepEqual(splitOptions(String.raw`a\ b`), ["a b"]);
    assert.deepEqual(splitOptions(String.raw`"say \"hi\" \\ \n"`), [String.raw`say "hi" \ \n`]);
    assert.deepEqual(splitOptions(String.raw`'\'`), ["\\"]);
  });

  it("never expands anything", () => {
    assert.deepEqual(splitOptions("$HOME `id` $(id) ~ *.txt ; rm -rf / | x && y"), [
      "$HOME",
      "`id`",
      "$(id)",
      "~",
      "*.txt",
      ";",
      "rm",
      "-rf",
      "/",
      "|",
      "x",
      "&&",
      "y",
    ]);
  });

  it("rejects unfinished quotes and backslashes", () => {
    assert.throws(() => splitOptions(`--motd 'hi`), /single quote/);
    assert.throws(() => splitOptions(`--motd "hi`), /double quote/);
    assert.throws(() => splitOptions(`a\\`), /backslash/);
  });
});

describe("parseOptions", () => {
  it("returns the arguments", () => {
    assert.deepEqual(parseOptions("--code-length 3", "send", "Send Options"), ["--code-length", "3"]);
    assert.deepEqual(parseOptions("--relay-url ws://x/v1", "wormhole", "wormhole Options"), [
      "--relay-url",
      "ws://x/v1",
    ]);
  });

  it("names the preference in errors", () => {
    assert.throws(
      () => parseOptions("'x", "send", "Send Options"),
      (error: unknown) => error instanceof OptionsError && error.message.startsWith("Send Options has a single quote"),
    );
  });

  it("refuses options that would stop the extension working", () => {
    for (const text of ["--verify", "-v", "--text hi", "--text=hi"]) {
      assert.throws(() => parseOptions(text, "send", "Send Options"), OptionsError, text);
    }
    for (const text of ["--verify", "-v", "--output-file x", "--output-file=x", "-o x", "-ox"]) {
      assert.throws(() => parseOptions(text, "receive", "Receive Options"), OptionsError, text);
    }
  });

  it("allows options that only look similar", () => {
    assert.deepEqual(parseOptions("--version-check -0", "send", "Send Options"), ["--version-check", "-0"]);
    assert.deepEqual(parseOptions("--only-text", "receive", "Receive Options"), ["--only-text"]);
    assert.deepEqual(parseOptions("--verify", "wormhole", "wormhole Options"), ["--verify"]);
  });
});
