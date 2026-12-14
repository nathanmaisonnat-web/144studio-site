"""Espace client de 144studio.fr (https://144studio.fr/espace/).

Le Studio prépare le site d'un client et le dépose depuis l'appli 144 Devis (un .zip ou une page .html) :
le client le voit en avant-première dans son espace, avant la mise en ligne sur son propre serveur et son nom de domaine.

Connexion du client, sans mot de passe :
  1. il tape son nom d'utilisateur Discord ;
  2. 144 Bot lui envoie un code à 6 chiffres en message privé (ou dans son salon projet si ses MP sont fermés) ;
  3. il tape le code → session de 30 jours (cookie e144, HttpOnly).

Données (dossier d'état du service, comme admin144) :
  espaces.json            les espaces (client, projet, statut, message du Studio, retours, version de l'aperçu)
  espaces-sessions.json   empreintes des sessions clients
  espaces/<id>/site/      fichiers de l'aperçu (version en cours) ; espaces/<id>/precedent/ (version d'avant)
"""
import hashlib, hmac, io, json, mimetypes, os, re, secrets, shutil, sys, threading, time, unicodedata, urllib.parse, zipfile
from http.cookies import SimpleCookie

import admin144
import discord144

STATUTS = ['en préparation', 'aperçu prêt', 'retours en cours', 'validé', 'en ligne']
COOKIE = 'e144'
SESSION_DUREE = 30 * 24 * 3600
CODE_DUREE = 10 * 60
STUDIO_DUREE = 12 * 3600
MAX_ENVOI = 60 * 1024 * 1024          # zip envoyé depuis l'appli
MAX_DECOMPRESSE = 300 * 1024 * 1024   # contenu du zip une fois décompressé
MAX_FICHIERS = 4000
ADRESSE = 'https://144studio.fr/espace/'
VERT = 0xB8FF3B
IGNORES = re.compile(r'(^|/)(__MACOSX|\.git|\.DS_Store|Thumbs\.db|desktop\.ini)(/|$)')

_verrou = threading.Lock()
_codes_studio = {}  # empreinte du code → {'compte', 'espace', 'exp'} (codes « voir comme le client » de l'appli)
_codes = {}        # identifiant Discord → {'h': empreinte du code, 'exp', 'essais', 'envois': [horodatages]}
_envois_ip = {}    # ip → [horodatages des demandes de code]
_echecs_ip = {}    # ip → [horodatages des codes faux]


# ---------- Stockage ----------

def actif():
    return admin144.actif()


def _liste():
    return admin144._lire('espaces.json', [])


def _sauver(liste):
    admin144._ecrire('espaces.json', liste)


def _dossier(eid, quoi='site'):
    return os.path.join(admin144.DOSSIER, 'espaces', eid, quoi)


def _maintenant():
    return time.strftime('%Y-%m-%dT%H:%M:%S%z')


