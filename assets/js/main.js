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
  fetch('/api/contact', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(c => { cleCaptcha = c.recaptcha || ''; }).catch(() => {});
  window.onCaptcha144 = () => {
    document.getElementById('captchaBox').hidden = false;
    widget = grecaptcha.render('captcha', {
      sitekey: cleCaptcha, theme: 'dark',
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

// Boutons Discord : visibles seulement si un lien est configuré
if (CONFIG.discord) {
  document.querySelectorAll('[data-discord]').forEach(a => {
    a.href = CONFIG.discord; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false;
  });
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

// Démo du bot dans le haut de page : écrit… → message → nouveau pilote inscrit
(function demo() {
  const typing = document.getElementById('demoTyping');
  const msg = document.getElementById('demoMsg');
  const count = document.getElementById('demoCount');
  const joined = document.getElementById('demoJoined');
  if (!typing || !msg || reduceMotion) return;
  let phase = 0;
  const step = () => {
    if (phase === 0) { typing.hidden = false; msg.hidden = true; }
    if (phase === 1) {
      typing.hidden = true; msg.hidden = false; msg.classList.remove('fade-in'); void msg.offsetWidth; msg.classList.add('fade-in');
      count.textContent = '17 / 24'; count.classList.remove('up'); joined.hidden = true;
    }
    if (phase === 2) {
      count.textContent = '18 / 24'; count.classList.add('up');
      joined.hidden = false; joined.classList.remove('fade-in'); void joined.offsetWidth; joined.classList.add('fade-in');
    }
    phase = (phase + 1) % 4;
  };
  step();
  setInterval(() => { if (!document.hidden) step(); }, 1600);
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
