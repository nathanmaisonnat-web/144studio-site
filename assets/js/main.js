/* 144 Studio — scripts du site */

// ============ RÉGLAGES ============
const CONFIG = {
  email: 'contact@144studio.fr',
  // Lien d'invitation du serveur Discord 144 Studio (ex. 'https://discord.gg/abcd1234').
  // Laisse vide tant que le serveur n'existe pas : les boutons Discord restent cachés.
  discord: ''
};
// ==================================

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Bouton « Copier » l'adresse mail
document.querySelectorAll('[data-copy]').forEach(b => {
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copié !'; }
    catch { b.textContent = 'Sélectionne et copie'; }
    setTimeout(() => { b.textContent = 'Copier'; }, 2000);
  });
});

// Formulaire de demande de devis (page contact)
(function devis() {
  const form = document.getElementById('devis');
  if (!form) return;
  const msg = document.getElementById('formMsg');
  const btn = document.getElementById('sendBtn');

  // Type pré-sélectionné depuis le lien (contact.html?type=Bot%20Discord)
  const t = new URLSearchParams(location.search).get('type');
  if (t) form.querySelectorAll('input[name="type"]').forEach(r => { r.checked = r.value === t; });

  const erreur = html => { msg.innerHTML = html; msg.hidden = false; msg.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };

  // Google reCAPTCHA : la clé publique vient du serveur, le script Google
  // ne se charge qu'au moment où le visiteur commence à remplir le formulaire.
  let cleCaptcha = '', widget = null, captchaDemande = false;
  fetch('/api/contact', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(c => { cleCaptcha = c.recaptcha || ''; montrerDiscord(c.discord); }).catch(() => {});
  window.onCaptcha144 = () => {
    document.getElementById('captchaBox').hidden = false;
    widget = grecaptcha.render('captcha', {
      sitekey: cleCaptcha, theme: 'light',
      'expired-callback': () => erreur('La case anti-robot a expiré (au bout de 2 minutes) : coche-la à nouveau juste avant d\'envoyer.')
    });
  };
  const chargerCaptcha = () => {
    if (!cleCaptcha || captchaDemande) return;
    captchaDemande = true;
    const sc = document.createElement('script');
    sc.src = 'https://www.google.com/recaptcha/api.js?onload=onCaptcha144&render=explicit&hl=fr';
    sc.async = true; sc.defer = true;
    document.head.appendChild(sc);
  };
  form.addEventListener('focusin', chargerCaptcha);
  form.addEventListener('input', chargerCaptcha);
  const secours = ' Tu peux aussi écrire directement à <a href="mailto:' + CONFIG.email + '">' + CONFIG.email + '</a>.';

  form.addEventListener('submit', async e => {
    e.preventDefault();
    msg.hidden = true;
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    const d = Object.fromEntries(new FormData(form).entries());

    // Vérifications avant envoi
    const manque = [];
    if ((d.nom || '').trim().length < 2) manque.push(['f-nom', 'ton nom ou pseudo']);
    if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test((d.email || '').trim())) manque.push(['f-email', 'une adresse mail valide']);
    if ((d.message || '').trim().length < 10) manque.push(['f-message', 'une description de ton projet (quelques mots suffisent)']);
    if (manque.length) {
      manque.forEach(([id]) => document.getElementById(id).setAttribute('aria-invalid', 'true'));
      document.getElementById(manque[0][0]).focus();
      return erreur('Il manque ' + manque.map(m => m[1]).join(', ') + '.');
    }

    if (cleCaptcha) {
      if (widget === null) { chargerCaptcha(); return erreur('La vérification anti-robot se charge, réessaie dans une seconde.'); }
      d.captcha = grecaptcha.getResponse(widget);
      if (!d.captcha) { document.getElementById('captchaBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); return erreur('Coche la case « Je ne suis pas un robot ».'); }
    }

    btn.disabled = true;
    const txt = btn.querySelector('.bd-txt');
    const label = txt.textContent;
    txt.textContent = 'Envoi en cours…';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.ok) throw new Error(res.erreur || "L'envoi a échoué.");
      document.getElementById('sentMail').textContent = d.email.trim();
      if (res.code) {
        document.getElementById('codeDevis').textContent = res.code;
        document.getElementById('copyCode').dataset.copy = res.code;
        document.getElementById('codeBox').hidden = false;
        const lien = res.discord || CONFIG.discord;
        if (lien) { const b = document.getElementById('btnDiscord'); b.href = lien; b.hidden = false; }
      }
      form.hidden = true;
      const ok = document.getElementById('sent');
      ok.hidden = false; ok.focus();
    } catch (err) {
      erreur((err.message || "L'envoi a échoué.") + secours);
      if (widget !== null) grecaptcha.reset(widget);
    } finally {
      btn.disabled = false;
      txt.textContent = label;
    }
  });
})();

