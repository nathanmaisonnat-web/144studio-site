'use strict';
// Tests de bout en bout avec un faux Discord local : node --test deploy/bots/test/
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const MAIN = path.join(__dirname, '..', 'main.js');
const GUILD = '200000000000000001', CORENTIN = '300000000000000001', CLIENT = '300000000000000002', NATHAN = '300000000000000003';
const APPS = {
  'Bot jeton-acc': { id: '100000000000000001', name: 'Aero CC Design', cles: crypto.generateKeyPairSync('ed25519') },
  'Bot jeton-hz': { id: '100000000000000002', name: '144Hz', cles: crypto.generateKeyPairSync('ed25519') },
};
const brute = k => k.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');

// ---------- faux Discord ----------
const journal = []; // { app, methode, chemin, corps }
const salons = new Map([['500000000000000001', { id: '500000000000000001', type: 0, name: 'general', position: 0, guild_id: GUILD, permission_overwrites: [] }],
  ['1549493179223515260', { id: '1549493179223515260', type: 0, name: 'arrivées', position: 1, guild_id: GUILD, permission_overwrites: [] }],
  ['1549494781090988152', { id: '1549494781090988152', type: 0, name: 'livrées', position: 2, guild_id: GUILD, permission_overwrites: [] }]]);
let n = 600000000000000000n;
const nouvelId = () => String(++n);
const fauxDiscord = http.createServer((req, res) => {
  let brut = '';
  req.on('data', c => (brut += c));
  req.on('end', () => {
    const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/^\/api\/v10/, '');
    const app = APPS[req.headers.authorization];
    let corps = null; try { corps = brut ? JSON.parse(brut) : null; } catch { corps = brut; }
    journal.push({ app: app && app.name, methode: req.method, chemin: p, corps });
    const r = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (p === '/oauth2/token') { const c = new URLSearchParams(brut).get('code'); return r(200, c === 'bon-code' ? { access_token: 'acces-nathan' } : c === 'code-usurpateur' ? { access_token: 'acces-usurpateur' } : { error: 'invalid_grant' }); }
    if (p === '/users/@me' && req.headers.authorization === 'Bearer acces-nathan') return r(200, { id: NATHAN, username: 'arcadia7736', global_name: 'Nathan' });
    // quelqu'un qui a repris le nom d'utilisateur de Nathan (autre compte Discord)
    if (p === '/users/@me' && req.headers.authorization === 'Bearer acces-usurpateur') return r(200, { id: '300000000000000099', username: 'arcadia7736', global_name: 'Faux' });
    if (!app) return r(401, { message: '401: Unauthorized', code: 0 });
    if (p === '/applications/@me' && req.method === 'GET') return r(200, { id: app.id, name: app.name, verify_key: brute(app.cles.publicKey) });
    if (p === '/applications/@me' && req.method === 'PATCH') return r(200, { id: app.id });
    if (p === '/users/@me') return r(200, { id: app.id, username: app.name.toLowerCase().replace(/ /g, '') });
    if (p.startsWith('/users/@me/guilds')) return r(200, app.name === 'Aero CC Design' ? [{ id: GUILD, name: 'Aero CC' }] : []);
    if (/^\/applications\/\d+\/guilds\/\d+\/commands$/.test(p)) return r(200, corps);
    if (p === `/guilds/${GUILD}`) return r(200, { id: GUILD, owner_id: CORENTIN, roles: [{ id: GUILD, name: '@everyone' }], rules_channel_id: null, system_channel_id: '500000000000000001' });
    if (p === `/guilds/${GUILD}/members/${CORENTIN}`) return r(200, { user: { id: CORENTIN, username: 'aero_cc' }, roles: [] });
    if (p === `/guilds/${GUILD}/members/search`) return r(200, u.searchParams.get('query') === 'client1' ? [{ user: { id: CLIENT, username: 'client1' }, roles: [] }] : []);
    if (p === `/guilds/${GUILD}/channels` && req.method === 'GET') return r(200, [...salons.values()]);
    if (p === `/guilds/${GUILD}/channels` && req.method === 'POST') { const s = { id: nouvelId(), guild_id: GUILD, position: 9, ...corps }; salons.set(s.id, s); return r(201, s); }
    let m;
    if ((m = /^\/channels\/(\d+)$/.exec(p))) {
      if (!salons.has(m[1])) return r(404, { message: 'Unknown Channel', code: 10003 });
      if (req.method === 'DELETE') { const s = salons.get(m[1]); salons.delete(m[1]); return r(200, s); }
      if (req.method === 'PATCH') { const s = salons.get(m[1]); if (corps.name) s.name = String(corps.name).toLowerCase(); return r(200, s); }
      return r(200, salons.get(m[1]));
    }
    if ((m = /^\/channels\/(\d+)\/invites$/.exec(p))) return r(200, { code: 'corentin' });
    if ((m = /^\/channels\/([\w-]+)\/messages$/.exec(p))) return r(200, { id: nouvelId(), channel_id: m[1], ...corps });
    if (p === '/users/@me/channels') return r(200, { id: `dm-${corps.recipient_id}` });
    if (/^\/webhooks\/\d+\/[^/]+\/messages\/@original$/.test(p)) return r(200, corps);
    r(404, { message: 'inconnu ' + p, code: 0 });
  });
});

