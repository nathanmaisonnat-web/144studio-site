'use strict';
// =====================================================================================================
// 144Hz — bot partagé de 144 Studio, pour les sites clients qui n'ont pas leur propre bot.
// Un site appelle l'API avec sa clé (Authorization: Bearer …) :
//   POST /api/144hz/code           { a, serveur?, nom?, duree? }  → envoie un code à 6 chiffres en MP, renvoie { id }
//   POST /api/144hz/code/verifier  { id, code }                   → { ok, utilisateur: { id, pseudo } }
//   POST /api/144hz/mp             { a, serveur?, texte, titre? } → envoie un message privé
//   GET  /api/144hz/etat                                          → bot connecté ou non (public)
// « a » = identifiant Discord, ou nom d'utilisateur + « serveur » (identifiant d'un serveur où 144Hz et la personne sont).
// Clés : node main.js cle <nom-du-site> (affichée une seule fois, seule son empreinte est gardée).
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Fichier } = require('../lib/store');
const web = require('../lib/web');

const VERT = 0xB8FF3B;
const sha256 = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const erreur = (status, message) => Object.assign(new Error(message), { status });
const ID = /^\d{17,20}$/;

function fichierCles(dossier) { return new Fichier(path.join(dossier, '144hz-cles.json'), { sites: {} }); }

