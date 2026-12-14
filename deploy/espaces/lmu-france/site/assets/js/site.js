/* LMU France : affichage du site à partir des données (assets/js/donnees.js) */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = LMUF.esc;
  const D = LMUF.charger();
  const classe = id => LMUF.classe(D, id);
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const pad = n => String(n).padStart(2, '0');
  const date = s => new Date(s);
  const fin = e => new Date(date(e.date).getTime() + (Number(e.duree) || 1) * 3600e3);
  const jourLong = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const initiales = n => n.split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const DRAPEAUX = { FR: 'France', BE: 'Belgique', CH: 'Suisse', CA: 'Canada', LU: 'Luxembourg' };
  const ICONE_AGENDA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>';

  let vu;
  function toast(t) {
    const el = $('toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3000);
  }

  // ---------- Liens et textes généraux ----------
  const I = D.infos;
  document.querySelectorAll('[data-lien]').forEach(a => {
    const k = a.dataset.lien;
    const v = k === 'mail' ? (I.mail ? 'mailto:' + I.mail : '') : I[k];
    if (v) a.href = v; else a.hidden = true;
  });
  const [l1, l2] = String(I.slogan || '').split('|');
  $('slogan').innerHTML = `<span>${esc(l1)}</span>${l2 ? `<span class="metal">${esc(l2)}</span>` : ''}`;
  $('intro').textContent = I.intro;
  $('fondation').textContent = I.fondation;
  $('annee').textContent = new Date().getFullYear();
  if (I.annonce && I.recrutement) { $('bandeau').hidden = false; $('bandeauTexte').textContent = I.annonce; }

  const voitures = [...new Set(D.pilotes.map(p => p.num))];
  $('chiffres').innerHTML = [
    [D.pilotes.length, 'Pilotes'],
    [voitures.length, 'Voitures engagées'],
    [D.saison.victoires, 'Victoires en ' + D.saison.annee],
    [D.saison.podiums, 'Podiums']
  ].map(([v, t]) => `<div><dt>${esc(t)}</dt><dd data-compteur="${Number(v) || 0}">0</dd></div>`).join('');

  // ---------- Prochaine course ----------
  const SARTHE = 'M70 70 L150 62 C168 60 176 66 182 74 L196 92 C200 98 206 100 212 98 L232 90 C240 88 246 92 250 98 L330 168 l6 -6 l10 6 l-4 8 L408 236 l6 -6 l10 6 l-4 8 L472 258 C480 266 478 276 468 278 L392 284 C380 285 374 280 372 272 L366 256 C362 248 354 246 346 250 L300 252 C288 252 280 246 270 236 L250 220 C238 210 236 200 226 196 C214 192 206 200 196 194 C186 188 184 176 172 172 L120 150 C108 146 104 138 106 128 l-8 -6 l6 -10 l-6 -8 L78 86 C74 80 70 76 70 70 Z';
  const tri = [...D.calendrier].sort((a, b) => date(a.date) - date(b.date));
  const prochaine = () => tri.find(e => fin(e) > new Date());
  const objectif = tri.find(e => /mans/i.test(e.nom) && fin(e) > new Date());

  function rendreProchaine() {
    const e = prochaine();
    const box = $('prochaine');
    if (!e) { box.innerHTML = '<div class="prochaine-corps"><p class="prochaine-nom">Saison terminée</p><p class="prochaine-infos">Le calendrier de la prochaine saison arrive bientôt.</p></div>'; return; }
    const d = date(e.date);
    box.innerHTML = `
      <div class="prochaine-haut">
        <span class="direct" id="direct"><i></i><span>Prochaine course</span></span>
        <span class="prochaine-date">${esc(jourLong(d))} · ${heure(d)}</span>
      </div>
      <div class="prochaine-corps">
        <p class="prochaine-nom">${esc(e.nom)}</p>
        <p class="prochaine-infos"><span>${esc(e.circuit)}</span><span>${esc(e.duree)} h de course</span>${e.live ? '<span>En direct sur Twitch</span>' : ''}</p>
        <div class="compte" id="compte" aria-live="off">
          <div><b data-u="j">00</b><span>Jours</span></div><div><b data-u="h">00</b><span>Heures</span></div>
          <div><b data-u="m">00</b><span>Min</span></div><div><b data-u="s">00</b><span>Sec</span></div>
        </div>
        ${objectif ? `
        <div class="circuit" aria-hidden="true">
          <svg viewBox="40 40 460 270" role="img">
            <defs><linearGradient id="degrade-metal" x1="0" x2="1"><stop offset="0" stop-color="#5D7DA8"/><stop offset=".4" stop-color="#EEF3FA"/><stop offset=".7" stop-color="#93ADD0"/><stop offset="1" stop-color="#46689A"/></linearGradient></defs>
            <path class="trace-fond" d="${SARTHE}"/>
            <path class="trace" d="${SARTHE}" pathLength="1"/>
            <line class="ligne-depart" x1="96" y1="58" x2="96" y2="75"/>
            <circle class="voiture" r="3.6"><animateMotion dur="14s" repeatCount="indefinite" path="${SARTHE}" begin="2.6s"/></circle>
            <text class="repere" x="262" y="84">TERTRE ROUGE</text>
            <text class="repere" x="352" y="152" transform="rotate(41 352 152)">HUNAUDIÈRES</text>
            <text class="repere" x="408" y="300">MULSANNE</text>
            <text class="repere" x="316" y="270">ARNAGE</text>
            <text class="repere" x="160" y="222">VIRAGES PORSCHE</text>
          </svg>
        </div>` : ''}
        <div class="prochaine-bas">
          <button class="btn btn-metal btn-petit" type="button" data-agenda="${esc(e.id)}">${ICONE_AGENDA}Ajouter à mon agenda</button>
          <a class="btn btn-ligne btn-petit" href="#calendrier">Calendrier</a>
        </div>
        ${objectif ? `<p class="prochaine-infos" style="margin-top:14px">Objectif de la saison : ${esc(objectif.nom)}, J-${Math.max(0, Math.ceil((date(objectif.date) - new Date()) / 864e5))}</p>` : ''}
      </div>`;
    tic();
  }

  function tic() {
    const e = prochaine();
    if (!e || !$('compte')) return;
    const maintenant = new Date();
    const enPiste = date(e.date) <= maintenant;
    const cible = enPiste ? fin(e) : date(e.date);
    let s = Math.max(0, Math.floor((cible - maintenant) / 1000));
    const v = { j: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
    for (const k in v) { const b = $('compte').querySelector(`[data-u="${k}"]`); const t = pad(v[k]); if (b.textContent !== t) b.textContent = t; }
    const dir = $('direct');
    dir.classList.toggle('en-piste', enPiste);
    dir.lastElementChild.textContent = enPiste ? 'En piste · fin dans' : 'Prochaine course';
    if (s === 0) rendreProchaine();
  }
  rendreProchaine();
  setInterval(tic, 1000);

  // ---------- Catégories ----------
  $('classes').innerHTML = D.classes.map(c => {
    const p = D.pilotes.filter(x => x.classe === c.id);
    const v = new Set(p.map(x => x.num)).size;
    return `<article class="classe reveal" style="--c:${esc(c.couleur)}">
      <div class="classe-haut"><h3>${esc(c.nom)}</h3><span class="classe-num">${esc(c.voitures)}</span></div>
      <p>${esc(c.texte)}</p>
      <div class="classe-pied">
        <div><b>${v}</b><span>Voitures</span></div>
        <div><b>${p.length}</b><span>Pilotes</span></div>
        <button class="classe-lien" type="button" data-voir="${esc(c.id)}">Voir les pilotes <span aria-hidden="true">→</span></button>
      </div>
    </article>`;
  }).join('');

  // ---------- Pilotes ----------
  let filtre = 'tous';
  $('pilotesChapeau').textContent = `${D.pilotes.length} pilotes répartis sur ${voitures.length} voitures. Touche une fiche pour voir le détail.`;
  function rendreFiltres() {
    $('filtres').innerHTML = [{ id: 'tous', nom: 'Tous' }, ...D.classes].map(c => {
      const n = c.id === 'tous' ? D.pilotes.length : D.pilotes.filter(p => p.classe === c.id).length;
      return `<button type="button" data-filtre="${esc(c.id)}" aria-pressed="${c.id === filtre}">${c.couleur ? `<span class="pastille" style="--c:${esc(c.couleur)}"></span>` : ''}${esc(c.nom)} <small>${n}</small></button>`;
    }).join('');
  }
  const ordreRole = { Capitaine: 0, Titulaire: 1, 'Réserviste': 2 };
  function rendrePilotes() {
    const q = $('recherche').value.trim().toLowerCase();
    const ordreClasse = D.classes.map(c => c.id);
    const l = D.pilotes
      .filter(p => filtre === 'tous' || p.classe === filtre)
      .filter(p => !q || [p.nom, p.pseudo, '#' + p.num, classe(p.classe).nom].join(' ').toLowerCase().includes(q))
      .sort((a, b) => ordreClasse.indexOf(a.classe) - ordreClasse.indexOf(b.classe) || Number(a.num) - Number(b.num) || (ordreRole[a.role] ?? 3) - (ordreRole[b.role] ?? 3));
    $('listePilotes').innerHTML = l.length ? l.map((p, i) => {
      const c = classe(p.classe);
      return `<button class="pilote" type="button" data-pilote="${esc(p.id)}" style="animation-delay:${Math.min(i, 12) * 35}ms">
        <span class="pilote-visuel">
          <span class="pilote-classe"><span class="pastille" style="--c:${esc(c.couleur)}"></span>${esc(c.nom)}</span>
          <span class="pilote-num" aria-hidden="true">${esc(p.num)}</span>
          <span class="pilote-initiales" aria-hidden="true">${esc(initiales(p.nom))}</span>
        </span>
        <span class="pilote-corps">
          <span class="pilote-nom">${esc(p.nom)}</span>
          <span class="pilote-meta"><span>#${esc(p.num)} · ${esc(p.pays)}</span><span class="pilote-role${p.role === 'Capitaine' ? ' capitaine' : ''}">${esc(p.role)}</span></span>
        </span>
      </button>`;
    }).join('') : '<p class="vide">Aucun pilote ne correspond à ta recherche.</p>';
  }
  rendreFiltres(); rendrePilotes();
  $('recherche').addEventListener('input', rendrePilotes);

  function ouvrirFiche(id) {
    const p = D.pilotes.find(x => x.id === id);
    if (!p) return;
    const c = classe(p.classe);
    const max = Math.max(...D.pilotes.map(x => Number(x.courses) || 0), 1);
    const pc = (a, b) => b ? Math.round(a / b * 100) : 0;
    const equipiers = D.pilotes.filter(x => x.num === p.num && x.id !== p.id);
    $('ficheContenu').innerHTML = `
      <button class="fiche-fermer" type="button" data-fermer aria-label="Fermer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <div class="fiche-visuel">
        <span class="pilote-num" aria-hidden="true">${esc(p.num)}</span>
        <span class="pilote-initiales" aria-hidden="true">${esc(initiales(p.nom))}</span>
      </div>
      <div class="fiche-corps">
        <div>
          <span class="pilote-classe" style="position:static"><span class="pastille" style="--c:${esc(c.couleur)}"></span>${esc(c.nom)} · Voiture #${esc(p.num)}</span>
          <h2 id="ficheNom" style="margin-top:12px">${esc(p.nom)}</h2>
        </div>
        <p class="fiche-sous"><span class="pilote-role${p.role === 'Capitaine' ? ' capitaine' : ''}">${esc(p.role)}</span><span>${esc(DRAPEAUX[p.pays] || p.pays)}</span><span>·</span><span>Dans l'équipe depuis ${esc(p.depuis)}</span>${p.pseudo ? `<span>·</span><span>@${esc(p.pseudo)}</span>` : ''}</p>
        ${p.bio ? `<p class="fiche-bio">${esc(p.bio)}</p>` : ''}
        <div class="fiche-stats">
          <div><b>${esc(p.courses)}</b><span>Courses</span></div><div><b>${esc(p.victoires)}</b><span>Victoires</span></div>
          <div><b>${esc(p.podiums)}</b><span>Podiums</span></div><div><b>${esc(p.poles)}</b><span>Poles</span></div>
        </div>
        <div class="barres">
          <div class="barre"><span>Expérience</span><span class="rail"><i style="--p:${pc(p.courses, max)}%"></i></span><b>${pc(p.courses, max)}%</b></div>
          <div class="barre"><span>Taux de podium</span><span class="rail"><i style="--p:${pc(p.podiums, p.courses)}%"></i></span><b>${pc(p.podiums, p.courses)}%</b></div>
          <div class="barre"><span>Taux de victoire</span><span class="rail"><i style="--p:${pc(p.victoires, p.courses)}%"></i></span><b>${pc(p.victoires, p.courses)}%</b></div>
        </div>
        ${equipiers.length ? `<div><p class="label" style="margin-bottom:10px">Équipiers de la #${esc(p.num)}</p><div class="equipiers">${equipiers.map(x => `<button type="button" data-pilote="${esc(x.id)}">${esc(x.nom)}</button>`).join('')}</div></div>` : ''}
      </div>`;
    const f = $('fiche');
    if (!f.open) f.showModal();
    history.replaceState(null, '', '#pilote-' + p.id);
  }
  $('fiche').addEventListener('click', e => {
    if (e.target === $('fiche') || e.target.closest('[data-fermer]')) $('fiche').close();
  });
  $('fiche').addEventListener('close', () => { if (location.hash.startsWith('#pilote-')) history.replaceState(null, '', '#pilotes'); });

  // ---------- Encadrement ----------
  $('staff').innerHTML = D.staff.map(s => `<li><div><b>${esc(s.nom)}</b></div><div><span class="role">${esc(s.role)}</span><p>${esc(s.detail)}</p></div></li>`).join('');

  // ---------- Calendrier ----------
  let vueCal = 'avenir';
  function rendreCal() {
    const maintenant = new Date();
    const suivante = prochaine();
    const l = tri.filter(e => vueCal === 'tout' || fin(e) > maintenant);
    $('cal').innerHTML = l.length ? l.map(e => {
      const d = date(e.date), passee = fin(e) <= maintenant, enCours = !passee && d <= maintenant;
      const r = D.resultats.filter(x => x.course === e.nom).sort((a, b) => a.position - b.position)[0];
      const statut = enCours ? '<span class="cal-statut prochain">En piste</span>'
        : passee ? `<span class="cal-statut fini">${r ? 'Meilleur résultat : P' + esc(r.position) : 'Terminée'}</span>`
        : e === suivante ? '<span class="cal-statut prochain">Prochaine</span>'
        : `<span class="cal-statut">Dans ${Math.ceil((d - maintenant) / 864e5)} j</span>`;
      return `<li class="cal-ligne reveal${passee ? ' passee' : ''}">
        <div class="cal-date"><b>${pad(d.getDate())}</b><span>${MOIS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</span></div>
        <div>
          <p class="cal-nom">${esc(e.nom)}</p>
          <p class="cal-infos"><span>${esc(e.circuit)}</span><span>${heure(d)} · ${esc(e.duree)} h</span>
            <span class="tags">${(e.classes || []).map(id => `<span class="tag" style="--c:${esc(classe(id).couleur)}">${esc(classe(id).nom)}</span>`).join('')}</span></p>
        </div>
        ${statut}
        ${passee ? '<span></span>' : `<button class="agenda" type="button" data-agenda="${esc(e.id)}">${ICONE_AGENDA}Agenda</button>`}
      </li>`;
    }).join('') : '<li class="vide">Aucune course à venir pour le moment.</li>';
    observer();
  }
  rendreCal();

  function agenda(id) {
    const e = D.calendrier.find(x => x.id === id);
    if (!e) return;
    const u = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + '00Z';
    const txt = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LMU France//Calendrier//FR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      `UID:${e.id}-${date(e.date).getTime()}@lmufrance`, `DTSTAMP:${u(new Date())}`, `DTSTART:${u(date(e.date))}`, `DTEND:${u(fin(e))}`,
      `SUMMARY:${txt('LMU France · ' + e.nom)}`, `LOCATION:${txt(e.circuit + ' (Le Mans Ultimate)')}`,
      `DESCRIPTION:${txt(`${e.duree} h de course. Catégories : ${(e.classes || []).map(c => classe(c).nom).join(', ')}.`)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Départ dans 30 minutes', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = e.nom.replace(/[^\wÀ-ſ -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Course ajoutée : ouvre le fichier pour l\'enregistrer dans ton agenda.');
  }

  // ---------- Résultats ----------
  const S = D.saison;
  $('saisonChapeau').textContent = `Saison ${S.annee} : ${S.departs} départs pour l'équipe, toutes catégories confondues.`;
  const ratio = v => S.departs ? Math.round(v / S.departs * 100) : 0;
  $('saison').innerHTML = [[S.victoires, 'Victoires'], [S.podiums, 'Podiums'], [S.poles, 'Pole positions'], [S.departs, 'Départs']]
    .map(([v, t], i) => `<div><dt>${esc(t)}${i < 3 ? ` · ${ratio(v)} %` : ''}</dt><dd data-compteur="${Number(v) || 0}">0</dd><span class="jauge"><i style="--p:${i < 3 ? ratio(v) : 100}%"></i></span></div>`).join('');
  const res = [...D.resultats].sort((a, b) => b.date.localeCompare(a.date) || a.position - b.position).slice(0, 9);
  $('tableau').tBodies[0].innerHTML = res.map(r => {
    const c = classe(r.classe), d = date(r.date + 'T12:00');
    return `<tr>
      <td class="date">${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}</td>
      <td class="course"><b>${esc(r.course)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ''}</td>
      <td><span class="tag" style="--c:${esc(c.couleur)}">${esc(c.nom)} ${esc(r.voiture)}</span></td>
      <td class="droite"><span class="position${r.position <= 3 ? ' p' + r.position : ''}">P${esc(r.position)}</span></td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="vide">Aucun résultat pour le moment.</td></tr>';

  // ---------- Actualités ----------
  const visuel = (i, tag) => {
    const angle = [18, -14, 32][i % 3];
    return `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="m${i}" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#16223C"/><stop offset="1" stop-color="#0A1020"/></linearGradient>
      <linearGradient id="r${i}" x1="0" x2="1"><stop offset="0" stop-color="#5D7DA8" stop-opacity="0"/><stop offset=".5" stop-color="#DCE7F5"/><stop offset="1" stop-color="#46689A" stop-opacity="0"/></linearGradient></defs>
      <rect width="400" height="250" fill="url(#m${i})"/>
      <g transform="rotate(${angle} 200 125)" opacity=".9">
        ${[0, 1, 2, 3, 4, 5, 6].map(k => `<rect x="-100" y="${40 + k * 26}" width="600" height="${k === 3 ? 3 : 1}" fill="url(#r${i})" opacity="${k === 3 ? .95 : .18 + k * .04}"/>`).join('')}
      </g>
      <text x="24" y="226" font-family="JetBrains Mono, monospace" font-size="12" letter-spacing="2" fill="#A9BEDA">${esc(String(tag).toUpperCase())}</text>
      <text x="376" y="226" text-anchor="end" font-family="Archivo, sans-serif" font-weight="800" font-size="64" fill="none" stroke="#A9BEDA" stroke-opacity=".35">${pad(i + 1)}</text>
    </svg>`;
  };
  $('actus').innerHTML = [...D.actus].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((a, i) => {
    const d = date(a.date + 'T12:00');
    return `<article class="actu reveal">
      <div class="actu-visuel">${visuel(i, a.tag)}</div>
      <p class="actu-meta"><b>${esc(a.tag)}</b><span>${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}</span></p>
      <h3>${esc(a.titre)}</h3>
      <p>${esc(a.texte)}</p>
    </article>`;
  }).join('');

  // ---------- Recrutement ----------
  $('recruStatut').innerHTML = I.recrutement
    ? '<span class="statut-recru"><i></i>Recrutement ouvert</span> · Réponse sur Discord sous une semaine.'
    : '<span class="statut-recru ferme"><i></i>Recrutement fermé pour le moment</span> · Tu peux quand même te présenter.';
  $('fClasses').innerHTML = D.classes.map((c, i) => `<label><input type="radio" name="classe" value="${esc(c.id)}"${i === D.classes.length - 1 ? ' checked' : ''}><span class="pastille" style="--c:${esc(c.couleur)}"></span>${esc(c.nom)}</label>`).join('')
    + '<label><input type="radio" name="classe" value="indifferent">Peu importe</label>';
  $('formRecru').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target, m = $('formMsg');
    const nom = f.nom.value.trim(), discord = f.discord.value.trim();
    f.nom.setAttribute('aria-invalid', String(nom.length < 2));
    f.discord.setAttribute('aria-invalid', String(discord.length < 2));
    if (nom.length < 2 || discord.length < 2) { m.textContent = 'Indique ton nom et ton pseudo Discord.'; m.className = 'form-msg'; m.hidden = false; return; }
    LMUF.candidatures.ajouter({ id: Date.now().toString(36), date: new Date().toISOString(), nom, discord, classe: f.classe.value,
      experience: f.experience.value, dispo: f.dispo.value, message: f.message.value.trim(), statut: 'nouvelle' });
    f.reset();
    m.textContent = 'Merci ! Ta candidature est envoyée, le staff te contacte sur Discord.'; m.className = 'form-msg ok'; m.hidden = false;
  });

  // ---------- Partenaires ----------
  $('partenaires').innerHTML = D.partenaires.map(p => `<li>${esc(p)}</li>`).join('');

  // ---------- Interactions ----------
  document.addEventListener('click', e => {
    const f = e.target.closest('[data-filtre]');
    if (f) { filtre = f.dataset.filtre; rendreFiltres(); rendrePilotes(); return; }
    const v = e.target.closest('[data-voir]');
    if (v) { filtre = v.dataset.voir; rendreFiltres(); rendrePilotes(); $('pilotes').scrollIntoView(); return; }
    const p = e.target.closest('[data-pilote]');
    if (p) { ouvrirFiche(p.dataset.pilote); return; }
    const a = e.target.closest('[data-agenda]');
    if (a) { agenda(a.dataset.agenda); return; }
    const c = e.target.closest('[data-cal]');
    if (c) { vueCal = c.dataset.cal; document.querySelectorAll('[data-cal]').forEach(b => b.setAttribute('aria-pressed', String(b === c))); rendreCal(); return; }
    if (e.target.closest('.nav a')) fermerMenu();
  });

  const burger = $('burger'), nav = $('nav');
  function fermerMenu() { burger.setAttribute('aria-expanded', 'false'); nav.classList.remove('ouvert'); document.body.style.overflow = ''; }
  burger.addEventListener('click', () => {
    const o = burger.getAttribute('aria-expanded') !== 'true';
    burger.setAttribute('aria-expanded', String(o)); nav.classList.toggle('ouvert', o); document.body.style.overflow = o ? 'hidden' : '';
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fermerMenu(); });

  const tete = $('tete');
  const surDefile = () => tete.classList.toggle('defile', window.scrollY > 8);
  window.addEventListener('scroll', surDefile, { passive: true }); surDefile();

  // Lien actif du menu
  const liens = [...document.querySelectorAll('.nav a')];
  const sections = liens.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) liens.forEach(a => a.classList.toggle('actif', a.getAttribute('href') === '#' + en.target.id));
    }), { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(s => io.observe(s));
  }

  // Compteurs et apparitions
  function compter(el) {
    const cible = Number(el.dataset.compteur) || 0, t0 = performance.now(), duree = 1100;
    const pas = t => { const k = Math.min(1, (t - t0) / duree); el.textContent = Math.round(cible * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  }
  function observer() {
    const cibles = document.querySelectorAll('.reveal:not(.visible), [data-compteur]:not(.compte-fait), .saison:not(.visible)');
    if (!('IntersectionObserver' in window)) { cibles.forEach(el => { el.classList.add('visible'); if (el.dataset.compteur) el.textContent = el.dataset.compteur; }); return; }
    vu = vu || new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      const el = en.target;
      el.classList.add('visible');
      if (el.dataset.compteur && !el.classList.contains('compte-fait')) { el.classList.add('compte-fait'); compter(el); }
      vu.unobserve(el);
    }), { rootMargin: '0px 0px -8% 0px' });
    cibles.forEach(el => vu.observe(el));
  }
  observer();

  const h = location.hash.match(/^#pilote-(.+)$/);
  if (h) ouvrirFiche(h[1]);
})();