// ---------- outils ----------
let base, proc, data;
const appel = (chemin, { methode = 'GET', corps, entetes = {} } = {}) => fetch(base + chemin, {
  method: methode, redirect: 'manual', headers: { ...(corps !== undefined ? { 'Content-Type': 'application/json' } : {}), 'X-Real-IP': '203.0.113.7', ...entetes },
  body: corps !== undefined ? (typeof corps === 'string' ? corps : JSON.stringify(corps)) : undefined,
});
function signer(app, corps, falsifier) {
  const ts = String(Math.floor(Date.now() / 1000)), brut = JSON.stringify(corps);
  const sig = crypto.sign(null, Buffer.from(ts + brut + (falsifier ? 'x' : '')), app.cles.privateKey).toString('hex');
  return { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts, 'Content-Type': 'application/json' };
}
const interaction = (app, route, corps, falsifier) => fetch(base + route, { method: 'POST', headers: signer(app, corps, falsifier), body: JSON.stringify(corps) });
const attendre = async (cond, ms = 5000) => { const fin = Date.now() + ms; while (Date.now() < fin) { const v = cond(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } throw new Error('délai dépassé'); };
const membre = (id, username, perms = '0') => ({ user: { id, username, global_name: null }, nick: null, roles: [], permissions: perms });
const ACC = APPS['Bot jeton-acc'], HZ = APPS['Bot jeton-hz'];

test.before(async () => {
  await new Promise(r => fauxDiscord.listen(0, '127.0.0.1', r));
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'bots144-'));
  // ancien dossier EDS Bot avec des données Aero CC (lecture seule)
  const eds = fs.mkdtempSync(path.join(os.tmpdir(), 'eds-'));
  const tokSession = 'a'.repeat(64);
  fs.writeFileSync(path.join(eds, 'data.json'), JSON.stringify({ events: {}, aerocc: {
    commandes: { 'ACC-AAAAA': { code: 'ACC-AAAAA', at: Date.now() - 864e5, statut: 'nouveau', nom: 'Ancien', email: 'a@b.fr', sujet: 'commande', voitures: [{ nom: 'Ferrari 499P', qte: 1 }], nb: 1, prixU: 30, message: 'vieille demande' } },
    sessions: { [crypto.createHash('sha256').update(tokSession).digest('hex')]: { exp: Date.now() + 864e5, nom: 'Corentin', id: CORENTIN, user: 'aero_cc' } },
  } }));
  fs.writeFileSync(path.join(eds, 'aerocc-contenu.json'), JSON.stringify({ equipes: [{ nom: 'EDS' }], livrees: [], maj: 1 }));
  fs.mkdirSync(path.join(eds, 'aerocc-images'));
  fs.writeFileSync(path.join(eds, 'aerocc-images', '0123456789abcdef.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  const avant = fs.readFileSync(path.join(eds, 'data.json'), 'utf8');
  const envT = { ...process.env, BOTS_ENV: '/dev/null', BOTS_DATA: data, DISCORD_API: `http://127.0.0.1:${fauxDiscord.address().port}/api/v10`,
    AEROCC_TOKEN: 'jeton-acc', AEROCC_CLIENT_SECRET: 'secret', HZ_TOKEN: 'jeton-hz', SANS_GATEWAY: '1', BOTS_PORT: '0' };
  const sortie = execFileSync(process.execPath, [MAIN, 'importer', eds], { env: envT }).toString();
  assert.match(sortie, /1 demande\(s\), 1 session\(s\).*contenu copié, 1 photo/);
  assert.strictEqual(fs.readFileSync(path.join(eds, 'data.json'), 'utf8'), avant, 'EDS Bot ne doit pas être modifié');
  global.SESSION_EDS = tokSession;
  // port libre pour le service
  const libre = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  proc = spawn(process.execPath, [MAIN], { env: { ...envT, BOTS_PORT: String(libre) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', d => (log += d)); proc.stderr.on('data', d => (log += d));
  global.LOG = () => log;
  base = `http://127.0.0.1:${libre}`;
  await attendre(() => /Aero CC\] tickets sur le serveur/.test(log) && /\[144Hz\] connecté/.test(log), 8000);
});
test.after(() => { proc && proc.kill(); fauxDiscord.close(); });

test('commande /commande installée seulement sur le serveur de Corentin, par le bot Aero CC Design', () => {
  const puts = journal.filter(j => j.methode === 'PUT' && j.chemin.endsWith('/commands'));
  assert.strictEqual(puts.length, 1);
  assert.strictEqual(puts[0].app, 'Aero CC Design');
  assert.strictEqual(puts[0].chemin, `/applications/${ACC.id}/guilds/${GUILD}/commands`);
  assert.strictEqual(puts[0].corps[0].name, 'commande');
});

test('interactions : signature vérifiée, PING', async () => {
  assert.strictEqual((await interaction(ACC, '/api/aerocc/discord', { type: 1 }, true)).status, 401);
  assert.strictEqual((await interaction(HZ, '/api/aerocc/discord', { type: 1 })).status, 401, 'clé de 144Hz refusée sur la route Aero CC');
  const r = await interaction(ACC, '/api/aerocc/discord', { type: 1 });
  assert.deepStrictEqual(await r.json(), { type: 1 });
  assert.deepStrictEqual(await (await interaction(HZ, '/api/144hz/discord', { type: 1 })).json(), { type: 1 });
});

let code;
test('devis du site → code, MP à Corentin, lien Discord', async () => {
  const r = await appel('/api/aerocc/commande', { methode: 'POST', corps: { nom: 'Client Un', email: 'c@ex.fr', sujet: 'commande', voitures: [{ nom: 'Porsche 963', qte: 2 }, { nom: 'Porsche 963', qte: 1 }], equipe: 'Team', couleurs: 'Rouge', message: 'Une idée' } });
  const j = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(j));
  assert.match(j.code, /^ACC-[A-HJ-NP-Z2-9]{5}$/);
  assert.strictEqual(j.invite, 'https://discord.gg/corentin');
  code = j.code;
  const mp = await attendre(() => journal.find(x => x.chemin === `/channels/dm-${CORENTIN}/messages`));
  assert.strictEqual(mp.app, 'Aero CC Design');
  assert.match(mp.corps.embeds[0].title, new RegExp(code));
  assert.match(mp.corps.embeds[0].fields.find(f => f.name === 'Estimation').value, /3 voitures × 30 € = \*\*90 €\*\*/);
  // validations
  assert.strictEqual((await appel('/api/aerocc/commande', { methode: 'POST', corps: { nom: 'x', email: 'pas-un-mail', message: 'm' } })).status, 400);
  assert.strictEqual((await appel('/api/aerocc/commande', { methode: 'POST', corps: { site: 'robot' } })).status, 400);
  assert.strictEqual((await appel('/api/aerocc/infos')).status, 200);
});

test('/commande ouvre un salon privé client + Corentin', async () => {
  const mauvais = await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 't0', guild_id: GUILD, member: membre(CLIENT, 'client1'), data: { name: 'commande', options: [{ name: 'code', value: 'ACC-ZZZZZ' }] } })).json();
  assert.match(mauvais.data.content, /inconnu ou expiré/);
  const ailleurs = await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 't0', guild_id: '999999999999999999', member: membre(CLIENT, 'client1'), data: { name: 'commande', options: [{ name: 'code', value: code }] } })).json();
  assert.match(ailleurs.data.content, /ne fonctionne pas sur ce serveur/);
  const r = await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 'tok1', guild_id: GUILD, member: membre(CLIENT, 'client1'), data: { name: 'commande', options: [{ name: 'code', value: code.toLowerCase().replace('-', '') }] } })).json();
  assert.deepStrictEqual(r, { type: 5, data: { flags: 64 } });
  const suite = await attendre(() => journal.find(x => x.chemin === `/webhooks/${ACC.id}/tok1/messages/@original`));
  assert.match(suite.corps.content, /✅ Ton ticket est ouvert : <#\d+>/);
  const cat = [...salons.values()].find(s => s.type === 4);
  assert.strictEqual(cat.name, '🎨 Commandes Aero CC');
  const ch = [...salons.values()].find(s => s.type === 0 && s.parent_id === cat.id);
  assert.strictEqual(ch.name, '🎨┃001-team'); // numéro + équipe du devis
  const ids = ch.permission_overwrites.map(o => o.id);
  assert.deepStrictEqual(ids.sort(), [GUILD, ACC.id, CLIENT, CORENTIN].sort());
  const msg = journal.find(x => x.chemin === `/channels/${ch.id}/messages`);
  assert.match(msg.corps.content, new RegExp(`<@${CORENTIN}> <@${CLIENT}>`));
  assert.strictEqual(msg.corps.components[0].components[0].custom_id, `acclose:${code}`);
  global.TICKET = ch.id;
  // le même code, quelqu'un d'autre
  const autre = await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 't2', guild_id: GUILD, member: membre('300000000000000009', 'intrus'), data: { name: 'commande', options: [{ name: 'code', value: code }] } })).json();
  assert.match(autre.data.content, /déjà servi/);
});

