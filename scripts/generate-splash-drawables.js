/**
 * Roost Android Splash Drawable Generator
 *
 * Single Source of Truth: assets/branding/logo.png
 * Generates all Android splash screen drawables directly from the authoritative
 * Roost logo without intermediate duplicate files.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SOURCE_LOGO_PATH = path.resolve(process.cwd(), "assets/branding/logo.png");
const ANDROID_RES_DIR = path.resolve(process.cwd(), "android/app/src/main/res");

// Verify source asset exists
if (!fs.existsSync(SOURCE_LOGO_PATH)) {
  console.error("=========================================================");
  console.error("ERROR: Roost branding source asset not found:");
  console.error(`  ${SOURCE_LOGO_PATH}`);
  console.error("=========================================================");
  process.exit(1);
}

// -------------------------------------------------------------------
// 1. PNG ENCODER / CRC32
// -------------------------------------------------------------------
function crc32(buf) {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xedb88320 ^ (c >>> 1);
      else c = c >>> 1;
    }
    table[n] = c;
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // standard deflate
  ihdr[11] = 0; // standard filter
  ihdr[12] = 0; // non-interlaced

  const scanlines = Buffer.alloc(height * (1 + width * 4));
  let srcOff = 0;
  let dstOff = 0;
  for (let y = 0; y < height; y++) {
    scanlines[dstOff++] = 0; // Filter 0 (None)
    for (let x = 0; x < width * 4; x++) {
      scanlines[dstOff++] = rgbaBuffer[srcOff++];
    }
  }

  const idat = zlib.deflateSync(scanlines, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

// -------------------------------------------------------------------
// 2. PNG DECODER (Standard Specification: Filter 0..4)
// -------------------------------------------------------------------
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(pngBuf) {
  let offset = 8;
  let width = 0, height = 0;
  const idatChunks = [];

  while (offset < pngBuf.length) {
    const len = pngBuf.readUInt32BE(offset);
    const type = pngBuf.toString("ascii", offset + 4, offset + 8);
    const data = pngBuf.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + len;
  }

  const decompressed = zlib.inflateSync(Buffer.concat(idatChunks));
  const rawRgba = Buffer.alloc(width * height * 4);
  const bpp = 4;
  let srcOffset = 0;

  for (let y = 0; y < height; y++) {
    const filter = decompressed[srcOffset++];
    for (let x = 0; x < width * bpp; x++) {
      const rawByte = decompressed[srcOffset++];
      const a = x >= bpp ? rawRgba[y * width * bpp + x - bpp] : 0;
      const b = y > 0 ? rawRgba[(y - 1) * width * bpp + x] : 0;
      const c = y > 0 && x >= bpp ? rawRgba[(y - 1) * width * bpp + x - bpp] : 0;

      let val = 0;
      if (filter === 0) val = rawByte;
      else if (filter === 1) val = (rawByte + a) & 0xff;
      else if (filter === 2) val = (rawByte + b) & 0xff;
      else if (filter === 3) val = (rawByte + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff;
      else throw new Error("Unknown PNG filter type: " + filter);

      rawRgba[y * width * bpp + x] = val;
    }
  }

  return { width, height, data: rawRgba };
}

// -------------------------------------------------------------------
// 3. BASELINE JPEG DECODER
// -------------------------------------------------------------------
const ZIGZAG = [
   0,  1,  8, 16,  9,  2,  3, 10,
  17, 24, 32, 25, 18, 11,  4,  5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13,  6,  7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63,
];

function unzigzag(arr) {
  const out = new Int32Array(64);
  for (let i = 0; i < 64; i++) out[ZIGZAG[i]] = arr[i];
  return out;
}

function buildHuffTree(bits, values) {
  let valIdx = 0;
  const root = [];
  for (let len = 1; len <= 16; len++) {
    const count = bits[len - 1];
    for (let c = 0; c < count; c++) {
      const val = values[valIdx++];
      insertCode(root, len, val);
    }
  }
  return root;
}

function insertCode(root, depth, val) {
  let node = root;
  const stack = [{ node, depth: 0 }];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (top.depth === depth - 1) {
      if (top.node[0] === undefined) { top.node[0] = val; return; }
      if (top.node[1] === undefined) { top.node[1] = val; return; }
      stack.pop();
    } else {
      if (top.node[0] === undefined) {
        top.node[0] = [];
        stack.push({ node: top.node[0], depth: top.depth + 1 });
      } else if (Array.isArray(top.node[0]) && !isFull(top.node[0], depth - top.depth - 1)) {
        stack.push({ node: top.node[0], depth: top.depth + 1 });
      } else if (top.node[1] === undefined) {
        top.node[1] = [];
        stack.push({ node: top.node[1], depth: top.depth + 1 });
      } else if (Array.isArray(top.node[1]) && !isFull(top.node[1], depth - top.depth - 1)) {
        stack.push({ node: top.node[1], depth: top.depth + 1 });
      } else {
        stack.pop();
      }
    }
  }
}

function isFull(node, remainingDepth) {
  if (remainingDepth === 0) return true;
  if (!Array.isArray(node)) return true;
  if (node[0] === undefined || node[1] === undefined) return false;
  return isFull(node[0], remainingDepth - 1) && isFull(node[1], remainingDepth - 1);
}

function idct(block, qTable) {
  const out = new Float32Array(64);
  const temp = new Float32Array(64);

  for (let i = 0; i < 64; i++) temp[i] = block[i] * qTable[i];

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) {
        const cu = u === 0 ? 1 / Math.SQRT2 : 1;
        sum += cu * temp[y * 8 + u] * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      }
      out[y * 8 + x] = sum * 0.5;
    }
  }

  const res = new Float32Array(64);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) {
        const cv = v === 0 ? 1 / Math.SQRT2 : 1;
        sum += cv * out[v * 8 + x] * Math.cos(((2 * y + 1) * v * Math.PI) / 16);
      }
      res[y * 8 + x] = sum * 0.5;
    }
  }
  return res;
}

function decodeJpeg(buf) {
  let pos = 0;
  function read16() { const v = (buf[pos] << 8) | buf[pos + 1]; pos += 2; return v; }
  if (read16() !== 0xffd8) throw new Error("Not a JPEG image");

  let width = 0, height = 0;
  let components = [];
  const qTables = [];
  const dcTables = {};
  const acTables = {};

  while (pos < buf.length) {
    if (buf[pos] !== 0xff) { pos++; continue; }
    const marker = buf[pos + 1];
    pos += 2;
    if (marker === 0xd9) break;
    if (marker === 0xda) {
      const len = read16();
      const nComp = buf[pos++];
      const scanComp = [];
      for (let i = 0; i < nComp; i++) {
        const id = buf[pos++];
        const b = buf[pos++];
        scanComp.push({ id, dc: b >> 4, ac: b & 0x0f });
      }
      pos += 3;

      let bitBuf = 0;
      let bitCnt = 0;
      function getBit() {
        if (bitCnt === 0) {
          let b = buf[pos++];
          if (b === 0xff) {
            const b2 = buf[pos++];
            if (b2 !== 0x00) { /* marker */ }
          }
          bitBuf = b;
          bitCnt = 8;
        }
        bitCnt--;
        return (bitBuf >> bitCnt) & 1;
      }
      function getBits(n) {
        let res = 0;
        for (let i = 0; i < n; i++) res = (res << 1) | getBit();
        return res;
      }
      function decodeHuff(tree) {
        let node = tree;
        while (Array.isArray(node)) {
          const bit = getBit();
          node = node[bit];
          if (node === undefined) throw new Error("Invalid Huffman code");
        }
        return node;
      }
      function receive(length) {
        if (length === 0) return 0;
        const v = getBits(length);
        if (v < (1 << (length - 1))) return v - ((1 << length) - 1);
        return v;
      }

      const maxH = Math.max(...components.map((c) => c.h));
      const maxV = Math.max(...components.map((c) => c.v));
      const mcuW = maxH * 8;
      const mcuH = maxV * 8;
      const mcusX = Math.ceil(width / mcuW);
      const mcusY = Math.ceil(height / mcuH);

      const compMap = {};
      components.forEach((c) => {
        compMap[c.id] = {
          ...c,
          blocks: Array.from({ length: Math.ceil(height / (maxV * 8)) * c.v }, () =>
            Array.from({ length: Math.ceil(width / (maxH * 8)) * c.h }, () => new Float32Array(64))
          ),
          dcPred: 0,
        };
      });

      for (let mcuY = 0; mcuY < mcusY; mcuY++) {
        for (let mcuX = 0; mcuX < mcusX; mcuX++) {
          for (const sc of scanComp) {
            const c = compMap[sc.id];
            const dcTree = dcTables[sc.dc];
            const acTree = acTables[sc.ac];
            const qTable = qTables[c.qId];

            for (let v = 0; v < c.v; v++) {
              for (let h = 0; h < c.h; h++) {
                const block = new Int32Array(64);
                const s = decodeHuff(dcTree);
                const diff = receive(s);
                c.dcPred += diff;
                block[0] = c.dcPred;

                let k = 1;
                while (k < 64) {
                  const rs = decodeHuff(acTree);
                  const r = rs >> 4;
                  const s2 = rs & 0x0f;
                  if (s2 === 0) {
                    if (r === 0) break;
                    k += 16;
                  } else {
                    k += r;
                    const val = receive(s2);
                    if (k < 64) block[ZIGZAG[k]] = val;
                    k++;
                  }
                }

                const fBlock = idct(block, qTable);
                const by = mcuY * c.v + v;
                const bx = mcuX * c.h + h;
                if (c.blocks[by] && c.blocks[by][bx]) {
                  c.blocks[by][bx] = fBlock;
                }
              }
            }
          }
        }
      }

      const rgba = Buffer.alloc(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const getVal = (c) => {
            const bx = Math.floor((x * c.h) / (maxH * 8));
            const by = Math.floor((y * c.v) / (maxV * 8));
            const ix = Math.floor(((x * c.h) / maxH) % 8);
            const iy = Math.floor(((y * c.v) / maxV) % 8);
            const blk = c.blocks[by]?.[bx];
            return blk ? blk[iy * 8 + ix] : 0;
          };

          const Y = getVal(compMap[1]);
          const Cb = compMap[2] ? getVal(compMap[2]) : 0;
          const Cr = compMap[3] ? getVal(compMap[3]) : 0;

          const r = Math.min(255, Math.max(0, Math.round(Y + 1.402 * Cr + 128)));
          const g = Math.min(255, Math.max(0, Math.round(Y - 0.344136 * Cb - 0.714136 * Cr + 128)));
          const b = Math.min(255, Math.max(0, Math.round(Y + 1.772 * Cb + 128)));

          const idx = (y * width + x) * 4;
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = 255;
        }
      }

      return { width, height, data: rgba };
    }

    const len = read16();
    const nextMarker = pos + len - 2;

    if (marker === 0xc0) {
      const precision = buf[pos++];
      height = read16();
      width = read16();
      const nComp = buf[pos++];
      for (let i = 0; i < nComp; i++) {
        const id = buf[pos++];
        const hv = buf[pos++];
        const qId = buf[pos++];
        components.push({ id, h: hv >> 4, v: hv & 0x0f, qId });
      }
    } else if (marker === 0xdb) {
      let end = nextMarker;
      while (pos < end) {
        const info = buf[pos++];
        const qId = info & 0x0f;
        const t = new Int32Array(64);
        for (let i = 0; i < 64; i++) t[i] = buf[pos++];
        qTables[qId] = unzigzag(t);
      }
    } else if (marker === 0xc4) {
      let end = nextMarker;
      while (pos < end) {
        const info = buf[pos++];
        const isAc = (info >> 4) === 1;
        const tId = info & 0x0f;
        const bits = new Uint8Array(16);
        for (let i = 0; i < 16; i++) bits[i] = buf[pos++];
        let tot = 0;
        for (let i = 0; i < 16; i++) tot += bits[i];
        const vals = new Uint8Array(tot);
        for (let i = 0; i < tot; i++) vals[i] = buf[pos++];
        const tree = buildHuffTree(bits, vals);
        if (isAc) acTables[tId] = tree;
        else dcTables[tId] = tree;
      }
    }
    pos = nextMarker;
  }
  throw new Error("No SOS segment found in JPEG");
}

