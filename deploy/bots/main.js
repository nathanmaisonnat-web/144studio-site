#!/usr/bin/env node
'use strict';
// =====================================================================================================
// Bots de 144 Studio — programme à part, indépendant d'EDS Bot.
//   • 144Hz : bot partagé, pour les sites clients qui n'ont pas leur propre bot (codes, messages privés).
//   • Aero CC Design : bot dédié de Corentin (devis designedbyc.fr, tickets, panel).
//     Sans jeton Aero CC Design, c'est 144Hz qui s'en charge (AEROCC_GUILD_ID obligatoire dans ce cas).
// Réglages : /etc/144studio-bots.env ; données : /var/lib/144studio-bots ; écoute sur 127.0.0.1:3145 (derrière Nginx).
// Commandes : node main.js               → lance les bots
//             node main.js brancher      → déclare les adresses des interactions chez Discord, affiche les liens d'invitation
//             node main.js importer DIR  → reprend les données Aero CC gardées par EDS Bot (sans rien y toucher)
//             node main.js cle SITE      → crée une clé d'accès à 144Hz pour un site
// =====================================================================================================
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Bot } = require('./lib/discord');
const web = require('./lib/web');
const { creerAerocc, importerDepuisEds } = require('./sites/aerocc');
const { creerHz, creerCle } = require('./sites/hz');
const { creerNotes } = require('./sites/notes');

const pause = ms => new Promise(r => setTimeout(r, ms));

// Réglages : variables d'environnement (service systemd), sinon le fichier lu ici (commandes lancées à la main)
function chargerEnv(fichier) {
  let brut; try { brut = fs.readFileSync(fichier, 'utf8'); } catch { return; }
  for (const ligne of brut.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(ligne);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
chargerEnv(process.env.BOTS_ENV || '/etc/144studio-bots.env');
const env = process.env;
const DATA = env.BOTS_DATA || env.STATE_DIRECTORY || '/var/lib/144studio-bots';
const PORT = Number(env.BOTS_PORT || 3145);
const HOTE = env.BOTS_HOST || '127.0.0.1';
const SITE_ACC = (env.AEROCC_SITE_URL || 'https://designedbyc.fr').replace(/\/$/, '');
const SITE_144 = (env.HZ_SITE_URL || 'https://144studio.fr').replace(/\/$/, '');

// ---------- bots et sites ----------
const hz = env.HZ_TOKEN ? new Bot({ nom: '144Hz', token: env.HZ_TOKEN, secret: env.HZ_CLIENT_SECRET || '',
  route: '/api/144hz/discord', urlPublique: `${SITE_144}/api/144hz/discord`, activite: env.HZ_STATUT || 'Bot de 144 Studio' }) : null;
const acc = env.AEROCC_TOKEN ? new Bot({ nom: 'Aero CC Design', token: env.AEROCC_TOKEN, secret: env.AEROCC_CLIENT_SECRET || '',
  route: '/api/aerocc/discord', urlPublique: `${SITE_ACC}/api/aerocc/discord`, activite: env.AEROCC_STATUT || 'Livrées LMU sur commande',
  membres: !/^(off|non|0)$/i.test(env.AEROCC_BIENVENUE || '') }) : null; // arrivées : pour mentionner chaque nouveau membre
const bots = [hz, acc].filter(Boolean);

function creerModules() {
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const botAcc = acc || hz;
  const modules = [creerAerocc({ bot: botAcc, dedie: !!acc, dossier: DATA, env }), creerHz({ bot: hz, dossier: DATA })];
  if (botAcc) botAcc.modules.push(modules[0]);
  if (hz) hz.modules.push(modules[1]);
  return modules;
}

// ---------- interactions Discord (commandes, boutons) reçues en HTTP ----------
async function interactions(bot, req, res) {
  const brut = await web.lireCorps(req, 200000);
  if (!bot.pret) return web.json(res, 503, { error: 'bot pas encore connecté' });
  if (!bot.verifier(req.headers, brut)) return web.json(res, 401, { error: 'signature invalide' });
  let i; try { i = JSON.parse(brut.toString('utf8')); } catch { return web.json(res, 400, { error: 'illisible' }); }
  if (i.type === 1) return web.json(res, 200, { type: 1 }); // vérification de l'adresse par Discord
  let r = null;
  for (const m of bot.modules) { r = await m.interaction(i); if (r) break; }
  if (!r) return web.json(res, 200, { type: 4, data: { content: 'Commande inconnue.', flags: 64 } });
  if (!r.ensuite) return web.json(res, 200, r);
  // réponse en deux temps : « réfléchit… » tout de suite, puis le vrai message
  web.json(res, 200, { type: 5, data: { flags: 64 } });
  try {
    await bot.suivre(i.token, await r.ensuite());
  } catch (err) {
    console.error(`[${bot.nom}] interaction :`, err.message);
    await bot.suivre(i.token, { content: 'Erreur côté bot, réessaie dans un instant.' }).catch(() => {});
  }
}

async function installerCommandes(bot, seulement) {
  for (const g of seulement ? [seulement] : [...bot.guilds]) {
    const cmds = bot.modules.flatMap(m => m.commandes(g));
    try { await bot.rest('PUT', `/applications/${bot.app.id}/guilds/${g}/commands`, cmds); }
    catch (err) { console.error(`[${bot.nom}] commandes sur ${g} :`, err.message); }
  }
}

async function lancer(bot) {
  for (let essai = 0; ; essai++) {
    try { await bot.demarrer(); break; }
    catch (err) {
      console.error(`[${bot.nom}] connexion à Discord impossible : ${err.message}${err.status === 401 ? ' (jeton refusé : vérifie-le dans /etc/144studio-bots.env)' : ''}`);
      await pause(Math.min(300, 15 * 2 ** essai) * 1000);
    }
  }
  bot.on('serveurAjoute', g => { console.log(`[${bot.nom}] invité sur un nouveau serveur (${g.id})`); return installerCommandes(bot, g.id); });
  await installerCommandes(bot);
  for (const m of bot.modules) if (m.pret) m.pret();
  setInterval(() => bot.rafraichirServeurs().catch(() => {}), 10 * 60e3).unref();
}

function servir() {
  process.on('unhandledRejection', err => console.error('Erreur non gérée :', err && err.message ? err.message : err));
  const modules = creerModules();
  const serveur = http.createServer(async (req, res) => {
    let p;
    try { p = new URL(req.url, 'http://local').pathname; } catch { return web.json(res, 400, { error: 'Adresse invalide.' }); }
    try {
      for (const b of bots) if (p === b.route) {
        if (req.method !== 'POST') return web.json(res, 405, { error: 'Méthode non autorisée.' });
        return await interactions(b, req, res);
      }
      for (const m of modules) if (await m.routes(req, res, p)) return;
      web.json(res, 404, { error: 'Introuvable' });
    } catch (err) {
      console.error('Requête', p, ':', err.message);
      web.json(res, err.status || 500, { error: err.status ? err.message : 'Erreur du serveur.' });
    }
  });
  serveur.listen(PORT, HOTE, () => console.log(`Bots 144 Studio à l'écoute sur ${HOTE}:${PORT} (${bots.map(b => b.nom).join(', ') || 'aucun jeton : site Aero CC sans Discord'})`));
  // notes de mise à jour (deploy/bots/notes/) : postées par 144Hz une fois connecté
  const notes = creerNotes({ bot: hz, dossierNotes: path.join(__dirname, 'notes'), dossier: DATA });
  for (const b of bots) lancer(b).then(() => { if (b === hz) notes.demarrer(); });
  surveillerMiseAJour();
}

// Après une mise à jour du dépôt (git pull toutes les 2 min), le programme se relance tout seul (systemd le redémarre).
function surveillerMiseAJour() {
  const empreinte = () => {
    let max = 0;
    const parcourir = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, f.name);
      if (f.isDirectory() && f.name !== 'node_modules' && f.name !== 'test') parcourir(full);
      else if (f.name.endsWith('.js')) max = Math.max(max, fs.statSync(full).mtimeMs);
    } };
    try { parcourir(__dirname); } catch {}
    return max;
  };
  const depart = empreinte();
  setInterval(() => {
    if (empreinte() !== depart) { console.log('Nouvelle version des bots : redémarrage.'); setTimeout(() => process.exit(0), 3000); }
  }, 60e3).unref();
}

