'use strict';
// =====================================================================================================
// CONSTRUCTION DU SITE 144studio.fr — comme pour le site EDS, le code envoyé aux visiteurs est compacté.
// Sources lisibles (à modifier) : deploy/site/pages/*.html, deploy/site/style.css, deploy/site/main.js
//   → le serveur ne sert jamais /deploy/ (règle Nginx).
// Fichiers servis (générés, ne pas modifier à la main) : *.html à la racine, assets/css/style.css, assets/js/main.js
// Usage : cd deploy/site && npm install && node construire.js   (puis envoyer le tout sur main)
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { minify } = require('terser');

const ICI = __dirname, RACINE = path.join(ICI, '..', '..');
const empreinte = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 10);
const cssMini = c => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/;}/g, '}').trim();
const htmlMini = h => h.replace(/<!--(?!\[if)[\s\S]*?-->/g, '').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n').trim() + '\n';

(async () => {
  const css = cssMini(fs.readFileSync(path.join(ICI, 'style.css'), 'utf8'));
  const js = (await minify(fs.readFileSync(path.join(ICI, 'main.js'), 'utf8'), { compress: true, mangle: true, format: { comments: false } })).code;
  if (!css || !js) throw new Error('compactage vide');
  fs.writeFileSync(path.join(RACINE, 'assets/css/style.css'), css + '\n');
  fs.writeFileSync(path.join(RACINE, 'assets/js/main.js'), js + '\n');
  const vCss = empreinte(css), vJs = empreinte(js);
  for (const f of fs.readdirSync(path.join(ICI, 'pages')).filter(f => f.endsWith('.html'))) {
    let h = fs.readFileSync(path.join(ICI, 'pages', f), 'utf8');
    h = h.replace(/(assets\/css\/style\.css)\?v=[\w]+/g, `$1?v=${vCss}`).replace(/(assets\/js\/main\.js)\?v=[\w]+/g, `$1?v=${vJs}`);
    fs.writeFileSync(path.join(RACINE, f), htmlMini(h));
  }
  // Appli 144 Devis et espace client : même feuille de style, version à jour
  for (const f of ['admin/index.html', 'espace/index.html']) {
    const p = path.join(RACINE, f);
    if (fs.existsSync(p)) fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/(assets\/css\/style\.css)\?v=[\w]+/g, `$1?v=${vCss}`));
  }
  console.log(`Site construit : style ${css.length} o, script ${js.length} o (versions ${vCss} / ${vJs}).`);
})().catch(err => { console.error('Construction impossible :', err.message); process.exit(1); });