// -------------------------------------------------------------------
// 4. GENERAL IMAGE LOADER (Directly from assets/branding/logo.png)
// -------------------------------------------------------------------
function loadAuthoritativeLogo(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return decodePng(buf);
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    return decodeJpeg(buf);
  }
  throw new Error("Unsupported image container format in " + filePath);
}

// -------------------------------------------------------------------
// 5. SPLASH COMPOSITOR & GENERATOR
// -------------------------------------------------------------------
function renderSplash(targetW, targetH, logoSrc) {
  const out = Buffer.alloc(targetW * targetH * 4);
  // Roost Calm Dark Canvas Background: #0F172A (R: 15, G: 23, B: 42)
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 15;
    out[i + 1] = 23;
    out[i + 2] = 42;
    out[i + 3] = 255;
  }

  // Determine logo display size (centered, ~38-42% of smallest screen dimension)
  const minDim = Math.min(targetW, targetH);
  const logoTargetSize = Math.min(Math.round(minDim * 0.42), 320);
  const startX = Math.round((targetW - logoTargetSize) / 2);
  const startY = Math.round((targetH - logoTargetSize) / 2);

  for (let y = 0; y < logoTargetSize; y++) {
    const srcY = Math.floor((y / logoTargetSize) * logoSrc.height);
    for (let x = 0; x < logoTargetSize; x++) {
      const srcX = Math.floor((x / logoTargetSize) * logoSrc.width);
      const srcIdx = (srcY * logoSrc.width + srcX) * 4;
      const r = logoSrc.data[srcIdx];
      const g = logoSrc.data[srcIdx + 1];
      const b = logoSrc.data[srcIdx + 2];
      const a = logoSrc.data[srcIdx + 3] / 255;

      // Extract logo foreground luminance for crisp white lines on dark background
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      const alpha = Math.max(0, Math.min(1, (lum - 0.08) / 0.85)) * a;

      const outX = startX + x;
      const outY = startY + y;
      if (outX >= 0 && outX < targetW && outY >= 0 && outY < targetH) {
        const outIdx = (outY * targetW + outX) * 4;
        out[outIdx] = Math.round(255 * alpha + 15 * (1 - alpha));
        out[outIdx + 1] = Math.round(255 * alpha + 23 * (1 - alpha));
        out[outIdx + 2] = Math.round(255 * alpha + 42 * (1 - alpha));
        out[outIdx + 3] = 255;
      }
    }
  }

  return encodePng(targetW, targetH, out);
}

