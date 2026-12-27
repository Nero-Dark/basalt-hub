import { app, nativeImage, type NativeImage } from 'electron';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * The app icon everywhere: the bundled hexhub master (build/icon.png, 512 px)
 * is downscaled for the tray and passed as-is for the window/taskbar icon, so
 * packages, window and tray all show the same artwork. The code-generated
 * basalt "B" below is only a fallback for a missing asset (dev tree without
 * build/, corrupted package) — the app never ends up icon-less.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** 7x7 blocky "B", scaled 2x on a 32x32 canvas. */
const GLYPH = ['.#####.', '#.....#', '#.....#', '.#####.', '#.....#', '#.....#', '.#####.'];

function buildIconPng(): Buffer {
  const W = 32;
  const H = 32;
  const gx = Math.floor((W - GLYPH[0].length * 2) / 2);
  const gy = Math.floor((H - GLYPH.length * 2) / 2);
  const bg = [0x12, 0x16, 0x1a]; // basalt-800
  const fg = [0xf2, 0x66, 0x2b]; // ember

  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    const rowStart = y * (1 + W * 4);
    raw[rowStart] = 0; // PNG filter: none
    for (let x = 0; x < W; x++) {
      const o = rowStart + 1 + x * 4;
      const corner = (x < 3 || x >= W - 3) && (y < 3 || y >= H - 3);
      const inGlyph =
        !corner &&
        x >= gx &&
        x < gx + GLYPH[0].length * 2 &&
        y >= gy &&
        y < gy + GLYPH.length * 2 &&
        GLYPH[Math.floor((y - gy) / 2)][Math.floor((x - gx) / 2)] === '#';
      if (corner) {
        raw[o] = 0;
        raw[o + 1] = 0;
        raw[o + 2] = 0;
        raw[o + 3] = 0; // transparent corner
      } else if (inGlyph) {
        raw[o] = fg[0];
        raw[o + 1] = fg[1];
        raw[o + 2] = fg[2];
        raw[o + 3] = 255;
      } else {
        raw[o] = bg[0];
        raw[o + 1] = bg[1];
        raw[o + 2] = bg[2];
        raw[o + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  // compression/filter/interlace stay 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The bundled master, or null when the asset cannot be read. */
function masterImage(): NativeImage | null {
  try {
    // works in dev (project dir) and packaged (asar path) alike
    const img = nativeImage.createFromPath(path.join(app.getAppPath(), 'build', 'icon.png'));
    return img.isEmpty() ? null : img;
  } catch {
    return null;
  }
}

let cached: NativeImage | null = null;
let cachedTray: NativeImage | null = null;

/** Window/taskbar icon: the master at full size. */
export function appIcon(): NativeImage {
  if (!cached) cached = masterImage() ?? nativeImage.createFromBuffer(buildIconPng());
  return cached;
}

/** Tray icon: the same artwork downscaled to what each platform wants. */
export function trayIcon(): NativeImage {
  if (!cachedTray) {
    const size = process.platform === 'win32' ? 32 : 24;
    const master = masterImage();
    cachedTray = master
      ? master.resize({ width: size, height: size, quality: 'best' })
      : nativeImage.createFromBuffer(buildIconPng());
  }
  return cachedTray;
}