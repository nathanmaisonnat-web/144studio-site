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

// Liens mail pré-remplis
const corps = "Bonjour,\n\nMon projet en quelques lignes :\n- Type (site, bot, les deux) :\n- Pour qui (équipe, club, entreprise…) :\n- Délai souhaité :\n\nMerci !";
document.querySelectorAll('[data-mail]').forEach(a => {
  a.href = 'mailto:' + CONFIG.email + '?subject=' + encodeURIComponent(a.dataset.mail) + '&body=' + encodeURIComponent(corps);
});

// Boutons Discord : visibles seulement si un lien est configuré
if (CONFIG.discord) {
  document.querySelectorAll('[data-discord]').forEach(a => {
    a.href = CONFIG.discord; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false;
  });
}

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
