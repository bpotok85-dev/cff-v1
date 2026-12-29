import { canonicalJSON } from "../core/util.js";

export const CHECKSUM_NOTE = "Detects accidental corruption only. It does not prove who created the file or that nobody edited it.";
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** SHA-256 through Web Crypto. Plain-HTTP pages have no Web Crypto, so an equivalent runs there. */
export async function sha256(text) {
  const bytes = new TextEncoder().encode(text), subtle = globalThis.crypto?.subtle;
  return subtle ? hex(await subtle.digest("SHA-256", bytes)) : hex(sha256Fallback(bytes));
}

/** Checksum of everything in the file except the integrity block. */
export function packageChecksum(pkg) {
  const { integrity, ...rest } = pkg;
  return sha256(canonicalJSON(rest));
}

export function sha256Fallback(bytes) {
  const K = [], H = [];
  for (let n = 2, i = 0; i < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    const frac = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
    if (i < 8) H.push(frac(Math.sqrt(n)));
    K.push(frac(Math.cbrt(n)));
    i++;
  }
  const len = bytes.length, total = ((len + 9 + 63) >> 6) << 6, m = new Uint8Array(total), view = new DataView(m.buffer), w = new Int32Array(64);
  m.set(bytes); m[len] = 0x80;
  view.setUint32(total - 8, Math.floor(len / 536870912)); view.setUint32(total - 4, (len << 3) >>> 0);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = (w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  const out = new DataView(new ArrayBuffer(32));
  H.forEach((v, i) => out.setInt32(i * 4, v));
  return out.buffer;
}
