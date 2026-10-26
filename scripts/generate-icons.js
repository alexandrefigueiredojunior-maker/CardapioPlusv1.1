import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Function to generate a simple uncompressed/deflated PNG
function createPng(width, height, r, g, b) {
  // Signature
  const signature = Buffer.from([137, 80, 78, 70, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData.writeUInt8(8, 8); // bit depth: 8
  ihdrData.writeUInt8(6, 9); // color type: 6 (RGBA)
  ihdrData.writeUInt8(0, 10); // compression
  ihdrData.writeUInt8(0, 11); // filter
  ihdrData.writeUInt8(0, 12); // interlace

  const ihdrChunk = createChunk('IHDR', ihdrData);

  // Raw image scanlines
  // Each scanline begins with filter byte (0) followed by width * 4 (RGBA)
  const rowSize = 1 + width * 4;
  const rawData = Buffer.alloc(height * rowSize);

  const cx = width / 2;
  const cy = height / 2;
  const radius = width * 0.44;
  const innerRadius = width * 0.38;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0; // Filter None

    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Rounded rect or circle background (orange #EA580C -> 234, 88, 12)
      // Icon: A receipt / bag symbol in the center
      const cornerRadius = width * 0.22;
      const inBoxX = Math.abs(dx) <= (cx - cornerRadius);
      const inBoxY = Math.abs(dy) <= (cy - cornerRadius);
      const inCorner = Math.hypot(Math.max(0, Math.abs(dx) - (cx - cornerRadius)), Math.max(0, Math.abs(dy) - (cy - cornerRadius))) <= cornerRadius;

      const isInsideAppIcon = inBoxX || inBoxY || inCorner;

      if (!isInsideAppIcon) {
        rawData[pixelOffset] = 0;
        rawData[pixelOffset + 1] = 0;
        rawData[pixelOffset + 2] = 0;
        rawData[pixelOffset + 3] = 0;
        continue;
      }

      // App base orange gradient: #EA580C to #C2410C
      const gradRatio = y / height;
      const bgR = Math.round(234 * (1 - gradRatio * 0.25));
      const bgG = Math.round(88 * (1 - gradRatio * 0.25));
      const bgB = Math.round(12 * (1 - gradRatio * 0.1));

      // Draw printer/order ticket symbol in white
      // Ticket sheet
      const sheetLeft = cx - width * 0.24;
      const sheetRight = cx + width * 0.24;
      const sheetTop = cy - height * 0.28;
      const sheetBottom = cy + height * 0.28;

      let isWhite = false;
      let isDarkOrange = false;

      if (x >= sheetLeft && x <= sheetRight && y >= sheetTop && y <= sheetBottom) {
        isWhite = true;

        // Lines on ticket
        const lineY1 = cy - height * 0.12;
        const lineY2 = cy - height * 0.02;
        const lineY3 = cy + height * 0.08;
        const lineY4 = cy + height * 0.18;

        const inLine1 = Math.abs(y - lineY1) <= (height * 0.02) && x >= sheetLeft + width * 0.08 && x <= sheetRight - width * 0.08;
        const inLine2 = Math.abs(y - lineY2) <= (height * 0.015) && x >= sheetLeft + width * 0.08 && x <= sheetRight - width * 0.18;
        const inLine3 = Math.abs(y - lineY3) <= (height * 0.015) && x >= sheetLeft + width * 0.08 && x <= sheetRight - width * 0.12;
        const inLine4 = Math.abs(y - lineY4) <= (height * 0.02) && x >= sheetLeft + width * 0.08 && x <= sheetRight - width * 0.08;

        if (inLine1 || inLine2 || inLine3 || inLine4) {
          isDarkOrange = true;
        }
      }

      if (isDarkOrange) {
        rawData[pixelOffset] = 234;
        rawData[pixelOffset + 1] = 88;
        rawData[pixelOffset + 2] = 12;
        rawData[pixelOffset + 3] = 255;
      } else if (isWhite) {
        rawData[pixelOffset] = 255;
        rawData[pixelOffset + 1] = 255;
        rawData[pixelOffset + 2] = 255;
        rawData[pixelOffset + 3] = 255;
      } else {
        rawData[pixelOffset] = bgR;
        rawData[pixelOffset + 1] = bgG;
        rawData[pixelOffset + 2] = bgB;
        rawData[pixelOffset + 3] = 255;
      }
    }
  }

  const deflated = zlib.deflateSync(rawData);
  const idatChunk = createChunk('IDAT', deflated);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = data.length;
  const chunk = Buffer.alloc(8 + length + 4);
  chunk.writeUInt32BE(length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);

  const crcTable = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + length; i++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[i]) & 0xff];
  }
  crc = crc ^ 0xffffffff;
  chunk.writeInt32BE(crc, 8 + length);

  return chunk;
}

let crcTable = null;
function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xedb88320 ^ (c >>> 1);
      else c = c >>> 1;
    }
    crcTable[n] = c;
  }
  return crcTable;
}

const pubDir = path.resolve('public');
if (!fs.existsSync(pubDir)) {
  fs.mkdirSync(pubDir, { recursive: true });
}

fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), createPng(192, 192, 234, 88, 12));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), createPng(512, 512, 234, 88, 12));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), createPng(180, 180, 234, 88, 12));
console.log('PNG icons created successfully!');
