/**
 * Minimal, spec-compliant Pure ESM ZIP Reader/Writer (JSZip-compatible subset)
 * Works identically in Browser ESM, Offline PWA, and Node.js ESM with zero dependencies.
 * Supports Store (method 0) writing and Store (0) + Deflate (8) reading.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

// Precompute IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === 'string') return textEncoder.encode(data);
  throw new TypeError('Unsupported ZIP entry data type');
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear()) - 1980;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = (year << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

async function inflateRaw(compressedBytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const chunks = [];
    const reader = ds.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const totalLen = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(totalLen);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }
  // Node.js fallback
  const zlib = await import('node:zlib');
  return new Uint8Array(zlib.inflateRawSync(compressedBytes));
}

class ZipEntry {
  constructor(name, bytes, method = 0, crc = null) {
    this.name = name;
    this._bytes = bytes;
    this._method = method;
    this._crc = crc;
    this.dir = name.endsWith('/');
  }

  async async(type = 'string') {
    let raw = this._bytes;
    if (this._method === 8) {
      raw = await inflateRaw(raw);
    } else if (this._method !== 0) {
      throw new Error(`Unsupported ZIP compression method: ${this._method}`);
    }
    if (type === 'uint8array') return new Uint8Array(raw);
    if (type === 'arraybuffer') return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    if (type === 'string' || type === 'text') return textDecoder.decode(raw);
    if (type === 'blob') return new Blob([raw]);
    throw new Error(`Unsupported async output type: ${type}`);
  }
}

export class MiniJSZip {
  constructor() {
    this.files = {};
  }

  file(path, data) {
    const cleanPath = String(path).replace(/^\/+/, '');
    if (arguments.length === 1) {
      return this.files[cleanPath] || null;
    }
    const bytes = toUint8Array(data);
    this.files[cleanPath] = new ZipEntry(cleanPath, bytes, 0, crc32(bytes));
    return this;
  }

  async generateAsync(options = {}) {
    const type = (options.type || 'uint8array').toLowerCase();
    const mimeType = options.mimeType || 'application/zip';
    const entries = Object.values(this.files).filter(e => !e.dir);
    const { dosTime, dosDate } = getDosDateTime(new Date());

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = textEncoder.encode(entry.name);
      const dataBytes = entry._method === 0 ? entry._bytes : await entry.async('uint8array');
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + filename)
      const lfh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed (2.0)
      lv.setUint16(6, 0x0800, true);     // UTF-8 flag
      lv.setUint16(8, 0, true);          // method 0 (Store)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);      // compressed size
      lv.setUint32(22, size, true);      // uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);         // extra len
      lfh.set(nameBytes, 30);

      localParts.push(lfh, dataBytes);

      // Central directory header (46 bytes + filename)
      const cdh = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true);         // version made by
      cv.setUint16(6, 20, true);         // version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // method 0 (Store)
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);         // extra len
      cv.setUint16(32, 0, true);         // comment len
      cv.setUint16(34, 0, true);         // disk number
      cv.setUint16(36, 0, true);         // internal attrs
      cv.setUint32(38, 0, true);         // external attrs
      cv.setUint32(42, offset, true);    // local header offset
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + dataBytes.length;
    }

    const centralOffset = offset;
    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);

    // End of central directory record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    const totalLen = centralOffset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const part of localParts) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);

    if (type === 'uint8array') return out;
    if (type === 'arraybuffer') return out.buffer;
    if (type === 'blob') return new Blob([out], { type: mimeType });
    if (type === 'base64') {
      let bin = '';
      for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
      return btoa(bin);
    }
    throw new Error(`Unsupported generateAsync type: ${type}`);
  }

  static async loadAsync(input) {
    let bytes;
    if (typeof Blob !== 'undefined' && input instanceof Blob) {
      bytes = new Uint8Array(await input.arrayBuffer());
    } else {
      bytes = toUint8Array(input);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Locate EOCD signature from the end
    let eocdPos = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('Invalid ZIP archive: EOCD signature not found');

    const totalEntries = view.getUint16(eocdPos + 10, true);
    const centralOffset = view.getUint32(eocdPos + 16, true);
    const zip = new MiniJSZip();

    let pos = centralOffset;
    for (let idx = 0; idx < totalEntries; idx++) {
      if (view.getUint32(pos, true) !== 0x02014b50) {
        throw new Error('Invalid ZIP archive: corrupt Central Directory entry');
      }
      const method = view.getUint16(pos + 10, true);
      const crc = view.getUint32(pos + 16, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);

      const name = textDecoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

      // Verify local header
      if (view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error(`Invalid ZIP archive: corrupt Local File Header for ${name}`);
      }
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const entryData = bytes.subarray(dataStart, dataStart + compSize);

      zip.files[name] = new ZipEntry(name, entryData, method, crc);
      pos += 46 + nameLen + extraLen + commentLen;
    }

    return zip;
  }
}

/**
 * Returns global JSZip if already loaded in browser, otherwise returns MiniJSZip.
 * Both expose the exact same create/file/generateAsync/loadAsync contract.
 */
export function getJSZipConstructor() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.JSZip === 'function') {
    return globalThis.JSZip;
  }
  return MiniJSZip;
}

export default MiniJSZip;