let cookie;
test('accueil Discord : message avec « J’ai déjà un code » et « Faire mon devis », code collé dans la fenêtre', async () => {
  // posté dans le salon des arrivées de Corentin (1549493179223515260)
  const acc = await attendre(() => journal.find(x => x.methode === 'POST' && x.chemin === '/channels/1549493179223515260/messages' && x.corps?.components?.[0]?.components?.[0]?.custom_id === 'acccode'));
  assert.strictEqual(acc.app, 'Aero CC Design');
  const boutons = acc.corps.components[0].components;
  assert.strictEqual(boutons[1].url, 'https://designedbyc.fr/contact');
  // bouton → fenêtre pour coller le code
  const f = await (await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'a1', guild_id: GUILD, member: membre(CLIENT, 'client1'), data: { custom_id: 'acccode' } })).json();
  assert.strictEqual(f.type, 9);
  assert.strictEqual(f.data.custom_id, 'acccodeok');
  const fenetre = (token, valeur, qui = CLIENT) => interaction(ACC, '/api/aerocc/discord', { type: 5, token, guild_id: GUILD, member: membre(qui, 'client2'),
    data: { custom_id: 'acccodeok', components: [{ type: 1, components: [{ type: 4, custom_id: 'code', value: valeur }] }] } }).then(r => r.json());
  assert.match((await fenetre('a2', 'ACC-ZZZZZ')).data.content, /inconnu ou expiré/);
  // un nouveau devis, puis son code collé dans la fenêtre → salon privé
  const j = await (await appel('/api/aerocc/commande', { methode: 'POST', corps: { nom: 'Client Deux', email: 'd@ex.fr', sujet: 'commande', voitures: [{ nom: 'BMW M4 GT3', qte: 1 }], message: 'Idée 2' } })).json();
  const CLIENT2 = '300000000000000004';
  assert.deepStrictEqual(await fenetre('a3', ` ${j.code.toLowerCase()} `, CLIENT2), { type: 5, data: { flags: 64 } });
  const suite = await attendre(() => journal.find(x => x.chemin === `/webhooks/${ACC.id}/a3/messages/@original`));
  assert.match(suite.corps.content, /✅ Ton ticket est ouvert : <#\d+>/);
  const ch = [...salons.values()].find(s => s.name === "🎨┃002-client2"); // numéro suivant + pseudo (pas d’équipe dans ce devis)
  assert.ok(ch && ch.permission_overwrites.some(o => o.id === CLIENT2), 'salon privé du client');
});

