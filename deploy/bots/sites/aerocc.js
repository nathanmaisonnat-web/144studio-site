'use strict';
// =====================================================================================================
// AERO CC DESIGN (designedbyc.fr, site de Corentin) — repris d'EDS Bot à l'identique, sur un programme à part.
// Devis du site → code ACC-XXXXX → MP à Corentin → /commande sur son Discord → salon privé client + Corentin.
// Panel /admin/ : connexion avec Discord (application du bot Aero CC Design), demandes, livrées, équipes, photos.
// Données : aerocc.json (demandes, invitations, sessions), aerocc-contenu.json, aerocc-images/ (dossier des données).
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Fichier } = require('../lib/store');
const { P, bits, aLaPermission, API } = require('../lib/discord');
const web = require('../lib/web');
const { rognerPng } = require('../lib/png');
const { creerTwitch } = require('./twitch');

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I pour éviter les confusions
const JOURS = 30;      // durée de validité d'un code pas encore utilisé
const GARDE = 365;     // les demandes restent un an dans le panel
const SESSION_J = 30;  // session du panel
// prix PAR VOITURE selon le nombre de voitures : garder les mêmes que TARIFS dans livrees.js (dépôt aerocc-site)
const TARIFS = [{ de: 1, a: 5, prix: 30 }, { de: 6, a: 9, prix: 27 }, { de: 10, prix: 25 }];
const STATUTS = ['nouveau', 'en cours', 'devis envoyé', 'accepté', 'terminé', 'refusé'];
// suivi voiture par voiture (panel) : étapes de chaque livrée, et paiement de la demande
const ETAPES = ['à faire', 'en dessin', 'aperçu envoyé', 'retouches', 'livrée'];
const PAIEMENTS = ['non payé', 'acompte', 'payé'];
const ROSE = 0xff1f49;
const CATEGORIE = '🎨 Commandes Aero CC';
const MEMBRE = [P.VIEW, P.SEND, P.HISTORY];
const ACCES = bits(...MEMBRE, P.ATTACH, P.EMBED);
const EPH = 64;

const liste = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
const sha256 = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const tarif = n => (TARIFS.find(t => n >= t.de && (t.a == null || n <= t.a)) || TARIFS[0]).prix;
const lireCode = s => { const t = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ACC/, ''); return t.length === 5 ? `ACC-${t}` : null; };
// « Flo Veninski » → « flo-veninski » (accents enlevés, tirets entre les mots)
const joli = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const eph = content => ({ type: 4, data: { content, flags: EPH, allowed_mentions: { parse: [] } } });

const RENOMMER = {
  name: 'renommer', type: 1, description: 'Aero CC Design : renomme le salon de ce ticket (Corentin / designers)',
  options: [{ type: 3, name: 'nom', description: 'Nouveau nom du salon (laisser vide pour ouvrir la fenêtre)', required: false, max_length: 90 }],
};
const COMMANDE = {
  name: 'commande', type: 1, description: 'Aero CC Design : ouvre ton ticket de commande avec le code reçu sur le site',
  options: [{ type: 3, name: 'code', description: 'Ton code de ticket, ex. ACC-7K2F9', required: true, max_length: 20 }],
};

