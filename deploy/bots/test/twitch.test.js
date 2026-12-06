'use strict';
// Twitch de Corentin (sites/twitch.js) : node --test deploy/bots/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { creerTwitch, twitchLogin } = require('../sites/twitch');

const G = '1549493175922466920', SALON = '1549494781090988999';

function monde() {
  const journal = [], data = {};
  let reponses = { uptime: 'aero_cc95 is offline', title: 'Livrées en direct', game: 'Le Mans Ultimate' };
  const bot = {
    pret: true,
    async rest(methode, chemin, corps) {
      journal.push({ methode, chemin, corps });
      if (chemin === `/guilds/${G}/channels`) return [{ id: SALON, name: 'lives', type: 0, position: 1 }, { id: '1', name: 'vocal', type: 2, position: 0 }];
      return { id: 'msg' + journal.length };
    },
  };
  const fetch = async url => {
    const k = /\/(uptime|title|game)\//.exec(url)[1];
    return { ok: true, text: async () => reponses[k] };
  };
  const t = creerTwitch({ bot, db: () => data, save: () => {}, serveur: () => G, env: {}, fetch });
  return { t, journal, data, regler: r => Object.assign(reponses, r) };
}

test('lien Twitch : pseudo, lien complet ou invalide', () => {
  assert.strictEqual(twitchLogin('https://www.twitch.tv/Aero_CC95'), 'aero_cc95');
  assert.strictEqual(twitchLogin('aero_cc95'), 'aero_cc95');
  assert.strictEqual(twitchLogin('https://youtube.com/x'), null);
});

test('réglages : lien vérifié, salon de son serveur seulement, mention bornée', async () => {
  const { t } = monde();
  await assert.rejects(t.enregistrer({ lien: 'https://exemple.com/pas-twitch' }), /Lien Twitch invalide/);
  await assert.rejects(t.enregistrer({ lien: 'aero_cc95', salon: '999' }), /Salon Discord introuvable/);
  const r = await t.enregistrer({ lien: 'https://twitch.tv/aero_cc95', salon: SALON, mention: 'everyone', actif: true });
  assert.deepStrictEqual(r, { login: 'aero_cc95', salon: SALON, mention: 'everyone', actif: true });
  assert.strictEqual((await t.enregistrer({ lien: 'aero_cc95', salon: SALON, mention: 'nimporte', actif: true })).mention, 'aucune');
  assert.deepStrictEqual((await t.salons()).map(s => s.id), [SALON], 'seulement les salons texte');
});

test('début de live : une seule annonce avec mention, fin après deux vérifications hors ligne', async () => {
  const { t, journal, regler } = monde();
  await t.enregistrer({ lien: 'aero_cc95', salon: SALON, mention: 'everyone', actif: true });
  await t.verifier();
  assert.strictEqual(t.public().live, false);
  regler({ uptime: '5 minutes, 12 seconds' });
  await t.verifier();
  const posts = journal.filter(x => x.methode === 'POST');
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].chemin, `/channels/${SALON}/messages`);
  assert.match(posts[0].corps.content, /^@everyone 🔴 \*\*Corentin est en live sur Twitch !\*\*/);
  assert.deepStrictEqual(posts[0].corps.allowed_mentions, { parse: ['everyone'] });
  assert.strictEqual(posts[0].corps.embeds[0].title, 'Livrées en direct');
  assert.match(posts[0].corps.embeds[0].description, /Le Mans Ultimate/);
  const p = t.public();
  assert.strictEqual(p.live, true); assert.strictEqual(p.url, 'https://www.twitch.tv/aero_cc95'); assert.strictEqual(p.titre, 'Livrées en direct');
  assert.ok(Math.abs(p.depuis - (Date.now() - 312e3)) < 5000);
  // toujours en live : pas de 2e annonce
  regler({ uptime: '7 minutes, 12 seconds' }); await t.verifier();
  assert.strictEqual(journal.filter(x => x.methode === 'POST').length, 1);
  // decapi indisponible : rien ne change
  regler({ uptime: 'Error: rate limited' }); await t.verifier();
  assert.strictEqual(t.public().live, true);
  // hors ligne une fois : encore en live ; deux fois : live terminé, message mis à jour
  regler({ uptime: 'aero_cc95 is offline' }); await t.verifier();
  assert.strictEqual(t.public().live, true);
  await t.verifier();
  assert.strictEqual(t.public().live, false);
  const patch = journal.find(x => x.methode === 'PATCH');
  assert.match(patch.chemin, new RegExp(`^/channels/${SALON}/messages/msg\\d+$`), 'le message de l’annonce est mis à jour');
  assert.match(patch.corps.content, /Live terminé/);
});

test('le même live après un redémarrage du bot n’est pas annoncé deux fois', async () => {
  const { t, journal, data, regler } = monde();
  await t.enregistrer({ lien: 'aero_cc95', salon: SALON, actif: true });
  regler({ uptime: '1 hour, 2 minutes' }); await t.verifier();
  // redémarrage : l'état en mémoire de decapi est perdu mais pas celui enregistré ; le live repasse « hors ligne » puis revient
  data.twitchEtat.live = false;
  await t.verifier();
  assert.strictEqual(journal.filter(x => x.methode === 'POST').length, 1);
});

test('annonces désactivées : le site sait qu’il est en live, mais rien n’est posté', async () => {
  const { t, journal, regler } = monde();
  await t.enregistrer({ lien: 'aero_cc95', salon: SALON, actif: false });
  regler({ uptime: '3 minutes' }); await t.verifier();
  assert.strictEqual(t.public().live, true);
  assert.strictEqual(journal.filter(x => x.methode === 'POST').length, 0);
  // bouton « Envoyer un test » : message de test, sans mention
  await t.tester();
  const m = journal.filter(x => x.methode === 'POST').pop();
  assert.match(m.corps.content, /Test/);
  assert.deepStrictEqual(m.corps.allowed_mentions, { parse: [] });
});
