import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractCode, isValidCode } from "../../src/lib/core/codes.ts";

describe("extractCode", () => {
  it("finds a bare code", () => {
    assert.equal(extractCode("7-crossover-clockwork"), "7-crossover-clockwork");
  });

  it("finds a code in a receive command or sentence", () => {
    assert.equal(extractCode("wormhole receive 12-Crossover-Clockwork"), "12-crossover-clockwork");
    assert.equal(extractCode('The code is "3-a-b".'), "3-a-b");
  });

  it("ignores text without a code", () => {
    assert.equal(extractCode(""), undefined);
    assert.equal(extractCode("hello world"), undefined);
    assert.equal(extractCode("2026-12-02"), undefined);
    assert.equal(extractCode("7-"), undefined);
    assert.equal(extractCode("7--a"), undefined);
  });

  it("ignores long text", () => {
    assert.equal(extractCode(`${"x".repeat(300)} 7-crossover-clockwork`), undefined);
  });

  it("stays fast on hostile input", () => {
    const start = performance.now();
    extractCode(`1${"-a".repeat(99)}!`);
    assert.ok(performance.now() - start < 50);
  });
});

describe("isValidCode", () => {
  it("accepts codes", () => {
    assert.ok(isValidCode("7-crossover-clockwork"));
    assert.ok(isValidCode("123-x"));
  });

  it("rejects anything wormhole could misread", () => {
    assert.ok(!isValidCode(""));
    assert.ok(!isValidCode("--help"));
    assert.ok(!isValidCode("-7-a"));
    assert.ok(!isValidCode("7 crossover"));
    assert.ok(!isValidCode("7-a b"));
    assert.ok(!isValidCode("crossover-clockwork"));
  });
});
