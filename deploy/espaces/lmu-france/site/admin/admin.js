/* LMU France : panel équipe (version de présentation, données gardées dans le navigateur) */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = LMUF.esc;
  const MDP = 'lmufrance';
  let D = LMUF.charger();
  let vue = 'accueil';
  const classe = id => LMUF.classe(D, id);
  const pad = n => String(n).padStart(2, '0');
  const dateCourte = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const quand = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ETATS = { nouvelle: 'Nouvelle', contactee: 'Contactée', acceptee: 'Acceptée', refusee: 'Refusée' };
  const ICONES = {
    accueil: '<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>',
    infos: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    pilotes: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    calendrier: '<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    resultats: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
    actus: '<path d="M4 5h13v15H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v9a2 2 0 0 1-2 2M8 9h5M8 13h5"/>',
    candidatures: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'
  };
  const SECTIONS = [['accueil', "Vue d'ensemble"], ['infos', 'Équipe & site'], ['pilotes', 'Pilotes'], ['calendrier', 'Calendrier'], ['resultats', 'Résultats'], ['actus', 'Actualités'], ['candidatures', 'Candidatures']];

  // Champs des fiches éditables
  const optionsClasses = () => D.classes.map(c => [c.id, c.nom]);
  const SCHEMAS = {
    pilotes: {
      titre: p => p ? p.nom : 'Nouveau pilote', singulier: 'pilote',
      champs: [
        ['nom', 'Nom', 'text', { requis: true }], ['pseudo', 'Pseudo', 'text'],
        ['classe', 'Catégorie', 'select', { options: optionsClasses }], ['num', 'Voiture (numéro)', 'text', { requis: true }],
        ['role', 'Rôle', 'select', { options: () => [['Capitaine', 'Capitaine'], ['Titulaire', 'Titulaire'], ['Réserviste', 'Réserviste']] }],
        ['pays', 'Pays', 'select', { options: () => [['FR', 'France'], ['BE', 'Belgique'], ['CH', 'Suisse'], ['CA', 'Canada'], ['LU', 'Luxembourg']] }],
        ['depuis', "Dans l'équipe depuis", 'number'], ['courses', 'Courses', 'number'], ['victoires', 'Victoires', 'number'],
        ['podiums', 'Podiums', 'number'], ['poles', 'Poles', 'number'], ['bio', 'Présentation', 'textarea']
      ]
    },
    calendrier: {
      titre: e => e ? e.nom : 'Nouvelle course', singulier: 'course',
      champs: [
        ['nom', 'Nom de la course', 'text', { requis: true }], ['circuit', 'Circuit', 'text', { requis: true }],
        ['date', 'Date et heure de départ', 'datetime-local', { requis: true }], ['duree', 'Durée (heures)', 'number'],
        ['classes', 'Catégories engagées', 'cases', { options: optionsClasses }], ['live', 'Diffusée en direct sur Twitch', 'case']
      ]
    },
    resultats: {
      titre: r => r ? r.course : 'Nouveau résultat', singulier: 'résultat',
      champs: [
        ['course', 'Course', 'text', { requis: true, liste: () => D.calendrier.map(e => e.nom) }], ['date', 'Date', 'date', { requis: true }],
        ['classe', 'Catégorie', 'select', { options: optionsClasses }], ['voiture', 'Voiture', 'text', { aide: 'ex. #7' }],
        ['position', 'Position à l\'arrivée', 'number', { requis: true }], ['note', 'Commentaire', 'textarea']
      ]
    },
    actus: {
      titre: a => a ? a.titre : 'Nouvelle actualité', singulier: 'actualité',
      champs: [
        ['titre', 'Titre', 'text', { requis: true }], ['tag', 'Rubrique', 'select', { options: () => ['Course', 'Équipe', 'Recrutement', 'Partenaire'].map(x => [x, x]) }],
        ['date', 'Date', 'date', { requis: true }], ['texte', 'Texte', 'textarea', { requis: true }]
      ]
    }
  };

  function toast(t) {
    const el = $('toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function sauver(message) {
    if (LMUF.sauver(D)) toast(message || 'Enregistré · visible sur le site');
    else toast("Impossible d'enregistrer dans ce navigateur.");
  }

  // ---------- Connexion ----------
  const connecte = () => { try { return sessionStorage.getItem('lmuf-admin') === '1'; } catch { return false; } };
  function afficher() {
    $('vueLogin').hidden = connecte();
    $('vueApp').hidden = !connecte();
    if (connecte()) rendre(); else setTimeout(() => $('mdp').focus(), 50);
  }
  $('formLogin').addEventListener('submit', e => {
    e.preventDefault();
    if ($('mdp').value !== MDP) { $('erreurLogin').textContent = 'Mot de passe incorrect.'; $('erreurLogin').hidden = false; return; }
    try { sessionStorage.setItem('lmuf-admin', '1'); } catch { }
    $('mdp').value = ''; $('erreurLogin').hidden = true;
    afficher();
  });
  $('btnSortie').addEventListener('click', () => { try { sessionStorage.removeItem('lmuf-admin'); } catch { } afficher(); });
  $('btnReset').addEventListener('click', e => {
    const b = e.currentTarget;
    if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Confirmer : tout remettre à zéro'; setTimeout(() => { delete b.dataset.ok; b.textContent = 'Remettre la démo à zéro'; }, 4000); return; }
    LMUF.reinitialiser(); D = LMUF.charger(); delete b.dataset.ok; b.textContent = 'Remettre la démo à zéro';
    rendre(); toast('Démo remise à zéro');
  });

  // ---------- Navigation ----------
  function rendreNav() {
    const nouvelles = LMUF.candidatures.lire().filter(c => c.statut === 'nouvelle').length;
    $('nav').innerHTML = SECTIONS.map(([k, t]) => `<button type="button" data-vue="${k}"${k === vue ? ' aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>${esc(t)}
      ${k === 'candidatures' && nouvelles ? `<span class="compteur">${nouvelles}</span>` : ''}</button>`).join('');
  }
  function aller(v) {
    vue = v; location.hash = v === 'accueil' ? '' : v;
    $('menu').classList.remove('ouvert'); $('btnMenu').setAttribute('aria-expanded', 'false');
    rendre(); window.scrollTo(0, 0);
  }
  $('btnMenu').addEventListener('click', () => {
    const o = !$('menu').classList.contains('ouvert');
    $('menu').classList.toggle('ouvert', o); $('btnMenu').setAttribute('aria-expanded', String(o));
  });

  function rendre() {
    rendreNav();
    const titre = (SECTIONS.find(s => s[0] === vue) || SECTIONS[0])[1];
    $('titre').textContent = titre;
    $('filAriane').textContent = vue === 'accueil' ? 'Panel · ' + D.infos.nom : D.infos.nom + ' · Panel';
    $('actionsHaut').innerHTML = SCHEMAS[vue] ? `<button class="btn btn-metal btn-petit" type="button" data-nouveau="${vue}">+ Ajouter ${SCHEMAS[vue].singulier === 'actualité' || SCHEMAS[vue].singulier === 'course' ? 'une' : 'un'} ${SCHEMAS[vue].singulier}</button>`
      : vue === 'infos' ? '' : `<a class="btn btn-ligne btn-petit" href="../" target="_blank" rel="noopener">Voir le site ↗</a>`;
    ({ accueil: vueAccueil, infos: vueInfos, pilotes: vuePilotes, calendrier: vueCalendrier, resultats: vueResultats, actus: vueActus, candidatures: vueCandidatures }[vue] || vueAccueil)();
  }

  // ---------- Vue d'ensemble ----------
  function vueAccueil() {
    const maintenant = new Date();
    const avenir = [...D.calendrier].filter(e => new Date(e.date) > maintenant).sort((a, b) => new Date(a.date) - new Date(b.date));
    const cands = LMUF.candidatures.lire();
    const prochaine = avenir[0];
    const jours = prochaine ? Math.ceil((new Date(prochaine.date) - maintenant) / 864e5) : null;
    $('contenu').innerHTML = `
      <div class="adm-kpis">
        <div class="adm-kpi"><span>Pilotes</span><b>${D.pilotes.length}</b><small>${D.classes.map(c => D.pilotes.filter(p => p.classe === c.id).length + ' ' + c.nom).join(' · ')}</small></div>
        <div class="adm-kpi"><span>Prochaine course</span><b>${jours !== null ? 'J-' + jours : '—'}</b><small>${prochaine ? esc(prochaine.nom) : 'Aucune course prévue'}</small></div>
        <div class="adm-kpi"><span>Saison ${esc(D.saison.annee)}</span><b>${esc(D.saison.victoires)}</b><small>victoires · ${esc(D.saison.podiums)} podiums</small></div>
        <div class="adm-kpi"><span>Candidatures</span><b>${cands.filter(c => c.statut === 'nouvelle').length}</b><small>nouvelles · ${cands.length} au total</small></div>
      </div>
      <div class="adm-deux">
        <section class="adm-carte">
          <div class="adm-carte-tete"><h2>Prochaines courses</h2><button class="adm-mini" type="button" data-vue="calendrier">Calendrier</button></div>
          <div class="adm-carte-corps"><ul class="adm-liste">${avenir.slice(0, 4).map(e => `<li><div><b>${esc(e.nom)}</b><br><span class="discret">${esc(quand(e.date))} · ${esc(e.duree)} h</span></div><span class="etat">${(e.classes || []).length} cat.</span></li>`).join('') || '<li class="discret">Aucune course à venir.</li>'}</ul></div>
        </section>
        <section class="adm-carte">
          <div class="adm-carte-tete"><h2>Dernières candidatures</h2><button class="adm-mini" type="button" data-vue="candidatures">Tout voir</button></div>
          <div class="adm-carte-corps"><ul class="adm-liste">${cands.slice(0, 4).map(c => `<li><div><b>${esc(c.nom)}</b><br><span class="discret">${esc(classe(c.classe).nom || 'Peu importe')} · ${esc(dateCourte(c.date))}</span></div><span class="etat ${esc(c.statut)}">${esc(ETATS[c.statut] || c.statut)}</span></li>`).join('') || '<li class="discret">Pas encore de candidature. Elles arrivent depuis le formulaire du site.</li>'}</ul></div>
        </section>
      </div>
      <section class="adm-carte">
        <div class="adm-carte-tete"><h2>Derniers résultats</h2><button class="adm-mini" type="button" data-nouveau="resultats">+ Résultat</button></div>
        <div class="adm-carte-corps"><ul class="adm-liste">${[...D.resultats].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map(r => `<li><div><b>${esc(r.course)}</b><br><span class="discret">${esc(classe(r.classe).nom)} ${esc(r.voiture)} · ${esc(dateCourte(r.date))}</span></div><b class="mono">P${esc(r.position)}</b></li>`).join('') || '<li class="discret">Aucun résultat.</li>'}</ul></div>
      </section>`;
  }

  // ---------- Équipe & site ----------
  function vueInfos() {
    const I = D.infos, S = D.saison;
    $('contenu').innerHTML = `
      <form class="adm-carte" id="formInfos">
        <div class="adm-carte-tete"><h2>Textes du site</h2></div>
        <div class="adm-carte-corps" style="display:grid;gap:18px">
          <div class="ligne-2">
            <div class="champ"><label for="iNom">Nom de l'équipe</label><input id="iNom" value="${esc(I.nom)}"></div>
            <div class="champ"><label for="iFond">Année de création</label><input id="iFond" type="number" value="${esc(I.fondation)}"></div>
          </div>
          <div class="champ"><label for="iSlogan">Grand titre</label><input id="iSlogan" value="${esc(I.slogan)}"><small>Le caractère « | » passe à la ligne et met la suite en bleu métallisé.</small></div>
          <div class="champ"><label for="iIntro">Présentation</label><textarea id="iIntro">${esc(I.intro)}</textarea></div>
          <div class="champ"><label for="iAnnonce">Bandeau en haut du site</label><input id="iAnnonce" value="${esc(I.annonce)}"><small>Affiché tant que le recrutement est ouvert.</small></div>
          <label class="champ-case"><input type="checkbox" id="iRecru"${I.recrutement ? ' checked' : ''}> Recrutement ouvert</label>
        </div>
        <div class="adm-carte-tete" style="border-top:1px solid var(--ligne)"><h2>Liens</h2></div>
        <div class="adm-carte-corps" style="display:grid;gap:18px">
          <div class="ligne-2">
            <div class="champ"><label for="iDiscord">Invitation Discord</label><input id="iDiscord" value="${esc(I.discord)}"></div>
            <div class="champ"><label for="iTwitch">Twitch</label><input id="iTwitch" value="${esc(I.twitch)}"></div>
          </div>
          <div class="ligne-2">
            <div class="champ"><label for="iYoutube">YouTube</label><input id="iYoutube" value="${esc(I.youtube)}"></div>
            <div class="champ"><label for="iMail">Mail de contact</label><input id="iMail" type="email" value="${esc(I.mail)}"></div>
          </div>
        </div>
        <div class="adm-carte-tete" style="border-top:1px solid var(--ligne)"><h2>Saison en chiffres</h2></div>
        <div class="adm-carte-corps" style="display:grid;gap:18px">
          <div class="ligne-2">
            <div class="champ"><label for="sAnnee">Saison</label><input id="sAnnee" type="number" value="${esc(S.annee)}"></div>
            <div class="champ"><label for="sDeparts">Départs</label><input id="sDeparts" type="number" value="${esc(S.departs)}"></div>
          </div>
          <div class="ligne-2">
            <div class="champ"><label for="sVict">Victoires</label><input id="sVict" type="number" value="${esc(S.victoires)}"></div>
            <div class="champ"><label for="sPod">Podiums</label><input id="sPod" type="number" value="${esc(S.podiums)}"></div>
          </div>
          <div class="champ" style="max-width:calc(50% - 8px)"><label for="sPoles">Pole positions</label><input id="sPoles" type="number" value="${esc(S.poles)}"></div>
          <div><button class="btn btn-metal" type="submit">Enregistrer</button></div>
        </div>
      </form>`;
    $('formInfos').addEventListener('submit', e => {
      e.preventDefault();
      const v = k => $(k).value.trim(), n = k => Math.max(0, parseInt($(k).value, 10) || 0);
      Object.assign(D.infos, { nom: v('iNom') || 'LMU France', fondation: n('iFond'), slogan: v('iSlogan'), intro: v('iIntro'), annonce: v('iAnnonce'),
        recrutement: $('iRecru').checked, discord: v('iDiscord'), twitch: v('iTwitch'), youtube: v('iYoutube'), mail: v('iMail') });
      Object.assign(D.saison, { annee: n('sAnnee'), departs: n('sDeparts'), victoires: n('sVict'), podiums: n('sPod'), poles: n('sPoles') });
      sauver();
    });
  }

  // ---------- Listes ----------
  let recherche = '', filtreClasse = 'tous';
  function outilsListe(avecClasses) {
    return `<div class="adm-outils">
      <label class="recherche"><span class="sr-only">Rechercher</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="recherche" placeholder="Rechercher" value="${esc(recherche)}"></label>
      ${avecClasses ? `<div class="segments">${[['tous', 'Toutes'], ...optionsClasses()].map(([k, t]) => `<button type="button" data-fclasse="${esc(k)}" aria-pressed="${k === filtreClasse}">${esc(t)}</button>`).join('')}</div>` : ''}
    </div>`;
  }
  const correspond = (o, champs) => !recherche || champs.map(k => String(o[k] ?? '')).join(' ').toLowerCase().includes(recherche.toLowerCase());
  function brancherRecherche() {
    const r = $('recherche');
    if (r) r.addEventListener('input', () => { recherche = r.value; const pos = r.selectionStart; rendre(); const r2 = $('recherche'); r2.focus(); r2.setSelectionRange(pos, pos); });
  }

  function vuePilotes() {
    const ordre = D.classes.map(c => c.id);
    const l = D.pilotes.filter(p => (filtreClasse === 'tous' || p.classe === filtreClasse) && correspond(p, ['nom', 'pseudo', 'num']))
      .sort((a, b) => ordre.indexOf(a.classe) - ordre.indexOf(b.classe) || Number(a.num) - Number(b.num));
    $('contenu').innerHTML = outilsListe(true) + `<div class="adm-table-cadre"><table class="adm-table">
      <thead><tr><th>Pilote</th><th>Catégorie</th><th>Voiture</th><th class="masquer">Rôle</th><th class="masquer">Courses</th><th class="masquer">Victoires</th></tr></thead>
      <tbody>${l.map(p => `<tr data-editer="pilotes:${esc(p.id)}"><td><span class="fort">${esc(p.nom)}</span><br><span class="discret">@${esc(p.pseudo)}</span></td>
        <td><span class="tag" style="--c:${esc(classe(p.classe).couleur)}">${esc(classe(p.classe).nom)}</span></td><td class="mono">#${esc(p.num)}</td>
        <td class="masquer">${esc(p.role)}</td><td class="masquer mono">${esc(p.courses)}</td><td class="masquer mono">${esc(p.victoires)}</td></tr>`).join('')
      || '<tr><td colspan="6" class="adm-vide">Aucun pilote.</td></tr>'}</tbody></table></div>`;
    brancherRecherche();
  }

  function vueCalendrier() {
    const maintenant = new Date();
    const l = [...D.calendrier].filter(e => correspond(e, ['nom', 'circuit'])).sort((a, b) => new Date(a.date) - new Date(b.date));
    $('contenu').innerHTML = outilsListe(false) + `<div class="adm-table-cadre"><table class="adm-table">
      <thead><tr><th>Date</th><th>Course</th><th class="masquer">Durée</th><th class="masquer">Catégories</th><th>Statut</th></tr></thead>
      <tbody>${l.map(e => { const passee = new Date(e.date) < maintenant; return `<tr data-editer="calendrier:${esc(e.id)}">
        <td class="mono">${esc(quand(e.date))}</td><td><span class="fort">${esc(e.nom)}</span><br><span class="discret">${esc(e.circuit)}</span></td>
        <td class="masquer mono">${esc(e.duree)} h</td><td class="masquer">${(e.classes || []).map(c => `<span class="tag" style="--c:${esc(classe(c).couleur)}">${esc(classe(c).nom)}</span>`).join(' ')}</td>
        <td><span class="etat${passee ? ' refusee' : ' nouvelle'}">${passee ? 'Courue' : 'À venir'}</span></td></tr>`; }).join('')
      || '<tr><td colspan="5" class="adm-vide">Aucune course.</td></tr>'}</tbody></table></div>`;
    brancherRecherche();
  }

  function vueResultats() {
    const l = [...D.resultats].filter(r => (filtreClasse === 'tous' || r.classe === filtreClasse) && correspond(r, ['course', 'voiture', 'note']))
      .sort((a, b) => b.date.localeCompare(a.date) || a.position - b.position);
    $('contenu').innerHTML = outilsListe(true) + `<div class="adm-table-cadre"><table class="adm-table">
      <thead><tr><th>Date</th><th>Course</th><th>Voiture</th><th>Position</th><th class="masquer">Commentaire</th></tr></thead>
      <tbody>${l.map(r => `<tr data-editer="resultats:${esc(r.id)}"><td class="mono">${esc(dateCourte(r.date))}</td><td class="fort">${esc(r.course)}</td>
        <td><span class="tag" style="--c:${esc(classe(r.classe).couleur)}">${esc(classe(r.classe).nom)} ${esc(r.voiture)}</span></td>
        <td class="mono fort">P${esc(r.position)}</td><td class="masquer discret">${esc(r.note)}</td></tr>`).join('')
      || '<tr><td colspan="5" class="adm-vide">Aucun résultat.</td></tr>'}</tbody></table></div>`;
    brancherRecherche();
  }

  function vueActus() {
    const l = [...D.actus].filter(a => correspond(a, ['titre', 'texte', 'tag'])).sort((a, b) => b.date.localeCompare(a.date));
    $('contenu').innerHTML = outilsListe(false) + `<p class="discret" style="color:var(--gris);font-size:14px;margin:-8px 0 0">Les trois plus récentes sont affichées sur le site.</p>
      <div class="adm-table-cadre"><table class="adm-table">
      <thead><tr><th>Date</th><th>Titre</th><th class="masquer">Rubrique</th><th>Sur le site</th></tr></thead>
      <tbody>${l.map((a, i) => `<tr data-editer="actus:${esc(a.id)}"><td class="mono">${esc(dateCourte(a.date))}</td><td><span class="fort">${esc(a.titre)}</span><br><span class="discret">${esc(a.texte.slice(0, 90))}${a.texte.length > 90 ? '…' : ''}</span></td>
        <td class="masquer">${esc(a.tag)}</td><td><span class="etat${i < 3 ? ' acceptee' : ' refusee'}">${i < 3 ? 'Affichée' : 'Archivée'}</span></td></tr>`).join('')
      || '<tr><td colspan="4" class="adm-vide">Aucune actualité.</td></tr>'}</tbody></table></div>`;
    brancherRecherche();
  }

  function vueCandidatures() {
    const l = LMUF.candidatures.lire();
    $('contenu').innerHTML = l.length ? l.map(c => `
      <article class="cand">
        <div class="cand-haut"><div><p class="cand-nom">${esc(c.nom)}</p><p class="cand-infos" style="margin-top:6px"><span>Discord <b>@${esc(c.discord)}</b></span><span>${esc(dateCourte(c.date))}</span></p></div>
          <span class="etat ${esc(c.statut)}">${esc(ETATS[c.statut] || c.statut)}</span></div>
        <p class="cand-infos"><span>Catégorie <b>${esc(c.classe === 'indifferent' ? 'Peu importe' : classe(c.classe).nom)}</b></span><span>Expérience <b>${esc(c.experience)}</b></span><span>Disponibilités <b>${esc(c.dispo)}</b></span></p>
        ${c.message ? `<p class="cand-msg">${esc(c.message)}</p>` : ''}
        <div class="cand-actions">
          ${Object.keys(ETATS).filter(k => k !== c.statut && k !== 'nouvelle').map(k => `<button class="adm-mini" type="button" data-cand="${esc(c.id)}:${k}">Marquer ${esc(ETATS[k].toLowerCase())}</button>`).join('')}
          ${c.statut === 'acceptee' ? `<button class="adm-mini" type="button" data-recruter="${esc(c.id)}">Ajouter aux pilotes</button>` : ''}
          <button class="adm-mini" type="button" data-copier="${esc(c.discord)}">Copier le Discord</button>
        </div>
      </article>`).join('')
      : `<div class="adm-carte"><p class="adm-vide">Pas encore de candidature.<br>Elles arrivent ici quand quelqu'un remplit le formulaire « Rejoindre LMU France » du site.</p></div>`;
  }

  // ---------- Tiroir d'édition ----------
  let edition = null;
  function champHTML([k, label, type, o = {}], v) {
    const idc = 'c-' + k;
    if (type === 'case') return `<label class="champ-case"><input type="checkbox" id="${idc}"${v ? ' checked' : ''}> ${esc(label)}</label>`;
    if (type === 'cases') return `<div class="champ"><span class="label">${esc(label)}</span><div class="cases">${o.options().map(([x, t]) => `<label><input type="checkbox" name="${k}" value="${esc(x)}"${(v || []).includes(x) ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</div></div>`;
    let input;
    if (type === 'select') input = `<select id="${idc}">${o.options().map(([x, t]) => `<option value="${esc(x)}"${String(v) === String(x) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    else if (type === 'textarea') input = `<textarea id="${idc}"${o.requis ? ' required' : ''}>${esc(v)}</textarea>`;
    else input = `<input id="${idc}" type="${type}" value="${esc(v)}"${o.requis ? ' required' : ''}${type === 'number' ? ' min="0" step="1"' : ''}${o.liste ? ` list="l-${k}"` : ''}>${o.liste ? `<datalist id="l-${k}">${o.liste().map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
    return `<div class="champ"><label for="${idc}">${esc(label)}</label>${input}${o.aide ? `<small>${esc(o.aide)}</small>` : ''}</div>`;
  }
  function ouvrir(coll, idObj, base) {
    const S = SCHEMAS[coll];
    const obj = idObj ? D[coll].find(x => x.id === idObj) : null;
    const v = obj || base || {};
    edition = { coll, id: idObj };
    $('tiroirTitre').textContent = S.titre(obj);
    const nums = S.champs.filter(c => c[2] === 'number' && ['courses', 'victoires', 'podiums', 'poles'].includes(c[0]));
    $('tiroirCorps').innerHTML = S.champs.filter(c => !nums.includes(c)).map(c => champHTML(c, v[c[0]] ?? (c[2] === 'number' ? '' : ''))).join('')
      + (nums.length ? `<div><span class="label" style="margin-bottom:10px">Statistiques</span><div class="ligne-2">${nums.map(c => champHTML(c, v[c[0]] ?? 0)).join('')}</div></div>` : '');
    const sup = $('btnSupprimer'); sup.hidden = !obj; sup.classList.remove('confirmer'); sup.textContent = 'Supprimer';
    $('tiroir').showModal();
    const premier = $('tiroirCorps').querySelector('input, select, textarea');
    if (premier && !obj) premier.focus();
  }
  $('formTiroir').addEventListener('submit', e => {
    e.preventDefault();
    const { coll, id: idObj } = edition, S = SCHEMAS[coll];
    const v = {};
    for (const [k, label, type, o = {}] of S.champs) {
      if (type === 'case') v[k] = $('c-' + k).checked;
      else if (type === 'cases') v[k] = [...document.querySelectorAll(`input[name="${k}"]:checked`)].map(x => x.value);
      else if (type === 'number') v[k] = $('c-' + k).value === '' ? 0 : Math.max(0, parseInt($('c-' + k).value, 10) || 0);
      else v[k] = $('c-' + k).value.trim();
      if (o.requis && (v[k] === '' || (type === 'number' && !v[k]))) { const el = $('c-' + k); el.setAttribute('aria-invalid', 'true'); el.focus(); toast(`« ${label} » est obligatoire.`); return; }
    }
    if (coll === 'pilotes') v.num = v.num.replace(/^#/, '');
    if (coll === 'resultats' && v.voiture && !v.voiture.startsWith('#')) v.voiture = '#' + v.voiture;
    if (idObj) Object.assign(D[coll].find(x => x.id === idObj), v);
    else D[coll].push({ id: id(), ...v });
    sauver(idObj ? 'Modifications enregistrées' : 'Ajouté · visible sur le site');
    $('tiroir').close(); rendre();
  });
  $('btnSupprimer').addEventListener('click', e => {
    const b = e.currentTarget;
    if (!b.classList.contains('confirmer')) { b.classList.add('confirmer'); b.textContent = 'Confirmer la suppression'; return; }
    D[edition.coll] = D[edition.coll].filter(x => x.id !== edition.id);
    sauver('Supprimé'); $('tiroir').close(); rendre();
  });
  $('tiroir').addEventListener('click', e => { if (e.target === $('tiroir') || e.target.closest('[data-fermer]')) $('tiroir').close(); });

  // ---------- Clics ----------
  document.addEventListener('click', async e => {
    const v = e.target.closest('[data-vue]'); if (v) { aller(v.dataset.vue); return; }
    const n = e.target.closest('[data-nouveau]'); if (n) { ouvrir(n.dataset.nouveau, null, n.dataset.nouveau === 'calendrier' ? { duree: 6, classes: D.classes.map(c => c.id), live: true } : n.dataset.nouveau === 'actus' || n.dataset.nouveau === 'resultats' ? { date: new Date().toISOString().slice(0, 10) } : { depuis: new Date().getFullYear(), role: 'Titulaire' }); return; }
    const ed = e.target.closest('[data-editer]'); if (ed) { const [c, i] = ed.dataset.editer.split(':'); ouvrir(c, i); return; }
    const fc = e.target.closest('[data-fclasse]'); if (fc) { filtreClasse = fc.dataset.fclasse; rendre(); return; }
    const cd = e.target.closest('[data-cand]');
    if (cd) {
      const [i, etat] = cd.dataset.cand.split(':');
      const l = LMUF.candidatures.lire(); const c = l.find(x => x.id === i); if (c) c.statut = etat;
      LMUF.candidatures.ecrire(l); rendre(); toast('Candidature ' + ETATS[etat].toLowerCase());
      return;
    }
    const rc = e.target.closest('[data-recruter]');
    if (rc) {
      const c = LMUF.candidatures.lire().find(x => x.id === rc.dataset.recruter);
      if (c) { vue = 'pilotes'; rendre(); ouvrir('pilotes', null, { nom: c.nom, pseudo: c.discord, classe: c.classe === 'indifferent' ? D.classes[0].id : c.classe, role: 'Réserviste', depuis: new Date().getFullYear(), bio: c.message.slice(0, 200) }); }
      return;
    }
    const cp = e.target.closest('[data-copier]');
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copier); toast('Copié'); } catch { toast(cp.dataset.copier); } }
  });

  // Les candidatures envoyées depuis le site (autre onglet) arrivent sans recharger
  window.addEventListener('storage', ev => { if (connecte() && /^lmuf-/.test(ev.key || '')) { D = LMUF.charger(); rendre(); } });

  const h = location.hash.slice(1);
  if (SECTIONS.some(s => s[0] === h)) vue = h;
  afficher();
})();