def _slug(texte):
    t = unicodedata.normalize('NFKD', str(texte)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')[:40].strip('-') or 'client'


def _compte(e):
    return ((e.get('discord') or {}).get('id')) or ''


def pour_client(e):
    """Ce que le client voit de son espace (pas de note interne)."""
    return {'id': e['id'], 'slug': e['slug'], 'nom': e.get('nom', ''), 'projet': e.get('projet', ''), 'statut': e.get('statut'),
            'message': e.get('message', ''), 'domaine': e.get('domaine', ''), 'version': e.get('version'),
            'valide_le': e.get('valide_le'), 'maj': e.get('maj'), 'retours': (e.get('retours') or [])[-100:],
            'apercu': bool(e.get('version'))}


# ---------- Discord (144 Bot) ----------

def _bouton(texte, url):
    return [{'type': 1, 'components': [{'type': 2, 'style': 5, 'label': texte, 'url': url}]}]


def _discord_ok(cfg):
    return bool(cfg.get('DISCORD_TOKEN'))


def prevenir(cfg, e, texte, titre=None, bouton=True):
    """Message au client : en privé, sinon dans son salon projet. Renvoie 'mp', 'salon' ou ''."""
    uid = _compte(e)
    if not _discord_ok(cfg) or not uid:
        return ''
    corps = {'content': texte if not titre else '', 'allowed_mentions': {'parse': []}}
    if titre:
        corps['embeds'] = [{'title': titre, 'description': texte, 'color': VERT, 'footer': {'text': '144 Studio · espace client'}}]
    if bouton:
        corps['components'] = _bouton('Ouvrir mon espace client', ADRESSE)
    try:
        mp = discord144.rest(cfg, 'POST', '/users/@me/channels', {'recipient_id': uid})
        discord144.rest(cfg, 'POST', '/channels/%s/messages' % mp['id'], corps)
        return 'mp'
    except Exception as err:
        sys.stderr.write('Espace client : MP impossible à %s (%s)\n' % (uid, err))
    salon = (e.get('discord') or {}).get('salon')
    if salon:
        try:
            c = dict(corps, content=('<@%s> ' % uid) + (corps['content'] or ''), allowed_mentions={'users': [uid]})
            discord144.rest(cfg, 'POST', '/channels/%s/messages' % salon, c)
            return 'salon'
        except Exception as err:
            sys.stderr.write('Espace client : salon %s injoignable (%s)\n' % (salon, err))
    return ''


def _signaler_studio(cfg, e, titre, texte):
    """Prévient le Studio : notification sur le téléphone et message dans le salon projet du client."""
    try:
        admin144.notifier(titre, texte[:180], '/admin/#e-' + e['id'])
    except Exception as err:
        sys.stderr.write('Espace client : notification impossible (%r)\n' % err)
    salon = (e.get('discord') or {}).get('salon')
    if salon and _discord_ok(cfg):
        def envoi():
            try:
                discord144.rest(cfg, 'POST', '/channels/%s/messages' % salon, {
                    'embeds': [{'title': titre, 'description': texte[:3500], 'color': VERT,
                                'footer': {'text': 'Espace client · %s' % (e.get('projet') or e.get('nom'))}}],
                    'allowed_mentions': {'parse': []}})
            except Exception as err:
                sys.stderr.write('Espace client : salon %s injoignable (%s)\n' % (salon, err))
        threading.Thread(target=envoi, daemon=True).start()


def resoudre_discord(cfg, texte):
    """Pseudo, mention ou identifiant Discord → {'id', 'pseudo', 'affiche'} (None si introuvable)."""
    t = str(texte or '').strip().lstrip('@').strip()
    if not t or not _discord_ok(cfg):
        return None
    m = re.fullmatch(r'<@!?(\d{15,21})>|(\d{15,21})', t)
    gid = cfg.get('DISCORD_GUILD_ID')
    if m:
        uid = m.group(1) or m.group(2)
        for chemin in (['/guilds/%s/members/%s' % (gid, uid)] if gid else []) + ['/users/%s' % uid]:
            try:
                r = discord144.rest(cfg, 'GET', chemin)
                u = r.get('user') or r
                return {'id': u['id'], 'pseudo': u.get('username', ''), 'affiche': u.get('global_name') or ''}
            except Exception:
                pass
        return None
    if not gid:
        return None
    try:
        trouves = discord144.rest(cfg, 'GET', '/guilds/%s/members/search?query=%s&limit=10' % (gid, urllib.parse.quote(t))) or []
    except Exception as err:
        sys.stderr.write('Espace client : recherche Discord impossible (%s)\n' % err)
        return None
    bas = t.lower()
    exact = [x for x in trouves if (x['user'].get('username') or '').lower() == bas] or \
            [x for x in trouves if bas in ((x['user'].get('global_name') or '').lower(), (x.get('nick') or '').lower())]
    choix = exact[0] if exact else (trouves[0] if len(trouves) == 1 else None)
    if not choix:
        return None
    u = choix['user']
    return {'id': u['id'], 'pseudo': u.get('username', ''), 'affiche': u.get('global_name') or ''}


# ---------- Sessions clients ----------

def _jeton(handler):
    c = SimpleCookie()
    try:
        c.load(handler.headers.get('Cookie') or '')
    except Exception:
        return ''
    return c[COOKIE].value if COOKIE in c else ''


def _infos_session(handler):
    j = _jeton(handler)
    if not j:
        return None
    s = admin144._lire('espaces-sessions.json', {}).get(hashlib.sha256(j.encode()).hexdigest())
    return s if s and s.get('exp', 0) > time.time() else None


def _session(handler):
    """Identifiant Discord du client connecté, ou ''."""
    s = _infos_session(handler)
    return s['compte'] if s else ''


def _ouvrir_session(compte, studio=False, espace=None):
    """studio=True : le Studio regarde l'espace comme le client (code donné par l'appli), en lecture seule, 12 h."""
    j = secrets.token_urlsafe(32)
    t = time.time()
    duree = STUDIO_DUREE if studio else SESSION_DUREE
    with _verrou:
        sessions = {k: v for k, v in admin144._lire('espaces-sessions.json', {}).items() if v.get('exp', 0) > t}
        sessions[hashlib.sha256(j.encode()).hexdigest()] = dict({'compte': compte, 'exp': t + duree}, **({'studio': True, 'espace': espace} if studio else {}))
        admin144._ecrire('espaces-sessions.json', sessions)
    return '%s=%s; Path=/; Max-Age=%d; HttpOnly; Secure; SameSite=Lax' % (COOKIE, j, duree)


def code_studio(e):
    """Code à 6 chiffres à taper + lien direct (chacun 10 min, une seule fois) qui ouvrent l'espace de ce client, vu comme lui,
    sans rien envoyer sur Discord."""
    code, jeton = '%06d' % secrets.randbelow(1000000), secrets.token_urlsafe(24)
    t = time.time()
    with _verrou:
        for k in [k for k, v in _codes_studio.items() if v['exp'] < t]:
            _codes_studio.pop(k, None)
        for x in (code, jeton):
            _codes_studio[hashlib.sha256(x.encode()).hexdigest()] = {'compte': _compte(e), 'espace': e['id'], 'exp': t + CODE_DUREE}
    return code, jeton


def _fermer_session(handler):
    j = _jeton(handler)
    if j:
        with _verrou:
            sessions = admin144._lire('espaces-sessions.json', {})
            sessions.pop(hashlib.sha256(j.encode()).hexdigest(), None)
            admin144._ecrire('espaces-sessions.json', sessions)


def _fermer_sessions_de(compte):
    with _verrou:
        sessions = admin144._lire('espaces-sessions.json', {})
        admin144._ecrire('espaces-sessions.json', {k: v for k, v in sessions.items() if v.get('compte') != compte})


# ---------- Réponses ----------

def _json(handler, code, obj, cookie=None):
    admin144._reponse(handler, code, obj, cookie)


def _page(handler, code, titre, texte):
    corps = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
             '<meta name="robots" content="noindex"><title>%s</title>'
             '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0C0E;color:#EDEEF0;'
             'font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px"><div><p style="font-size:13px;letter-spacing:.14em;'
             'text-transform:uppercase;color:#B8FF3B;margin:0 0 10px">144 Studio</p><h1 style="margin:0 0 8px;font-size:24px">%s</h1>'
             '<p style="margin:0;color:#8B919C">%s</p></div>' % (titre, titre, texte)).encode()
    handler.send_response(code)
    handler.send_header('Content-Type', 'text/html; charset=utf-8')
    handler.send_header('Content-Length', str(len(corps)))
    handler.send_header('Cache-Control', 'no-store')
    handler.end_headers()
    handler.wfile.write(corps)


