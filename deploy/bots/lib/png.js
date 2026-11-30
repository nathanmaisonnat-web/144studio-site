'use strict';
// Recadrage automatique d'un PNG, sans dépendance : enlève les bords transparents
// (ou d'un fond uni s'il n'y a pas de transparence). Sert à donner la même taille à tous les logos d'équipes.
// Renvoie le nouveau PNG (RVBA 8 bits), ou null si rien à faire / format non géré (l'image d'origine est alors gardée).
const zlib = require('node:zlib');

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

function lire(buf) {
  if (!Buffer.isBuffer(buf) || !buf.subarray(0, 8).equals(SIGNATURE)) return null;
  let w, h, prof, type, entrelace, plte = null, trns = null; const idat = [];
  for (let o = 8; o + 8 <= buf.length;) {
    const len = buf.readUInt32BE(o), nom = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (nom === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); prof = d[8]; type = d[9]; entrelace = d[12]; }
    else if (nom === 'PLTE') plte = d; else if (nom === 'tRNS') trns = d; else if (nom === 'IDAT') idat.push(d); else if (nom === 'IEND') break;
    o += 12 + len;
  }
  const canaux = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  // 8 bits, ou 1/2/4 bits pour la palette et le gris (logos compacts) ; 16 bits et entrelacé : laissés tels quels
  const compact = prof < 8 && (type === 0 || type === 3) && [1, 2, 4].includes(prof);
  if ((prof !== 8 && !compact) || !canaux || entrelace || !w || !h || w * h > 16e6) return null;
  const bpp = compact ? 1 : canaux, ligne = compact ? Math.ceil(w * prof / 8) : w * canaux, raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(ligne * h);
  if (raw.length < (ligne + 1) * h) return null;
  for (let y = 0; y < h; y++) { // défiltrage
    const f = raw[y * (ligne + 1)], s = y * (ligne + 1) + 1, cur = y * ligne, prev = cur - ligne;
    for (let x = 0; x < ligne; x++) {
      const a = x >= bpp ? px[cur + x - bpp] : 0, b = y ? px[prev + x] : 0, c = x >= bpp && y ? px[prev + x - bpp] : 0;
      let v = raw[s + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[cur + x] = v & 255;
    }
  }
  const t16 = k => (trns && trns.length >= k * 2 + 2 ? trns.readUInt16BE(k * 2) : -1);
  const echantillon = (x, y) => { const b = px[y * ligne + ((x * prof) >> 3)], dec = 8 - prof - ((x * prof) & 7); return (b >> dec) & ((1 << prof) - 1); };
  const rgba = (x, y) => { // tout ramené en RVBA
    if (compact) {
      const k = echantillon(x, y);
      if (type === 0) { const g = Math.round(k * 255 / ((1 << prof) - 1)); return [g, g, g, t16(0) === k ? 0 : 255]; }
      return plte && k * 3 + 2 < plte.length ? [plte[k * 3], plte[k * 3 + 1], plte[k * 3 + 2], trns && k < trns.length ? trns[k] : 255] : [0, 0, 0, 255];
    }
    const i = (y * w + x) * bpp;
    if (type === 6) return [px[i], px[i + 1], px[i + 2], px[i + 3]];
    if (type === 4) return [px[i], px[i], px[i], px[i + 1]];
    if (type === 2) return [px[i], px[i + 1], px[i + 2], t16(0) === px[i] && t16(1) === px[i + 1] && t16(2) === px[i + 2] ? 0 : 255];
    if (type === 0) return [px[i], px[i], px[i], t16(0) === px[i] ? 0 : 255];
    const k = px[i];
    return plte && k * 3 + 2 < plte.length ? [plte[k * 3], plte[k * 3 + 1], plte[k * 3 + 2], trns && k < trns.length ? trns[k] : 255] : [0, 0, 0, 255];
  };
  return { w, h, rgba, transparence: type === 6 || type === 4 || !!trns };
}

function ecrire(w, h, pixel) {
  const brut = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = pixel(x, y), o = y * (w * 4 + 1) + 1 + x * 4;
    brut[o] = p[0]; brut[o + 1] = p[1]; brut[o + 2] = p[2]; brut[o + 3] = p[3];
  }
  const morceau = (t, d) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t, 'latin1'), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
    return Buffer.concat([l, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, morceau('IHDR', ihdr), morceau('IDAT', zlib.deflateSync(brut, { level: 9 })), morceau('IEND', Buffer.alloc(0))]);
}

function rognerPng(buf) {
  const img = lire(buf); if (!img) return null;
  const { w, h, rgba, transparence } = img, fond = rgba(0, 0);
  const plein = transparence
    ? (x, y) => rgba(x, y)[3] > 8
    : (x, y) => { const p = rgba(x, y); return Math.abs(p[0] - fond[0]) + Math.abs(p[1] - fond[1]) + Math.abs(p[2] - fond[2]) > 30; };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (plein(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; // image vide
  const nw = x1 - x0 + 1, nh = y1 - y0 + 1;
  if (nw * nh > w * h * 0.97) return null; // presque pas de marge : inutile
  return ecrire(nw, nh, (x, y) => rgba(x0 + x, y0 + y));
}

module.exports = { rognerPng, lirePng: lire };
