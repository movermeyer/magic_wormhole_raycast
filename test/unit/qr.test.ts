import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, it } from "node:test";
import { extractTerminalQr, parseTerminalQr, qrPng } from "../../src/lib/core/qr.ts";

interface Fixture {
  code: string;
  terminal: string[];
  modules: string[];
}

/** QR codes made by Python's qrcode package the way magic-wormhole makes them (see "about" in each file). */
function fixture(code: string): Fixture {
  return JSON.parse(readFileSync(join(import.meta.dirname, `../fixtures/qr-${code}.json`), "utf8")) as Fixture;
}

const toBits = (modules: string[]) => modules.map((row) => Array.from(row, (c) => c === "1"));

function wormholeOutput(f: Fixture): string {
  return [
    "Sending 1 Bytes file named 'x.txt'",
    `Wormhole code is: ${f.code}`,
    ...f.terminal,
    "On the other computer, please run:",
    "",
    `wormhole receive ${f.code}`,
    "",
  ].join("\n");
}

describe("parseTerminalQr", () => {
  for (const code of ["7-crossover-clockwork", "123-a-b-c-d"]) {
    it(`reads wormhole's QR code for ${code}`, () => {
      const f = fixture(code);
      assert.deepEqual(parseTerminalQr(f.terminal.filter((line) => line !== "")), toBits(f.modules));
    });
  }

  it("handles the padding half row", () => {
    // Each character is two modules stacked, inside a one-module border; the last half row is padding.
    assert.deepEqual(parseTerminalQr([" ▄ ▄ ", " ▄█  ", "     "]), [
      [true, false, true],
      [false, true, false],
      [true, true, false],
    ]);
  });
});

describe("extractTerminalQr", () => {
  it("finds the QR code in wormhole's messages", () => {
    const f = fixture("7-crossover-clockwork");
    assert.deepEqual(extractTerminalQr(wormholeOutput(f)), toBits(f.modules));
  });

  it("returns undefined without a code or QR code", () => {
    assert.equal(extractTerminalQr("Sending 1 Bytes file named 'x.txt'\n"), undefined);
    assert.equal(extractTerminalQr("Wormhole code is: 7-a-b\nOn the other computer, please run:\n"), undefined);
  });

  it("returns undefined for anything that isn't a whole QR code", () => {
    const f = fixture("7-crossover-clockwork");
    const truncated = { ...f, terminal: f.terminal.slice(0, 5) };
    assert.equal(extractTerminalQr(wormholeOutput(truncated)), undefined);
    const altered = { ...f, terminal: f.terminal.map((line, i) => (i === 3 ? `${line}x` : line)) };
    assert.equal(extractTerminalQr(wormholeOutput(altered)), undefined);
  });
});

describe("qrPng", () => {
  it("draws the modules as black squares on white", () => {
    const png = qrPng(
      [
        [true, false],
        [false, true],
      ],
      2,
      1,
    );
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(png.readUInt32BE(16), 8); // width: (2 + 2 × 1) modules × 2 pixels
    const idatLength = png.readUInt32BE(33);
    const pixels = inflateSync(png.subarray(41, 41 + idatLength));
    const row = (y: number) => [...pixels.subarray(y * 9 + 1, y * 9 + 9)];
    assert.deepEqual(row(0), [255, 255, 255, 255, 255, 255, 255, 255]);
    assert.deepEqual(row(2), [255, 255, 0, 0, 255, 255, 255, 255]);
    assert.deepEqual(row(4), [255, 255, 255, 255, 0, 0, 255, 255]);
  });
});
