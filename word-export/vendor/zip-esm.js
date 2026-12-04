/**
 * Spec-Compliant Pure ESM ZIP Reader/Writer (JSZip-compatible subset)
 * Works identically in Browser ESM, Offline PWA, and Node.js ESM with zero dependencies.
 * - Reads STORE (0) and DEFLATE (8) archives, including bit-3 Data Descriptor Word .docx files
 *   (reads reliable sizes/CRC from Central Directory).
 * - Preserves unmodified entries byte-for-byte on re-pack (media, themes, styles, rels untouched).
 * - Supports DEFLATE (8) compression via CompressionStream('deflate-raw') / node:zlib with STORE fallback.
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

function concatUint8Arrays(chunks) {
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

async function runWebTransformStream(stream, inputBytes) {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  const readAll = (async () => {
    const chunks = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.length) chunks.push(value);
    }
    return concatUint8Arrays(chunks);
  })();

  const writeAll = (async () => {
    try {
      if (inputBytes.length > 0) {
        await writer.write(inputBytes);
      }
      await writer.close();
    } catch (err) {
      try { await writer.abort(err); } catch (_) {}
      throw err;
    }
  })();

  const [result] = await Promise.all([readAll, writeAll]);
  return result;
}

async function inflateRaw(compressedBytes) {
  if (compressedBytes.length === 0) return new Uint8Array(0);
  if (typeof DecompressionStream !== 'undefined') {
    try {
      return await runWebTransformStream(new DecompressionStream('deflate-raw'), compressedBytes);
    } catch (browserErr) {
      // Fall through to Node fallback only if running under Node
      if (typeof process === 'undefined' || !process.versions?.node) {
        throw browserErr;
      }
    }
  }
  const zlib = await import('node:zlib');
  return new Uint8Array(zlib.inflateRawSync(compressedBytes));
}

async function deflateRaw(plainBytes) {
  if (plainBytes.length === 0) return new Uint8Array(0);
  if (typeof CompressionStream !== 'undefined') {
    try {
      return await runWebTransformStream(new CompressionStream('deflate-raw'), plainBytes);
    } catch (_) {
      // Fallback below
    }
  }
  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const zlib = await import('node:zlib');
      return new Uint8Array(zlib.deflateRawSync(plainBytes));
    } catch (_) {
      return null;
    }
  }
  return null;
}

class ZipEntry {
  constructor(name, bytes, method = 0, crc = null, uncompSize = null, modified = true) {
    this.name = name;
    this._bytes = bytes;
    this._method = method;
    this._crc = crc;
    this._uncompSize = uncompSize !== null ? uncompSize : bytes.length;
    this._modified = modified;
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
    this.files[cleanPath] = new ZipEntry(cleanPath, bytes, 0, crc32(bytes), bytes.length, true);
    return this;
  }

  remove(path) {
    const cleanPath = String(path).replace(/^\/+/, '');
    delete this.files[cleanPath];
    return this;
  }

  forEach(cb) {
    for (const [name, entry] of Object.entries(this.files)) {
      cb(name, entry);
    }
  }

  async generateAsync(options = {}) {
    const type = (options.type || 'uint8array').toLowerCase();
    const mimeType = options.mimeType || 'application/zip';
    const compressionPref = (options.compression || 'DEFLATE').toUpperCase();
    const entries = Object.values(this.files).filter(e => !e.dir);
    const { dosTime, dosDate } = getDosDateTime(new Date());

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = textEncoder.encode(entry.name);
      let outBytes;
      let method;
      let crc;
      let uncompSize;

      if (!entry._modified && (entry._method === 0 || entry._method === 8) && entry._crc !== null) {
        // Preserve original archive entry byte-for-byte (media, themes, styles, rels, etc.)
        outBytes = entry._bytes;
        method = entry._method;
        crc = entry._crc >>> 0;
        uncompSize = entry._uncompSize >>> 0;
      } else {
        const plainBytes = entry._method === 0 ? entry._bytes : await entry.async('uint8array');
        crc = crc32(plainBytes);
        uncompSize = plainBytes.length;
        method = 0;
        outBytes = plainBytes;

        if (compressionPref === 'DEFLATE' && plainBytes.length >= 96) {
          const compressed = await deflateRaw(plainBytes);
          if (compressed && compressed.length < plainBytes.length) {
            outBytes = compressed;
            method = 8;
          }
        }
      }

      const compSize = outBytes.length;

      // Local file header (30 bytes + filename)
      const lfh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed (2.0)
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag (no bit-3 descriptor needed)
      lv.setUint16(8, method, true);     // 0 (STORE) or 8 (DEFLATE)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, compSize, true);
      lv.setUint32(22, uncompSize, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);         // extra len
      lfh.set(nameBytes, 30);

      localParts.push(lfh, outBytes);

      // Central directory header (46 bytes + filename)
      const cdh = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true);         // version made by
      cv.setUint16(6, 20, true);         // version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
      cv.setUint16(10, method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, compSize, true);
      cv.setUint32(24, uncompSize, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);         // extra len
      cv.setUint16(32, 0, true);         // comment len
      cv.setUint16(34, 0, true);         // disk number
      cv.setUint16(36, 0, true);         // internal attrs
      cv.setUint32(38, 0, true);         // external attrs
      cv.setUint32(42, offset, true);    // local header offset
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + outBytes.length;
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
    if (bytes.length < 22) {
      throw new Error('Invalid ZIP archive: file too small');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Locate EOCD signature from the end (verifying comment length matches exact EOF)
    let eocdPos = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        const commentLen = view.getUint16(i + 20, true);
        if (i + 22 + commentLen === bytes.length) {
          eocdPos = i;
          break;
        }
      }
    }
    if (eocdPos < 0) throw new Error('Invalid ZIP archive: EOCD signature not found');

    const totalEntries = view.getUint16(eocdPos + 10, true);
    const centralOffset = view.getUint32(eocdPos + 16, true);
    const zip = new MiniJSZip();

    let pos = centralOffset;
    for (let idx = 0; idx < totalEntries; idx++) {
      if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
        throw new Error('Invalid ZIP archive: corrupt Central Directory entry');
      }
      const method = view.getUint16(pos + 10, true);
      const crc = view.getUint32(pos + 16, true);
      const compSize = view.getUint32(pos + 20, true);
      const uncompSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);

      const name = textDecoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

      // Verify local header (even when bit-3 Data Descriptor is set, compSize from CD is authoritative)
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error(`Invalid ZIP archive: corrupt Local File Header for ${name}`);
      }
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      if (dataStart + compSize > bytes.length) {
        throw new Error(`Invalid ZIP archive: truncated entry payload for ${name}`);
      }
      // Copy slice so entry stays independent of caller buffer mutations
      const entryData = bytes.slice(dataStart, dataStart + compSize);

      zip.files[name] = new ZipEntry(name, entryData, method, crc, uncompSize, false);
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
