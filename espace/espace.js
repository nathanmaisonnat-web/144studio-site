/* Espace client 144 Studio : connexion par code Discord (144 Bot), suivi du projet, aperçu du site, retours. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const APPAREILS = { ordi: 1366, tablette: 820, tel: 390 };
  const HAUTEURS = { tablette: 1100, tel: 780 };
  const ETIQUETTES = {
    'en préparation': 'Le Studio prépare ton site',
    'aperçu prêt': 'Première version à découvrir',
    'retours en cours': 'Ajustements selon tes retours',
    'validé': 'Site validé, mise en ligne en préparation',
    'en ligne': 'Ton site est en ligne'
  };
  const lire = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch { } };

  let etat = { espaces: [], etapes: [], pseudo: '', studio: false, codeStudio: false, actif: null, appareil: lire('esp-appareil') || (window.innerWidth < 700 ? 'tel' : 'ordi'), identifiant: '' };

  async function api(methode, url, corps) {
    const r = await fetch(url, {
      method: methode, credentials: 'same-origin', cache: 'no-store',
      headers: corps !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: corps !== undefined ? JSON.stringify(corps) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) { const e = new Error(j.erreur || 'Le serveur ne répond pas, réessaie dans un instant.'); e.status = r.status; e.data = j; throw e; }
    return j;
  }

  function toast(t) {
    const el = $('toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function msg(id, texte, ok) { const m = $(id); m.textContent = texte || ''; m.hidden = !texte; m.classList.toggle('ok', !!ok); }

  function date(iso, heure = true) {
    const d = new Date(String(iso || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    if (isNaN(d)) return '';
    const o = { day: 'numeric', month: 'long' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('fr-FR', o) + (heure ? ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
  }

  function vue(nom) {
    $('vueConnexion').hidden = nom !== 'connexion';
    $('vueEspace').hidden = nom !== 'espace';
    $('btnSortie').hidden = nom !== 'espace';
    $('qui').hidden = nom !== 'espace';
  }

  // ---------- Connexion ----------
  let compteur = null;
  function attendreRenvoi(s) {
    const b = $('btnRenvoyer');
    clearInterval(compteur);
    let n = s;
    const maj = () => { b.disabled = n > 0; b.textContent = n > 0 ? `Renvoyer le code (${n} s)` : 'Renvoyer le code'; };
    maj();
    compteur = setInterval(() => { n--; maj(); if (n <= 0) clearInterval(compteur); }, 1000);
  }

  async function demanderCode(bouton) {
    const id = $('pseudo').value.trim().replace(/^@/, '');
    if (/^\d{3} ?\d{3}$/.test(id)) {  // code du Studio tapé directement à la place du pseudo
      bouton.disabled = true; msg('msgPseudo', '');
      try { await api('POST', '/api/espace/connexion', { code: id.replace(/\D/g, ''), studio: true }); $('pseudo').value = lire('esp-pseudo') || ''; await charger(true); }
      catch (e) { msg('msgPseudo', e.message); }
      finally { bouton.disabled = false; }
      return;
    }
    if (id.length < 2) { msg('msgPseudo', "Tape ton nom d'utilisateur Discord."); $('pseudo').focus(); return; }
    msg('msgPseudo', ''); msg('msgCode', '');
    bouton.disabled = true;
    try {
      const j = await api('POST', '/api/espace/code', { identifiant: id });
      etat.identifiant = id;
      ecrire('esp-pseudo', id);
      $('envoye').innerHTML = j.par === 'salon'
        ? `Tes messages privés sont fermés : <b>144 Bot</b> a posté le code dans ton salon projet sur le Discord 144 Studio.`
        : `<b>144 Bot</b> vient de t'envoyer un code en message privé sur Discord${j.pseudo ? ` (compte <b>${esc(j.pseudo)}</b>)` : ''}.`;
      modeCode(false);
      $('formPseudo').hidden = true; $('formCode').hidden = false;
      $('code').value = ''; $('code').focus();
      attendreRenvoi(45);
    } catch (e) {
      if (!$('formCode').hidden) msg('msgCode', e.message); else msg('msgPseudo', e.message);
    } finally { bouton.disabled = false; }
  }

  $('formPseudo').addEventListener('submit', e => { e.preventDefault(); demanderCode($('btnCode')); });
  $('btnRenvoyer').addEventListener('click', () => demanderCode($('btnRenvoyer')));
  function modeCode(studio) {
    etat.codeStudio = studio;
    $('titreCode').textContent = studio ? 'Code du Studio' : 'Code reçu sur Discord';
    $('btnRenvoyer').hidden = studio;
    $('btnChanger').textContent = studio ? 'Retour' : 'Changer de compte';
    if (studio) $('envoye').textContent = "Tape le code affiché dans l'appli 144 Devis (bouton « Voir comme le client »).";
  }
  $('btnStudio').addEventListener('click', () => {
    modeCode(true); msg('msgPseudo', ''); msg('msgCode', '');
    $('formPseudo').hidden = true; $('formCode').hidden = false; $('code').value = ''; $('code').focus();
  });
  $('btnChanger').addEventListener('click', () => {
    $('formCode').hidden = true; $('formPseudo').hidden = false; msg('msgCode', ''); modeCode(false); $('pseudo').select();
  });
  $('code').addEventListener('input', e => {
    const c = e.target.value.replace(/\D/g, '').slice(0, 6);
    e.target.value = c.length > 3 ? c.slice(0, 3) + ' ' + c.slice(3) : c;
    if (c.length === 6) $('formCode').requestSubmit();
  });
  $('formCode').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('code').value.replace(/\D/g, '');
    if (code.length !== 6) { msg('msgCode', 'Le code fait 6 chiffres.'); return; }
    $('btnConnexion').disabled = true;
    try {
      await api('POST', '/api/espace/connexion', etat.codeStudio ? { code, studio: true } : { identifiant: etat.identifiant, code });
      msg('msgCode', '');
      await charger(true);
    } catch (err) {
      msg('msgCode', err.message);
      $('code').select();
    } finally { $('btnConnexion').disabled = false; }
  });

  $('btnQuitterStudio').addEventListener('click', () => $('btnSortie').click());
  $('btnSortie').addEventListener('click', async () => {
    try { await api('POST', '/api/espace/deconnexion', {}); } catch { }
    etat.espaces = [];
    $('frame').removeAttribute('src');
    $('formCode').hidden = true; $('formPseudo').hidden = false; modeCode(false);
    vue('connexion');
    if (etat.studio) { etat.studio = false; window.close(); }
  });

  // ---------- Espace ----------
  const espace = () => etat.espaces.find(e => e.id === etat.actif) || etat.espaces[0];

  async function charger(premier) {
    const j = await api('GET', '/api/espace/moi');
    etat.espaces = j.espaces || [];
    etat.etapes = j.etapes || Object.keys(ETIQUETTES);
    etat.pseudo = j.pseudo || '';
    etat.studio = !!j.studio;
    if (!etat.espaces.some(e => e.id === etat.actif)) etat.actif = (etat.espaces.find(e => e.id === lire('esp-actif')) || etat.espaces[0] || {}).id;
    vue('espace');
    rendre(premier);
  }

  function rendre(recharger) {
    const e = espace();
    if (!e) return;
    $('qui').innerHTML = etat.studio ? `Vue Studio : <b>${esc(etat.pseudo)}</b>` : `Connecté : <b>${esc(etat.pseudo)}</b>`;
    $('bandeauStudio').hidden = !etat.studio;
    $('formRetour').classList.toggle('esp-lecture', etat.studio);
    $('blocValider').classList.toggle('esp-lecture', etat.studio);
    $('eLabel').textContent = 'Espace client · ' + e.nom;
    $('eTitre').textContent = e.projet || e.nom;
    $('eStatut').textContent = e.statut;
    document.title = (e.projet || e.nom) + ' · Espace client 144 Studio';

    const choix = $('choixEspace');
    choix.hidden = etat.espaces.length < 2;
    choix.innerHTML = etat.espaces.map(x => `<option value="${esc(x.id)}"${x.id === e.id ? ' selected' : ''}>${esc(x.projet || x.nom)}</option>`).join('');

    const i = etat.etapes.indexOf(e.statut);
    $('frise').innerHTML = etat.etapes.map((s, k) => `
      <li class="${k < i ? 'fait' : k === i ? 'actuel' : ''}"${k === i ? ' aria-current="step"' : ''}>
        <b>0${k + 1}</b><span>${esc(s.charAt(0).toUpperCase() + s.slice(1))}</span>
      </li>`).join('');

    $('blocMessage').hidden = !e.message;
    $('eMessage').textContent = e.message || '';

    // Aperçu
    const url = `/espace/apercu/${encodeURIComponent(e.slug)}/`;
    $('attente').hidden = e.apercu;
    $('ecran').hidden = !e.apercu;
    $('eOuvrir').hidden = !e.apercu;
    $('eOuvrir').href = url;
    $('eVersion').textContent = e.version ? `Version ${e.version.n} · ${date(e.version.le, false)}` : 'Aucune version pour le moment';
    const cle = e.id + ':' + (e.version ? e.version.n : 0);
    if (e.apercu && (recharger || $('frame').dataset.cle !== cle)) { $('frame').src = url + '?v=' + (e.version.n); $('frame').dataset.cle = cle; }
    appareil(etat.appareil);

    // Validation / mise en ligne
    const b = $('blocValider');
    if (e.statut === 'en ligne') {
      b.innerHTML = `<p class="esp-titre">En ligne</p><div class="esp-valide">${COCHE}<p class="esp-texte">Ton site est en ligne. Merci pour ta confiance !${e.domaine ? `<br><a class="esp-domaine" href="${esc(lien(e.domaine))}" target="_blank" rel="noopener">${esc(e.domaine.replace(/^https?:\/\//, ''))}</a>` : ''}</p></div>`;
    } else if (e.statut === 'validé') {
      b.innerHTML = `<p class="esp-titre">Validation</p><div class="esp-valide">${COCHE}<p class="esp-texte">Tu as validé ton site${e.valide_le ? ' le ' + esc(date(e.valide_le, false)) : ''}. Le Studio prépare sa mise en ligne sur ton serveur et ton nom de domaine.</p></div>`;
    } else if (e.apercu) {
      b.innerHTML = `<p class="esp-titre">Validation</p><p class="esp-texte">Tout te plaît ? Valide la version ${e.version.n} : le Studio prépare alors la mise en ligne sur ton nom de domaine.</p>
        <button class="btn btn-accent esp-maintenir" type="button" id="btnValider" aria-describedby="aideValider"><span>Maintiens pour valider</span></button>
        <p class="esp-aide" id="aideValider">Garde le bouton appuyé une seconde : si tu lâches avant, rien n'est envoyé.</p>`;
    } else {
      b.innerHTML = `<p class="esp-titre">Prochaine étape</p><p class="esp-texte esp-gris">Dès que la première version est prête, tu la découvres ici et tu reçois un message de 144 Bot.</p>`;
    }

    // Échanges
    const fil = $('fil');
    const r = e.retours || [];
    fil.innerHTML = r.length ? r.map(x => x.auto
      ? `<li class="esp-bulle auto">${esc(x.texte)} · ${esc(date(x.le))}</li>`
      : `<li class="esp-bulle ${x.de === 'client' ? 'client' : 'studio'}${x.validation ? ' validation' : ''}">
          <div class="qui"><b>${x.de === 'client' ? 'Toi' : '144 Studio'}</b><span>${esc(date(x.le))}${x.version ? ' · v' + x.version : ''}</span></div>
          <p>${esc(x.texte)}</p></li>`).join('')
      : '<li class="vide">Aucun échange pour le moment. Tes retours sur le site apparaîtront ici.</li>';
    fil.scrollTop = fil.scrollHeight;
  }

  const COCHE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
  const lien = d => /^https?:\/\//.test(d) ? d : 'https://' + d;

  // Taille de l'aperçu : la page est affichée à la vraie largeur de l'appareil, réduite pour tenir dans le cadre
  function appareil(nom) {
    if (!APPAREILS[nom]) nom = 'ordi';
    etat.appareil = nom; ecrire('esp-appareil', nom);
    document.querySelectorAll('[data-appareil]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.appareil === nom)));
    const cadre = $('cadre'), ecran = $('ecran');
    cadre.className = 'esp-cadre ' + nom;
    const marge = nom === 'ordi' ? 0 : 36;
    const W = cadre.clientWidth - (nom === 'ordi' ? 0 : 24), H = cadre.clientHeight - marge;
    const largeur = APPAREILS[nom];
    const echelle = Math.min(1, W / largeur, nom === 'ordi' ? 1 : H / HAUTEURS[nom]);
    const hauteur = nom === 'ordi' ? H / echelle : Math.min(HAUTEURS[nom], H / echelle);
    ecran.style.width = largeur + 'px';
    ecran.style.height = hauteur + 'px';
    ecran.style.transform = `translateX(-50%) scale(${echelle})`;
  }
  document.querySelectorAll('[data-appareil]').forEach(b => b.addEventListener('click', () => appareil(b.dataset.appareil)));
  let attente;
  window.addEventListener('resize', () => { clearTimeout(attente); attente = setTimeout(() => { if (!$('vueEspace').hidden) appareil(etat.appareil); }, 80); });

  $('choixEspace').addEventListener('change', e => { etat.actif = e.target.value; ecrire('esp-actif', etat.actif); rendre(true); });

  // Validation : maintenir le bouton appuyé ; lâché trop tôt, il se vide et rien n'est envoyé
  const MAINTIEN = 1000;
  let maintien = null;
  const blocV = $('blocValider');
  const valider = async b => {
    b.disabled = true; b.classList.remove('maintien'); b.firstElementChild.textContent = 'Validation…';
    try {
      const j = await api('POST', '/api/espace/valider', { id: espace().id, texte: '' });
      Object.assign(espace(), j.espace); rendre(); toast('Merci ! Le Studio est prévenu.');
    } catch (err) {
      toast(err.message); b.disabled = false;
      b.style.setProperty('--p', 0); b.firstElementChild.textContent = 'Maintiens pour valider';
    }
  };
  const appuyer = b => {
    if (maintien || b.disabled || blocV.classList.contains('esp-lecture')) return;
    const debut = performance.now();
    maintien = { b };
    b.classList.add('maintien');
    const tic = t => {
      if (!maintien) return;
      const p = Math.min(1, (t - debut) / MAINTIEN);
      b.style.setProperty('--p', p);
      if (p < 1) maintien.raf = requestAnimationFrame(tic);
      else { maintien = null; valider(b); }
    };
    maintien.raf = requestAnimationFrame(tic);
  };
  const lacher = () => {
    if (!maintien) return;
    cancelAnimationFrame(maintien.raf);
    maintien.b.classList.remove('maintien');
    maintien.b.style.setProperty('--p', 0);
    maintien = null;
  };
  blocV.addEventListener('pointerdown', e => { const b = e.target.closest('#btnValider'); if (b && e.button === 0) { e.preventDefault(); appuyer(b); } });
  blocV.addEventListener('keydown', e => { const b = e.target.closest('#btnValider'); if (b && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) appuyer(b); } });
  blocV.addEventListener('keyup', e => { if (e.target.closest('#btnValider') && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); lacher(); } });
  blocV.addEventListener('contextmenu', e => { if (e.target.closest('#btnValider')) e.preventDefault(); });
  ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, lacher));
  blocV.addEventListener('pointerout', e => { if (e.target.closest('#btnValider') && !e.target.closest('#btnValider').contains(e.relatedTarget)) lacher(); });
  addEventListener('blur', lacher);
  // Lecteurs d'écran (clic sans souris ni clavier maintenu) : on garde une confirmation en deux temps
  blocV.addEventListener('click', e => {
    const b = e.target.closest('#btnValider');
    if (!b || e.detail !== 0 || b.disabled) return;
    if (!b.classList.contains('confirmer')) {
      b.classList.add('confirmer'); b.firstElementChild.textContent = 'Confirmer la validation';
      setTimeout(() => { if (b.isConnected && !b.disabled) { b.classList.remove('confirmer'); b.firstElementChild.textContent = 'Maintiens pour valider'; } }, 5000);
      return;
    }
    valider(b);
  });

  $('formRetour').addEventListener('submit', async e => {
    e.preventDefault();
    const texte = $('retour').value.trim();
    if (texte.length < 2) { msg('msgRetour', 'Écris ton retour avant de l\'envoyer.'); return; }
    $('btnRetour').disabled = true; msg('msgRetour', '');
    try {
      const j = await api('POST', '/api/espace/retour', { id: espace().id, texte });
      $('retour').value = '';
      Object.assign(espace(), j.espace); rendre(); toast('Envoyé au Studio.');
    } catch (err) { msg('msgRetour', err.message); }
    finally { $('btnRetour').disabled = false; }
  });

  // Mise à jour discrète (réponse du Studio, nouvelle version)
  setInterval(() => { if (!document.hidden && !$('vueEspace').hidden) charger().catch(() => { }); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('vueEspace').hidden) charger().catch(() => { }); });

  // ---------- Démarrage ----------
  $('pseudo').value = lire('esp-pseudo') || '';
  // Lien « Voir comme le client » de l'appli : /espace/#studio=123456
  const lienStudio = (location.hash.match(/^#studio=([A-Za-z0-9_-]{20,64})$/) || [])[1];
  if (lienStudio) {
    history.replaceState(null, '', location.pathname);
    api('POST', '/api/espace/connexion', { jeton: lienStudio, studio: true })
      .then(() => charger(true))
      .catch(err => { vue('connexion'); $('btnStudio').click(); msg('msgCode', err.message); });
  } else charger(true).catch(() => { vue('connexion'); });
})();
