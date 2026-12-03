/**
 * The QR code that `wormhole send --qr` prints, turned into an image. The QR code is taken from
 * wormhole's own output rather than generated again, so it is exactly the one wormhole draws:
 * `wormhole-transfer:<code>`, which phone apps scan.
 */
import { crc32, deflateSync } from "node:zlib";

/**
 * Reads the QR code that wormhole prints when its output isn't a terminal (Python's qrcode
 * package, print_ascii with tty=False): each character is two modules stacked, drawn with ▀ ▄ █
 * and a space, inside a one-module border. Returns the modules, row by row (true is dark).
 */
export function parseTerminalQr(lines: string[]): boolean[][] {
  const grid: boolean[][] = [];
  for (const line of lines) {
    const chars = Array.from(line);
    grid.push(chars.map((c) => c === "▀" || c === "█"));
    grid.push(chars.map((c) => c === "▄" || c === "█"));
  }
  // Drop the one-module border all round. QR codes have an odd number of rows, so the last line's
  // bottom half is padding beyond the border.
  const size = (grid[0]?.length ?? 2) - 2;
  return grid.slice(1, 1 + size).map((row) => row.slice(1, 1 + size));
}

/** QR codes are 21×21 modules (version 1) up to 177×177 (version 40), in steps of 4. */
function isQrSize(size: number): boolean {
  return size >= 21 && size <= 177 && (size - 21) % 4 === 0;
}

const QR_LINE = /^[ \u00a0▀▄█]+$/;

/**
 * Finds the QR code in `wormhole send --qr`'s messages: the lines between "Wormhole code is:" and
 * "On the other computer". Undefined if there isn't one that's the right shape.
 */
export function extractTerminalQr(log: string): boolean[][] | undefined {
  const lines = log.split("\n");
  const start = lines.findIndex((line) => line.startsWith("Wormhole code is: "));
  if (start < 0) return undefined;
  const qrLines: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("On the other computer")) break;
    if (line === "") continue;
    if (!QR_LINE.test(line)) return undefined;
    qrLines.push(line);
  }
  const width = Array.from(qrLines[0] ?? "").length;
  if (qrLines.some((line) => Array.from(line).length !== width)) return undefined;
  const matrix = parseTerminalQr(qrLines);
  return isQrSize(matrix.length) && matrix.length === width - 2 ? matrix : undefined;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

/**
 * A black-on-white PNG of a QR code: `scale` pixels per module, with a `border` of light modules
 * (the standard quiet zone is 4).
 */
export function qrPng(matrix: boolean[][], scale = 8, border = 4): Buffer {
  const modules = matrix.length + 2 * border;
  const size = modules * scale;
  // 8-bit greyscale; each row starts with filter type 0 (none).
  const rowLength = size + 1;
  const pixels = Buffer.alloc(rowLength * size, 0xff);
  for (let y = 0; y < size; y++) {
    pixels[y * rowLength] = 0;
    const row = matrix[Math.floor(y / scale) - border];
    if (!row) continue;
    for (let x = 0; x < size; x++) {
      if (row[Math.floor(x / scale) - border]) pixels[y * rowLength + 1 + x] = 0;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); // width
  header.writeUInt32BE(size, 4); // height
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(0, 9); // colour type: greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
