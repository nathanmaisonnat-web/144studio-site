'use strict';
// Recadrage des logos d'équipes (lib/png.js) : node --test deploy/bots/test/
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const { rognerPng, lirePng } = require('../lib/png');

// petit encodeur PNG pour les tests (filtre « Sub » sur chaque ligne, pour vérifier le défiltrage)
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const morceau = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
function png({ w, h, prof, type, lignes, plte, trns }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = prof; ihdr[9] = type;
  const bpp = Math.max(1, ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type] * prof) >> 3);
  const raw = Buffer.concat(lignes.map(l => { const f = Buffer.from(l); for (let x = f.length - 1; x >= bpp; x--) f[x] = (f[x] - f[x - bpp]) & 255; return Buffer.concat([Buffer.from([1]), f]); }));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), morceau('IHDR', ihdr), ...(plte ? [morceau('PLTE', plte)] : []), ...(trns ? [morceau('tRNS', trns)] : []),
    morceau('IDAT', zlib.deflateSync(raw)), morceau('IEND', Buffer.alloc(0))]);
}
const taille = b => { const i = lirePng(b); return [i.w, i.h]; };

test('logo RVBA avec marges transparentes : recadré au plus juste', () => {
  const w = 40, h = 20, lignes = [];
  for (let y = 0; y < h; y++) { const l = Buffer.alloc(w * 4); for (let x = 0; x < w; x++) if (x >= 10 && x < 30 && y >= 5 && y < 12) l.set([255, 31, 73, 255], x * 4); lignes.push(l); }
  const out = rognerPng(png({ w, h, prof: 8, type: 6, lignes }));
  assert.deepStrictEqual(taille(out), [20, 7]);
  assert.deepStrictEqual(lirePng(out).rgba(0, 0), [255, 31, 73, 255]);
});

test('logo en palette 4 bits avec transparence : recadré', () => {
  const w = 16, h = 8, lignes = [];
  for (let y = 0; y < h; y++) { const l = Buffer.alloc(w / 2); for (let x = 0; x < w; x++) { const k = x >= 4 && x < 9 && y >= 2 && y < 5 ? 1 : 0; l[x >> 1] |= k << (x & 1 ? 0 : 4); } lignes.push(l); }
  const out = rognerPng(png({ w, h, prof: 4, type: 3, lignes, plte: Buffer.from([0, 0, 0, 255, 255, 255]), trns: Buffer.from([0]) }));
  assert.deepStrictEqual(taille(out), [5, 3]);
  assert.deepStrictEqual(lirePng(out).rgba(0, 0), [255, 255, 255, 255]);
});

test('logo sans transparence sur fond uni : le fond est enlevé', () => {
  const w = 30, h = 30, lignes = [];
  for (let y = 0; y < h; y++) { const l = Buffer.alloc(w * 3, 255); for (let x = 0; x < w; x++) if (x >= 3 && x < 13 && y >= 20 && y < 25) l.set([17, 17, 17], x * 3); lignes.push(l); }
  assert.deepStrictEqual(taille(rognerPng(png({ w, h, prof: 8, type: 2, lignes }))), [10, 5]);
});

test('rien à recadrer, image vide ou pas un PNG : on garde l’original', () => {
  const plein = png({ w: 4, h: 4, prof: 8, type: 6, lignes: Array.from({ length: 4 }, () => Buffer.alloc(16, 200)) });
  assert.strictEqual(rognerPng(plein), null);
  assert.strictEqual(rognerPng(png({ w: 4, h: 4, prof: 8, type: 6, lignes: Array.from({ length: 4 }, () => Buffer.alloc(16)) })), null);
  assert.strictEqual(rognerPng(Buffer.from('ffd8ffe000104a464946', 'hex')), null);
});
