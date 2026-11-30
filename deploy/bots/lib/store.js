'use strict';
// Fichier JSON gardé en mémoire et réécrit d'un coup (fichier temporaire puis renommage : jamais à moitié écrit)
const fs = require('node:fs');
const path = require('node:path');

class Fichier {
  constructor(chemin, defaut = {}) {
    this.chemin = chemin;
    try { this.data = JSON.parse(fs.readFileSync(chemin, 'utf8')); }
    catch (err) {
      if (err.code !== 'ENOENT') {
        // fichier abîmé : on le garde de côté plutôt que de l'écraser
        const copie = `${chemin}.illisible-${Date.now()}`;
        try { fs.copyFileSync(chemin, copie); } catch {}
        console.error(`${path.basename(chemin)} illisible, copie gardée dans ${copie}`);
      }
      this.data = defaut;
    }
  }
  save() {
    fs.mkdirSync(path.dirname(this.chemin), { recursive: true });
    const tmp = `${this.chemin}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, this.chemin);
  }
}

module.exports = { Fichier };