test('données publiques : pas consultables en direct dans un navigateur, reçues par le site', async () => {
  for (const chemin of ['/api/aerocc/contenu', '/api/aerocc/live', '/api/aerocc/infos']) {
    assert.strictEqual((await appel(chemin, { entetes: { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Dest': 'document' } })).status, 404, chemin + ' tapée dans le navigateur');
    assert.strictEqual((await appel(chemin, { entetes: { 'Sec-Fetch-Site': 'cross-site' } })).status, 404, chemin + ' depuis un autre site');
    assert.strictEqual((await appel(chemin, { entetes: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty' } })).status, 200, chemin + ' depuis le site');
  }
  // la connexion Discord du panel (navigation depuis discord.com) n'est pas bloquée
  assert.notStrictEqual((await appel('/api/aerocc/admin/discord', { entetes: { 'Sec-Fetch-Site': 'cross-site' } })).status, 404);
});

test('panel : connexion Discord avec l’application Aero CC Design', async () => {
  const r1 = await appel('/api/aerocc/admin/discord');
  assert.strictEqual(r1.status, 302);
  const loc = new URL(r1.headers.get('location'));
  assert.strictEqual(loc.origin + loc.pathname, 'https://discord.com/oauth2/authorize');
  assert.strictEqual(loc.searchParams.get('client_id'), ACC.id);
  assert.strictEqual(loc.searchParams.get('redirect_uri'), 'https://designedbyc.fr/api/aerocc/admin/discord/retour');
  const state = loc.searchParams.get('state');
  const etat = /acc_etat=([a-f0-9]+)/.exec(r1.headers.get('set-cookie'))[1];
  assert.strictEqual(etat, state);
  // mauvais état → refus
  const r0 = await appel(`/api/aerocc/admin/discord/retour?code=bon-code&state=${state}`, { entetes: { Cookie: 'acc_etat=autre' } });
  assert.match(r0.headers.get('location'), /erreur=connexion/);
  // l'état a été consommé : il faut recommencer
  const r2 = await appel('/api/aerocc/admin/discord');
  const st2 = new URL(r2.headers.get('location')).searchParams.get('state');
  const r3 = await appel(`/api/aerocc/admin/discord/retour?code=bon-code&state=${st2}`, { entetes: { Cookie: `acc_etat=${st2}` } });
  assert.strictEqual(r3.headers.get('location'), 'https://designedbyc.fr/admin/');
  cookie = /acc_admin=([a-f0-9]{64})/.exec(r3.headers.get('set-cookie'))[1];
  const moi = await (await appel('/api/aerocc/admin/moi', { entetes: { Cookie: `acc_admin=${cookie}` } })).json();
  assert.strictEqual(moi.nom, 'Nathan');
  assert.strictEqual((await appel('/api/aerocc/admin/moi')).status, 401);
});

test('panel : la session reprise d’EDS Bot reste valable', async () => {
  const moi = await (await appel('/api/aerocc/admin/moi', { entetes: { Cookie: `acc_admin=${global.SESSION_EDS}` } })).json();
  assert.strictEqual(moi.nom, 'Corentin');
});

test('panel : demandes, réponse dans le ticket, contenu et photos', async () => {
  const C = { Cookie: `acc_admin=${cookie}` };
  const { demandes } = await (await appel('/api/aerocc/admin/demandes', { entetes: C })).json();
  for (const c of ['ACC-AAAAA', code]) assert.ok(demandes.some(d => d.code === c), c);
  const d = demandes.find(x => x.code === code);
  assert.strictEqual(d.ticket, `https://discord.com/channels/${GUILD}/${global.TICKET}`);
  const rep = await (await appel('/api/aerocc/admin/repondre', { methode: 'POST', entetes: C, corps: { code, texte: 'Voici le devis', prix: 90, via: 'discord' } })).json();
  assert.strictEqual(rep.demande.statut, 'devis envoyé');
  const msg = journal.filter(x => x.chemin === `/channels/${global.TICKET}/messages`).pop();
  assert.match(msg.corps.embeds[0].title, /Devis/);
  assert.strictEqual(msg.corps.content, `<@${CLIENT}>`);
  // contenu + photo
  const ct = await (await appel('/api/aerocc/contenu')).json();
  assert.strictEqual(ct.equipes[0].nom, 'EDS', 'contenu repris d’EDS Bot');
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64');
  const img = await (await appel('/api/aerocc/admin/image', { methode: 'POST', entetes: C, corps: { data: png } })).json();
  assert.match(img.url, /^\/api\/aerocc\/images\/[a-f0-9]{16}\.png$/);
  const g = await appel(img.url);
  assert.strictEqual(g.status, 200); assert.strictEqual(g.headers.get('content-type'), 'image/png');
  assert.strictEqual((await appel('/api/aerocc/images/0123456789abcdef.png')).status, 200, 'photo reprise d’EDS Bot');
  const enr = await (await appel('/api/aerocc/admin/contenu', { methode: 'POST', entetes: C, corps: { equipes: [{ nom: 'Nova', logo: img.url }], livrees: [{ nom: 'L1', image: 'javascript:alert(1)' }] } })).json();
  assert.strictEqual(enr.contenu.equipes[0].logo, img.url);
  assert.strictEqual(enr.contenu.livrees[0].image, '');
  assert.strictEqual((await appel('/api/aerocc/admin/contenu', { methode: 'POST', entetes: { ...C, 'Content-Type': 'text/plain' }, corps: '{}' })).status, 415);
});

test('panel : suivi voiture par voiture, paiement, échéance, demande ajoutée à la main', async () => {
  const C = { Cookie: `acc_admin=${cookie}` };
  const post = (chemin, corps) => appel('/api/aerocc/admin' + chemin, { methode: 'POST', entetes: C, corps }).then(r => r.json());
  let { demandes } = await (await appel('/api/aerocc/admin/demandes', { entetes: C })).json();
  let d = demandes.find(x => x.code === code);
  assert.strictEqual(d.suivi.length, 3, 'une ligne par voiture (2 + 1 Porsche 963)');
  assert.ok(d.suivi.every(l => l.voiture === 'Porsche 963' && l.etape === 0));
  assert.strictEqual(d.prixTotal, 90, 'dernier prix envoyé');
  // une voiture passe « aperçu envoyé », client prévenu dans son ticket
  const r1 = await post('/demande', { code, voiture: { id: d.suivi[0].id, etape: 2, note: 'v1', prevenir: true } });
  assert.strictEqual(r1.prevenu, true);
  assert.strictEqual(r1.demande.statut, 'accepté');
  const msg = journal.filter(x => x.chemin === `/channels/${global.TICKET}/messages`).pop();
  assert.match(msg.corps.embeds[0].title, /Porsche 963 : aperçu envoyé/);
  // paiement partiel puis complet
  assert.strictEqual((await post('/demande', { code, paiement: { recu: 40 } })).demande.paiement.statut, 'acompte');
  assert.strictEqual((await post('/demande', { code, paiement: { recu: 90 } })).demande.paiement.statut, 'payé');
  assert.strictEqual((await post('/demande', { code, echeance: '2027-01-15' })).demande.echeance, '2027-01-15');
  // ajout / retrait d'une voiture : le compte suit
  d = (await post('/demande', { code, ajouterVoiture: 'Ferrari 499P', qte: 1 })).demande;
  assert.strictEqual(d.nb, 4);
  d = (await post('/demande', { code, retirerVoiture: d.suivi.find(l => l.voiture === 'Ferrari 499P').id })).demande;
  assert.strictEqual(d.nb, 3);
  // toutes livrées → terminé
  for (const l of d.suivi) d = (await post('/demande', { code, voiture: { id: l.id, etape: 4 } })).demande;
  assert.strictEqual(d.statut, 'terminé');
  assert.ok(d.journal.some(j => /terminé/.test(j.texte)));
  // demande ajoutée à la main
  const n = (await post('/demande/nouvelle', { nom: 'Team X', source: 'discord', voitures: [{ nom: 'BMW M4 GT3', qte: 2 }], prixFinal: 50 })).demande;
  assert.match(n.code, /^ACC-/); assert.strictEqual(n.suivi.length, 2); assert.strictEqual(n.prixTotal, 50); assert.strictEqual(n.manuel, true);
  assert.strictEqual((await post('/demande/supprimer', { code: n.code })).ok, true);
});

test('annonce des nouvelles livrées dans le salon des livrées de Corentin, une seule fois', async () => {
  const C = { Cookie: `acc_admin=${cookie}` };
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64');
  const img = await (await appel('/api/aerocc/admin/image', { methode: 'POST', entetes: C, corps: { data: png } })).json();
  const contenu = { equipes: [{ nom: 'Wrecked Racing Team' }], livrees: [{ nom: 'WRT #46', voiture: 'BMW M4 GT3', equipe: 'Wrecked Racing Team', numero: '46', image: img.url }, { nom: 'Sans photo', equipe: 'Wrecked Racing Team' }] };
  global.CONTENU_TEST = contenu;
  const avant = journal.length;
  await appel('/api/aerocc/admin/contenu', { methode: 'POST', entetes: C, corps: contenu });
  const msg = await attendre(() => journal.slice(avant).find(x => x.methode === 'POST' && x.chemin === '/channels/1549494781090988152/messages' && x.corps?.embeds?.[0]?.title === 'WRT #46'));
  assert.ok(!journal.slice(avant).some(x => x.methode === 'POST' && x.chemin === `/guilds/${GUILD}/channels`), 'aucun salon créé : celui de Corentin est utilisé');
  const e = msg.corps.embeds[0];
  assert.strictEqual(e.image.url, `https://designedbyc.fr${img.url}`);
  assert.match(e.description, /\*\*Wrecked Racing Team\*\* · BMW M4 GT3 · #46/);
  assert.strictEqual(e.url, 'https://designedbyc.fr/livrees#equipe-wrecked-racing-team');
  assert.ok(!journal.slice(avant).some(x => x.corps?.embeds?.[0]?.title === 'Sans photo'), 'pas d’annonce automatique sans photo');
  // nouvel enregistrement (livrée modifiée) : pas de 2e annonce
  const n = journal.length;
  await appel('/api/aerocc/admin/contenu', { methode: 'POST', entetes: C, corps: { ...contenu, livrees: [{ ...contenu.livrees[0], description: 'modifiée' }, contenu.livrees[1]] } });
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!journal.slice(n).some(x => x.corps?.embeds?.[0]?.title === 'WRT #46'), 'pas annoncée deux fois');
});

test('plusieurs photos par livrée : gardées dans l’ordre, la 1re est la principale', async () => {
  const C = { Cookie: `acc_admin=${cookie}` };
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64');
  const i1 = (await (await appel('/api/aerocc/admin/image', { methode: 'POST', entetes: C, corps: { data: png } })).json()).url;
  const i2 = (await (await appel('/api/aerocc/admin/image', { methode: 'POST', entetes: C, corps: { data: png } })).json()).url;
  const enr = await (await appel('/api/aerocc/admin/contenu', { methode: 'POST', entetes: C, corps: { ...global.CONTENU_TEST,
    livrees: [...global.CONTENU_TEST.livrees, { nom: 'Multi', equipe: 'Wrecked Racing Team', images: [i1, 'javascript:alert(1)', i2, i1] }] } })).json();
  const l = enr.contenu.livrees.find(x => x.nom === 'Multi');
  assert.strictEqual(l.image, i1);
  assert.deepStrictEqual(l.images, [i1, i2], 'adresse piégée retirée, doublon retiré, ordre gardé');
  // l'annonce automatique montre les photos (embeds regroupés par Discord)
  const msg = await attendre(() => journal.find(x => x.methode === 'POST' && x.chemin === '/channels/1549494781090988152/messages' && x.corps?.embeds?.[0]?.title === 'Multi'));
  assert.deepStrictEqual(msg.corps.embeds.map(e => e.image.url), [`https://designedbyc.fr${i1}`, `https://designedbyc.fr${i2}`]);
  // une seule photo : pas de liste « images »
  assert.strictEqual(enr.contenu.livrees.find(x => x.nom === 'WRT #46').images, undefined);
});

test('panel : bouton « Poster sur Discord » (à la demande, même déjà annoncée ou sans photo)', async () => {
  const C = { Cookie: `acc_admin=${cookie}` };
  const poster = corps => appel('/api/aerocc/admin/annoncer', { methode: 'POST', entetes: C, corps });
  assert.strictEqual((await appel('/api/aerocc/admin/annoncer', { methode: 'POST', corps: { nom: 'WRT #46', equipe: 'Wrecked Racing Team' } })).status, 401, 'connexion obligatoire');
  assert.strictEqual((await poster({ nom: 'Inconnue', equipe: 'Wrecked Racing Team' })).status, 404);
  const n = journal.length;
  const r = await poster({ nom: 'WRT #46', equipe: 'Wrecked Racing Team' });
  const j = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(j));
  assert.strictEqual(j.salon, `https://discord.com/channels/${GUILD}/1549494781090988152`);
  const msg = journal.slice(n).find(x => x.chemin === '/channels/1549494781090988152/messages');
  assert.strictEqual(msg.corps.embeds[0].title, 'WRT #46', 'republiée alors qu’elle avait déjà été annoncée');
  // deux clics trop rapprochés : refusé
  assert.strictEqual((await poster({ nom: 'Sans photo', equipe: 'Wrecked Racing Team' })).status, 429);
  await new Promise(r => setTimeout(r, 5100));
  const r2 = await poster({ nom: 'Sans photo', equipe: 'Wrecked Racing Team' });
  assert.strictEqual(r2.status, 200);
  const m2 = journal.filter(x => x.chemin === '/channels/1549494781090988152/messages').pop();
  assert.strictEqual(m2.corps.embeds[0].title, 'Sans photo');
  assert.strictEqual(m2.corps.embeds[0].image, undefined, 'sans photo : pas d’image');
});


test('renommer le salon du ticket : bouton et /renommer, réservé à Corentin', async () => {
  const msg = journal.find(x => x.chemin === `/channels/${global.TICKET}/messages` && x.corps?.components);
  assert.strictEqual(msg.corps.components[0].components[1].custom_id, `accrename:${code}`);
  // le client ne peut pas
  const refus = await (await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'n0', guild_id: GUILD, channel_id: global.TICKET, channel: { name: 'x' }, member: membre(CLIENT, 'client1'), data: { custom_id: `accrename:${code}` } })).json();
  assert.match(refus.data.content, /Seul Corentin/);
  // Corentin : bouton → fenêtre préremplie avec le nom actuel
  const f = await (await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'n1', guild_id: GUILD, channel_id: global.TICKET, channel: { name: 'ancien-nom' }, member: membre(CORENTIN, 'aero_cc'), data: { custom_id: `accrename:${code}` } })).json();
  assert.strictEqual(f.type, 9);
  assert.strictEqual(f.data.components[0].components[0].value, 'ancien-nom');
  // fenêtre validée → salon renommé
  const r = await (await interaction(ACC, '/api/aerocc/discord', { type: 5, token: 'n2', guild_id: GUILD, channel_id: global.TICKET, member: membre(CORENTIN, 'aero_cc'), data: { custom_id: 'accrenameok', components: [{ type: 1, components: [{ custom_id: 'nom', value: '004 WRT' }] }] } })).json();
  assert.strictEqual(r.type, 5);
  const s = await attendre(() => journal.find(x => x.chemin.endsWith('/n2/messages/@original')));
  assert.match(s.corps.content, /Salon renommé : \*\*004-wrt\*\*/);
  assert.strictEqual(salons.get(global.TICKET).name, '004-wrt');
  // /renommer nom:... directement
  await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 'n3', guild_id: GUILD, channel_id: global.TICKET, member: membre(CORENTIN, 'aero_cc'), data: { name: 'renommer', options: [{ name: 'nom', value: '005-eds' }] } });
  await attendre(() => journal.find(x => x.chemin.endsWith('/n3/messages/@original')));
  assert.strictEqual(salons.get(global.TICKET).name, '005-eds');
  // ailleurs que dans un ticket
  const hors = await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 'n4', guild_id: GUILD, channel_id: '500000000000000001', member: membre(CORENTIN, 'aero_cc'), data: { name: 'renommer', options: [] } })).json();
  assert.match(hors.data.content, /salon d’un ticket/);
});

