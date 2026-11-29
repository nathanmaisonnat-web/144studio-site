/* Décide, avant l'affichage, si l'intro « 144 Studio » doit jouer (une fois par visite). */
(function () {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (sessionStorage.getItem('intro144')) return;
    sessionStorage.setItem('intro144', '1');
    document.documentElement.classList.add('intro-on');
  } catch (e) { /* stockage indisponible : pas d'intro */ }
})();
