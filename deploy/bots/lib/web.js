'use strict';
// Outils HTTP communs : corps de requête, réponses JSON, cookies, adresse du visiteur
const fs = require('node:fs');
const path = require('node:path');

function lireCorps(req, max = 100000) {
  return new Promise((resolve, reject) => {
    const morceaux = []; let taille = 0;
    req.on('data', c => {
      taille += c.length;
      if (taille > max) { reject(Object.assign(new Error('Fichier trop lourd.'), { status: 413 })); req.destroy(); return; }
      morceaux.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(morceaux)));
    req.on('error', reject);
  });
}
async function lireJson(req, max) {
  const brut = await lireCorps(req, max);
  if (!brut.length) return {};
  try { return JSON.parse(brut.toString('utf8')); } catch { throw Object.assign(new Error('Demande illisible.'), { status: 400 }); }
}

function envoyer(res, code, type, corps, entetes = {}) {
  if (res.headersSent) return;
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...entetes });
  res.end(corps);
}
const json = (res, code, obj, entetes) => envoyer(res, code, 'application/json; charset=utf-8', JSON.stringify(obj), entetes);
function rediriger(res, url, entetes = {}) {
  if (res.headersSent) return;
  res.writeHead(302, { Location: url, 'Cache-Control': 'no-store', ...entetes });
  res.end();
}

function cookies(req) {
  const out = {};
  for (const morceau of String(req.headers.cookie || '').split(';')) {
    const i = morceau.indexOf('='); if (i < 1) continue;
    const k = morceau.slice(0, i).trim();
    try { out[k] = decodeURIComponent(morceau.slice(i + 1).trim()); } catch { out[k] = morceau.slice(i + 1).trim(); }
  }
  return out;
}

// nginx transmet l'adresse réelle dans X-Real-IP
const ipClient = req => String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
function envoyerImage(res, fichier) {
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fichier).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(fichier).pipe(res);
}

// Limite simple : n envois par fenêtre et par clé (adresse IP, site…)
function limiteur(n, fenetreMs) {
  const vus = new Map();
  return cle => {
    const now = Date.now();
    const l = (vus.get(cle) || []).filter(t => t > now - fenetreMs);
    if (l.length >= n) { vus.set(cle, l); return false; }
    l.push(now); vus.set(cle, l);
    if (vus.size > 5000) for (const [k, v] of vus) if (!v.some(t => t > now - fenetreMs)) vus.delete(k);
    return true;
  };
}

module.exports = { lireCorps, lireJson, envoyer, json, rediriger, cookies, ipClient, envoyerImage, limiteur };
