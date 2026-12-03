import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { codeBlock, escapeMarkdown, inlineCode } from "../../src/lib/core/markdown.ts";

describe("escapeMarkdown", () => {
  it("neutralises links and remote images", () => {
    const escaped = escapeMarkdown("![x](https://example.com/track.png) [click](https://example.com)");
    assert.ok(!escaped.includes("!["));
    assert.ok(!escaped.includes("]("));
    assert.equal(escaped, "\\!\\[x\\]\\(https://example\\.com/track\\.png\\) \\[click\\]\\(https://example\\.com\\)");
  });

  it("neutralises raw HTML and headings", () => {
    assert.equal(escapeMarkdown('<img src="x">'), '\\<img src="x"\\>');
    assert.equal(escapeMarkdown("# title"), "\\# title");
  });

  it("puts everything on one line", () => {
    assert.equal(escapeMarkdown("a\n\n# b"), "a \\# b");
  });
});

describe("codeBlock", () => {
  it("uses a fence longer than any backtick run in the text", () => {
    const text = "before\n```\n![x](https://example.com)\n````\nafter";
    const block = codeBlock(text);
    assert.ok(block.startsWith("`````\n"));
    assert.ok(block.endsWith("\n`````"));
    assert.equal(block.slice(6, -6), text);
  });

  it("uses three backticks for plain text", () => {
    assert.equal(codeBlock("hi"), "```\nhi\n```");
  });
});

describe("inlineCode", () => {
  it("wraps a code", () => {
    assert.equal(inlineCode("7-a-b"), "`7-a-b`");
  });

  it("escapes text with backticks instead", () => {
    assert.equal(inlineCode("a`b"), "a\\`b");
  });
});
