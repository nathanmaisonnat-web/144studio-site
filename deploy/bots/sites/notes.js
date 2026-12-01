'use strict';
// =====================================================================================================
// NOTES DE MISE À JOUR postées par 144Hz (voir notes/LISEZMOI.md).
// Chaque fichier .md de deploy/bots/notes/ est posté UNE seule fois dans le salon indiqué en tête du fichier,
// en mentionnant les personnes indiquées. Vérifié au démarrage puis toutes les 5 minutes : un fichier ajouté
// au dépôt part tout seul, sans redémarrage. Ce qui est déjà posté est noté dans notes-publiees.json (dossier des données).
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');

// en-tête entre deux lignes « --- » : salon (identifiant), mention (identifiants ou noms d'utilisateur, séparés par des virgules)
function lireNote(brut) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(brut));
  if (!m) return null;
  const tete = {};
  for (const ligne of m[1].split(/\r?\n/)) { const x = /^\s*(\w+)\s*:\s*(.*?)\s*$/.exec(ligne); if (x) tete[x[1].toLowerCase()] = x[2]; }
  const salon = /^\d{17,20}$/.test(tete.salon || '') ? tete.salon : '';
  const mention = String(tete.mention || '').split(',').map(x => x.trim().replace(/^@/, '')).filter(Boolean);
  const texte = m[2].trim();
  return salon && texte ? { salon, mention, texte } : null;
}

// découpe en messages de 2000 caractères au plus, entre deux paragraphes si possible
function decouper(texte, max = 1900) {
  const morceaux = [];
  let reste = texte;
  while (reste.length > max) {
    let k = reste.lastIndexOf('\n\n', max);
    if (k < max / 2) k = reste.lastIndexOf('\n', max);
    if (k < max / 2) k = max;
    morceaux.push(reste.slice(0, k).trim()); reste = reste.slice(k).trim();
  }
  if (reste) morceaux.push(reste);
  return morceaux;
}

function creerNotes({ bot, dossierNotes, dossier }) {
  const ETAT = path.join(dossier, 'notes-publiees.json');
  const lireEtat = () => { try { return JSON.parse(fs.readFileSync(ETAT, 'utf8')); } catch { return {}; } };
  const ecrireEtat = e => { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(`${ETAT}.tmp`, JSON.stringify(e, null, 2)); fs.renameSync(`${ETAT}.tmp`, ETAT); };

  // nom d'utilisateur → mention ; identifiant tel quel ; sinon « @nom » en texte
  async function mentionner(guildId, qui) {
    if (/^\d{17,20}$/.test(qui)) return { texte: `<@${qui}>`, id: qui };
    try {
      const trouves = await bot.rest('GET', `/guilds/${guildId}/members/search?query=${encodeURIComponent(qui)}&limit=10`);
      const m = (trouves || []).find(x => x.user && x.user.username.toLowerCase() === qui.toLowerCase());
      if (m) return { texte: `<@${m.user.id}>`, id: m.user.id };
    } catch {}
    return { texte: `@${qui}`, id: null };
  }

  let enCours = false;
  async function publier() {
    if (!bot || !bot.pret || enCours || !fs.existsSync(dossierNotes)) return;
    enCours = true;
    try {
      const etat = lireEtat();
      const fichiers = fs.readdirSync(dossierNotes).filter(f => f.endsWith('.md') && !/^lisezmoi/i.test(f)).sort();
      for (const f of fichiers) {
        if (etat[f]) continue;
        const note = lireNote(fs.readFileSync(path.join(dossierNotes, f), 'utf8'));
        if (!note) { console.error(`[${bot.nom}] note ${f} : en-tête « salon » manquant ou texte vide, ignorée.`); continue; }
        try {
          const salon = await bot.rest('GET', `/channels/${note.salon}`);
          const qui = await Promise.all(note.mention.map(x => mentionner(salon.guild_id, x)));
          const morceaux = decouper(note.texte);
          for (let k = 0; k < morceaux.length; k++) {
            const tete = k === 0 && qui.length ? `${qui.map(x => x.texte).join(' ')}\n\n` : '';
            await bot.rest('POST', `/channels/${note.salon}/messages`, {
              content: tete + morceaux[k], allowed_mentions: { users: k === 0 ? qui.map(x => x.id).filter(Boolean) : [] },
            });
          }
          etat[f] = { at: Date.now(), salon: note.salon };
          ecrireEtat(etat);
          console.log(`[${bot.nom}] note ${f} postée dans le salon ${note.salon}`);
        } catch (err) {
          console.error(`[${bot.nom}] note ${f} : envoi impossible (${err.message}) ; nouvel essai dans 5 minutes. Le bot est-il sur ce serveur, avec le droit d'écrire dans ce salon ?`);
        }
      }
    } finally { enCours = false; }
  }
  return { publier, demarrer() { publier().catch(() => {}); setInterval(() => publier().catch(() => {}), 5 * 60e3).unref(); } };
}

module.exports = { creerNotes, lireNote, decouper };
