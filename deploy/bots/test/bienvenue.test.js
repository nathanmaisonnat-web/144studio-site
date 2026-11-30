'use strict';
// Arrivée d'un membre sur le Discord de Corentin : il est mentionné avec les boutons du devis. node --test deploy/bots/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { creerAerocc } = require('../sites/aerocc');
const { Bot } = require('../lib/discord');

const G = '1549493175922466920', SALON = '1549493179223515260';

function fauxBot() {
  const journal = [], ecouteurs = {};
  const bot = {
    pret: true, user: { id: '100' }, guilds: new Set([G]), modules: [],
    on: (e, f) => { (ecouteurs[e] ||= []).push(f); },
    async rest(methode, chemin, corps) {
      journal.push({ methode, chemin, corps });
      if (methode === 'GET' && chemin === `/channels/${SALON}`) return { id: SALON, guild_id: G, type: 0 };
      if (methode === 'GET' && /\/messages\/\d+$/.test(chemin)) return { id: 'm1' };
      if (methode === 'POST' && chemin.endsWith('/messages')) return { id: String(journal.length) };
      return {};
    },
  };
  return { bot, journal, ecouteurs };
}

test('un nouveau membre est mentionné dans le salon des arrivées, avec les deux boutons', async () => {
  const { bot, journal, ecouteurs } = fauxBot();
  const m = creerAerocc({ bot, dedie: true, dossier: fs.mkdtempSync(path.join(os.tmpdir(), 'acc-')), env: {} });
  m.pret();
  await new Promise(r => setTimeout(r, 50)); // message d'accueil permanent posté
  assert.ok(ecouteurs.membreArrive, 'écoute les arrivées');
  const avant = journal.length;
  await m._accueillir({ guild_id: G, user: { id: '42', username: 'nouveau' } });
  const msg = journal.slice(avant).find(x => x.methode === 'POST' && x.chemin === `/channels/${SALON}/messages`);
  assert.ok(msg, 'message posté dans le salon des arrivées');
  assert.match(msg.corps.content, /Bienvenue <@42>/);
  assert.deepStrictEqual(msg.corps.allowed_mentions, { users: ['42'] });
  const ids = msg.corps.components[0].components.map(b => b.custom_id || b.url);
  assert.deepStrictEqual(ids, ['acccode', 'https://designedbyc.fr/contact']);
  // un bot, ou un autre serveur : rien
  const n = journal.length;
  await m._accueillir({ guild_id: G, user: { id: '43', bot: true } });
  await m._accueillir({ guild_id: '999', user: { id: '44' } });
  assert.strictEqual(journal.length, n);
});

test('le bot transmet l’arrivée d’un membre (GUILD_MEMBER_ADD)', async () => {
  const b = new Bot({ nom: 'test', token: 'x', membres: true });
  let recu = null;
  b.on('membreArrive', d => { recu = d; });
  b.evenement('GUILD_MEMBER_ADD', { guild_id: G, user: { id: '42' } }, () => {});
  await new Promise(r => setImmediate(r)); // les événements sont relayés au tour suivant
  assert.deepStrictEqual(recu, { guild_id: G, user: { id: '42' } });
});