// ---------- commandes d'installation ----------
async function brancher() {
  if (!bots.length) { console.log('Aucun jeton dans /etc/144studio-bots.env : rien à brancher.'); return; }
  for (const b of bots) {
    try { await b.demarrer({ gateway: false }); } catch (err) { console.log(`✗ ${b.nom} : jeton refusé ou Discord injoignable (${err.message}).`); process.exitCode = 1; continue; }
    try {
      await b.rest('PATCH', '/applications/@me', { interactions_endpoint_url: b.urlPublique });
      console.log(`✓ ${b.nom} (${b.user.username}) : interactions branchées sur ${b.urlPublique}`);
    } catch (err) {
      console.log(`✗ ${b.nom} : Discord n'a pas validé ${b.urlPublique} (${err.message}). Le service tourne-t-il ? (systemctl status 144studio-bots)`);
      process.exitCode = 1;
    }
    const pourAcc = b === (acc || hz); // c'est ce bot qui gère les tickets Aero CC
    const perms = pourAcc ? 117777 : 84992;
    console.log(`   Lien pour l'inviter : https://discord.com/oauth2/authorize?client_id=${b.app.id}&scope=bot+applications.commands&permissions=${perms}`);
    console.log(`   Serveurs où il est déjà : ${b.guilds.size}`);
    if (pourAcc) {
      console.log(`   Connexion au panel de Corentin : ${b.secret ? 'secret OK' : (b === acc ? 'AEROCC' : 'HZ') + '_CLIENT_SECRET manquant'} ; adresse à déclarer dans le portail Discord`);
      console.log(`   (OAuth2 → Redirects) : ${SITE_ACC}/api/aerocc/admin/discord/retour`);
    }
  }
  process.exit();
}

const [cmd, arg] = process.argv.slice(2);
if (!cmd) servir();
else if (cmd === 'brancher') brancher();
else if (cmd === 'importer') {
  const source = arg || '/root/eds-bot';
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const b = importerDepuisEds(source, DATA);
  console.log(`Repris depuis ${source} : ${b.demandes} demande(s), ${b.sessions} session(s) du panel, ${b.invitations} invitation(s), contenu ${b.contenu ? 'copié' : 'déjà présent ou absent'}, ${b.photos} photo(s).`);
} else if (cmd === 'cle') {
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const cle = creerCle(DATA, arg);
  console.log(`Clé 144Hz pour « ${arg} » (à garder, elle ne sera plus affichée) :\n${cle}`);
} else { console.log('Commandes : (rien) | brancher | importer [dossier EDS Bot] | cle <site>'); process.exitCode = 1; }
