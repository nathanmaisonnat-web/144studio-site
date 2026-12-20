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

// Menu burger : plein écran, fermé par le bouton, Échap ou un clic sur un lien
(function menu() {
  const bouton = document.querySelector('.burger'), menu = document.getElementById('menu');
  if (!bouton || !menu) return;
  const ouvrir = oui => {
    // Le cercle du menu part du centre du bouton (le menu commence sous l'en-tête)
    const b = bouton.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.setProperty('--mx', (b.left + b.width / 2 - m.left) + 'px');
    menu.style.setProperty('--my', (b.top + b.height / 2 - m.top) + 'px');
    menu.classList.toggle('ouvert', oui);
    bouton.setAttribute('aria-expanded', String(oui));
    bouton.querySelector('.burger-txt').textContent = oui ? 'Fermer' : 'Menu';
    document.body.classList.toggle('menu-ouvert', oui);
    if (oui) menu.querySelector('a')?.focus({ preventScroll: true });
  };
  bouton.addEventListener('click', () => ouvrir(!menu.classList.contains('ouvert')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) ouvrir(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('ouvert')) { ouvrir(false); bouton.focus(); } });
})();

// Trait sous l'en-tête dès qu'on fait défiler
(function entete() {
  const top = document.querySelector('.top'); if (!top) return;
  const maj = () => top.classList.toggle('defile', scrollY > 8);
  addEventListener('scroll', maj, { passive: true }); maj();
})();

// Bouton « Copier » (adresse mail, code de devis)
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
    const txt = btn.querySelector('.btn-txt');
    const label = txt.textContent;
    txt.textContent = 'Envoi en cours…';
    // Le bouton se change en barre de progression pendant l'envoi
    btn.classList.add('en-barre');
    void btn.offsetWidth;
    btn.style.setProperty('--p', '.9');
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.ok) throw new Error(res.erreur || "L'envoi a échoué.");
      btn.classList.add('fini'); btn.style.setProperty('--p', '1');
      if (!reduceMotion) await new Promise(ok => setTimeout(ok, 300));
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
      btn.classList.remove('en-barre', 'fini');
      btn.style.removeProperty('--p');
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

// Année du pied de page
const y = document.getElementById('year');
if (y) y.textContent = new Date().getFullYear();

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

// Boutons magnétiques : les boutons verts se penchent vers la souris (ordinateur seulement)
if (!reduceMotion && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.querySelectorAll('.btn-accent').forEach(b => {
    b.classList.add('aimant');
    const remettre = () => { b.classList.remove('suit'); b.style.setProperty('--tx', '0px'); b.style.setProperty('--ty', '0px'); };
    b.addEventListener('pointermove', e => {
      if (b.disabled || b.classList.contains('en-barre')) return remettre();
      const r = b.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      b.classList.add('suit');
      b.style.setProperty('--tx', (x * 10).toFixed(1) + 'px');
      b.style.setProperty('--ty', (y * 8).toFixed(1) + 'px');
    });
    b.addEventListener('pointerleave', remettre);
  });
}

// Captures des réalisations : reflet pendant le chargement, puis la lumière révèle l'image
if (!reduceMotion && 'IntersectionObserver' in window) {
  const pret = img => img.complete && img.naturalWidth > 0;
  const io = new IntersectionObserver(entrees => entrees.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const box = e.target, img = box.querySelector('.shot.on img') || box.querySelector('img');
    const reveler = () => { box.classList.remove('attente'); box.classList.add('revele'); };
    if (pret(img)) requestAnimationFrame(reveler);
    else { img.addEventListener('load', reveler, { once: true }); img.addEventListener('error', reveler, { once: true }); }
  }), { threshold: .25 });
  document.querySelectorAll('.shots').forEach(box => { box.classList.add('attente'); io.observe(box); });
}