console.log("=========================================================");
console.log("  ROOST SPLASH DRAWABLE GENERATOR (SINGLE SOURCE OF TRUTH)");
console.log("=========================================================");
console.log(`Source Asset: ${SOURCE_LOGO_PATH}`);

const logoSrc = loadAuthoritativeLogo(SOURCE_LOGO_PATH);
console.log(`✓ Decoded authoritative logo: ${logoSrc.width}x${logoSrc.height}px (1:1 Aspect Ratio)`);

const targets = [
  { dir: "drawable", w: 480, h: 320 },
  { dir: "drawable-port-mdpi", w: 320, h: 480 },
  { dir: "drawable-port-hdpi", w: 480, h: 800 },
  { dir: "drawable-port-xhdpi", w: 720, h: 1280 },
  { dir: "drawable-port-xxhdpi", w: 960, h: 1600 },
  { dir: "drawable-port-xxxhdpi", w: 1280, h: 1920 },
  { dir: "drawable-land-mdpi", w: 480, h: 320 },
  { dir: "drawable-land-hdpi", w: 800, h: 480 },
  { dir: "drawable-land-xhdpi", w: 1280, h: 720 },
  { dir: "drawable-land-xxhdpi", w: 1600, h: 960 },
  { dir: "drawable-land-xxxhdpi", w: 1920, h: 1280 },
];

targets.forEach(({ dir, w, h }) => {
  const dirPath = path.join(ANDROID_RES_DIR, dir);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  const outPath = path.join(dirPath, "splash.png");
  const png = renderSplash(w, h, logoSrc);
  fs.writeFileSync(outPath, png);
  console.log(`  ✓ Generated ${dir}/splash.png (${w}x${h})`);
});

console.log("\n✓ All Android splash drawables regenerated successfully from authoritative source.");
