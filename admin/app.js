/* Appli 144 Devis */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cls = s => ({ 'nouveau': 'nouveau', 'en cours': 'en-cours', 'devis envoyé': 'devis-envoye', 'gagné': 'gagne', 'perdu': 'perdu' }[s] || 'nouveau');
const FLECHE = '<span class="bd-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><path d="M4 12h15M13 6l6 6-6 6"/></svg></span>';

let demandes = [], statuts = ['nouveau', 'en cours', 'devis envoyé', 'gagné', 'perdu'], filtre = 'tous', pushDispo = false;

async function api(methode, url, corps) {
  const r = await fetch(url, {
    method: methode, credentials: 'same-origin', cache: 'no-store',
    headers: corps !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: corps !== undefined ? JSON.stringify(corps) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.endsWith('/connexion')) { afficher('connexion'); throw new Error('Connexion nécessaire.'); }
  if (!r.ok || j.ok === false) throw new Error(j.erreur || 'Erreur ' + r.status);
  return j;
}

function toast(texte) {
  const t = $('toast'); t.textContent = texte; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}

function afficher(vue) {
  $('vueConnexion').hidden = vue !== 'connexion';
  $('vueListe').hidden = vue !== 'liste';
  $('vueDetail').hidden = vue !== 'detail';
  $('vueEspaces').hidden = vue !== 'espaces';
  $('vueEspace').hidden = vue !== 'espace';
  $('onglets').hidden = vue === 'connexion';
  document.querySelectorAll('[data-onglet]').forEach(b => b.setAttribute('aria-current', String((b.dataset.onglet === 'espaces') === (vue === 'espaces' || vue === 'espace'))));
  $('actions').hidden = vue === 'connexion';
  if (vue === 'connexion') setTimeout(() => $('mdp').focus(), 50);
}

function quand(iso) {
  const d = new Date(iso.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  if (isNaN(d)) return iso;
  const min = Math.round((Date.now() - d) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return 'il y a ' + min + ' min';
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const jours = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (jours === 0) return "aujourd'hui " + h;
  if (jours === 1) return 'hier ' + h;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + h;
}

// ---------- Liste ----------
function rendreListe() {
  const compte = s => demandes.filter(d => s === 'tous' || d.statut === s).length;
  $('filtres').innerHTML = ['tous', ...statuts].map(s =>
    `<button type="button" data-f="${esc(s)}" aria-pressed="${s === filtre}">${s === 'tous' ? 'Toutes' : esc(s)} · ${compte(s)}</button>`).join('');
  const vis = demandes.filter(d => filtre === 'tous' || d.statut === filtre);
  $('liste').innerHTML = vis.length ? vis.map(d => `
    <button class="carte" type="button" data-id="${esc(d.id)}">
      <span class="barre b-${cls(d.statut)}"></span>
      <span class="c-corps">
        <span class="c-haut"><span class="c-type">${esc(d.type)}</span><span class="statut s-${cls(d.statut)}">${esc(d.statut)}</span>${d.discord ? '<span class="statut" style="color:#8C9EFF">Discord</span>' : ''}</span>
        <span class="c-nom">${esc(d.nom)}</span><br>
        <span class="c-msg">${esc(d.message)}</span>
      </span>
      <span class="c-date">${esc(quand(d.date))}</span>
    </button>`).join('') : `<p class="vide">${demandes.length ? 'Aucune demande avec ce statut.' : 'Aucune demande pour le moment. Elles apparaîtront ici dès que quelqu\'un remplira le formulaire de 144studio.fr.'}</p>`;
  $('maj').textContent = 'mis à jour ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

async function charger() {
  const j = await api('GET', '/api/admin/demandes');
  demandes = j.demandes || [];
  if (!$('vueListe').hidden) rendreListe();
  if (!$('vueDetail').hidden) rendreDetail(location.hash.slice(1));
}

// ---------- Détail ----------
function rendreDetail(id) {
  const d = demandes.find(x => x.id === id);
  if (!d) { location.hash = ''; return; }
  const sujet = encodeURIComponent('Votre demande de devis — 144 Studio');
  const corps = encodeURIComponent(`Bonjour ${d.nom},\n\nMerci pour ta demande (${d.type}).\n\n`);
  const infos = [['Mail', `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>`], ['Discord', esc(d.discord_pseudo || (d.discord && d.discord.pseudo) || (typeof d.discord === 'string' ? d.discord : ''))], ['Pour qui', esc(d.pour_qui)],
    ['Délai', esc(d.delai)], ['Budget', esc(d.budget)], ['Lien', d.lien ? esc(d.lien) : ''], ['Reçue', esc(quand(d.date))],
    ['Code Discord', d.code ? '<span class="mono" style="color:var(--accent)">' + esc(d.code) + '</span>' : ''],
    ['Sur Discord', d.code ? (d.discord ? 'Oui · salon créé (' + esc(d.discord.pseudo || '') + ')' : 'Pas encore') : '']].filter(x => x[1]);
  $('detail').innerHTML = `
    <article class="d-carte">
      <div class="d-tete">
        <span class="c-type mono" style="color:var(--accent);font-size:12px;letter-spacing:2px">${esc(d.type).toUpperCase()}</span>
        <h1>${esc(d.nom)}</h1>
        <span class="statut s-${cls(d.statut)}">${esc(d.statut)}</span>
      </div>
      <div class="d-infos">${infos.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <div><p class="titre-bloc">Projet</p><div class="d-message">${esc(d.message)}</div></div>
      <div class="d-actions">
        <a class="btn-devis" href="mailto:${esc(d.email)}?subject=${sujet}&body=${corps}"><span class="bd-txt">Répondre par mail</span>${FLECHE}</a>
        <button class="btn btn-ghost" type="button" data-copier="${esc(d.email)}">Copier le mail</button>
        <button class="btn btn-ghost" type="button" data-espace-depuis="${esc(d.id)}">Ouvrir son espace client</button>
      </div>
      <div><p class="titre-bloc">Suivi</p>
        <div class="d-statuts">${statuts.map(s => `<button type="button" data-statut="${esc(s)}" class="${s === d.statut ? 'b-' + cls(s) : ''}" aria-pressed="${s === d.statut}">${esc(s)}</button>`).join('')}</div>
      </div>
      <div class="d-note"><p class="titre-bloc">Note perso</p>
        <textarea id="note" placeholder="Prix proposé, date de rappel, idées…">${esc(d.note)}</textarea>
      </div>
      <div class="d-bas">
        <button class="btn btn-ghost" type="button" id="btnNote">Enregistrer la note</button>
        <button class="danger" type="button" id="btnSuppr">Supprimer</button>
      </div>
    </article>`;
  $('detail').dataset.id = d.id;
}

async function majDemande(id, changement, message) {
  await api('POST', '/api/admin/demandes/' + id, changement);
  const d = demandes.find(x => x.id === id);
  if (d) Object.assign(d, changement);
  if (message) toast(message);
}

// ---------- Navigation ----------
function route() {
  const id = location.hash.slice(1);
  if (id === 'espaces' || id.startsWith('e-')) return Espaces.route(id);
  if (id && demandes.some(d => d.id === id)) { afficher('detail'); rendreDetail(id); window.scrollTo(0, 0); }
  else { afficher('liste'); rendreListe(); }
}

// ---------- Notifications ----------
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
const installee = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };

async function enregistrementSW() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('sw.js', { scope: './' });
}

async function etatNotif() {
  const support = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let abonne = false;
  if (support) {
    const reg = await enregistrementSW().catch(() => null);
    const sub = reg && await reg.pushManager.getSubscription().catch(() => null);
    abonne = !!sub && Notification.permission === 'granted';
  }
  $('notifOn').hidden = !abonne;
  const ban = $('banniere');
  if (abonne || !pushDispo) { ban.hidden = true; return abonne; }
  ban.hidden = false;
  if (ios && !installee) {
    $('banniereTexte').textContent = "Sur iPhone : touche Partager puis « Sur l'écran d'accueil », puis ouvre 144 Devis depuis son icône pour activer les notifications.";
    $('btnActiver').hidden = true;
  } else if (!support) {
    $('banniereTexte').textContent = "Ce navigateur ne gère pas les notifications. Installe l'appli depuis Chrome (Android) ou Safari (iPhone).";
    $('btnActiver').hidden = true;
  } else if (Notification.permission === 'denied') {
    $('banniereTexte').textContent = 'Les notifications sont bloquées pour ce site : autorise-les dans les réglages du navigateur, puis recharge.';
    $('btnActiver').hidden = true;
  }
  return abonne;
}

async function activerNotif() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Notifications refusées.'); return etatNotif(); }
    const reg = await enregistrementSW();
    await navigator.serviceWorker.ready;
    const { cle } = await api('GET', '/api/admin/push/cle');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
    const appareil = (navigator.userAgentData?.platform || (ios ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Ordinateur'));
    await api('POST', '/api/admin/push/abonner', { abonnement: sub.toJSON(), appareil });
    await api('POST', '/api/admin/push/test', {});
    toast('Notifications activées : une notification de test arrive.');
  } catch (e) {
    toast("Impossible d'activer : " + e.message);
  }
  etatNotif();
}

// ---------- Événements ----------
document.addEventListener('click', async e => {
  const f = e.target.closest('[data-f]');
  if (f) { filtre = f.dataset.f; rendreListe(); return; }
  const carte = e.target.closest('.carte');
  if (carte) { location.hash = carte.dataset.id; return; }
  const c = e.target.closest('[data-copier]');
  if (c) { try { await navigator.clipboard.writeText(c.dataset.copier); toast('Copié !'); } catch { toast(c.dataset.copier); } return; }
  const s = e.target.closest('[data-statut]');
  if (s) { const id = $('detail').dataset.id; try { await majDemande(id, { statut: s.dataset.statut }, 'Statut : ' + s.dataset.statut); rendreDetail(id); } catch (err) { toast(err.message); } return; }
});

$('btnRetour').addEventListener('click', () => { location.hash = ''; });
window.addEventListener('hashchange', route);

$('detail').addEventListener('click', async e => {
  const id = $('detail').dataset.id;
  if (e.target.closest('#btnNote')) {
    try { await majDemande(id, { note: $('note').value }, 'Note enregistrée'); } catch (err) { toast(err.message); }
  }
  const sup = e.target.closest('#btnSuppr');
  if (sup) {
    if (!sup.classList.contains('confirmer')) { sup.classList.add('confirmer'); sup.textContent = 'Confirmer la suppression'; setTimeout(() => { sup.classList.remove('confirmer'); sup.textContent = 'Supprimer'; }, 4000); return; }
    try { await api('POST', '/api/admin/demandes/' + id, { supprimer: true }); demandes = demandes.filter(d => d.id !== id); toast('Demande supprimée'); location.hash = ''; } catch (err) { toast(err.message); }
  }
});

$('formConnexion').addEventListener('submit', async e => {
  e.preventDefault();
  const m = $('msgConnexion'); m.hidden = true;
  try {
    await api('POST', '/api/admin/connexion', { mot_de_passe: $('mdp').value });
    $('mdp').value = '';
    demarrer();
  } catch (err) { m.textContent = err.message; m.hidden = false; }
});

$('btnSortie').addEventListener('click', async () => {
  try { await api('POST', '/api/admin/deconnexion', {}); } catch { }
  afficher('connexion');
});

$('btnActiver').addEventListener('click', activerNotif);
$('btnNotif').addEventListener('click', async () => {
  if (await etatNotif()) { try { await api('POST', '/api/admin/push/test', {}); toast('Notification de test envoyée'); } catch (e) { toast(e.message); } }
  else activerNotif();
});

document.addEventListener('visibilitychange', () => { if (!document.hidden && $('vueConnexion').hidden) charger().catch(() => { }); });
setInterval(() => { if (!document.hidden && $('vueConnexion').hidden) { charger().catch(() => { }); Espaces.charger(true).catch(() => { }); } }, 30000);

// ---------- Démarrage ----------
async function demarrer() {
  try {
    const moi = await api('GET', '/api/admin/moi');
    statuts = moi.statuts || statuts;
    pushDispo = !!moi.push;
    await Promise.all([charger(), Espaces.charger()]);
    route();
    etatNotif();
  } catch (e) {
    if ($('vueConnexion').hidden) { afficher('connexion'); }
    if (!/Connexion nécessaire/.test(e.message)) { $('msgConnexion').textContent = e.message; $('msgConnexion').hidden = false; }
  }
}
demarrer();