function creerAerocc({ bot, dedie, dossier, env = process.env }) {
  const SITE = (env.AEROCC_SITE_URL || 'https://designedbyc.fr').replace(/\/$/, '');
  const RETOUR = `${SITE}/api/aerocc/admin/discord/retour`;
  // adresses d'où le panel peut envoyer des modifications (avec et sans www)
  const ORIGINES = new Set([SITE, SITE.replace('://', '://www.'), SITE.replace('://www.', '://')]);
  const ADMINS = liste(env.AEROCC_ADMINS || 'aero_cc');
  const OWNER_ID = env.OWNER_DISCORD_ID || '', OWNER_USER = (env.OWNER_USERNAME || 'arcadia7736').toLowerCase();
  const DESIGNERS = liste(env.AEROCC_DESIGNERS);
  const CATEGORY_ID = env.AEROCC_CATEGORY_ID || '';
  const CONTENU = path.join(dossier, 'aerocc-contenu.json');
  const IMG = path.join(dossier, 'aerocc-images');
  const LOGOS = path.join(dossier, 'aerocc-logos-rognes'); // logos d'équipes sans leurs marges (calculés une fois)
  const store = new Fichier(path.join(dossier, 'aerocc.json'), {});
  const db = () => { const d = store.data; d.commandes ||= {}; d.invites ||= {}; d.sessions ||= {}; return d; };
  const save = () => store.save();
  const discordOk = () => !!(bot && bot.pret);

  // serveur des tickets : AEROCC_GUILD_ID, sinon (bot dédié) le serveur où il est invité
  const serveurTickets = () => env.AEROCC_GUILD_ID || (bot && dedie ? [...bot.guilds][0] || '' : '');
  // Twitch de Corentin (onglet du panel, annonces de live, bandeau du site) : voir sites/twitch.js
  const twitch = creerTwitch({ bot, db, save, serveur: serveurTickets, env });

  function purge() {
    const limite = Date.now() - GARDE * 864e5, cmds = db().commandes;
    for (const [code, c] of Object.entries(cmds)) {
      const suivie = ['accepté', 'terminé'].includes(c.statut) || (c.paiement && c.paiement.recu > 0);
      if (!c.ticketId && !suivie && c.at < limite) delete cmds[code];
    }
  }
  const codeValide = c => !!c.userId || c.at >= Date.now() - JOURS * 864e5;

  // ---------- Discord : serveur, designers, invitation, MP ----------
  const cacheGuildes = new Map();
  async function guilde(id) {
    const c = cacheGuildes.get(id);
    if (c && c.exp > Date.now()) return c.g;
    const g = await bot.rest('GET', `/guilds/${id}`);
    cacheGuildes.set(id, { g, exp: Date.now() + 5 * 60e3 });
    return g;
  }
  // comptes (et rôles) qui reçoivent les tickets : AEROCC_DESIGNERS, sinon le propriétaire du serveur (Corentin)
  async function designers(guildId) {
    const roles = [], members = new Set();
    if (!discordOk() || !guildId) return { roles, members: [] };
    let g;
    try { g = await guilde(guildId); } catch (err) { console.error('[Aero CC] serveur introuvable :', err.message); return { roles, members: [] }; }
    for (const x of DESIGNERS.length ? DESIGNERS : [g.owner_id]) {
      if ((g.roles || []).some(r => r.id === x)) { roles.push(x); continue; }
      if (/^\d{17,20}$/.test(x)) {
        const m = await bot.rest('GET', `/guilds/${guildId}/members/${x}`).catch(() => null);
        if (m) members.add(m.user.id);
        continue;
      }
      const trouves = await bot.rest('GET', `/guilds/${guildId}/members/search?query=${encodeURIComponent(x)}&limit=10`).catch(() => null);
      const m = (trouves || []).find(mm => mm.user.username.toLowerCase() === x.toLowerCase());
      if (m) members.add(m.user.id);
    }
    return { roles, members: [...members] };
  }
  async function estDesigner(member, guildId) {
    if (!member) return false;
    const d = await designers(guildId);
    return d.members.includes(member.user.id) || d.roles.some(r => (member.roles || []).includes(r));
  }

  // fiche de la demande, dans le MP à Corentin et dans le salon du ticket
  function fiche(c, title, intro) {
    const voitures = (c.voitures || []).map(v => (v.qte > 1 ? `${v.nom} ×${v.qte}` : v.nom)).join('\n') || c.voiture || '';
    const champs = [
      ['Nom / pseudo', c.nom, true], ['E-mail', c.email, true], ['Équipe', c.equipe, true], ['Couleurs', c.couleurs, true],
      ['Voitures', voitures, false], ['Estimation', c.nb ? `${c.nb} voiture${c.nb > 1 ? 's' : ''} × ${c.prixU} € = **${c.nb * c.prixU} €**` : '', false],
    ];
    return {
      color: ROSE, title: title.slice(0, 256),
      description: `${intro}\n\n**${c.sujet === 'question' ? 'Question' : 'Son idée'} :**\n>>> ${c.message}`.slice(0, 4000),
      fields: champs.filter(([, v]) => v).map(([name, value, inline]) => ({ name, value: String(value).slice(0, 1024), inline })),
      footer: { text: `Aero CC Design · ${c.code}` }, timestamp: new Date(c.at).toISOString(),
    };
  }

  // lien d'invitation : AEROCC_INVITE, sinon un lien permanent créé une fois par le bot
  let inviteEchec = 0;
  async function invitation() {
    if (env.AEROCC_INVITE) return env.AEROCC_INVITE;
    const g = serveurTickets(), invites = db().invites;
    if (g && invites[g]) return invites[g];
    if (!discordOk() || !g || inviteEchec > Date.now()) return '';
    try {
      const gi = await guilde(g);
      const salons = await bot.rest('GET', `/guilds/${g}/channels`);
      const publics = salons.filter(s => s.type === 0 && !(s.permission_overwrites || []).some(o => o.id === g && aLaPermission(o.deny, P.VIEW)))
        .sort((a, b) => a.position - b.position);
      const ordre = [...new Set([gi.rules_channel_id, gi.system_channel_id].map(id => publics.find(s => s.id === id)).filter(Boolean).concat(publics))];
      let lien = '';
      for (const s of ordre.slice(0, 5)) {
        try {
          const inv = await bot.rest('POST', `/channels/${s.id}/invites`, { max_age: 0, max_uses: 0, unique: false }, { raison: 'Lien Discord du site Aero CC Design' });
          lien = `https://discord.gg/${inv.code}`; break;
        } catch {}
      }
      if (!lien) throw new Error('aucun salon public où créer une invitation');
      invites[g] = lien; save();
      return lien;
    } catch (err) {
      console.error('[Aero CC] invitation :', err.message);
      inviteEchec = Date.now() + 10 * 60e3; // on réessaie dans 10 min
      return '';
    }
  }

  // MP à Corentin dès qu'une demande arrive du site (même si le client ne va jamais sur Discord)
  async function prevenir(c) {
    if (!discordOk()) return console.error('[Aero CC] pas de bot Discord connecté : demande enregistrée, sans MP.');
    const { members } = await designers(serveurTickets());
    if (!members.length) return console.error('[Aero CC] personne à prévenir (bot pas encore sur le serveur de Corentin, ou réglage AEROCC_DESIGNERS).');
    const e = fiche(c, `🆕 Nouvelle ${c.sujet === 'question' ? 'question' : 'demande de livrée'} · ${c.code}`,
      `Envoyée depuis le site. Son salon privé s'ouvrira quand le client tapera **/commande ${c.code}** sur Discord.`);
    for (const id of members) {
      await bot.mp(id, { embeds: [e] }).then(ok => { if (!ok) console.error(`[Aero CC] MP fermés pour ${id}`); })
        .catch(err => console.error('[Aero CC] MP :', err.message));
    }
  }

  // ---------- annonce des nouvelles livrées sur le Discord de Corentin ----------
  // Dès qu'une livrée avec photo apparaît dans le panel, le bot la publie dans le salon des annonces :
  // AEROCC_ANNONCES_ID, sinon un salon dont le nom contient « livrée(s) », sinon il crée « 🎨┃nouvelles-livrées » (lecture seule).
  // AEROCC_ANNONCES=off pour couper. Chaque livrée n'est annoncée qu'une fois (même si elle est modifiée ensuite).
  const sansAccent = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const slugEquipe = t => sansAccent(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'equipe'; // comme le site
  const cleLivree = l => sansAccent(`${l.equipe}|${l.nom}`);
  const absolue = u => (/^https:\/\//.test(u) ? u : `${SITE}/${String(u).replace(/^\//, '')}`);
  // salon des annonces sur le Discord de Corentin (AEROCC_ANNONCES_ID pour en changer)
  const ANNONCES_SALON = env.AEROCC_ANNONCES_ID || '1549494781090988152';
  async function salonAnnonces() {
    const g = serveurTickets(), d = db();
    if (!g) return '';
    // le salon prévu, s'il existe bien sur le serveur de Corentin ; sinon choix automatique
    const prevu = await bot.rest('GET', `/channels/${ANNONCES_SALON}`).then(c => (c && c.guild_id === g ? c.id : ''), () => '');
    if (prevu) return prevu;
    const salons = await bot.rest('GET', `/guilds/${g}/channels`);
    if (d.salonAnnonces && salons.some(x => x.id === d.salonAnnonces)) return d.salonAnnonces;
    let s = salons.filter(x => (x.type === 0 || x.type === 5) && /livree/.test(sansAccent(x.name))).sort((a, b) => a.position - b.position)[0];
    if (!s) s = await bot.rest('POST', `/guilds/${g}/channels`, {
      name: '🎨┃nouvelles-livrées', type: 0, topic: 'Les nouvelles livrées Designed by C, publiées automatiquement depuis designedbyc.fr',
      permission_overwrites: [{ id: g, type: 0, allow: bits(P.VIEW, P.HISTORY), deny: bits(P.SEND) }, { id: bot.user.id, type: 1, allow: bits(P.VIEW, P.SEND, P.EMBED, P.HISTORY), deny: '0' }],
    }, { raison: 'Annonces des nouvelles livrées Aero CC' });
    d.salonAnnonces = s.id; save();
    return s.id;
  }
  function annonce(l) {
    const eq = l.equipe || '';
    return {
      content: '🎨 **Nouvelle livrée !**',
      embeds: [{
        color: ROSE, title: l.nom.slice(0, 256), url: `${SITE}/livrees${eq ? `#equipe-${slugEquipe(eq)}` : ''}`,
        description: [[eq && `**${eq}**`, l.voiture, l.numero && `#${l.numero}`].filter(Boolean).join(' · '), l.description].filter(Boolean).join('\n\n').slice(0, 4000),
        ...(l.image ? { image: { url: absolue(l.image) } } : {}), footer: { text: 'Designed by C · designedbyc.fr' }, timestamp: new Date().toISOString(),
      }, ...(l.images || []).slice(1, 4).map(u => ({ url: `${SITE}/livrees${eq ? `#equipe-${slugEquipe(eq)}` : ''}`, image: { url: absolue(u) } }))],
      components: [{ type: 1, components: [
        { type: 2, style: 5, label: 'Voir sur le site', url: `${SITE}/livrees${eq ? `#equipe-${slugEquipe(eq)}` : ''}` },
        { type: 2, style: 5, label: 'Commander la mienne', url: `${SITE}/contact` },
      ] }],
      allowed_mentions: { parse: [] },
    };
  }
  // bouton « Poster sur Discord » du panel : publie une livrée à la demande (même déjà annoncée, ou sans photo)
  let dernierPost = 0;
  async function posterLivree(b) {
    const l = ((contenu() || {}).livrees || []).find(x => cleLivree(x) === cleLivree({ equipe: String(b.equipe || ''), nom: String(b.nom || '') }));
    if (!l) throw Object.assign(new Error('Livrée introuvable : enregistre-la d’abord.'), { status: 404 });
    if (!discordOk()) throw Object.assign(new Error('Le bot Discord n’est pas connecté pour le moment, réessaie dans un instant.'), { status: 503 });
    if (Date.now() - dernierPost < 5000) throw Object.assign(new Error('Doucement : attends quelques secondes entre deux posts.'), { status: 429 });
    const salon = await salonAnnonces();
    if (!salon) throw Object.assign(new Error('Aucun salon Discord trouvé pour les annonces.'), { status: 503 });
    dernierPost = Date.now();
    await bot.rest('POST', `/channels/${salon}/messages`, annonce(l));
    (db().annoncees ||= {})[cleLivree(l)] = Date.now(); save();
    return { ok: true, salon: `https://discord.com/channels/${serveurTickets()}/${salon}` };
  }
  async function annoncerNouvelles(avant, apres) {
    if (/^(off|non|0)$/i.test(env.AEROCC_ANNONCES || '')) return;
    const d = db();
    if (!d.annoncees) { // première fois : les livrées déjà en ligne ne sont pas annoncées
      d.annoncees = {};
      for (const l of (avant && avant.livrees) || []) if (l.image) d.annoncees[cleLivree(l)] = Date.now();
      save();
    }
    const nouvelles = apres.livrees.filter(l => l.image && !d.annoncees[cleLivree(l)]);
    if (!nouvelles.length) return;
    if (!discordOk()) return console.error('[Aero CC] annonce des livrées : bot Discord pas connecté, réessai au prochain enregistrement.');
    const salon = await salonAnnonces();
    if (!salon) return console.error('[Aero CC] annonce des livrées : pas de serveur Discord (bot pas encore invité chez Corentin ?).');
    for (const l of nouvelles.slice(0, 5)) { // 5 au plus par enregistrement, les suivantes au prochain
      await bot.rest('POST', `/channels/${salon}/messages`, annonce(l));
      d.annoncees[cleLivree(l)] = Date.now(); save();
    }
  }

  // ---------- message d'accueil sur le Discord de Corentin ----------
  // Salon par défaut : celui où arrivent les nouveaux membres sur le Discord de Corentin.
  const ACCUEIL_SALON = env.AEROCC_ACCUEIL_ID || '1549493179223515260';
  // Un message permanent avec deux boutons : « J'ai déjà un code de devis » (fenêtre pour coller ACC-XXXXX → ticket)
  // et « Faire mon devis » (page devis du site). Salon : AEROCC_ACCUEIL_ID, sinon un salon « bienvenue / accueil / welcome »,
  // sinon le salon des messages d'arrivée de Discord, sinon le bot crée « 👋┃bienvenue » (lecture seule). AEROCC_ACCUEIL=off pour couper.
  // Remis en place au démarrage s'il a été supprimé ; mis à jour si son texte change (ACCUEIL_V).
  const ACCUEIL_V = 1;
  function messageAccueil() {
    return {
      embeds: [{
        color: ROSE, title: '👋 Bienvenue chez Designed by C',
        description: [
          'Tu veux une livrée sur mesure pour **Le Mans Ultimate** ? Tout se passe en deux étapes :',
          '**📝 Pas encore de demande ?**\nClique sur « Faire mon devis » : choisis tes voitures et décris ton idée sur le site. Tu reçois aussitôt ton **code de devis** (ACC-XXXXX).',
          '**🎟️ Tu as déjà ton code ?**\nClique sur « J\'ai déjà un code de devis » et colle-le (ou tape `/commande ACC-XXXXX`). Un **salon privé** s\'ouvre entre toi et Corentin, avec ta demande.',
        ].join('\n\n'),
        footer: { text: 'Designed by C · designedbyc.fr' },
      }],
      components: [{ type: 1, components: [
        { type: 2, style: 1, label: 'J\'ai déjà un code de devis', emoji: { name: '🎟️' }, custom_id: 'acccode' },
        { type: 2, style: 5, label: 'Faire mon devis', emoji: { name: '📝' }, url: `${SITE}/contact` },
      ] }],
      allowed_mentions: { parse: [] },
    };
  }
  const fenetreCode = () => ({
    type: 9, data: { custom_id: 'acccodeok', title: 'Récupérer mon devis', components: [{ type: 1, components: [
      { type: 4, custom_id: 'code', label: 'Ton code de devis (reçu sur le site)', style: 1, placeholder: 'ACC-XXXXX', min_length: 5, max_length: 20, required: true },
    ] }] },
  });
  async function installerAccueil() {
    if (/^(off|non|0)$/i.test(env.AEROCC_ACCUEIL || '') || !discordOk()) return;
    const g = serveurTickets(); if (!g) return;
    const d = db(), a = d.accueil;
    if (a && a.guild === g) { // déjà posté : encore là ? à jour ?
      const ok = await bot.rest('GET', `/channels/${a.salon}/messages/${a.message}`).then(() => true, () => false);
      if (ok) {
        if (a.v !== ACCUEIL_V) { await bot.rest('PATCH', `/channels/${a.salon}/messages/${a.message}`, messageAccueil()); a.v = ACCUEIL_V; save(); }
        return;
      }
    }
    // le salon prévu, s'il existe bien sur le serveur de Corentin ; sinon choix automatique
    let salon = await bot.rest('GET', `/channels/${ACCUEIL_SALON}`).then(c => (c && c.guild_id === g ? c.id : ''), () => '');
    if (!salon) {
      const salons = await bot.rest('GET', `/guilds/${g}/channels`);
      const s = salons.filter(x => x.type === 0 && /bienvenue|accueil|welcome/.test(sansAccent(x.name))).sort((x, y) => x.position - y.position)[0];
      salon = s ? s.id : (await guilde(g)).system_channel_id;
      if (!salon) salon = (await bot.rest('POST', `/guilds/${g}/channels`, {
        name: '👋┃bienvenue', type: 0, position: 0, topic: 'Commander une livrée Designed by C',
        permission_overwrites: [{ id: g, type: 0, allow: bits(P.VIEW, P.HISTORY), deny: bits(P.SEND) }, { id: bot.user.id, type: 1, allow: bits(P.VIEW, P.SEND, P.EMBED, P.HISTORY), deny: '0' }],
      }, { raison: 'Accueil Aero CC Design' })).id;
    }
    const m = await bot.rest('POST', `/channels/${salon}/messages`, messageAccueil());
    await bot.rest('PUT', `/channels/${salon}/pins/${m.id}`).catch(() => {}); // épinglé si le bot en a le droit
    d.accueil = { guild: g, salon, message: m.id, v: ACCUEIL_V }; save();
    console.log(`[Aero CC] message d'accueil posté dans le salon ${salon}`);
  }

  // nouveau membre sur le Discord de Corentin : mentionné dans le salon d'accueil, avec les deux boutons
  // (le bot doit avoir « Server Members Intent » activé dans le portail Discord ; AEROCC_BIENVENUE=off pour couper)
  const boutonsAccueil = () => messageAccueil().components;
  async function accueillir(m) {
    if (!m || !m.user || m.user.bot || m.guild_id !== serveurTickets() || !discordOk()) return;
    if (!db().accueil || db().accueil.guild !== m.guild_id) await installerAccueil();
    const a = db().accueil; if (!a) return;
    await bot.rest('POST', `/channels/${a.salon}/messages`, {
      content: `👋 Bienvenue <@${m.user.id}> ! Tu veux une livrée sur mesure ?\n` +
        '• **Pas encore de demande** → « Faire mon devis » : tu reçois ton code ACC-XXXXX sur le site.\n' +
        '• **Tu as ton code** → « J\'ai déjà un code de devis » : ton salon privé avec Corentin s\'ouvre.',
      components: boutonsAccueil(),
      allowed_mentions: { users: [m.user.id] },
    });
  }

  // ---------- formulaire du site (public) ----------
  const envois = new Map(); // adresse IP → horodatages des envois de la dernière heure
  async function commande(req, res) {
    if (req.method !== 'POST') return web.json(res, 405, { error: 'Méthode non autorisée.' });
    const ip = web.ipClient(req), now = Date.now();
    const local = !ip || /^(::1|127\.|::ffff:127\.)/.test(ip); // sans en-tête de nginx, toutes les demandes ont la même adresse
    const miens = (envois.get(ip) || []).filter(t => t > now - 3600e3);
    if (miens.length >= (local ? 30 : 5)) return web.json(res, 429, { error: 'Trop de demandes envoyées depuis votre connexion.' });
    let b; try { b = await web.lireJson(req, 20000); } catch { return web.json(res, 400, { error: 'Demande illisible.' }); }
    if (b.site) return web.json(res, 400, { error: 'Demande refusée.' }); // champ piège rempli : robot
    const ligne = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    const question = b.sujet === 'question';
    const voitures = []; // [{ nom, qte }], une ligne par modèle
    if (!question && Array.isArray(b.voitures)) for (const v of b.voitures.slice(0, 40)) {
      const nom = ligne(v?.nom, 60), qte = Math.min(50, Math.max(0, Math.floor(Number(v?.qte) || 0)));
      if (!nom || !qte) continue;
      const deja = voitures.find(x => x.nom === nom);
      if (deja) deja.qte = Math.min(50, deja.qte + qte); else voitures.push({ nom, qte });
    }
    const nb = voitures.reduce((a, v) => a + v.qte, 0);
    const c = {
      nom: ligne(b.nom, 80), email: ligne(b.email, 120), sujet: question ? 'question' : 'commande',
      voitures, nb, prixU: nb ? tarif(nb) : 0,
      equipe: question ? '' : ligne(b.equipe, 80), couleurs: question ? '' : ligne(b.couleurs, 120),
      message: String(b.message ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000),
    };
    if (!c.nom || !c.message) return web.json(res, 400, { error: 'Le nom et la description sont obligatoires.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return web.json(res, 400, { error: 'Adresse e-mail invalide.' });
    if (!question && !nb) return web.json(res, 400, { error: 'Choisissez au moins une voiture.' });
    purge();
    const cmds = db().commandes;
    if (Object.values(cmds).filter(x => !x.userId && codeValide(x)).length >= 300) return web.json(res, 503, { error: 'Trop de demandes en attente.' });
    let code;
    do code = 'ACC-' + Array.from({ length: 5 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join(''); while (cmds[code]);
    cmds[code] = { code, at: now, statut: 'nouveau', ...c };
    noter(cmds[code], c.nom, 'Demande reçue depuis le site');
    miens.push(now); envois.set(ip, miens);
    if (envois.size > 2000) for (const [k, v] of envois) if (!v.some(t => t > now - 3600e3)) envois.delete(k);
    save();
    prevenir(cmds[code]).catch(err => console.error('[Aero CC] :', err.message));
    return web.json(res, 200, { ok: true, code, invite: await invitation() });
  }

  // ---------- Discord : /commande et bouton de fermeture ----------
  // /commande ACC-XXXXX, ou le code collé dans la fenêtre du bouton « J'ai déjà un code » (codeSaisi)
  // codes faux par compte Discord : au-delà de 8 en une heure, plus d'essai (empêche de deviner le code d'un autre client)
  const codesFaux = new Map();
  const tropDeCodesFaux = uid => (codesFaux.get(uid) || []).filter(t => t > Date.now() - 3600e3).length >= 8;
  function codeFaux(uid) {
    const now = Date.now(), l = (codesFaux.get(uid) || []).filter(t => t > now - 3600e3);
    l.push(now); codesFaux.set(uid, l);
    if (codesFaux.size > 5000) for (const [k, v] of codesFaux) if (!v.some(t => t > now - 3600e3)) codesFaux.delete(k);
  }
  function ticket(i, codeSaisi) {
    const g = serveurTickets();
    if (!i.guild_id || i.guild_id !== g) return eph('Cette commande ne fonctionne pas sur ce serveur.');
    const opt = (i.data.options || []).find(o => o.name === 'code');
    const code = lireCode(codeSaisi !== undefined ? codeSaisi : opt && opt.value);
    purge();
    const uid = i.member.user.id;
    if (tropDeCodesFaux(uid)) return eph('⏳ Trop de codes incorrects : réessaie dans une heure, ou demande à Corentin.');
    const c = code && db().commandes[code];
    if (!c || !codeValide(c)) { codeFaux(uid); return eph(`❌ Code ${code ? `**${code}** ` : ''}inconnu ou expiré. Vérifie-le (format ACC-XXXXX) ou refais une demande sur le site.`); }
    if (c.userId && c.userId !== uid) return eph('❌ Ce code a déjà servi à ouvrir un ticket.');
    return {
      ensuite: async () => {
        if (c.ticketId) {
          const deja = await bot.rest('GET', `/channels/${c.ticketId}`).catch(() => null);
          if (deja) return { content: `Ton ticket est déjà ouvert : <#${deja.id}>` };
        }
        const d = await designers(g), moi = bot.user.id;
        const ow = (id, type, allow) => ({ id, type, allow: typeof allow === 'string' ? allow : bits(...allow), deny: '0' });
        const owDesigners = [...d.roles.map(id => ow(id, 0, ACCES)), ...d.members.filter(id => id !== uid && id !== moi).map(id => ow(id, 1, ACCES))];
        let parent = CATEGORY_ID;
        if (!parent) {
          const salons = await bot.rest('GET', `/guilds/${g}/channels`);
          const trouve = salons.find(s => s.type === 4 && s.name === CATEGORIE);
          parent = trouve ? trouve.id : (await bot.rest('POST', `/guilds/${g}/channels`, {
            name: CATEGORIE, type: 4,
            permission_overwrites: [{ id: g, type: 0, allow: '0', deny: bits(P.VIEW) }, ow(moi, 1, MEMBRE), ...owDesigners.filter(o => o.id !== uid)],
          }, { raison: 'Catégorie des commandes Aero CC' })).id;
        }
        const nomAffiche = i.member.nick || i.member.user.global_name || i.member.user.username;
        // nom du salon : numéro qui suit les tickets déjà là (002_eds, 003-wrt…) + équipe du devis (sinon le pseudo)
        const existants = await bot.rest('GET', `/guilds/${g}/channels`).catch(() => []);
        let max = 0;
        for (const s of existants || []) {
          if (s.type !== 0 || s.parent_id !== parent) continue;
          const m = /^(\d{1,4})(?:[-_ ]|$)/.exec(String(s.name || '').replace(/^[^a-z0-9]+/i, ''));
          if (m) max = Math.max(max, Number(m[1]));
        }
        const d0 = db(); d0.numeroTicket = Math.max(d0.numeroTicket || 0, max) + 1;
        const base = (joli(c.equipe) || joli(nomAffiche) || 'client').slice(0, 24).replace(/-+$/, '');
        const ch = await bot.rest('POST', `/guilds/${g}/channels`, {
          name: `${c.sujet === 'question' ? '💬' : '🎨'}┃${String(d0.numeroTicket).padStart(3, '0')}-${base}`, type: 0, parent_id: parent,
          topic: `Aero CC Design · ${c.sujet === 'question' ? 'question' : 'commande de livrée'} ${code}`,
          permission_overwrites: [
            { id: g, type: 0, allow: '0', deny: bits(P.VIEW) },
            ow(moi, 1, [...MEMBRE, P.EMBED]),
            ow(uid, 1, ACCES),
            ...owDesigners,
          ],
        }, { raison: `Ticket Aero CC ${code}` });
        Object.assign(c, { ticketId: ch.id, guildId: g, userId: uid, ouvert: Date.now() });
        noter(c, nomAffiche, 'Ticket Discord ouvert');
        delete c.ferme;
        if (!c.statut || c.statut === 'nouveau') c.statut = 'en cours';
        save();
        const e = fiche(c, `🎨 ${c.sujet === 'question' ? 'Question' : 'Commande de livrée'} · ${code}`,
          `Salut <@${uid}> ! Voici ta demande envoyée depuis le site. Corentin te répond ici.\nTu peux envoyer tes images d'inspiration directement dans ce salon.`);
        const pings = [...d.members.filter(id => id !== uid).map(id => `<@${id}>`), ...d.roles.map(id => `<@&${id}>`)];
        await bot.rest('POST', `/channels/${ch.id}/messages`, {
          content: [...pings, `<@${uid}>`].join(' '), embeds: [e],
          components: [{ type: 1, components: [{ type: 2, style: 2, label: '🔒 Fermer le ticket', custom_id: `acclose:${code}` }, { type: 2, style: 2, label: '✏️ Renommer le salon', custom_id: `accrename:${code}` }] }],
          allowed_mentions: { users: [...new Set([...d.members, uid])], roles: d.roles },
        });
        return { content: `✅ Ton ticket est ouvert : <#${ch.id}>` };
      },
    };
  }

  function fermer(i, confirme, code) {
    return {
      ensuite: async () => {
        const c = db().commandes[code];
        const uid = i.member && i.member.user.id;
        const autorise = aLaPermission(i.member && i.member.permissions, P.ADMIN) || (c && c.userId === uid) || await estDesigner(i.member, i.guild_id);
        if (!autorise) return { content: 'Seuls le client et le designer peuvent fermer ce ticket.' };
        if (!confirme) {
          return {
            content: 'Fermer ce ticket ? Le salon et ses messages seront supprimés : pensez à enregistrer vos fichiers avant.',
            components: [{ type: 1, components: [{ type: 2, style: 4, label: 'Oui, fermer et supprimer', custom_id: `accloseok:${code}` }] }],
          };
        }
        if (c) { delete c.ticketId; c.ferme = Date.now(); save(); }
        const nom = (i.member && i.member.user.username) || '?';
        setTimeout(() => bot.rest('DELETE', `/channels/${i.channel_id}`, undefined, { raison: `Ticket ${code} fermé par ${nom}` }).catch(() => {}), 2000);
        return { content: '🔒 Fermeture du ticket…' };
      },
    };
  }

  // ---------- renommer le salon d'un ticket (Corentin, designers, admins du serveur) ----------
  const peutRenommer = async i => aLaPermission(i.member && i.member.permissions, P.ADMIN) || aLaPermission(i.member && i.member.permissions, P.MANAGE_CHANNELS) || await estDesigner(i.member, i.guild_id);
  const ticketDuSalon = id => Object.values(db().commandes).find(c => c.ticketId === id) || null;
  // Discord : minuscules, pas d'espaces dans un salon texte (il le ferait de toute façon), 100 caractères max
  const nomSalon = s => String(s || '').trim().replace(/\s+/g, '-').slice(0, 100);
  async function fenetreRenommer(i) {
    if (!i.guild_id || i.guild_id !== serveurTickets()) return eph('Cette commande ne fonctionne pas sur ce serveur.');
    if (!ticketDuSalon(i.channel_id)) return eph('Utilise cette commande dans le salon d’un ticket de commande.');
    if (!await peutRenommer(i)) return eph('Seul Corentin (ou un designer) peut renommer le salon du ticket.');
    const actuel = (i.channel && i.channel.name) || '';
    return { type: 9, data: { custom_id: 'accrenameok', title: 'Renommer le salon du ticket', components: [{ type: 1, components: [
      { type: 4, custom_id: 'nom', label: 'Nouveau nom du salon', style: 1, value: actuel.slice(0, 90), placeholder: 'ex. 004-wrt', min_length: 1, max_length: 90, required: true },
    ] }] } };
  }
  function renommer(i, saisi) {
    return {
      ensuite: async () => {
        if (!await peutRenommer(i)) return { content: 'Seul Corentin (ou un designer) peut renommer le salon du ticket.' };
        const c = ticketDuSalon(i.channel_id);
        if (!c) return { content: 'Ce salon n’est pas un ticket de commande.' };
        const nom = nomSalon(saisi);
        if (!nom) return { content: 'Indique un nom pour le salon.' };
        try {
          const ch = await bot.rest('PATCH', `/channels/${i.channel_id}`, { name: nom }, { raison: `Ticket ${c.code || ''} renommé par ${(i.member && i.member.user.username) || '?'}` });
          c.nomSalon = ch.name; save();
          return { content: `✏️ Salon renommé : **${ch.name}**` };
        } catch (err) {
          if (err.status === 429) return { content: '⏳ Discord limite à 2 changements de nom toutes les 10 minutes par salon. Réessaie dans quelques minutes.' };
          if (err.status === 403) return { content: '❌ Le bot n’a pas la permission « Gérer les salons » sur ce salon.' };
          if (err.status === 400) return { content: '❌ Nom refusé par Discord. Essaie un nom plus simple.' };
          throw err;
        }
      },
    };
  }

  // salon de ticket supprimé à la main : la demande reste dans le panel, marquée fermée
  function salonSupprime(id) {
    for (const c of Object.values(db().commandes)) if (c.ticketId === id) { delete c.ticketId; c.ferme = Date.now(); save(); }
  }
  // sans connexion « en ligne » (Node 20), on vérifie de temps en temps que les salons des tickets existent encore
  async function verifierTickets() {
    if (!discordOk()) return;
    for (const c of Object.values(db().commandes)) {
      if (!c.ticketId) continue;
      try { await bot.rest('GET', `/channels/${c.ticketId}`); }
      catch (err) { if (err.status === 404 || err.code === 10003) salonSupprime(c.ticketId); }
    }
  }

  // ---------- panel de Corentin ----------
  function contenu() { try { return JSON.parse(fs.readFileSync(CONTENU, 'utf8')); } catch { return null; } }

  // nettoyage de ce que le panel envoie : textes bornés, images et liens contrôlés
  function contenuPropre(b) {
    const txt = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const img = v => { const t = txt(v, 200).replace(/\?.*$/, ''); return /^(images\/[\w/.-]+\.(png|jpe?g|webp)|\/api\/aerocc\/images\/[a-f0-9]{16}\.(png|jpg|webp))$/i.test(t) && !t.includes('..') ? t : ''; };
    const hex = v => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
    const lien = v => { const t = txt(v, 300); return /^https:\/\/[^\s"'<>]+$/i.test(t) ? t : ''; };
    const vus = new Set();
    const equipes = (Array.isArray(b.equipes) ? b.equipes : []).slice(0, 100).map(e => ({
      nom: txt(e?.nom, 60), logo: img(e?.logo), fond: hex(e?.fond), couleur: hex(e?.couleur) || '#111111', texte: txt(e?.texte, 400), lien: lien(e?.lien),
    })).filter(e => e.nom && !vus.has(e.nom.toLowerCase()) && vus.add(e.nom.toLowerCase()));
    const livrees = (Array.isArray(b.livrees) ? b.livrees : []).slice(0, 300).map(l => {
      // plusieurs photos : « images » (la 1re est la photo principale, recopiée dans « image » pour l'existant)
      const photos = [...new Set((Array.isArray(l?.images) ? l.images : [l?.image]).map(img).filter(Boolean))].slice(0, 10);
      const o = { nom: txt(l?.nom, 60), voiture: txt(l?.voiture, 60), equipe: txt(l?.equipe, 60), image: photos[0] || '', description: String(l?.description ?? '').trim().slice(0, 600) };
      if (photos.length > 1) o.images = photos;
      const num = txt(l?.numero, 6).replace(/^#/, ''); if (num) o.numero = num;
      if (l?.vedette) o.vedette = true;
      // visuel de démonstration (livrées d'exemple sans photo)
      if (!o.image && ['bande', 'diagonale', 'split', 'eclat'].includes(l?.motif)) Object.assign(o, { motif: l.motif, base: hex(l.base) || '#FFFFFF', accent: hex(l.accent) || '#111111', accent2: hex(l.accent2) || '#FF1F49' });
      return o;
    }).filter(l => l.nom);
    return { equipes, livrees, maj: Date.now() };
  }

  // photos : envoyées déjà réduites par le panel (base64), vérifiées puis rangées sous un nom au hasard
  function enregistrerImage(data) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
    if (!m) throw new Error('Image illisible (PNG, JPG ou WebP).');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 4.5e6) throw new Error('Image trop lourde (4,5 Mo maximum).');
    const sig = buf.subarray(0, 12).toString('hex');
    const ext = sig.startsWith('ffd8ff') ? 'jpg' : sig.startsWith('89504e47') ? 'png' : (sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP') ? 'webp' : null;
    if (!ext) throw new Error('Format d’image non reconnu.');
    fs.mkdirSync(IMG, { recursive: true });
    const nom = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(IMG, nom), buf);
    return `/api/aerocc/images/${nom}`;
  }
  function image(res, p) {
    const nom = path.basename(p);
    if (!/^[a-f0-9]{16}\.(png|jpg|webp)$/.test(nom) || !fs.existsSync(path.join(IMG, nom))) return web.envoyer(res, 404, 'text/plain; charset=utf-8', 'Introuvable');
    // logos d'équipes : servis sans leurs marges vides, pour qu'ils aient tous la même taille sur le site
    if (nom.endsWith('.png') && (contenu()?.equipes || []).some(e => path.basename(e.logo || '') === nom)) return web.envoyerImage(res, logoRogne(nom));
    web.envoyerImage(res, path.join(IMG, nom));
  }
  function logoRogne(nom) {
    const cache = path.join(LOGOS, nom);
    if (fs.existsSync(cache)) return cache;
    let png = null;
    try { png = rognerPng(fs.readFileSync(path.join(IMG, nom))); } catch (err) { console.error('Aero CC, recadrage du logo :', err.message); }
    if (!png) return path.join(IMG, nom); // rien à recadrer : l'image telle quelle
    try { fs.mkdirSync(LOGOS, { recursive: true }); fs.writeFileSync(cache, png); return cache; } catch { return path.join(IMG, nom); }
  }
  // contenu public : « ?logo=1 » sur les logos envoyés, pour que les navigateurs reprennent la version recadrée
  // (le panel, lui, lit /api/aerocc/admin/contenu, sans ce suffixe)
  function contenuPublic() {
    const ct = contenu(); if (!ct) return {};
    return { ...ct, equipes: (ct.equipes || []).map(e => (/^\/api\/aerocc\/images\/[a-f0-9]{16}\.png$/.test(e.logo || '') ? { ...e, logo: `${e.logo}?logo=1` } : e)) };
  }
  // photos qui ne servent plus (remplacées ou supprimées) : effacées au bout de 2 h
  function nettoyerImages(ct) {
    if (!fs.existsSync(IMG)) return;
    const utilisees = new Set([...ct.equipes.map(e => e.logo), ...ct.livrees.flatMap(l => [l.image, ...(l.images || [])])].filter(Boolean).map(u => path.basename(u)));
    for (const f of fs.readdirSync(IMG)) {
      const full = path.join(IMG, f);
      if (!utilisees.has(f) && fs.existsSync(path.join(LOGOS, f))) fs.unlinkSync(path.join(LOGOS, f));
      if (!utilisees.has(f) && fs.statSync(full).mtimeMs < Date.now() - 2 * 3600e3) fs.unlinkSync(full);
    }
  }

  // connexion : seuls Corentin (AEROCC_ADMINS) et le propriétaire (OWNER_DISCORD_ID / OWNER_USERNAME) entrent
  // Un nom d'utilisateur Discord peut changer puis être repris par quelqu'un d'autre : quand l'accès est donné par un nom
  // (AEROCC_ADMINS=aero_cc, OWNER_USERNAME), l'identifiant du compte est retenu à la première connexion, et seul ce compte entre ensuite.
  function parNom(id, u) {
    const lies = (db().adminsLies ||= {});
    if (!lies[u]) { lies[u] = id; save(); console.log(`[Aero CC] panel : accès de « ${u} » lié au compte Discord ${id}`); }
    return lies[u] === id;
  }
  function autorise(id, username) {
    const u = String(username || '').toLowerCase();
    if (OWNER_ID ? id === OWNER_ID : (u === OWNER_USER && parNom(id, u))) return true;
    if (ADMINS.includes(id)) return true;
    return ADMINS.some(x => x.toLowerCase() === u) && parNom(id, u);
  }
  function session(req) {
    const tok = web.cookies(req).acc_admin; if (!tok) return false;
    const sess = db().sessions, h = sha256(tok);
    if (!sess[h]) return false;
    // session expirée, ou compte qui n'a plus le droit (AEROCC_ADMINS modifié)
    if (sess[h].exp < Date.now() || (sess[h].id && !autorise(sess[h].id, sess[h].user))) { delete sess[h]; save(); return false; }
    return sess[h];
  }
  function pourPanel(c) {
    const guild = c.guildId || serveurTickets();
    return { code: c.code, at: c.at, nom: c.nom, email: c.email, sujet: c.sujet, voitures: c.voitures || [], nb: c.nb || 0, prixU: c.prixU || 0,
      equipe: c.equipe || '', couleurs: c.couleurs || '', message: c.message, statut: c.statut || 'nouveau', note: c.note || '', reponses: c.reponses || [],
      ticket: c.ticketId ? `https://discord.com/channels/${guild}/${c.ticketId}` : '', ticketOuvert: !!c.ticketId, ferme: c.ferme || null, discord: !!c.userId,
      suivi: suiviDe(c), prixFinal: c.prixFinal ?? null, prixTotal: prixTotal(c), paiement: c.paiement || { statut: 'non payé', recu: 0 },
      echeance: c.echeance || '', priorite: !!c.priorite, manuel: !!c.manuel, source: c.source || 'site', journal: (c.journal || []).slice(-100) };
  }
  // une ligne de suivi par voiture commandée (2 × Porsche 963 → 2 lignes), créée au premier passage
  function suiviDe(c) {
    if (c.sujet === 'question') return [];
    if (!Array.isArray(c.suivi)) {
      c.suivi = [];
      for (const v of c.voitures || []) for (let k = 0; k < (v.qte || 1); k++) c.suivi.push({ id: crypto.randomBytes(4).toString('hex'), voiture: v.nom, etape: 0, note: '' });
    }
    return c.suivi;
  }
  // prix total : prix fixé à la main, sinon le dernier prix envoyé au client, sinon l'estimation du site
  function prixTotal(c) {
    if (c.prixFinal != null) return c.prixFinal;
    const r = [...(c.reponses || [])].reverse().find(x => x.prix);
    return r ? r.prix : (c.nb || 0) * (c.prixU || 0);
  }
  // les voitures de la demande suivent les lignes du suivi (ajout / retrait de voitures)
  function recompter(c) {
    const m = new Map();
    for (const l of c.suivi || []) m.set(l.voiture, (m.get(l.voiture) || 0) + 1);
    c.voitures = [...m].map(([nom, qte]) => ({ nom, qte }));
    c.nb = c.voitures.reduce((a, v) => a + v.qte, 0);
    c.prixU = c.nb ? tarif(c.nb) : 0;
  }
  const noter = (c, qui, texte) => { (c.journal ||= []).push({ at: Date.now(), qui, texte }); if (c.journal.length > 200) c.journal.splice(0, c.journal.length - 200); };

  const etats = new Map(); // état OAuth → expiration
  const COOKIE = 'Path=/api/aerocc/admin; HttpOnly; Secure; SameSite=Lax';
  async function admin(req, res, p) {
    const post = req.method === 'POST';
    const vers = (q, entetes) => web.rediriger(res, `${SITE}/admin/${q ? '?' + q : ''}`, entetes);
    if (post && !String(req.headers['content-type'] || '').startsWith('application/json')) return web.json(res, 415, { error: 'Format refusé.' });
    // demande venue d'un autre site (CSRF) : refusée, en plus du cookie SameSite et du format JSON obligatoire
    const origine = req.headers.origin;
    if (post && origine && !ORIGINES.has(origine)) return web.json(res, 403, { error: 'Origine refusée.' });
    // sans session, rien n'est lu : personne ne peut faire charger de gros envois au serveur sans être connecté
    if (post && !session(req)) { req.resume(); return web.json(res, 401, { error: 'non connecté' }); }
    let b = {};
    if (post) { try { b = await web.lireJson(req, p === '/api/aerocc/admin/image' ? 6.5e6 : 400000); } catch (err) { return web.json(res, 400, { error: err.message }); } }

    // --- connexion avec Discord (application du bot Aero CC Design) ---
    if (p === '/api/aerocc/admin/discord') {
      if (!discordOk() || !bot.secret) { console.error('[Aero CC] connexion au panel impossible : bot non connecté ou AEROCC_CLIENT_SECRET manquant.'); return vers('erreur=connexion'); }
      for (const [k, exp] of etats) if (exp < Date.now()) etats.delete(k);
      const state = crypto.randomBytes(16).toString('hex');
      etats.set(state, Date.now() + 10 * 60e3);
      const q = new URLSearchParams({ client_id: bot.app.id, response_type: 'code', scope: 'identify', redirect_uri: RETOUR, state, prompt: 'none' });
      return web.rediriger(res, `https://discord.com/oauth2/authorize?${q}`, { 'Set-Cookie': `acc_etat=${state}; ${COOKIE}; Max-Age=600` });
    }
    if (p === '/api/aerocc/admin/discord/retour') {
      const u = new URL(req.url, 'http://local');
      const code = u.searchParams.get('code'), state = u.searchParams.get('state') || '';
      const effacer = `acc_etat=; ${COOKIE}; Max-Age=0`;
      const okState = !!state && (etats.get(state) || 0) > Date.now() && web.cookies(req).acc_etat === state;
      etats.delete(state);
      if (!code || !okState || !discordOk() || !bot.secret) return vers('erreur=connexion', { 'Set-Cookie': effacer });
      try {
        const jeton = await fetch(`${API}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15000),
          body: new URLSearchParams({ client_id: bot.app.id, client_secret: bot.secret, grant_type: 'authorization_code', code, redirect_uri: RETOUR }) }).then(r => r.json());
        if (!jeton.access_token) { console.error('[Aero CC] connexion au panel refusée par Discord :', jeton.error || '?'); return vers('erreur=connexion', { 'Set-Cookie': effacer }); }
        const me = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${jeton.access_token}` }, signal: AbortSignal.timeout(15000) }).then(r => r.json());
        if (!me || !me.id || !autorise(me.id, me.username)) return vers('erreur=acces', { 'Set-Cookie': effacer });
        const tok = crypto.randomBytes(32).toString('hex'), sess = db().sessions;
        for (const [h, x] of Object.entries(sess)) if (x.exp < Date.now()) delete sess[h];
        sess[sha256(tok)] = { exp: Date.now() + SESSION_J * 864e5, nom: me.global_name || me.username, id: me.id, user: me.username };
        save();
        console.log(`[Aero CC] panel : connexion de ${me.username}`);
        return vers('', { 'Set-Cookie': [`acc_admin=${tok}; ${COOKIE}; Max-Age=${SESSION_J * 86400}`, effacer] });
      } catch (err) { console.error('[Aero CC] connexion au panel :', err.message); return vers('erreur=connexion', { 'Set-Cookie': effacer }); }
    }
    if (p === '/api/aerocc/admin/discord/fin') return vers('erreur=connexion'); // ancienne adresse (EDS Bot)

    const moi = session(req);
    if (!moi) return web.json(res, 401, { error: 'non connecté' });
    if (p === '/api/aerocc/admin/deconnexion' && post) {
      delete db().sessions[sha256(web.cookies(req).acc_admin)]; save();
      return web.json(res, 200, { ok: true }, { 'Set-Cookie': `acc_admin=; ${COOKIE}; Max-Age=0` });
    }
    if (p === '/api/aerocc/admin/moi') return web.json(res, 200, { nom: moi.nom, statuts: STATUTS, tarifs: TARIFS, etapes: ETAPES, paiements: PAIEMENTS });

    // --- contenu du site ---
    if (p === '/api/aerocc/admin/contenu' && !post) return web.json(res, 200, contenu() || {});
    if (p === '/api/aerocc/admin/contenu' && post) {
      const avant = contenu(), propre = contenuPropre(b);
      fs.mkdirSync(path.dirname(CONTENU), { recursive: true });
      const tmp = `${CONTENU}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(propre, null, 2)); fs.renameSync(tmp, CONTENU);
      try { nettoyerImages(propre); } catch (err) { console.error('[Aero CC] photos :', err.message); }
      annoncerNouvelles(avant, propre).catch(err => console.error('[Aero CC] annonce des livrées :', err.message));
      return web.json(res, 200, { ok: true, contenu: propre });
    }
    // --- Twitch : chaîne, salon des annonces, mention ---
    if (p === '/api/aerocc/admin/twitch' && !post) return web.json(res, 200, { reglages: twitch.reglages(), etat: twitch.public(), salons: await twitch.salons().catch(() => []) });
    if ((p === '/api/aerocc/admin/twitch' || p === '/api/aerocc/admin/twitch/test') && post) {
      try { return web.json(res, 200, p.endsWith('/test') ? await twitch.tester() : { ok: true, reglages: await twitch.enregistrer(b), etat: twitch.public() }); }
      catch (err) { if (!err.status) console.error('[Aero CC] Twitch :', err.message); return web.json(res, err.status || 502, { error: err.status ? err.message : 'Discord a refusé le message, réessaie.' }); }
    }
    if (p === '/api/aerocc/admin/annoncer' && post) {
      try { return web.json(res, 200, await posterLivree(b)); }
      catch (err) { if (!err.status) console.error('[Aero CC] poster sur Discord :', err.message); return web.json(res, err.status || 502, { error: err.status ? err.message : 'Discord a refusé le message, réessaie.' }); }
    }
    if (p === '/api/aerocc/admin/image' && post) {
      try { return web.json(res, 200, { ok: true, url: enregistrerImage(b.data) }); } catch (err) { return web.json(res, 400, { error: err.message }); }
    }

    // --- demandes de devis ---
    purge();
    const cmds = db().commandes;
    if (p === '/api/aerocc/admin/demandes') return web.json(res, 200, { demandes: Object.values(cmds).sort((a, z) => z.at - a.at).map(pourPanel) });
    const c = cmds[String(b.code || '')];
    if ((p === '/api/aerocc/admin/demande' || p === '/api/aerocc/admin/repondre') && post && !c) return web.json(res, 404, { error: 'Demande introuvable.' });
    if (p === '/api/aerocc/admin/demande' && post) {
      const qui = moi.nom;
      if (STATUTS.includes(b.statut) && b.statut !== c.statut) { noter(c, qui, `Statut : ${c.statut || 'nouveau'} → ${b.statut}`); c.statut = b.statut; }
      if (typeof b.note === 'string') c.note = b.note.slice(0, 2000);
      if (typeof b.echeance === 'string' && /^(\d{4}-\d{2}-\d{2})?$/.test(b.echeance) && b.echeance !== (c.echeance || '')) {
        c.echeance = b.echeance; noter(c, qui, b.echeance ? `Échéance : ${b.echeance.split('-').reverse().join('/')}` : 'Échéance retirée');
      }
      if (typeof b.priorite === 'boolean') c.priorite = b.priorite;
      if ('prixFinal' in b) {
        const v = b.prixFinal === '' || b.prixFinal == null ? null : Math.min(100000, Math.max(0, Math.round(Number(b.prixFinal) * 100) / 100));
        if (v === null || Number.isFinite(v)) { c.prixFinal = v; noter(c, qui, v === null ? 'Prix : estimation du site' : `Prix fixé : ${v.toLocaleString('fr-FR')} €`); }
      }
      if (b.paiement && typeof b.paiement === 'object') {
        const pa = c.paiement || { statut: 'non payé', recu: 0 };
        const recu = 'recu' in b.paiement ? Math.min(100000, Math.max(0, Math.round(Number(b.paiement.recu) * 100) / 100 || 0)) : pa.recu;
        let statut = PAIEMENTS.includes(b.paiement.statut) ? b.paiement.statut : pa.statut;
        if ('recu' in b.paiement && !b.paiement.statut) statut = recu <= 0 ? 'non payé' : recu >= prixTotal(c) ? 'payé' : 'acompte';
        if (statut === 'payé' && !('recu' in b.paiement) && recu < prixTotal(c)) c.paiement = { statut, recu: prixTotal(c) };
        else c.paiement = { statut, recu };
        if (statut !== pa.statut || c.paiement.recu !== pa.recu) noter(c, qui, `Paiement : ${c.paiement.statut} (${c.paiement.recu.toLocaleString('fr-FR')} € reçus)`);
        if (c.paiement.recu > 0) c.paiement.date ||= Date.now();
      }
      const suivi = suiviDe(c);
      if (b.ajouterVoiture && c.sujet !== 'question') {
        const nom = String(b.ajouterVoiture).replace(/\s+/g, ' ').trim().slice(0, 60), qte = Math.min(20, Math.max(1, Math.floor(Number(b.qte) || 1)));
        if (nom && suivi.length + qte <= 60) {
          for (let k = 0; k < qte; k++) suivi.push({ id: crypto.randomBytes(4).toString('hex'), voiture: nom, etape: 0, note: '' });
          recompter(c); noter(c, qui, `Ajout : ${qte > 1 ? qte + ' × ' : ''}${nom}`);
        }
      }
      if (b.retirerVoiture) {
        const k = suivi.findIndex(l => l.id === b.retirerVoiture);
        if (k >= 0) { const [l] = suivi.splice(k, 1); recompter(c); noter(c, qui, `Retrait : ${l.voiture}`); }
      }
      let annonce = null;
      if (b.voiture && typeof b.voiture === 'object') {
        const l = suivi.find(x => x.id === b.voiture.id);
        if (!l) return web.json(res, 404, { error: 'Voiture introuvable dans cette demande.' });
        if (typeof b.voiture.note === 'string') l.note = b.voiture.note.slice(0, 300);
        const e = Number(b.voiture.etape);
        if (Number.isInteger(e) && e >= 0 && e < ETAPES.length && e !== l.etape) {
          l.etape = e; l.maj = Date.now(); if (e === ETAPES.length - 1) l.livree = Date.now(); else delete l.livree;
          noter(c, qui, `${l.voiture} : ${ETAPES[e]}`);
          if (b.voiture.prevenir) annonce = l;
          // toutes les voitures livrées → demande terminée ; une voiture commencée → devis accepté
          if (suivi.length && suivi.every(x => x.etape === ETAPES.length - 1) && c.statut !== 'terminé') { noter(c, qui, `Statut : ${c.statut || 'nouveau'} → terminé`); c.statut = 'terminé'; }
          else if (e > 0 && ['nouveau', 'en cours', 'devis envoyé'].includes(c.statut || 'nouveau')) { noter(c, qui, `Statut : ${c.statut || 'nouveau'} → accepté`); c.statut = 'accepté'; }
        }
      }
      save();
      // prévenir le client dans son ticket : « 🎨 Porsche 963 : aperçu envoyé (2/3) »
      let prevenu = false;
      if (annonce && c.ticketId && discordOk()) {
        const faites = suivi.filter(x => x.etape === ETAPES.length - 1).length;
        const emoji = ['📝', '🎨', '👀', '✏️', '✅'][annonce.etape];
        try {
          await bot.rest('POST', `/channels/${c.ticketId}/messages`, { embeds: [{ color: ROSE, title: `${emoji} ${annonce.voiture} : ${ETAPES[annonce.etape]}`,
            description: `${suivi.length > 1 ? `Avancement de ta commande : **${faites}/${suivi.length}** livrée${faites > 1 ? 's' : ''}.` : ''}${annonce.note ? `\n${annonce.note}` : ''}`.trim() || undefined,
            footer: { text: `Aero CC Design · ${c.code}` }, timestamp: new Date().toISOString() }] });
          prevenu = true;
        } catch (err) { console.error('[Aero CC] suivi Discord :', err.message); }
      }
      return web.json(res, 200, { ok: true, demande: pourPanel(c), prevenu });
    }
    // demande ajoutée à la main (commande reçue sur Discord, en message privé…)
    if (p === '/api/aerocc/admin/demande/nouvelle' && post) {
      const ligne = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
      const nom = ligne(b.nom, 80);
      if (!nom) return web.json(res, 400, { error: 'Indique au moins le nom du client.' });
      let code;
      do code = 'ACC-' + Array.from({ length: 5 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join(''); while (cmds[code]);
      const n = { code, at: Date.now(), statut: 'accepté', manuel: true, source: ['discord', 'mp', 'autre'].includes(b.source) ? b.source : 'autre',
        nom, email: ligne(b.email, 120), sujet: 'commande', equipe: ligne(b.equipe, 80), couleurs: ligne(b.couleurs, 120),
        message: String(b.message ?? '').replace(/\r/g, '').trim().slice(0, 2000) || '(ajoutée à la main)', voitures: [], nb: 0, prixU: 0, suivi: [] };
      for (const v of (Array.isArray(b.voitures) ? b.voitures : []).slice(0, 40)) {
        const vn = ligne(v?.nom, 60), q = Math.min(20, Math.max(0, Math.floor(Number(v?.qte) || 0)));
        for (let k = 0; vn && k < q && n.suivi.length < 60; k++) n.suivi.push({ id: crypto.randomBytes(4).toString('hex'), voiture: vn, etape: 0, note: '' });
      }
      recompter(n);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.echeance || ''))) n.echeance = b.echeance;
      if (Number(b.prixFinal) > 0) n.prixFinal = Math.min(100000, Math.round(Number(b.prixFinal) * 100) / 100);
      noter(n, moi.nom, 'Demande ajoutée à la main');
      cmds[code] = n; save();
      return web.json(res, 200, { ok: true, demande: pourPanel(n) });
    }
    // supprimer une demande (doublon, test…)
    if (p === '/api/aerocc/admin/demande/supprimer' && post) {
      if (!c) return web.json(res, 404, { error: 'Demande introuvable.' });
      delete cmds[c.code]; save();
      return web.json(res, 200, { ok: true });
    }
    if (p === '/api/aerocc/admin/repondre' && post) {
      const texte = String(b.texte || '').trim().slice(0, 3000);
      const prix = Number(b.prix) > 0 ? Math.min(100000, Math.round(Number(b.prix) * 100) / 100) : null;
      const via = b.via === 'discord' ? 'discord' : 'email';
      if (!texte) return web.json(res, 400, { error: 'Écris un message.' });
      if (via === 'discord') {
        const ch = c.ticketId && discordOk() && await bot.rest('GET', `/channels/${c.ticketId}`).catch(() => null);
        if (!ch) return web.json(res, 400, { error: 'Le client n’a pas de ticket Discord ouvert : réponds par e-mail.' });
        const e = { color: ROSE, title: `${prix ? '🧾 Devis' : '💬 Réponse'} · ${c.code}`, description: texte,
          footer: { text: `Aero CC Design · ${moi.nom}` }, timestamp: new Date().toISOString() };
        if (prix) e.fields = [{ name: 'Prix', value: `**${prix.toLocaleString('fr-FR')} €**`, inline: true }];
        try {
          await bot.rest('POST', `/channels/${ch.id}/messages`, { content: c.userId ? `<@${c.userId}>` : undefined, embeds: [e], allowed_mentions: { users: c.userId ? [c.userId] : [] } });
        } catch (err) { console.error('[Aero CC] réponse Discord :', err.message); return web.json(res, 502, { error: 'Discord n’a pas accepté le message, réessaie.' }); }
      }
      (c.reponses ||= []).push({ at: Date.now(), via, texte, ...(prix ? { prix } : {}) });
      noter(c, moi.nom, `Réponse ${via === 'discord' ? 'sur Discord' : 'par e-mail'}${prix ? ` · ${prix.toLocaleString('fr-FR')} €` : ''}`);
      if (prix && ['nouveau', 'en cours'].includes(c.statut || 'nouveau')) c.statut = 'devis envoyé';
      else if ((c.statut || 'nouveau') === 'nouveau') c.statut = 'en cours';
      save();
      return web.json(res, 200, { ok: true, demande: pourPanel(c) });
    }
    return web.json(res, 404, { error: 'Introuvable' });
  }

  return {
    nom: 'Aero CC',
    // adresses /api/aerocc/… (relayées par le Nginx de designedbyc.fr)
    async routes(req, res, p) {
      if (!p.startsWith('/api/aerocc/')) return false;
      if (p.startsWith('/api/aerocc/admin/')) { await admin(req, res, p); return true; }
      // comme sur le site EDS : les données publiques ne s'ouvrent pas directement dans un navigateur
      // (adresse tapée ou lien depuis un autre site) ; le site de Corentin, lui, les reçoit normalement
      if (/^\/api\/aerocc\/(contenu|live|infos)$/.test(p) && /^(none|cross-site)$/.test(String(req.headers['sec-fetch-site'] || ''))) {
        web.envoyer(res, 404, 'text/plain; charset=utf-8', 'Introuvable'); return true;
      }
      if (p === '/api/aerocc/contenu') { web.json(res, 200, contenuPublic()); return true; }
      if (p.startsWith('/api/aerocc/images/')) { image(res, p); return true; }
      if (p === '/api/aerocc/infos') { web.json(res, 200, { invite: await invitation() }); return true; }
      if (p === '/api/aerocc/live') { web.json(res, 200, twitch.public()); return true; }
      if (p === '/api/aerocc/commande') { await commande(req, res); return true; }
      return false;
    },
    commandes: g => (g && g === serveurTickets() ? [COMMANDE, RENOMMER] : []),
    interaction(i) {
      if (i.type === 2 && i.data && i.data.name === 'commande') return ticket(i);
      if (i.type === 2 && i.data && i.data.name === 'renommer') {
        const o = (i.data.options || []).find(x => x.name === 'nom');
        return o && String(o.value || '').trim() ? (async () => {
          if (!i.guild_id || i.guild_id !== serveurTickets()) return eph('Cette commande ne fonctionne pas sur ce serveur.');
          return renommer(i, o.value);
        })() : fenetreRenommer(i);
      }
      if (i.type === 3) {
        const [k, code] = String((i.data && i.data.custom_id) || '').split(':');
        if (k === 'acclose' || k === 'accloseok') return fermer(i, k === 'accloseok', code);
        if (k === 'acccode') return fenetreCode();
        if (k === 'accrename') return fenetreRenommer(i);
      }
      if (i.type === 5 && i.data && i.data.custom_id === 'accrenameok') {
        const champ = (i.data.components || []).flatMap(r => r.components || []).find(c => c.custom_id === 'nom');
        return renommer(i, (champ && champ.value) || '');
      }
      if (i.type === 5 && i.data && i.data.custom_id === 'acccodeok') { // code collé dans la fenêtre
        const champ = (i.data.components || []).flatMap(r => r.components || []).find(c => c.custom_id === 'code');
        return ticket(i, (champ && champ.value) || '');
      }
      return null;
    },
    pret() {
      bot.on('salonSupprime', d => salonSupprime(d.id));
      bot.on('membreArrive', m => accueillir(m).catch(err => console.error('[Aero CC] bienvenue :', err.message)));
      bot.on('serveurAjoute', () => installerAccueil().catch(err => console.error('[Aero CC] accueil :', err.message)));
      installerAccueil().catch(err => console.error('[Aero CC] accueil :', err.message));
      twitch.demarrer();
      setInterval(() => verifierTickets().catch(() => {}), 10 * 60e3).unref();
      if (!serveurTickets()) console.error(`[Aero CC] ${dedie ? 'le bot Aero CC Design n’est encore sur aucun serveur : invite-le sur celui de Corentin' : 'AEROCC_GUILD_ID manquant (serveur des tickets)'}.`);
      else console.log(`[Aero CC] tickets sur le serveur ${serveurTickets()}`);
    },
    // pour les tests
    _db: db, _accueillir: accueillir, _twitch: () => twitch,
  };
}

// Reprise des données gardées jusqu'ici par EDS Bot (lecture seule : rien n'est modifié côté EDS).
// Peut être relancée : ce qui existe déjà ici n'est jamais écrasé.
function importerDepuisEds(source, dossier) {
  const bilan = { demandes: 0, sessions: 0, invitations: 0, contenu: false, photos: 0 };
  let eds = {};
  try { eds = JSON.parse(fs.readFileSync(path.join(source, 'data.json'), 'utf8')).aerocc || {}; }
  catch (err) { if (err.code !== 'ENOENT') throw new Error(`data.json d’EDS Bot illisible : ${err.message}`); }
  const store = new Fichier(path.join(dossier, 'aerocc.json'), {});
  const d = store.data; d.commandes ||= {}; d.invites ||= {}; d.sessions ||= {};
  for (const [k, v] of Object.entries(eds.commandes || {})) if (!d.commandes[k]) { d.commandes[k] = v; bilan.demandes++; }
  for (const [k, v] of Object.entries(eds.sessions || {})) if (!d.sessions[k] && v.exp > Date.now()) { d.sessions[k] = v; bilan.sessions++; }
  for (const [k, v] of Object.entries(eds.invites || {})) if (!d.invites[k]) { d.invites[k] = v; bilan.invitations++; }
  store.save();
  const ct = path.join(source, 'aerocc-contenu.json'), ctDest = path.join(dossier, 'aerocc-contenu.json');
  if (fs.existsSync(ct) && !fs.existsSync(ctDest)) { fs.copyFileSync(ct, ctDest); bilan.contenu = true; }
  const img = path.join(source, 'aerocc-images'), imgDest = path.join(dossier, 'aerocc-images');
  if (fs.existsSync(img)) {
    fs.mkdirSync(imgDest, { recursive: true });
    for (const f of fs.readdirSync(img)) {
      if (!/^[a-f0-9]{16}\.(png|jpg|webp)$/.test(f) || fs.existsSync(path.join(imgDest, f))) continue;
      fs.copyFileSync(path.join(img, f), path.join(imgDest, f)); bilan.photos++;
    }
  }
  return bilan;
}

module.exports = { creerAerocc, importerDepuisEds, COMMANDE };