test('fermeture du ticket : confirmation puis suppression du salon', async () => {
  const r1 = await (await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'f1', guild_id: GUILD, channel_id: global.TICKET, member: membre(CLIENT, 'client1'), data: { custom_id: `acclose:${code}` } })).json();
  assert.strictEqual(r1.type, 5);
  const s1 = await attendre(() => journal.find(x => x.chemin.endsWith('/f1/messages/@original')));
  assert.strictEqual(s1.corps.components[0].components[0].custom_id, `accloseok:${code}`);
  // un inconnu ne peut pas fermer
  await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'f2', guild_id: GUILD, channel_id: global.TICKET, member: membre('300000000000000009', 'intrus'), data: { custom_id: `accloseok:${code}` } });
  const s2 = await attendre(() => journal.find(x => x.chemin.endsWith('/f2/messages/@original')));
  assert.match(s2.corps.content, /Seuls le client et le designer/);
  // Corentin (propriétaire du serveur) confirme
  await interaction(ACC, '/api/aerocc/discord', { type: 3, token: 'f3', guild_id: GUILD, channel_id: global.TICKET, member: membre(CORENTIN, 'aero_cc'), data: { custom_id: `accloseok:${code}` } });
  await attendre(() => journal.find(x => x.methode === 'DELETE' && x.chemin === `/channels/${global.TICKET}`), 6000);
  const { demandes } = await (await appel('/api/aerocc/admin/demandes', { entetes: { Cookie: `acc_admin=${cookie}` } })).json();
  const d = demandes.find(x => x.code === code);
  assert.strictEqual(d.ticketOuvert, false); assert.ok(d.ferme);
});