def _servir(handler, eid, reste, base):
    """Fichier de l'aperçu d'un espace. `reste` = chemin après /<slug>/ ; `base` = adresse du dossier (pour les redirections)."""
    racine = os.path.realpath(_dossier(eid))
    if not os.path.isdir(racine):
        return _page(handler, 404, 'Aperçu bientôt disponible', 'Le Studio prépare ton site : il apparaîtra ici dès la première version.')
    rel = urllib.parse.unquote(reste or '')
    p = os.path.realpath(os.path.join(racine, rel))
    if p != racine and not p.startswith(racine + os.sep):
        return _page(handler, 404, 'Introuvable', "Cette page n'existe pas.")
    if os.path.isdir(p):
        if rel and not rel.endswith('/'):
            handler.send_response(301)
            handler.send_header('Location', base + reste + '/')
            handler.send_header('Content-Length', '0')
            handler.end_headers()
            return
        p = os.path.join(p, 'index.html')
    if not os.path.isfile(p) and os.path.isfile(p + '.html'):
        p += '.html'
    code = 200
    if not os.path.isfile(p):
        p404 = os.path.join(racine, '404.html')
        if not os.path.isfile(p404):
            return _page(handler, 404, 'Introuvable', "Cette page n'existe pas dans l'aperçu.")
        p, code = p404, 404
    type_ = mimetypes.guess_type(p)[0] or 'application/octet-stream'
    if type_.startswith('text/') or type_ in ('application/javascript', 'application/json', 'image/svg+xml'):
        type_ += '; charset=utf-8'
    taille = os.path.getsize(p)
    handler.send_response(code)
    handler.send_header('Content-Type', type_)
    handler.send_header('Content-Length', str(taille))
    handler.send_header('Cache-Control', 'private, no-cache')
    handler.end_headers()
    with open(p, 'rb') as f:
        shutil.copyfileobj(f, handler.wfile, 256 * 1024)


# ---------- Côté client : /api/espace/... et /espace/apercu/<slug>/ ----------

def _limite(tab, cle, fenetre, maxi):
    t = time.time()
    if len(tab) > 3000:
        for k in [k for k, v in tab.items() if not v or t - v[-1] > fenetre]:
            del tab[k]
    l = [x for x in tab.get(cle, []) if t - x < fenetre]
    tab[cle] = l
    return len(l) >= maxi


def _espaces_de(compte, s=None):
    """Espaces visibles par la session : ceux du compte Discord (ou, vue Studio d'un client pas encore trouvé sur Discord, cet espace)."""
    return [e for e in _liste() if (compte and _compte(e) == compte) or (s and s.get('studio') and not compte and e['id'] == s.get('espace'))]


def _creer(nom, projet, discord, id_demande=None, message=''):
    with _verrou:
        liste = _liste()
        if id_demande:
            deja = next((x for x in liste if x.get('demande') == id_demande), None)
            if deja:
                return deja
        base = _slug(nom)
        slug, k = base, 2
        while any(x['slug'] == slug for x in liste):
            slug, k = '%s-%d' % (base, k), k + 1
        e = {'id': secrets.token_hex(5), 'slug': slug, 'nom': nom, 'projet': projet, 'discord': discord,
             'demande': id_demande, 'statut': 'en préparation', 'message': str(message or '').strip()[:3000],
             'domaine': '', 'note': '', 'version': None, 'retours': [], 'cree': _maintenant(), 'maj': _maintenant()}
        liste.insert(0, e)
        _sauver(liste)
    return e


def _depuis_devis(cfg, texte):
    """Pas encore d'espace : si ce compte Discord a fait une demande de devis, son espace est ouvert automatiquement."""
    t = str(texte or '').strip().lstrip('@').strip().lower()
    if len(t) < 2:
        return []
    demandes = [d for d in admin144._lire('demandes.json', []) if d.get('statut') != 'perdu']
    lie = lambda d: d.get('discord') if isinstance(d.get('discord'), dict) else {}
    trouvees = [d for d in demandes if t in {str(d.get('discord_pseudo') or '').lower(), str(lie(d).get('pseudo') or '').lower(),
                                            str(lie(d).get('membre') or '')}]
    infos = None
    if not trouvees or not lie(trouvees[0]).get('membre'):
        infos = resoudre_discord(cfg, t)
        if infos:
            deja = [e for e in _liste() if _compte(e) == infos['id']]
            if deja:  # il a changé de nom d'utilisateur depuis
                return deja
            trouvees = trouvees or [d for d in demandes if lie(d).get('membre') == infos['id']]
    if not trouvees:
        return []
    d = trouvees[0]  # la plus récente
    l = lie(d)
    if l.get('membre'):
        discord = {'id': l['membre'], 'pseudo': l.get('pseudo') or (infos or {}).get('pseudo', ''), 'affiche': (infos or {}).get('affiche', ''),
                   'salon': l.get('salon')}
    else:
        discord = dict(infos) if infos else {'id': None, 'pseudo': t, 'affiche': ''}
    e = _creer(d.get('nom') or t, d.get('type') or '', discord, d.get('id'),
               "Merci pour ta demande de devis ! Ton projet démarre ici : tu suivras son avancement et tu verras ton site avant sa mise en ligne.")
    try:
        admin144.notifier('Espace client ouvert', '%s a ouvert son espace client.' % (d.get('nom') or t), '/admin/#e-' + e['id'])
    except Exception:
        pass
    return [e]