// Boutons Discord : le lien d'invitation vient du serveur (ou de CONFIG.discord)
function montrerDiscord(lien) {
  if (!lien) return;
  CONFIG.discord = lien;
  document.querySelectorAll('[data-discord]').forEach(a => { a.href = lien; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false; });
}
if (CONFIG.discord) montrerDiscord(CONFIG.discord);
else if (document.querySelector('[data-discord]') && !document.getElementById('devis')) {
  fetch('/api/contact', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(c => montrerDiscord(c.discord)).catch(() => {});
}

// Intro « 144 Studio » : compteur 000 → 144, puis le rideau se lève
(function intro() {
  const el = document.getElementById('intro');
  if (!el) return;
  const root = document.documentElement;
  if (!root.classList.contains('intro-on')) { el.remove(); return; }
  const num = document.getElementById('introNum');
  const t0 = performance.now();
  num.textContent = '000';
  const tick = now => {
    const p = Math.min(1, Math.max(0, (now - t0 - 120) / 720));
    num.textContent = String(Math.round(144 * (1 - Math.pow(1 - p, 3)))).padStart(3, '0');
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  let fini = false;
  const fin = () => { if (fini) return; fini = true; root.classList.remove('intro-on'); el.remove(); };
  el.addEventListener('animationend', e => { if (e.target === el) fin(); });
  el.addEventListener('click', fin);
  document.addEventListener('keydown', fin, { once: true });
  setTimeout(fin, 2600);
})();

// Année du pied de page
const y = document.getElementById('year');
if (y) y.textContent = new Date().getFullYear();

// Démo du bot dans le haut de page : plusieurs exemples qui s'enchaînent
(function demo() {
  const $ = id => document.getElementById(id);
  const carte = $('demoCarte'), tabs = $('demoTabs');
  if (!carte || !tabs) return;
  // t : texte du message, les morceaux entre * * sont en gras
  const EX = [
    { nom: 'Inscriptions', heure: '20:58', t: 'Inscription validée pour *Team Alpha*. Rôle « Pilote » attribué, rendez-vous dans #line-up.',
      titre: 'Course du vendredi · 21:00', l1: 'Inscrits', v1: ['17 / 24', '18 / 24'], l2: 'Catégorie', v2: 'GT3', ok: 'Nouveau pilote inscrit', b: ["S'inscrire", 'Se désinscrire'],
      aria: 'inscription à une course validée' },
    { nom: 'Tickets', heure: '14:12', t: 'Ticket *#0142* ouvert par *Lucas* : « Je n\'ai pas reçu mon rôle ». Un membre du staff arrive.',
      titre: 'Support · Rôles', l1: 'Statut', v1: ['En attente', 'Pris en charge'], l2: 'Priorité', v2: 'Normale', ok: 'Ticket pris en charge par un modérateur', b: ['Fermer le ticket', 'Ajouter un membre'],
      aria: 'ticket de support ouvert puis pris en charge' },
    { nom: 'Matchs', heure: '18:30', t: 'Rappel : match de ligue *ce soir à 20:30* contre *Nova Esport*. Confirme ta présence.',
      titre: 'Ligue · Saison 3 · Journée 7', l1: 'Présents', v1: ['4 / 5', '5 / 5'], l2: 'Vocal', v2: '#match-1', ok: "Tout le monde a confirmé, l'équipe est complète", b: ['Je suis là', 'Absent'],
      aria: 'rappel de match avec confirmation de présence' },
    { nom: 'Bienvenue', heure: '09:41', t: 'Bienvenue *Emma* sur le serveur ! Choisis tes jeux pour débloquer les salons.',
      titre: 'Choisis tes rôles', l1: 'Membres', v1: ['1 247', '1 248'], l2: 'Rôles', v2: 'Valorant, LoL', ok: 'Rôles ajoutés à Emma', b: ['Valorant', 'League of Legends'],
      aria: 'message de bienvenue avec choix des rôles' },
    { nom: 'Clubs', heure: '19:05', t: 'Convocation *Seniors A* : match samedi *15:00* au gymnase. Réponds avant jeudi.',
      titre: 'Championnat régional · J12', l1: 'Disponibles', v1: ['9 / 12', '10 / 12'], l2: 'Covoiturage', v2: '3 places', ok: 'Thomas a confirmé sa présence', b: ['Disponible', 'Indisponible'],
      aria: 'convocation de match pour un club sportif' },
    { nom: 'Classements', heure: '23:02', t: 'Classement mis à jour après la course. *Team Alpha* passe en tête !',
      titre: 'Championnat · Top équipe', l1: 'Points', v1: ['128 pts', '146 pts'], l2: 'Rang', v2: '1er / 14', ok: '+18 points cette semaine', b: ['Voir le classement', 'Mes stats'],
      aria: 'classement mis à jour automatiquement' }
  ];
  tabs.innerHTML = EX.map((e, k) => '<button type="button" data-ex="' + k + '">' + e.nom + '</button>').join('');
  tabs.hidden = false;

  const remplir = (el, t) => {
    el.textContent = '';
    t.split('*').forEach((morceau, k) => {
      if (!morceau) return;
      if (k % 2) { const b = document.createElement('b'); b.textContent = morceau; el.appendChild(b); }
      else el.appendChild(document.createTextNode(morceau));
    });
  };
  const anim = el => { el.classList.remove('fade-in'); void el.offsetWidth; el.classList.add('fade-in'); };
  let ex = 0, phase = 0, visible = true, timer = null;

  const afficher = (final) => {
    const e = EX[ex];
    [...tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', k === ex ? 'true' : 'false'));
    carte.setAttribute('aria-label', 'Exemple de bot Discord : ' + e.aria);
    $('demoHeure').textContent = "Aujourd'hui à " + e.heure;
    remplir($('demoTexte'), e.t);
    $('demoTitre').textContent = e.titre;
    $('demoL1').textContent = e.l1; $('demoL2').textContent = e.l2; $('demoV2').textContent = e.v2;
    $('demoV1').textContent = final ? e.v1[1] : e.v1[0];
    $('demoV1').classList.toggle('up', !!final);
    $('demoOk').textContent = e.ok; $('demoJoined').hidden = !final;
    $('demoB1').textContent = e.b[0]; $('demoB2').textContent = e.b[1];
  };

  const etape = () => {
    if (phase === 0) { $('demoTyping').hidden = false; $('demoMsg').hidden = true; [...tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', k === ex ? 'true' : 'false')); }
    if (phase === 1) { afficher(false); $('demoTyping').hidden = true; $('demoMsg').hidden = false; anim($('demoMsg')); }
    if (phase === 2) { $('demoV1').textContent = EX[ex].v1[1]; $('demoV1').classList.add('up'); $('demoJoined').hidden = false; anim($('demoJoined')); }
    phase++;
    if (phase > 4) { phase = 0; ex = (ex + 1) % EX.length; }
  };
  const lancer = () => { clearInterval(timer); if (!reduceMotion) timer = setInterval(() => { if (visible && !document.hidden) etape(); }, 1400); };

  tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-ex]');
    if (!b) return;
    ex = +b.dataset.ex;
    if (reduceMotion) { afficher(true); return; }
    phase = 0; etape(); lancer();
  });
  if ('IntersectionObserver' in window) new IntersectionObserver(en => { visible = en[0].isIntersecting; }, { threshold: .2 }).observe(carte);

  afficher(true);
  if (!reduceMotion) { ex = 1; phase = 0; setTimeout(() => { etape(); lancer(); }, 3500); }
})();

// Carrousels des réalisations
document.querySelectorAll('[data-carousel]').forEach(box => {
  const slides = [...box.querySelectorAll('.shot')];
  if (slides.length < 2) return;
  let i = 0, hover = false, visible = false;
  const dots = document.createElement('div');
  dots.className = 'shots-dots';
  slides.forEach((s, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', 'Capture ' + (k + 1) + ' : ' + (s.querySelector('figcaption')?.textContent || ''));
    b.addEventListener('click', () => show(k));
    dots.appendChild(b);
  });
  box.appendChild(dots);
  const show = k => {
    i = (k + slides.length) % slides.length;
    slides.forEach((s, n) => s.classList.toggle('on', n === i));
    [...dots.children].forEach((d, n) => d.setAttribute('aria-current', n === i ? 'true' : 'false'));
  };
  show(0);
  box.addEventListener('mouseenter', () => hover = true);
  box.addEventListener('mouseleave', () => hover = false);
  new IntersectionObserver(e => { visible = e[0].isIntersecting; }, { threshold: .3 }).observe(box);
  if (!reduceMotion) setInterval(() => { if (visible && !hover && !document.hidden) show(i + 1); }, 3200);
});

// Apparition des blocs au défilement
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reduceMotion) {
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { threshold: .15, rootMargin: '0px 0px -40px 0px' });
  reveals.forEach(el => io.observe(el));
} else {
  reveals.forEach(el => el.classList.add('in'));
}
