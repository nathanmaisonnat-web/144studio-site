/* Appli 144 Devis : espaces clients (sites montrés aux clients avant leur mise en ligne). Utilise $, esc, api, toast, quand, afficher d'app.js. */
const Espaces = (() => {
  let espaces = [], statuts = ['en préparation', 'aperçu prêt', 'retours en cours', 'validé', 'en ligne'], bot = true;
  const CLS = { 'en préparation': 'en-cours', 'aperçu prêt': 'nouveau', 'retours en cours': 'devis-envoye', 'validé': 'gagne', 'en ligne': 'gagne' };
  const cls = s => CLS[s] || 'en-cours';
  const taille = o => o > 1048576 ? (o / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(o / 1024)) + ' Ko';
  const ouvert = () => (location.hash.match(/^#e-([0-9a-f]{10})$/) || [])[1];

  async function charger(discret) {
    const j = await api('GET', '/api/admin/espaces');
    espaces = j.espaces || [];
    statuts = j.statuts || statuts;
    bot = j.bot !== false;
    if (!$('vueEspaces').hidden) rendreListe();
    if (!$('vueEspace').hidden) {
      if (discret) rendreFil(ouvert()); else rendreDetail(ouvert());
    }
  }

  // ---------- Liste ----------
  function rendreListe() {
    $('eDemande').innerHTML = '<option value="">— ou choisir un client venu du formulaire (déjà sur Discord) —</option>' +
      demandes.filter(d => d.discord && d.discord.membre).map(d => `<option value="${esc(d.id)}">${esc(d.nom)} · ${esc(d.type)} · ${esc(d.discord.pseudo || '')}</option>`).join('');
    $('eAvertBot').hidden = bot;
    $('listeEspaces').innerHTML = espaces.length ? espaces.map(e => {
      const r = (e.retours || []).filter(x => !x.auto);
      const dernier = r[r.length - 1];
      const attente = dernier && dernier.de === 'client';
      return `
      <button class="carte" type="button" data-espace="${esc(e.id)}">
        <span class="barre b-${cls(e.statut)}"></span>
        <span class="c-corps">
          <span class="c-haut"><span class="c-type">${esc(e.projet || 'Site')}</span><span class="statut s-${cls(e.statut)}">${esc(e.statut)}</span>${attente ? '<span class="statut s-devis-envoye">retour à lire</span>' : ''}</span>
          <span class="c-nom">${esc(e.nom)}</span><br>
          <span class="c-msg">${esc(e.discord && e.discord.pseudo ? '@' + e.discord.pseudo : '')}${e.version ? ' · aperçu v' + e.version.n : ' · pas encore d\'aperçu'}${e.discord && !e.discord.id ? ' · ⚠ pas trouvé sur Discord' : ''}</span>
        </span>
        <span class="c-date">${esc(quand(e.maj || e.cree))}</span>
      </button>`;
    }).join('') : '<p class="vide">Aucun espace client pour le moment. Crée-en un pour montrer un site à un client avant sa mise en ligne.</p>';
  }

  // ---------- Détail ----------
  function fil(e) {
    const r = e.retours || [];
    return r.length ? r.map(x => `
      <div class="e-msg ${x.auto ? 'auto' : x.de}${x.validation ? ' valide' : ''}">
        <div><b>${x.auto ? '' : x.de === 'client' ? esc(e.nom) : 'Toi'}</b><span>${esc(quand(x.le))}${x.version ? ' · v' + x.version : ''}</span></div>
        <p>${esc(x.texte)}</p>
      </div>`).join('') : '<p class="vide" style="padding:18px">Aucun échange pour le moment.</p>';
  }

  function rendreFil(id) {
    const e = espaces.find(x => x.id === id);
    if (e && $('eFil')) { $('eFil').innerHTML = fil(e); $('eFil').scrollTop = $('eFil').scrollHeight; }
  }

  function rendreDetail(id) {
    const e = espaces.find(x => x.id === id);
    if (!e) { location.hash = 'espaces'; return; }
    const d = e.discord || {};
    const apercu = `/api/admin/apercu/${e.id}/`;
    $('espace').dataset.id = e.id;
    $('espace').innerHTML = `
    <article class="d-carte">
      <div class="d-tete">
        <span class="c-type mono" style="color:var(--accent);font-size:12px;letter-spacing:2px">${esc((e.projet || 'Espace client').toUpperCase())}</span>
        <h1>${esc(e.nom)}</h1>
        <span class="statut s-${cls(e.statut)}">${esc(e.statut)}</span>
      </div>
      <div class="d-infos">
        <div><span>Discord</span><b>${d.pseudo ? '@' + esc(d.pseudo) : '—'}${d.id ? '' : ' <em class="e-alerte">pas trouvé sur le serveur</em>'}</b></div>
        <div><span>Connexion du client</span><b>144studio.fr/espace avec <span class="mono">${esc(d.pseudo || '')}</span></b></div>
        <div><span>Aperçu</span><b>${e.version ? `v${e.version.n} · ${e.version.fichiers} fichier${e.version.fichiers > 1 ? 's' : ''} · ${taille(e.version.taille)} · ${esc(quand(e.version.le))}` : 'Pas encore envoyé'}</b></div>
        <div><span>Créé</span><b>${esc(quand(e.cree))}${e.valide_le ? ' · validé ' + esc(quand(e.valide_le)) : ''}</b></div>
      </div>

      <div><p class="titre-bloc">Avancement (visible par le client)</p>
        <div class="d-statuts e-statuts">${statuts.map(s => `<button type="button" data-estatut="${esc(s)}" class="${s === e.statut ? 'b-' + cls(s) : ''}" aria-pressed="${s === e.statut}">${esc(s)}</button>`).join('')}</div>
      </div>

      <div class="e-envoi">
        <p class="titre-bloc">Site à montrer</p>
        <label class="e-depot" id="eDepot">
          <input type="file" id="eFichier" accept=".zip,.html,.htm,application/zip,text/html">
          <b>${e.version ? 'Envoyer une nouvelle version' : 'Envoyer le site'}</b>
          <span>Le dossier du site en <span class="mono">.zip</span> (avec <span class="mono">index.html</span>), ou une seule page <span class="mono">.html</span>. 60 Mo au plus. Liens relatifs (sans « / » au début).</span>
          <span class="e-barre" id="eBarre" hidden><i></i></span>
        </label>
        <label class="e-case"><input type="checkbox" id="ePrevenirEnvoi" checked> Prévenir le client sur Discord</label>
        <div class="d-actions">
          ${e.version ? `<a class="btn btn-ghost" href="${apercu}" target="_blank" rel="noopener">Voir l'aperçu</a>` : ''}
          ${e.version_precedente ? `<button class="btn btn-ghost" type="button" id="eRestaurer">Revenir à la v${e.version_precedente.n}</button>` : ''}
          <a class="btn btn-ghost" href="/espace/" target="_blank" rel="noopener">Page client</a>
          <button class="btn btn-ghost" type="button" id="eVoirClient">Voir comme le client</button>
        </div>
        <p class="e-code-studio" id="eCodeStudio" hidden></p>
      </div>

      <div class="d-note"><p class="titre-bloc">Le mot du Studio (affiché en haut de son espace)</p>
        <textarea id="eMessage" placeholder="Ex. « Voici la 1re version : regarde surtout la page Équipe et dis-moi si les couleurs te vont. »">${esc(e.message)}</textarea>
        <div class="e-ligne"><label class="e-case"><input type="checkbox" id="ePrevenirMsg"> Lui envoyer aussi sur Discord</label>
        <button class="btn btn-ghost" type="button" id="eMsgOk">Enregistrer</button></div>
      </div>

      <div><p class="titre-bloc">Échanges avec le client</p>
        <div class="e-fil" id="eFil">${fil(e)}</div>
        <div class="d-note" style="margin-top:12px">
          <textarea id="eReponse" placeholder="Répondre au client (il reçoit ta réponse sur Discord)…"></textarea>
          <div class="e-ligne"><span></span><button class="btn-devis" type="button" id="eRepondre"><span class="bd-txt">Répondre</span>${FLECHE}</button></div>
        </div>
      </div>

      <div class="e-deux">
        <div class="field"><label for="eDomaine">Nom de domaine (une fois en ligne)</label><input id="eDomaine" value="${esc(e.domaine)}" placeholder="monequipe.fr"></div>
        <div class="field"><label for="eDiscord">Changer le compte Discord</label><input id="eDiscord" placeholder="nom d'utilisateur ou identifiant"></div>
      </div>
      <div class="d-note"><p class="titre-bloc">Note perso (le client ne la voit pas)</p>
        <textarea id="eNote" placeholder="Hébergeur prévu, accès, prix…">${esc(e.note)}</textarea>
      </div>
      <div class="d-bas">
        <button class="btn btn-ghost" type="button" id="eInfosOk">Enregistrer domaine, compte et note</button>
        <button class="danger" type="button" id="eSuppr">Supprimer l'espace</button>
      </div>
    </article>`;
    const f = $('eFil'); f.scrollTop = f.scrollHeight;
  }

  async function maj(id, changement, texte) {
    const j = await api('POST', '/api/admin/espaces/' + id, changement);
    const i = espaces.findIndex(x => x.id === id);
    if (i >= 0) espaces[i] = j.espace;
    rendreDetail(id);
    toast(texte + (j.prevenu === 'mp' ? ' · client prévenu en MP' : j.prevenu === 'salon' ? ' · client prévenu dans son salon' : ''));
    return j;
  }

  function envoyer(id, fichier) {
    if (!fichier) return;
    if (fichier.size > 60 * 1048576) { toast('Fichier trop lourd (60 Mo au plus).'); return; }
    const prevenir = $('ePrevenirEnvoi').checked;
    const barre = $('eBarre'); barre.hidden = false;
    $('eDepot').classList.add('envoi');
    const x = new XMLHttpRequest();
    x.open('POST', `/api/admin/envoi/${id}${prevenir ? '?prevenir=1' : ''}`);
    x.setRequestHeader('Content-Type', /\.html?$/i.test(fichier.name) ? 'text/html' : 'application/zip');
    x.upload.onprogress = ev => { if (ev.lengthComputable) barre.firstElementChild.style.width = Math.round(ev.loaded / ev.total * 100) + '%'; };
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch { }
      if (x.status === 401) { afficher('connexion'); return; }
      if (x.status !== 200 || !j.ok) { toast(j.erreur || 'Envoi impossible (' + x.status + ').'); rendreDetail(id); return; }
      const i = espaces.findIndex(e => e.id === id);
      if (i >= 0) espaces[i] = j.espace;
      rendreDetail(id);
      toast(`Version ${j.espace.version.n} en ligne` + (j.prevenu === 'mp' ? ' · client prévenu en MP' : j.prevenu === 'salon' ? ' · client prévenu dans son salon' : prevenir ? ' · client non prévenu (Discord injoignable)' : ''));
    };
    x.onerror = () => { toast('Envoi interrompu. Réessaie.'); rendreDetail(id); };
    x.send(fichier);
  }

  // ---------- Événements ----------
  document.addEventListener('click', async ev => {
    const o = ev.target.closest('[data-onglet]');
    if (o) { location.hash = o.dataset.onglet === 'espaces' ? 'espaces' : ''; return; }
    const dd = ev.target.closest('[data-espace-depuis]');
    if (dd) {
      const d = demandes.find(x => x.id === dd.dataset.espaceDepuis);
      const deja = d && espaces.find(e => e.demande === d.id);
      if (deja) { location.hash = 'e-' + deja.id; return; }
      location.hash = 'espaces';
      setTimeout(() => {
        $('formEspace').hidden = false;
        $('eDemande').value = d.discord && d.discord.membre ? d.id : '';
        $('eNom').value = d.nom || ''; $('eProjet').value = d.type || '';
        $('eCompte').value = d.discord_pseudo || (d.discord && d.discord.pseudo) || '';
        $('formEspace').dataset.demande = d.id;
        (($('eCompte').value ? $('eMot') : $('eCompte'))).focus();
      }, 50);
      return;
    }
    const c = ev.target.closest('[data-espace]');
    if (c) { location.hash = 'e-' + c.dataset.espace; return; }
  });

  $('btnNouvelEspace').addEventListener('click', () => {
    const f = $('formEspace'); f.hidden = !f.hidden; delete f.dataset.demande;
    if (!f.hidden) $('eNom').focus();
  });
  $('eDemande').addEventListener('change', ev => {
    const d = demandes.find(x => x.id === ev.target.value);
    if (!d) return;
    if (!$('eNom').value) $('eNom').value = d.nom;
    if (!$('eProjet').value) $('eProjet').value = d.type;
    $('eCompte').value = d.discord && d.discord.pseudo ? d.discord.pseudo : '';
  });
  $('formEspace').addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = ev.submitter || $('formEspace').querySelector('button[type=submit]');
    b.disabled = true;
    try {
      const j = await api('POST', '/api/admin/espaces/nouveau', {
        nom: $('eNom').value, projet: $('eProjet').value, discord: $('eCompte').value, demande: $('eDemande').value || $('formEspace').dataset.demande || '',
        message: $('eMot').value, prevenir: $('ePrevenir').checked
      });
      espaces.unshift(j.espace);
      $('formEspace').reset(); $('formEspace').hidden = true; delete $('formEspace').dataset.demande;
      toast('Espace créé' + (j.trouve ? (j.prevenu ? ' · client prévenu sur Discord' : '') : ' · ⚠ compte Discord pas trouvé sur le serveur'));
      location.hash = 'e-' + j.espace.id;
    } catch (err) { toast(err.message); }
    finally { b.disabled = false; }
  });

  $('btnRetourEspaces').addEventListener('click', () => { location.hash = 'espaces'; });

  $('espace').addEventListener('change', ev => {
    if (ev.target.id === 'eFichier') envoyer($('espace').dataset.id, ev.target.files[0]);
  });
  $('espace').addEventListener('dragover', ev => { if (ev.target.closest('#eDepot')) { ev.preventDefault(); $('eDepot').classList.add('survol'); } });
  $('espace').addEventListener('dragleave', ev => { if (ev.target.closest('#eDepot')) $('eDepot').classList.remove('survol'); });
  $('espace').addEventListener('drop', ev => {
    if (!ev.target.closest('#eDepot')) return;
    ev.preventDefault();
    envoyer($('espace').dataset.id, ev.dataTransfer.files[0]);
  });

  $('espace').addEventListener('click', async ev => {
    const id = $('espace').dataset.id;
    const e = espaces.find(x => x.id === id);
    try {
      const s = ev.target.closest('[data-estatut]');
      if (s) return await maj(id, { statut: s.dataset.estatut }, 'Avancement : ' + s.dataset.estatut);
      if (ev.target.closest('#eMsgOk')) return await maj(id, { message: $('eMessage').value, prevenir: $('ePrevenirMsg').checked }, 'Message enregistré');
      if (ev.target.closest('#eRepondre')) {
        const t = $('eReponse').value.trim();
        if (!t) { toast('Écris ta réponse.'); return; }
        return await maj(id, { reponse: t }, 'Réponse envoyée');
      }
      if (ev.target.closest('#eVoirClient')) {
        // Fenêtre ouverte tout de suite (sinon bloquée par le navigateur), puis envoyée sur l'espace avec le code
        const w = window.open('about:blank', '_blank');
        const j = await api('POST', '/api/admin/espaces/' + id, { code_studio: true });
        const code = j.code.slice(0, 3) + ' ' + j.code.slice(3);
        const p = $('eCodeStudio');
        p.innerHTML = `Code Studio : <b class="mono">${esc(code)}</b> · valable ${j.minutes} min. Sur un autre appareil (ton téléphone) : 144studio.fr/espace → « Code du Studio ».`;
        p.hidden = false;
        if (w) w.location = j.lien; else toast('Fenêtre bloquée : ouvre la page client et tape le code ' + code);
        return;
      }
      if (ev.target.closest('#eRestaurer')) return await maj(id, { restaurer: true, prevenir: false }, 'Version précédente remise en ligne');
      if (ev.target.closest('#eInfosOk')) {
        const ch = { domaine: $('eDomaine').value, note: $('eNote').value, prevenir: false };
        if ($('eDiscord').value.trim()) ch.discord = $('eDiscord').value.trim();
        return await maj(id, ch, 'Enregistré');
      }
      const sup = ev.target.closest('#eSuppr');
      if (sup) {
        if (!sup.classList.contains('confirmer')) {
          sup.classList.add('confirmer'); sup.textContent = 'Confirmer : supprimer l\'espace et son site';
          setTimeout(() => { if (sup.isConnected) { sup.classList.remove('confirmer'); sup.textContent = 'Supprimer l\'espace'; } }, 4000);
          return;
        }
        await api('POST', '/api/admin/espaces/' + id, { supprimer: true });
        espaces = espaces.filter(x => x !== e);
        toast('Espace supprimé');
        location.hash = 'espaces';
      }
    } catch (err) { toast(err.message); }
  });

  function route(h) {
    if (h === 'espaces') { afficher('espaces'); rendreListe(); window.scrollTo(0, 0); return; }
    const id = h.slice(2);
    if (!espaces.some(e => e.id === id)) { location.hash = 'espaces'; return; }
    afficher('espace'); rendreDetail(id); window.scrollTo(0, 0);
  }

  return { charger, route };
})();