def _trouver_compte(texte):
    """Espaces dont le client correspond au pseudo / identifiant tapé."""
    t = str(texte or '').strip().lstrip('@').strip().lower()
    if not t:
        return []
    return [e for e in _liste() if t in {str((e.get('discord') or {}).get(k) or '').lower() for k in ('id', 'pseudo')} - {''}]


def traiter(handler, methode, cfg):
    chemin = handler.path.split('?')[0]
    ip = handler.headers.get('X-Real-IP') or handler.client_address[0]
    if not actif():
        return _json(handler, 503, {'ok': False, 'erreur': "L'espace client n'est pas encore activé."})

    m = re.fullmatch(r'/espace/apercu/([a-z0-9-]{1,40})(/.*)?', chemin)
    if m and methode == 'GET':
        s = _infos_session(handler)
        e = next((x for x in _espaces_de(s['compte'], s) if x['slug'] == m.group(1)), None) if s else None
        if not e:
            return _page(handler, 403, 'Connexion nécessaire', 'Ouvre ton <a style="color:#B8FF3B" href="/espace/">espace client</a> pour voir cet aperçu.')
        if m.group(2) is None:
            handler.send_response(301)
            handler.send_header('Location', '/espace/apercu/%s/' % e['slug'])
            handler.send_header('Content-Length', '0')
            handler.end_headers()
            return
        return _servir(handler, e['id'], m.group(2)[1:], '/espace/apercu/%s/' % e['slug'])

    corps = {}
    if methode == 'POST':
        origine = handler.headers.get('Origin')
        if origine and origine not in admin144.ORIGINES:
            return _json(handler, 403, {'ok': False, 'erreur': 'Origine refusée.'})
        try:
            corps = admin144._corps_json(handler, 8000)
        except Exception:
            return _json(handler, 400, {'ok': False, 'erreur': 'Requête invalide.'})

    # 1. Le client demande un code
    if chemin == '/api/espace/code' and methode == 'POST':
        if _limite(_envois_ip, ip, 900, 8):
            return _json(handler, 429, {'ok': False, 'erreur': 'Trop de demandes de code. Réessaie dans quelques minutes.'})
        _envois_ip[ip].append(time.time())
        espaces = _trouver_compte(corps.get('identifiant')) or _depuis_devis(cfg, corps.get('identifiant'))
        if not espaces:
            return _json(handler, 404, {'ok': False, 'erreur': "Aucune demande de devis ni espace client trouvé pour ce compte Discord. Vérifie ton "
                                                             "nom d'utilisateur (celui sous ton pseudo, sans @). Si ta demande a été faite sans pseudo "
                                                             "Discord, rejoins le Discord 144 Studio avec ton code de devis, ou écris-nous."})
        e = espaces[0]
        if not _compte(e):  # pseudo noté à la main, pas encore trouvé sur le serveur : on retente
            infos = resoudre_discord(cfg, e['discord'].get('pseudo'))
            if infos:
                with _verrou:
                    liste = _liste()
                    for x in liste:
                        if x['id'] == e['id']:
                            x['discord'].update(infos)
                            e = x
                    _sauver(liste)
        uid = _compte(e)
        if not uid or not _discord_ok(cfg):
            return _json(handler, 409, {'ok': False, 'erreur': "Le bot ne te trouve pas encore sur le Discord 144 Studio. Rejoins le serveur, "
                                                             "puis redemande un code."})
        with _verrou:
            c = _codes.get(uid) or {'envois': []}
            t = time.time()
            c['envois'] = [x for x in c['envois'] if t - x < 3600]
            if c['envois'] and t - c['envois'][-1] < 45:
                return _json(handler, 429, {'ok': False, 'erreur': 'Un code vient de partir : attends %d secondes avant d\'en demander un autre.' % (45 - (t - c['envois'][-1]))})
            if len(c['envois']) >= 6:
                return _json(handler, 429, {'ok': False, 'erreur': 'Trop de codes demandés pour ce compte. Réessaie dans une heure.'})
            code = '%06d' % secrets.randbelow(1000000)
            c.update(h=hashlib.sha256(code.encode()).hexdigest(), exp=t + CODE_DUREE, essais=0)
            c['envois'].append(t)
            _codes[uid] = c
        texte = ('Ton code pour ouvrir ton espace client : **%s %s**\n\nTape-le sur 144studio.fr/espace. Il est valable 10 minutes.\n'
                 "Si tu n'as rien demandé, ignore ce message." % (code[:3], code[3:]))
        par = prevenir(cfg, e, texte, titre='🔑 Code de connexion', bouton=False)
        if not par:
            with _verrou:
                _codes.pop(uid, None)
            return _json(handler, 502, {'ok': False, 'erreur': "Le bot n'a pas pu t'envoyer le code. Autorise les messages privés venant des membres "
                                                             "du serveur 144 Studio (Paramètres de confidentialité du serveur), puis réessaie."})
        pseudo = (e.get('discord') or {}).get('pseudo') or ''
        return _json(handler, 200, {'ok': True, 'par': par, 'pseudo': pseudo})

    # 2. Le client tape le code
    if chemin == '/api/espace/connexion' and methode == 'POST':
        if _limite(_echecs_ip, ip, 900, 15):
            return _json(handler, 429, {'ok': False, 'erreur': 'Trop de codes faux. Réessaie dans 15 minutes.'})
        code = re.sub(r'\D', '', str(corps.get('code') or ''))
        if corps.get('studio'):  # code ou lien « voir comme le client » donné par l'appli 144 Devis
            if corps.get('jeton'):
                code = re.sub(r'[^A-Za-z0-9_-]', '', str(corps['jeton']))[:64]
            with _verrou:
                c = _codes_studio.pop(hashlib.sha256(code.encode()).hexdigest(), None)
            if not c or c['exp'] < time.time():
                _echecs_ip[ip].append(time.time())
                return _json(handler, 401, {'ok': False, 'erreur': 'Code Studio faux ou expiré : génère-en un nouveau dans l\'appli 144 Devis.'})
            return _json(handler, 200, {'ok': True}, cookie=_ouvrir_session(c['compte'], studio=True, espace=c['espace']))
        espaces = _trouver_compte(corps.get('identifiant'))
        uid = _compte(espaces[0]) if espaces else ''
        with _verrou:
            c = _codes.get(uid) if uid else None
            bon = bool(c and c.get('h') and c['exp'] > time.time() and c['essais'] < 5
                       and hmac.compare_digest(c['h'], hashlib.sha256(code.encode()).hexdigest()))
            if c and not bon:
                c['essais'] = c.get('essais', 0) + 1
            if bon:
                c.pop('h', None)
        if not bon:
            _echecs_ip[ip].append(time.time())
            if c and c.get('h') and c['exp'] > time.time() and c['essais'] < 5:
                return _json(handler, 401, {'ok': False, 'erreur': 'Code incorrect. Vérifie le message de 144 Bot (%d essai%s restant%s).' % (
                    5 - c['essais'], 's' if 5 - c['essais'] > 1 else '', 's' if 5 - c['essais'] > 1 else '')})
            return _json(handler, 401, {'ok': False, 'erreur': 'Code expiré ou plus valable : demande un nouveau code.', 'expire': True})
        return _json(handler, 200, {'ok': True}, cookie=_ouvrir_session(uid))

    s = _infos_session(handler)
    compte = s['compte'] if s else ''
    if not s or not _espaces_de(compte, s):
        if s:
            _fermer_session(handler)
        return _json(handler, 401, {'ok': False, 'erreur': 'Connexion nécessaire.'})
    studio = bool(s.get('studio'))

    if chemin == '/api/espace/deconnexion' and methode == 'POST':
        _fermer_session(handler)
        return _json(handler, 200, {'ok': True}, cookie='%s=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' % COOKIE)

    if chemin == '/api/espace/moi' and methode == 'GET':
        espaces = _espaces_de(compte, s)
        d = espaces[0].get('discord') or {}
        return _json(handler, 200, {'ok': True, 'pseudo': d.get('affiche') or d.get('pseudo') or '', 'etapes': STATUTS, 'studio': studio,
                                    'espaces': [pour_client(e) for e in espaces]})

    if chemin in ('/api/espace/retour', '/api/espace/valider') and methode == 'POST':
        if studio:
            return _json(handler, 403, {'ok': False, 'erreur': 'Vue Studio : lecture seule, rien n\'est envoyé au nom du client.'})
        valider = chemin.endswith('valider')
        texte = str(corps.get('texte') or '').strip()[:4000]
        if not valider and len(texte) < 2:
            return _json(handler, 400, {'ok': False, 'erreur': 'Écris ton retour avant de l\'envoyer.'})
        with _verrou:
            liste = _liste()
            e = next((x for x in liste if x['id'] == corps.get('id') and _compte(x) == compte), None)
            if not e:
                return _json(handler, 404, {'ok': False, 'erreur': 'Espace introuvable.'})
            if valider:
                if not e.get('version'):
                    return _json(handler, 400, {'ok': False, 'erreur': "Il n'y a pas encore d'aperçu à valider."})
                e['statut'] = 'validé'
                e['valide_le'] = _maintenant()
                e.setdefault('retours', []).append({'de': 'client', 'texte': texte or 'Site validé ✅', 'le': _maintenant(), 'validation': True,
                                                    'version': (e.get('version') or {}).get('n')})
            else:
                e.setdefault('retours', []).append({'de': 'client', 'texte': texte, 'le': _maintenant(), 'version': (e.get('version') or {}).get('n')})
                if e.get('statut') == 'aperçu prêt':
                    e['statut'] = 'retours en cours'
            e['retours'] = e['retours'][-300:]
            e['maj'] = _maintenant()
            _sauver(liste)
        qui = e.get('nom') or e['discord'].get('pseudo')
        if valider:
            _signaler_studio(cfg, e, '✅ %s a validé son site' % qui, texte or 'Le client a validé la version %s de l\'aperçu.' % (e['version'] or {}).get('n'))
        else:
            _signaler_studio(cfg, e, '💬 Retour de %s' % qui, texte)
        return _json(handler, 200, {'ok': True, 'espace': pour_client(e)})

    return _json(handler, 404, {'ok': False, 'erreur': 'Introuvable.'})