function creerCle(dossier, nom) {
  nom = String(nom || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
  if (!nom) throw new Error('Nom du site manquant (lettres, chiffres et tirets).');
  const f = fichierCles(dossier);
  const cle = `144hz_${nom}_${crypto.randomBytes(24).toString('base64url')}`;
  f.data.sites[nom] = { hash: sha256(cle), cree: Date.now() };
  f.save();
  return cle;
}

function creerHz({ bot, dossier }) {
  // clés relues quand le fichier change (une clé créée avec « node main.js cle » marche sans redémarrer)
  let cles = fichierCles(dossier), vu = 0;
  const lesCles = () => {
    let m = 0; try { m = fs.statSync(cles.chemin).mtimeMs; } catch {}
    if (m !== vu) { vu = m; cles = fichierCles(dossier); }
    return cles.data.sites || {};
  };
  const codes = new Map(); // id → { hash, exp, essais, user, site }
  const parSite = web.limiteur(60, 10 * 60e3), parPersonne = web.limiteur(5, 10 * 60e3);

  function site(req) {
    const m = /^Bearer\s+(\S{20,200})$/.exec(String(req.headers.authorization || ''));
    if (!m) return null;
    const h = Buffer.from(sha256(m[1]));
    for (const [nom, x] of Object.entries(lesCles())) {
      const ref = Buffer.from(String(x.hash || ''));
      if (ref.length === h.length && crypto.timingSafeEqual(ref, h)) return nom;
    }
    return null;
  }

  async function destinataire(a, serveur) {
    a = String(a || '').trim();
    if (ID.test(a)) return { id: a, pseudo: '' };
    if (!a) throw erreur(400, '« a » manquant : identifiant Discord ou nom d’utilisateur.');
    if (!ID.test(String(serveur || ''))) throw erreur(400, 'Avec un nom d’utilisateur, indique aussi « serveur » (identifiant du serveur Discord).');
    const l = await bot.rest('GET', `/guilds/${serveur}/members/search?query=${encodeURIComponent(a)}&limit=10`).catch(() => null);
    const m = (l || []).find(x => x.user.username.toLowerCase() === a.toLowerCase());
    if (!m) throw erreur(404, 'Personne introuvable sur ce serveur (ou 144Hz n’y est pas invité).');
    return { id: m.user.id, pseudo: m.user.username };
  }

  async function mp(id, message) {
    const ok = await bot.mp(id, message).catch(err => { throw erreur(502, `Discord a refusé le message (${err.message}).`); });
    if (!ok) throw erreur(409, 'Cette personne n’accepte pas les messages privés (ou n’a aucun serveur en commun avec 144Hz).');
  }

  return {
    nom: '144Hz',
    async routes(req, res, p) {
      if (!p.startsWith('/api/144hz/')) return false;
      if (p === '/api/144hz/etat') {
        web.json(res, 200, { ok: true, bot: bot && bot.user ? bot.user.username : null, pret: !!(bot && bot.pret), enLigne: !!(bot && bot.gatewayActive) });
        return true;
      }
      if (req.method !== 'POST') { web.json(res, 405, { error: 'Méthode non autorisée.' }); return true; }
      const nomSite = site(req);
      if (!nomSite) { web.json(res, 401, { error: 'Clé du site manquante ou invalide.' }); return true; }
      if (!bot || !bot.pret) { web.json(res, 503, { error: '144Hz n’est pas connecté à Discord pour l’instant.' }); return true; }
      try {
        const b = await web.lireJson(req, 20000);
        if (p === '/api/144hz/code') {
          if (!parSite(nomSite)) throw erreur(429, 'Trop de codes envoyés par ce site, réessaie dans quelques minutes.');
          const qui = await destinataire(b.a, b.serveur);
          if (!parPersonne(qui.id)) throw erreur(429, 'Trop de codes envoyés à cette personne, réessaie dans quelques minutes.');
          const duree = Math.min(30, Math.max(1, Math.floor(Number(b.duree) || 10)));
          const libelle = String(b.nom || nomSite).replace(/\s+/g, ' ').trim().slice(0, 60);
          const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
          await mp(qui.id, { embeds: [{ color: VERT, title: `🔐 Code de connexion · ${libelle}`.slice(0, 256),
            description: `Ton code : **${code}**\nValable ${duree} minute${duree > 1 ? 's' : ''}.\n\nSi tu n’as rien demandé, ignore simplement ce message.`,
            footer: { text: '144Hz · 144 Studio' }, timestamp: new Date().toISOString() }] });
          for (const [k, x] of codes) if (x.exp < Date.now()) codes.delete(k);
          const id = crypto.randomBytes(12).toString('hex');
          codes.set(id, { hash: sha256(code), exp: Date.now() + duree * 60e3, essais: 0, user: qui, site: nomSite });
          web.json(res, 200, { ok: true, id, expire: Date.now() + duree * 60e3 });
          return true;
        }
        if (p === '/api/144hz/code/verifier') {
          const x = codes.get(String(b.id || ''));
          if (!x || x.site !== nomSite || x.exp < Date.now()) { codes.delete(String(b.id || '')); throw erreur(400, 'Code expiré : redemande-en un.'); }
          const bon = crypto.timingSafeEqual(Buffer.from(x.hash), Buffer.from(sha256(String(b.code || '').replace(/\s/g, ''))));
          if (!bon) {
            if (++x.essais >= 5) codes.delete(String(b.id));
            web.json(res, 200, { ok: false, error: x.essais >= 5 ? 'Trop d’essais : redemande un code.' : 'Code incorrect.' });
            return true;
          }
          codes.delete(String(b.id));
          web.json(res, 200, { ok: true, utilisateur: { id: x.user.id, pseudo: x.user.pseudo } });
          return true;
        }
        if (p === '/api/144hz/mp') {
          if (!parSite(nomSite)) throw erreur(429, 'Trop de messages envoyés par ce site, réessaie dans quelques minutes.');
          const texte = String(b.texte || '').trim().slice(0, 3500);
          if (!texte) throw erreur(400, '« texte » manquant.');
          const qui = await destinataire(b.a, b.serveur);
          const titre = String(b.titre || '').trim().slice(0, 200);
          await mp(qui.id, titre
            ? { embeds: [{ color: VERT, title: titre, description: texte, footer: { text: `144Hz · ${nomSite}` }, timestamp: new Date().toISOString() }] }
            : { content: texte.slice(0, 2000), allowed_mentions: { parse: [] } });
          web.json(res, 200, { ok: true });
          return true;
        }
        web.json(res, 404, { error: 'Introuvable' });
      } catch (err) {
        if (!err.status) console.error('[144Hz]', err.message);
        web.json(res, err.status || 500, { error: err.status ? err.message : 'Erreur côté 144Hz.' });
      }
      return true;
    },
    commandes: () => [],
    interaction: () => null,
  };
}

module.exports = { creerHz, creerCle };