test('144Hz : clé de site, code de connexion en MP, vérification', async () => {
  const sortie = execFileSync(process.execPath, [MAIN, 'cle', 'client-test'], { env: { ...process.env, BOTS_ENV: '/dev/null', BOTS_DATA: data } }).toString();
  const cle = /(144hz_client-test_\S+)/.exec(sortie)[1];
  assert.strictEqual((await appel('/api/144hz/code', { methode: 'POST', corps: { a: CLIENT } })).status, 401);
  assert.strictEqual((await (await appel('/api/144hz/etat')).json()).pret, true);
  global.CLE = cle;
});

test('144Hz : la clé créée pendant que le service tourne est acceptée', async () => {
  const H = { Authorization: `Bearer ${global.CLE}` };
  const r = await appel('/api/144hz/code', { methode: 'POST', entetes: H, corps: { a: 'client1', serveur: GUILD, nom: 'Site Test' } });
  const j = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(j));
  const mp = await attendre(() => journal.find(x => x.app === '144Hz' && x.chemin === `/channels/dm-${CLIENT}/messages`));
  const c = /\*\*(\d{6})\*\*/.exec(mp.corps.embeds[0].description)[1];
  assert.match(mp.corps.embeds[0].title, /Site Test/);
  const faux = await (await appel('/api/144hz/code/verifier', { methode: 'POST', entetes: H, corps: { id: j.id, code: c === '000000' ? '111111' : '000000' } })).json();
  assert.strictEqual(faux.ok, false);
  const bon = await (await appel('/api/144hz/code/verifier', { methode: 'POST', entetes: H, corps: { id: j.id, code: c } })).json();
  assert.deepStrictEqual(bon, { ok: true, utilisateur: { id: CLIENT, pseudo: 'client1' } });
  const encore = await (await appel('/api/144hz/code/verifier', { methode: 'POST', entetes: H, corps: { id: j.id, code: c } })).json();
  assert.match(encore.error, /expiré/);
  const m = await appel('/api/144hz/mp', { methode: 'POST', entetes: H, corps: { a: CLIENT, texte: 'Bonjour', titre: 'Info' } });
  assert.strictEqual(m.status, 200);
});