# ---------- Côté Studio : /api/admin/espaces... (session de l'appli 144 Devis déjà vérifiée) ----------

def _decompresser(donnees, dest):
    """Zip → dossier `dest`. Renvoie (nombre de fichiers, taille). Lève ValueError avec un message clair."""
    try:
        z = zipfile.ZipFile(io.BytesIO(donnees))
    except zipfile.BadZipFile:
        raise ValueError('Fichier zip illisible.')
    infos = []
    for i in z.infolist():
        nom = i.filename.replace('\\', '/')
        if i.is_dir() or IGNORES.search(nom):
            continue
        parts = [p for p in nom.split('/') if p not in ('', '.')]
        if not parts or nom.startswith('/') or '..' in parts or ':' in parts[0]:
            raise ValueError('Chemin refusé dans le zip : %s' % nom[:80])
        infos.append((i, parts))
    if not infos:
        raise ValueError('Le zip est vide.')
    if len(infos) > MAX_FICHIERS:
        raise ValueError('Trop de fichiers dans le zip (%d au plus).' % MAX_FICHIERS)
    if sum(i.file_size for i, _ in infos) > MAX_DECOMPRESSE:
        raise ValueError('Le site est trop lourd une fois décompressé (300 Mo au plus).')
    index = sorted((p for _, p in infos if p[-1].lower() == 'index.html'), key=len)
    if not index:
        raise ValueError('Le zip doit contenir un fichier index.html (la page d\'accueil du site).')
    prefixe = index[0][:-1]
    if prefixe and all(p[:len(prefixe)] == prefixe for _, p in infos):
        infos = [(i, p[len(prefixe):]) for i, p in infos]
    total = 0
    for i, parts in infos:
        cible = os.path.join(dest, *parts)
        os.makedirs(os.path.dirname(cible), exist_ok=True)
        with z.open(i) as src, open(cible, 'wb') as out:
            while True:
                bloc = src.read(256 * 1024)
                if not bloc:
                    break
                total += len(bloc)
                if total > MAX_DECOMPRESSE:
                    raise ValueError('Le site est trop lourd une fois décompressé (300 Mo au plus).')
                out.write(bloc)
    return len(infos), total


