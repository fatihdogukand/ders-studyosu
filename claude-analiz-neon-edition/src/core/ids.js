const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

let _uidSeq = 0;

export function uid(prefix = 'id') {
  _uidSeq = (_uidSeq + 1) % 100000;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${_uidSeq.toString(36)}_${rand}`;
}

export function compareKeys(a = '', b = '') {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function toDigitIndex(ch) {
  const idx = DIGITS.indexOf(ch);
  return idx >= 0 ? idx : 0;
}

function midpoint(a, b) {
  let out = '';
  let i = 0;
  let upperOpen = !b;

  while (i < 64) {
    const ca = i < a.length ? toDigitIndex(a[i]) : 0;
    const cb = upperOpen ? BASE : (i < b.length ? toDigitIndex(b[i]) : BASE);

    if (ca === cb) {
      out += DIGITS[ca];
      i += 1;
      continue;
    }

    if (cb - ca > 1) {
      const mid = Math.floor((ca + cb) / 2);
      return out + DIGITS[mid];
    }

    // cb - ca === 1: emit lower digit and open upper bound for subsequent positions
    out += DIGITS[ca];
    upperOpen = true;
    i += 1;
  }

  return `${out}V`;
}

function incrementKey(a) {
  const arr = a.split('').map(toDigitIndex);
  for (let i = arr.length - 1; i >= 0; i -= 1) {
    if (arr[i] < BASE - 1) {
      arr[i] += 1;
      return arr.map((n) => DIGITS[n]).join('');
    }
    arr[i] = 0;
  }
  return `${a}V`;
}

export function keyBetween(a = '', b = '') {
  const left = typeof a === 'string' ? a : '';
  const right = typeof b === 'string' ? b : '';

  if (!left && !right) return 'b00011';
  if (!left) return midpoint('', right);
  if (!right) return incrementKey(left);
  if (left >= right) return incrementKey(left);
  return midpoint(left, right);
}

export function generateInitialKeys(count) {
  const keys = [];
  let prev = '';
  for (let i = 0; i < count; i += 1) {
    const k = prev ? keyBetween(prev, '') : 'b00011';
    keys.push(k);
    prev = k;
  }
  return keys;
}