test('sécurité : nom d’utilisateur repris, autre site, envoi sans session, codes devinés', async () => {
  // un autre compte qui porte maintenant le nom « arcadia7736 » n'entre pas : l'accès est lié au compte de la 1re connexion
  const r1 = await appel('/api/aerocc/admin/discord');
  const st = new URL(r1.headers.get('location')).searchParams.get('state');
  const r2 = await appel(`/api/aerocc/admin/discord/retour?code=code-usurpateur&state=${st}`, { entetes: { Cookie: `acc_etat=${st}` } });
  assert.match(r2.headers.get('location'), /erreur=acces/);
  // modification envoyée depuis un autre site avec le cookie de Corentin : refusée
  const C = { Cookie: `acc_admin=${cookie}` };
  assert.strictEqual((await appel('/api/aerocc/admin/demande/supprimer', { methode: 'POST', entetes: { ...C, Origin: 'https://pirate.example' }, corps: { code: 'ACC-AAAAA' } })).status, 403);
  assert.strictEqual((await appel('/api/aerocc/admin/moi', { entetes: { ...C, Origin: 'https://www.designedbyc.fr' } })).status, 200);
  // gros envoi sans être connecté : refusé avant d'être lu
  assert.strictEqual((await appel('/api/aerocc/admin/image', { methode: 'POST', corps: { data: 'x'.repeat(3e6) } })).status, 401);
  // codes de ticket devinés : au 9e code faux en une heure, plus d'essai pour ce compte
  const essai = async (k, v) => (await (await interaction(ACC, '/api/aerocc/discord', { type: 2, token: 'bf' + k, guild_id: GUILD, member: membre('300000000000000077', 'devineur'), data: { name: 'commande', options: [{ name: 'code', value: v }] } })).json()).data.content;
  for (let k = 0; k < 8; k++) assert.match(await essai(k, `ACC-ZZZZ${'ABCDEFGH'[k]}`), /inconnu ou expiré/);
  assert.match(await essai(9, 'ACC-ZZZZZ'), /Trop de codes incorrects/);
});

test('rien d’Aero CC ne passe par EDS Bot', () => {
  assert.ok(journal.every(x => !x.app || ['Aero CC Design', '144Hz'].includes(x.app)));
  assert.ok(!/Error|TypeError/.test(global.LOG()), global.LOG());
});