def televerser(handler, eid, cfg, prevenir_client):
    """POST /api/admin/envoi/<id> : corps = le .zip du site (ou une seule page .html)."""
    n = int(handler.headers.get('Content-Length') or 0)
    if n <= 0:
        return _json(handler, 400, {'ok': False, 'erreur': 'Aucun fichier reçu.'})
    if n > MAX_ENVOI:
        return _json(handler, 413, {'ok': False, 'erreur': 'Fichier trop lourd (60 Mo au plus).'})
    donnees = bytearray()
    while len(donnees) < n:
        bloc = handler.rfile.read(min(1 << 20, n - len(donnees)))
        if not bloc:
            break
        donnees += bloc
    donnees = bytes(donnees)
    with _verrou:
        e = next((x for x in _liste() if x['id'] == eid), None)
    if not e:
        return _json(handler, 404, {'ok': False, 'erreur': 'Espace introuvable.'})
    nouveau = _dossier(eid, 'nouveau')
    shutil.rmtree(nouveau, ignore_errors=True)
    os.makedirs(nouveau)
    try:
        if donnees[:4] == b'PK\x03\x04':
            fichiers, taille = _decompresser(donnees, nouveau)
        elif b'<html' in donnees[:4000].lower() or b'<!doctype' in donnees[:200].lower():
            with open(os.path.join(nouveau, 'index.html'), 'wb') as f:
                f.write(donnees)
            fichiers, taille = 1, len(donnees)
        else:
            raise ValueError('Envoie un .zip du dossier du site (avec index.html), ou une page .html.')
    except ValueError as err:
        shutil.rmtree(nouveau, ignore_errors=True)
        return _json(handler, 400, {'ok': False, 'erreur': str(err)})
    except Exception as err:
        shutil.rmtree(nouveau, ignore_errors=True)
        sys.stderr.write('Espace client : envoi impossible (%r)\n' % err)
        return _json(handler, 500, {'ok': False, 'erreur': "Impossible d'enregistrer le site sur le serveur."})
    e, v = _mettre_en_ligne(eid, nouveau, fichiers, taille)
    if not e:
        return _json(handler, 404, {'ok': False, 'erreur': 'Espace introuvable.'})
    par = _prevenir_version(cfg, e, v) if prevenir_client else ''
    return _json(handler, 200, {'ok': True, 'espace': e, 'prevenu': par})


def _mettre_en_ligne(eid, nouveau, fichiers, taille, extra=None):
    """Le dossier `nouveau` devient l'aperçu de l'espace (l'ancien est gardé pour pouvoir y revenir). Renvoie (espace, version)."""
    site, precedent = _dossier(eid), _dossier(eid, 'precedent')
    shutil.rmtree(precedent, ignore_errors=True)
    if os.path.isdir(site):
        os.replace(site, precedent)
    os.replace(nouveau, site)
    with _verrou:
        liste = _liste()
        e = next((x for x in liste if x['id'] == eid), None)
        if not e:
            return None, None
        ancienne = e.get('version')
        v = {'n': ((ancienne or {}).get('n') or 0) + 1, 'le': _maintenant(), 'fichiers': fichiers, 'taille': taille}
        if ancienne:
            e['version_precedente'] = ancienne
        e['version'] = v
        if e.get('statut') in ('en préparation', 'retours en cours', 'validé'):
            e['statut'] = 'aperçu prêt'
        e.setdefault('retours', []).append({'de': 'studio', 'texte': 'Nouvelle version de l\'aperçu en ligne (v%d).' % v['n'], 'le': v['le'],
                                            'auto': True, 'version': v['n']})
        e['maj'] = v['le']
        e.update(extra or {})
        _sauver(liste)
    return e, v


def _prevenir_version(cfg, e, v):
    return prevenir(cfg, e, ('La première version de ton site est prête : regarde-la dans ton espace client et dis-nous ce que tu en penses.'
                             if v['n'] == 1 else 'Une nouvelle version de ton site (v%d) est en ligne dans ton espace client.' % v['n']),
                    titre='👀 Ton site est prêt à être vu' if v['n'] == 1 else '🔄 Nouvelle version de ton site')


# ---------- Sites déposés dans le dépôt (deploy/espaces/<nom>/) ----------
# Chaque dossier contient espace.json ({"discord": "pseudo", "nom", "projet", "message", "prevenir"}) et site/ (avec index.html).
# Au démarrage du service (donc après chaque mise à jour du dépôt), un site nouveau ou modifié devient une nouvelle version
# de l'espace de ce client (créé s'il n'existe pas). Changer "discord" dans espace.json bascule l'espace sur un autre compte.
DEPOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'espaces')


