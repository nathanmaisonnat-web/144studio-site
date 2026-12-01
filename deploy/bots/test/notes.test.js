'use strict';
// Notes de mise à jour postées par 144Hz (sites/notes.js) : node --test deploy/bots/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { creerNotes, lireNote, decouper } = require('../sites/notes');

const SALON = '1576680470031106219', G = '1576680470031100000', CORENTIN = '300000000000000001';
const note = (texte, tete = `salon: ${SALON}\nmention: aero_cc`) => `---\n${tete}\n---\n${texte}\n`;

function fauxBot({ echec = false } = {}) {
  const journal = [];
  return { journal, bot: {
    nom: '144Hz', pret: true,
    async rest(methode, chemin, corps) {
      journal.push({ methode, chemin, corps });
      if (echec) throw new Error('403 Missing Access');
      if (chemin === `/channels/${SALON}`) return { id: SALON, guild_id: G };
      if (chemin.startsWith(`/guilds/${G}/members/search`)) return [{ user: { id: CORENTIN, username: 'aero_cc' } }];
      return { id: 'm' };
    },
  } };
}
const dossiers = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-')); fs.mkdirSync(path.join(d, 'notes')); return { notes: path.join(d, 'notes'), data: path.join(d, 'data') }; };

test('lecture de l’en-tête : salon obligatoire, mentions séparées par des virgules', () => {
  assert.deepStrictEqual(lireNote(note('Bonjour', `salon: ${SALON}\nmention: aero_cc, @nathan`)), { salon: SALON, mention: ['aero_cc', 'nathan'], texte: 'Bonjour' });
  assert.strictEqual(lireNote(note('Bonjour', 'mention: aero_cc')), null, 'sans salon');
  assert.strictEqual(lireNote('pas d’en-tête'), null);
});

test('chaque note est postée une seule fois, Corentin mentionné, dans l’ordre des fichiers', async () => {
  const d = dossiers(), { bot, journal } = fauxBot();
  fs.writeFileSync(path.join(d.notes, '2026-12-01-b.md'), note('**Mise à jour 1.0.2**'));
  fs.writeFileSync(path.join(d.notes, '2026-12-01-a.md'), note('**Mise à jour 1.0.1**'));
  fs.writeFileSync(path.join(d.notes, 'LISEZMOI.md'), '# mode d’emploi');
  fs.writeFileSync(path.join(d.notes, 'cassee.md'), 'pas d’en-tête');
  const n = creerNotes({ bot, dossierNotes: d.notes, dossier: d.data });
  await n.publier();
  const posts = journal.filter(x => x.methode === 'POST');
  assert.strictEqual(posts.length, 2);
  assert.ok(posts.every(x => x.chemin === `/channels/${SALON}/messages`));
  assert.strictEqual(posts[0].corps.content, `<@${CORENTIN}>\n\n**Mise à jour 1.0.1**`);
  assert.deepStrictEqual(posts[0].corps.allowed_mentions, { users: [CORENTIN] });
  assert.match(posts[1].corps.content, /1\.0\.2/);
  // nouveau passage (ou redémarrage) : rien de reposté
  await creerNotes({ bot, dossierNotes: d.notes, dossier: d.data }).publier();
  assert.strictEqual(journal.filter(x => x.methode === 'POST').length, 2);
});

test('envoi impossible : la note n’est pas marquée, elle repartira au prochain essai', async () => {
  const d = dossiers();
  fs.writeFileSync(path.join(d.notes, 'a.md'), note('Note'));
  await creerNotes({ bot: fauxBot({ echec: true }).bot, dossierNotes: d.notes, dossier: d.data }).publier();
  const { bot, journal } = fauxBot();
  await creerNotes({ bot, dossierNotes: d.notes, dossier: d.data }).publier();
  assert.strictEqual(journal.filter(x => x.methode === 'POST').length, 1);
});

test('sans 144Hz (pas de jeton) : rien ne se passe', async () => {
  const d = dossiers();
  fs.writeFileSync(path.join(d.notes, 'a.md'), note('Note'));
  await creerNotes({ bot: null, dossierNotes: d.notes, dossier: d.data }).publier();
  assert.ok(!fs.existsSync(path.join(d.data, 'notes-publiees.json')));
});

test('note trop longue : découpée en plusieurs messages de 2000 caractères au plus', () => {
  const texte = Array.from({ length: 60 }, (_, k) => `Paragraphe ${k} `.repeat(6)).join('\n\n');
  const m = decouper(texte);
  assert.ok(m.length > 1 && m.every(x => x.length <= 1900));
  assert.strictEqual(m.join('\n\n').replace(/\s+/g, ' ').trim(), texte.replace(/\s+/g, ' ').trim());
});
