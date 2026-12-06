'use strict';
// =====================================================================================================
// TWITCH DE CORENTIN (onglet « Twitch » de son panel)
// - Il règle sa chaîne, le salon Discord des annonces et la mention (personne, @here ou @everyone).
// - Le bot vérifie toutes les 2 minutes s'il est en live, via decapi.me (service public, sans clé ; comme EDS Bot).
// - Début de live : annonce dans le salon choisi. Fin de live : le même message passe en « Live terminé ».
// - /api/aerocc/live dit au site s'il est en live (bandeau sur l'accueil).
// =====================================================================================================

const twitchLogin = v => { const m = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:twitch\.tv\/)?@?([a-z0-9_]{3,25})\/?$/i.exec(String(v || '').trim()); return m ? m[1].toLowerCase() : null; };
const VIOLET = 0x9146ff;
const MENTIONS = { aucune: '', here: '@here ', everyone: '@everyone ' };

function creerTwitch({ bot, db, save, serveur, env = process.env, fetch: chercher = globalThis.fetch }) {
  const SOURCE = (env.TWITCH_SOURCE || 'https://decapi.me/twitch').replace(/\/$/, '');
  const reglages = () => (db().twitch ||= { login: '', salon: '', mention: 'aucune', actif: false });
  const etat = () => (db().twitchEtat ||= { live: false });
  const lienChaine = login => `https://www.twitch.tv/${login}`;

  async function lire(chemin) {
    const r = await chercher(`${SOURCE}/${chemin}`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': '144studio-bots' } });
    return r.ok ? (await r.text()).trim() : null;
  }
  // { live: true, depuis, titre, jeu } | { live: false } | null (réponse inexploitable : on ne change rien)
  async function sonder(login) {
    const up = await lire(`uptime/${encodeURIComponent(login)}`);
    if (up == null) return null;
    if (/offline/i.test(up)) return { live: false };
    if (/not found|error|invalid|rate/i.test(up) || !/\d+\s*(second|minute|hour|day)/i.test(up)) return null;
    const p = Object.fromEntries([...up.matchAll(/(\d+)\s*(day|hour|minute|second)/gi)].map(m => [m[2].toLowerCase(), +m[1]]));
    const ms = ((p.day || 0) * 86400 + (p.hour || 0) * 3600 + (p.minute || 0) * 60 + (p.second || 0)) * 1000;
    const propre = t => (t && !/not found|error|offline/i.test(t) ? t.slice(0, 140) : '');
    const [titre, jeu] = await Promise.all([lire(`title/${encodeURIComponent(login)}`).catch(() => ''), lire(`game/${encodeURIComponent(login)}`).catch(() => '')]);
    return { live: true, depuis: Date.now() - ms, titre: propre(titre), jeu: propre(jeu) };
  }

  function message(e, { test = false } = {}) {
    const r = reglages(), url = lienChaine(r.login);
    return {
      content: `${test ? '🧪 *Test : voici à quoi ressemblera l’annonce de tes lives.*\n' : MENTIONS[r.mention] || ''}🔴 **Corentin est en live sur Twitch !**`,
      embeds: [{
        color: VIOLET, title: (e.titre || 'Live en cours').slice(0, 256), url,
        description: [e.jeu && `🎮 ${e.jeu}`, `[twitch.tv/${r.login}](${url})`].filter(Boolean).join('\n'),
        image: { url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${r.login}-1280x720.jpg?t=${Date.now()}` },
        footer: { text: 'Designed by C · Twitch' }, timestamp: new Date(e.depuis || Date.now()).toISOString(),
      }],
      components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Regarder le live', url }] }],
      allowed_mentions: { parse: !test && r.mention !== 'aucune' ? ['everyone'] : [] },
    };
  }

  async function annoncer(e) {
    const r = reglages();
    if (!r.actif || !r.salon || !bot || !bot.pret) return;
    const m = await bot.rest('POST', `/channels/${r.salon}/messages`, message(e));
    e.message = { salon: r.salon, id: m.id }; save();
    console.log(`[Aero CC] live Twitch annoncé dans le salon ${r.salon}`);
  }
  async function terminer(e) {
    if (!e.message || !bot || !bot.pret) return;
    const { salon, id } = e.message; delete e.message; save();
    await bot.rest('PATCH', `/channels/${salon}/messages/${id}`, { content: '⚫ **Live terminé** : merci d’être passés ! Prochain live annoncé ici.', allowed_mentions: { parse: [] } });
  }

  let horsLigne = 0;
  async function verifier() {
    const r = reglages(); if (!r.login) return;
    const s = await sonder(r.login).catch(() => null);
    if (!s) return;
    const e = etat();
    if (s.live) {
      horsLigne = 0;
      // même live qu'avant (redémarrage du bot, coupure de decapi…) : pas de 2e annonce
      const nouveau = !e.live && !(e.depuis && Math.abs(e.depuis - s.depuis) < 15 * 60e3);
      Object.assign(e, { live: true, login: r.login, depuis: s.depuis, titre: s.titre, jeu: s.jeu }); save();
      if (nouveau) await annoncer(e).catch(err => console.error('[Aero CC] annonce du live :', err.message));
    } else if (e.live) {
      if (++horsLigne < 2) return; // deux vérifications « hors ligne » de suite avant de clore le live
      Object.assign(e, { live: false, fin: Date.now() }); save();
      await terminer(e).catch(err => console.error('[Aero CC] fin du live :', err.message));
    }
  }

  // ---------- pour le site et le panel ----------
  function public_() {
    const r = reglages(), e = etat();
    if (!r.login) return { live: false };
    const base = { login: r.login, url: lienChaine(r.login) };
    return e.live && e.login === r.login ? { live: true, ...base, titre: e.titre || '', jeu: e.jeu || '', depuis: e.depuis } : { live: false, ...base };
  }
  async function salons() {
    const g = serveur(); if (!g || !bot || !bot.pret) return [];
    const liste = await bot.rest('GET', `/guilds/${g}/channels`);
    return liste.filter(c => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position).map(c => ({ id: c.id, nom: c.name }));
  }
  async function enregistrer(b) {
    const r = reglages(), lien = String(b.lien || '').trim();
    const login = lien ? twitchLogin(lien) : '';
    if (login === null) throw Object.assign(new Error('Lien Twitch invalide (ex. https://www.twitch.tv/tonpseudo).'), { status: 400 });
    const salon = String(b.salon || '');
    if (salon && !(await salons()).some(c => c.id === salon)) throw Object.assign(new Error('Salon Discord introuvable sur ton serveur.'), { status: 400 });
    if (login !== r.login) { db().twitchEtat = { live: false }; horsLigne = 0; } // nouvelle chaîne : on repart de zéro
    Object.assign(r, { login, salon, mention: MENTIONS[b.mention] !== undefined ? b.mention : 'aucune', actif: !!b.actif && !!salon && !!login });
    save();
    if (login) verifier().catch(() => {});
    return { ...r };
  }
  async function tester() {
    const r = reglages();
    if (!r.login || !r.salon) throw Object.assign(new Error('Renseigne d’abord ta chaîne et le salon, puis enregistre.'), { status: 400 });
    if (!bot || !bot.pret) throw Object.assign(new Error('Le bot Discord n’est pas connecté pour le moment.'), { status: 503 });
    await bot.rest('POST', `/channels/${r.salon}/messages`, message({ titre: 'Titre de ton live', jeu: 'Le Mans Ultimate', depuis: Date.now() }, { test: true }));
    return { ok: true };
  }
  function demarrer() {
    setTimeout(() => verifier().catch(() => {}), 10e3).unref?.();
    setInterval(() => verifier().catch(() => {}), 2 * 60e3).unref();
  }

  return { verifier, public: public_, salons, enregistrer, tester, demarrer, reglages: () => ({ ...reglages() }) };
}

module.exports = { creerTwitch, twitchLogin };