def _empreinte(dossier):
    h, n, taille = hashlib.sha256(), 0, 0
    for racine, dossiers, fichiers in os.walk(dossier):
        dossiers.sort()
        for f in sorted(fichiers):
            p = os.path.join(racine, f)
            rel = os.path.relpath(p, dossier).replace(os.sep, '/')
            if IGNORES.search(rel):
                continue
            h.update(rel.encode() + b'\0')
            with open(p, 'rb') as fh:
                donnees = fh.read()
            h.update(hashlib.sha256(donnees).digest())
            n, taille = n + 1, taille + len(donnees)
    return h.hexdigest(), n, taille


def importer_depots(cfg):
    if not actif() or not os.path.isdir(DEPOTS):
        return
    for nom in sorted(os.listdir(DEPOTS)):
        try:
            _importer(cfg, nom)
        except Exception as err:
            sys.stderr.write('Espace client : dépôt %s non importé (%r)\n' % (nom, err))


def _importer(cfg, nom):
    d = os.path.join(DEPOTS, nom)
    conf, source = os.path.join(d, 'espace.json'), os.path.join(d, 'site')
    if not os.path.isfile(conf) or not os.path.isfile(os.path.join(source, 'index.html')):
        return
    with open(conf, encoding='utf-8') as f:
        c = json.load(f)
    compte = str(c.get('discord') or '').strip().lstrip('@')
    if not compte:
        return
    with _verrou:
        liste = _liste()
        e = next((x for x in liste if x.get('depot') == nom), None)
        if not e:  # espace déjà créé à la main pour ce compte, encore sans site : on le reprend
            e = next((x for x in liste if not x.get('depot') and not x.get('version') and compte.lower() in
                      {str((x.get('discord') or {}).get(k) or '').lower() for k in ('id', 'pseudo')}), None)
            if e:
                e['depot'] = nom
                for k in ('projet', 'message'):
                    if c.get(k) and not e.get(k):
                        e[k] = str(c[k])[:3000]
                _sauver(liste)
    if not e:
        discord = resoudre_discord(cfg, compte) or {'id': None, 'pseudo': compte.lower(), 'affiche': ''}
        e = _creer(str(c.get('nom') or nom)[:80], str(c.get('projet') or '')[:120], discord, None, c.get('message') or '')
        with _verrou:
            liste = _liste()
            for x in liste:
                if x['id'] == e['id']:
                    x['depot'] = nom
            _sauver(liste)
        sys.stderr.write('Espace client : espace « %s » créé pour %s\n' % (e['nom'], compte))
    elif compte.lower() not in {str((e.get('discord') or {}).get(k) or '').lower() for k in ('id', 'pseudo')}:
        infos = resoudre_discord(cfg, compte) or {'id': None, 'pseudo': compte.lower(), 'affiche': ''}
        ancien = _compte(e)
        with _verrou:
            liste = _liste()
            for x in liste:
                if x['id'] == e['id']:
                    x['discord'] = infos
                    e = x
            _sauver(liste)
        if ancien and ancien != infos.get('id'):
            _fermer_sessions_de(ancien)
        sys.stderr.write('Espace client : espace « %s » basculé sur %s\n' % (e['nom'], compte))
        if c.get('prevenir', True) and e.get('version'):
            prevenir(cfg, e, 'Un espace client 144 Studio vient de t\'être ouvert : « %s ». Connecte-toi pour voir le site.' % (e.get('projet') or e['nom']),
                     titre='🗂️ Ton espace client est prêt')
    empreinte, fichiers, taille = _empreinte(source)
    if e.get('depot_empreinte') == empreinte:
        return
    nouveau = _dossier(e['id'], 'nouveau')
    shutil.rmtree(nouveau, ignore_errors=True)
    os.makedirs(os.path.dirname(nouveau), exist_ok=True)
    shutil.copytree(source, nouveau, ignore=lambda r, noms: [x for x in noms if IGNORES.search(x)])
    e, v = _mettre_en_ligne(e['id'], nouveau, fichiers, taille, {'depot_empreinte': empreinte})
    sys.stderr.write('Espace client : « %s » v%d importée depuis le dépôt\n' % (e['nom'], v['n']))
    if c.get('prevenir', True):
        _prevenir_version(cfg, e, v)


def apercu_admin(handler, chemin):
    """GET /api/admin/apercu/<id>/... : le Studio voit l'aperçu sans être le client."""
    m = re.fullmatch(r'/api/admin/apercu/([0-9a-f]{10})(/.*)?', chemin)
    if not m:
        return _page(handler, 404, 'Introuvable', "Cet aperçu n'existe pas.")
    if m.group(2) is None:
        handler.send_response(301)
        handler.send_header('Location', chemin + '/')
        handler.send_header('Content-Length', '0')
        handler.end_headers()
        return
    return _servir(handler, m.group(1), m.group(2)[1:], '/api/admin/apercu/%s/' % m.group(1))


def admin(handler, methode, chemin, corps, cfg):
    if chemin == '/api/admin/espaces' and methode == 'GET':
        with _verrou:
            return _json(handler, 200, {'ok': True, 'espaces': _liste(), 'statuts': STATUTS, 'bot': _discord_ok(cfg)})

    if chemin == '/api/admin/espaces/nouveau' and methode == 'POST':
        nom = re.sub(r'\s+', ' ', str(corps.get('nom') or '')).strip()[:80]
        projet = re.sub(r'\s+', ' ', str(corps.get('projet') or '')).strip()[:120]
        if len(nom) < 2:
            return _json(handler, 400, {'ok': False, 'erreur': 'Indique le nom du client.'})
        discord = None
        dem = admin144.trouver_par_id(corps.get('demande')) if corps.get('demande') else None
        if dem and (dem.get('discord') or {}).get('membre'):
            dd = dem['discord']
            discord = {'id': dd['membre'], 'pseudo': dd.get('pseudo', ''), 'affiche': '', 'salon': dd.get('salon')}
        texte = str(corps.get('discord') or (dem or {}).get('discord_pseudo') or '').strip()[:80]
        if not discord and texte:
            discord = resoudre_discord(cfg, texte) or {'id': None, 'pseudo': texte.lstrip('@').lower(), 'affiche': ''}
        if not discord:
            return _json(handler, 400, {'ok': False, 'erreur': 'Indique le compte Discord du client (nom d\'utilisateur ou identifiant).'})
        if discord.get('id') and not discord.get('salon'):
            # Salon projet déjà créé par 144 Bot pour ce membre ?
            for d in admin144._lire('demandes.json', []):
                if (d.get('discord') or {}).get('membre') == discord['id']:
                    discord['salon'] = d['discord'].get('salon')
                    break
        e = _creer(nom, projet, discord, (dem or {}).get('id'), corps.get('message'))
        par = ''
        if corps.get('prevenir') and discord.get('id'):
            par = prevenir(cfg, e, 'Ton espace client 144 Studio est ouvert : tu y suivras ton projet%s et tu verras ton site avant sa mise en ligne.\n\n'
                                   'Pour te connecter, tape ton nom d\'utilisateur Discord : je t\'enverrai un code ici.' % (' « %s »' % projet if projet else ''),
                           titre='🗂️ Ton espace client est prêt')
        return _json(handler, 200, {'ok': True, 'espace': e, 'prevenu': par, 'trouve': bool(discord.get('id'))})

    m = re.fullmatch(r'/api/admin/espaces/([0-9a-f]{10})', chemin)
    if m and methode == 'POST' and corps.get('code_studio'):
        e = next((x for x in _liste() if x['id'] == m.group(1)), None)
        if not e:
            return _json(handler, 404, {'ok': False, 'erreur': 'Espace introuvable.'})
        code, jeton = code_studio(e)
        return _json(handler, 200, {'ok': True, 'code': code, 'lien': '/espace/#studio=' + jeton, 'minutes': CODE_DUREE // 60})
    if m and methode == 'POST':
        a_prevenir = []
        with _verrou:
            liste = _liste()
            e = next((x for x in liste if x['id'] == m.group(1)), None)
            if not e:
                return _json(handler, 404, {'ok': False, 'erreur': 'Espace introuvable.'})
            if corps.get('supprimer'):
                liste.remove(e)
                _sauver(liste)
                shutil.rmtree(os.path.join(admin144.DOSSIER, 'espaces', e['id']), ignore_errors=True)
                if _compte(e) and not any(_compte(x) == _compte(e) for x in liste):
                    _fermer_sessions_de(_compte(e))
                return _json(handler, 200, {'ok': True})
            for k, n in (('nom', 80), ('projet', 120), ('message', 3000), ('note', 3000), ('domaine', 200)):
                if k in corps:
                    e[k] = str(corps[k] or '').strip()[:n]
            if corps.get('statut') in STATUTS and corps['statut'] != e.get('statut'):
                e['statut'] = corps['statut']
                if e['statut'] == 'en ligne':
                    a_prevenir.append(('🚀 Ton site est en ligne', 'Ton site est en ligne%s. Merci pour ta confiance !' % (
                        ' : ' + e['domaine'] if e.get('domaine') else '')))
            if 'message' in corps and corps.get('prevenir') and e.get('message'):
                a_prevenir.append(('📌 Message du Studio', e['message'][:1500]))
            reponse = str(corps.get('reponse') or '').strip()[:4000]
            if reponse:
                e.setdefault('retours', []).append({'de': 'studio', 'texte': reponse, 'le': _maintenant(), 'version': (e.get('version') or {}).get('n')})
                e['retours'] = e['retours'][-300:]
                a_prevenir.append(('💬 Réponse du Studio', reponse[:1500]))
            if corps.get('restaurer') and os.path.isdir(_dossier(e['id'], 'precedent')) and e.get('version_precedente'):
                site, prec, tmp = _dossier(e['id']), _dossier(e['id'], 'precedent'), _dossier(e['id'], 'echange')
                shutil.rmtree(tmp, ignore_errors=True)
                os.replace(site, tmp)
                os.replace(prec, site)
                os.replace(tmp, prec)
                e['version'], e['version_precedente'] = e['version_precedente'], e['version']
            if 'discord' in corps and str(corps['discord'] or '').strip():
                infos = resoudre_discord(cfg, corps['discord'])
                if not infos:
                    return _json(handler, 400, {'ok': False, 'erreur': 'Compte Discord introuvable sur le serveur 144 Studio.'})
                ancien = _compte(e)
                e['discord'] = dict(e.get('discord') or {}, **infos)
                if ancien and ancien != infos['id']:
                    e['discord'].pop('salon', None)
                    _fermer_sessions_de(ancien)
            e['maj'] = _maintenant()
            _sauver(liste)
        par = ''
        if corps.get('prevenir', True) and a_prevenir:
            for titre, texte in a_prevenir:
                par = prevenir(cfg, e, texte, titre=titre) or par
        return _json(handler, 200, {'ok': True, 'espace': e, 'prevenu': par})

    return _json(handler, 404, {'ok': False, 'erreur': 'Introuvable.'})
