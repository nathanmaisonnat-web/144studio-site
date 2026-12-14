"""Appli « 144 Devis » : demandes enregistrées, connexion par mot de passe, notifications.

Tout est gardé dans le dossier d'état du service (systemd StateDirectory → /var/lib/144studio) :
  demandes.json, sessions.json (empreintes des jetons), abonnements.json, vapid.pem
Le mot de passe n'est jamais stocké en clair : ADMIN_PASS_HASH = pbkdf2_sha256$itérations$sel$empreinte.
"""
import base64, hashlib, hmac, json, os, re, secrets, sys, threading, time
from http.cookies import SimpleCookie

import webpush144

DOSSIER = os.environ.get('STATE_DIRECTORY', '').split(':')[0]
STATUTS = ['nouveau', 'en cours', 'devis envoyé', 'gagné', 'perdu']
SESSION_DUREE = 30 * 24 * 3600
ORIGINES = {'https://144studio.fr', 'https://www.144studio.fr'}
COOKIE = 's144'

_verrou = threading.Lock()
_echecs = {}        # ip -> [horodatages des mauvais mots de passe]
_vapid = None


def actif():
    return bool(DOSSIER) and os.path.isdir(DOSSIER)


def _chemin(nom):
    return os.path.join(DOSSIER, nom)


def _lire(nom, defaut):
    try:
        with open(_chemin(nom), encoding='utf-8') as f:
            return json.load(f)
    except (FileNotFoundError, ValueError):
        return defaut


def _ecrire(nom, donnees):
    tmp = _chemin(nom + '.tmp')
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(donnees, f, ensure_ascii=False, indent=1)
    os.replace(tmp, _chemin(nom))


def vapid():
    global _vapid
    if _vapid is None and actif() and webpush144.DISPONIBLE:
        _vapid = webpush144.Vapid(_chemin('vapid.pem'))
    return _vapid


# ---------- Demandes ----------

ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # sans 0/O ni 1/I pour éviter les confusions


def normaliser_code(code):
    c = re.sub(r'[^A-Z0-9]', '', str(code or '').upper())
    if c.startswith('144'):
        c = c[3:]
    return '144-' + c if len(c) == 5 else ''


def enregistrer_demande(champs):
    """Ajoute une demande et la renvoie (avec son id et son code Discord). None si le stockage n'est pas actif."""
    if not actif():
        return None
    d = dict(champs)
    # Pseudo Discord tapé dans le formulaire (le champ « discord » sert ensuite au lien avec le membre du serveur)
    d['discord_pseudo'] = str(d.get('discord') or '').strip().lstrip('@')[:60]
    with _verrou:
        liste = _lire('demandes.json', [])
        codes = {x.get('code') for x in liste}
        code = None
        while not code or code in codes:
            code = '144-' + ''.join(secrets.choice(ALPHABET_CODE) for _ in range(5))
        d.update(id=secrets.token_hex(5), date=time.strftime('%Y-%m-%dT%H:%M:%S%z'), statut='nouveau', note='',
                 code=code, discord=None)
        liste.insert(0, d)
        _ecrire('demandes.json', liste[:2000])
    return d


def trouver_par_code(code):
    code = normaliser_code(code)
    if not code or not actif():
        return None
    with _verrou:
        return next((dict(x) for x in _lire('demandes.json', []) if x.get('code') == code), None)


def trouver_par_id(id_demande):
    if not actif():
        return None
    with _verrou:
        return next((dict(x) for x in _lire('demandes.json', []) if x.get('id') == id_demande), None)


def lier_discord(id_demande, infos):
    """Note sur la demande le membre Discord et ses salons privés."""
    with _verrou:
        liste = _lire('demandes.json', [])
        for x in liste:
            if x['id'] == id_demande:
                x['discord'] = infos
                if x.get('statut') == 'nouveau':
                    x['statut'] = 'en cours'
        _ecrire('demandes.json', liste)


def notifier(titre, texte, url='/admin/'):
    """Envoie une notification à tous les appareils abonnés (en arrière-plan)."""
    v = vapid()
    if not v:
        return

    def envoi():
        with _verrou:
            abos = _lire('abonnements.json', [])
        morts = []
        for a in abos:
            try:
                code = webpush144.envoyer(v, a, {'title': titre, 'body': texte, 'url': url})
                if code in (404, 410):
                    morts.append(a['endpoint'])
            except Exception as e:
                sys.stderr.write('Erreur push : %r\n' % e)
        if morts:
            with _verrou:
                _ecrire('abonnements.json', [a for a in _lire('abonnements.json', []) if a['endpoint'] not in morts])

    threading.Thread(target=envoi, daemon=True).start()


# ---------- Mot de passe et sessions ----------

def empreinte_mot_de_passe(mdp, iterations=600000):
    sel = os.urandom(16)
    h = hashlib.pbkdf2_hmac('sha256', mdp.encode(), sel, iterations)
    return 'pbkdf2_sha256$%d$%s$%s' % (iterations, base64.b64encode(sel).decode(), base64.b64encode(h).decode())


def _verifier_mdp(mdp, reference):
    try:
        algo, it, sel, h = reference.split('$')
        if algo != 'pbkdf2_sha256':
            return False
        calc = hashlib.pbkdf2_hmac('sha256', mdp.encode(), base64.b64decode(sel), int(it))
        return hmac.compare_digest(calc, base64.b64decode(h))
    except Exception:
        return False


def _jeton_depuis(handler):
    c = SimpleCookie()
    try:
        c.load(handler.headers.get('Cookie') or '')
    except Exception:
        return ''
    return c[COOKIE].value if COOKIE in c else ''


def _session_valide(handler):
    jeton = _jeton_depuis(handler)
    if not jeton:
        return False
    cle = hashlib.sha256(jeton.encode()).hexdigest()
    with _verrou:
        sessions = _lire('sessions.json', {})
    return sessions.get(cle, 0) > time.time()


def _creer_session():
    jeton = secrets.token_urlsafe(32)
    cle = hashlib.sha256(jeton.encode()).hexdigest()
    maintenant = time.time()
    with _verrou:
        sessions = {k: v for k, v in _lire('sessions.json', {}).items() if v > maintenant}
        sessions[cle] = maintenant + SESSION_DUREE
        _ecrire('sessions.json', sessions)
    return jeton


def _fermer_session(handler):
    jeton = _jeton_depuis(handler)
    if jeton:
        cle = hashlib.sha256(jeton.encode()).hexdigest()
        with _verrou:
            sessions = _lire('sessions.json', {})
            sessions.pop(cle, None)
            _ecrire('sessions.json', sessions)


# ---------- Routes /api/admin/... ----------

def _reponse(handler, code, obj, cookie=None):
    corps = json.dumps(obj, ensure_ascii=False).encode()
    handler.send_response(code)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    handler.send_header('Content-Length', str(len(corps)))
    handler.send_header('Cache-Control', 'no-store')
    if cookie is not None:
        handler.send_header('Set-Cookie', cookie)
    handler.end_headers()
    handler.wfile.write(corps)


def _corps_json(handler, maxi=20000):
    n = int(handler.headers.get('Content-Length') or 0)
    if n > maxi:
        raise ValueError('trop long')
    return json.loads(handler.rfile.read(n).decode('utf-8')) if n else {}


def traiter(handler, methode, cfg):
    chemin = handler.path.split('?')[0]
    ip = handler.headers.get('X-Real-IP') or handler.client_address[0]

    if not actif() or not cfg.get('ADMIN_PASS_HASH'):
        return _reponse(handler, 503, {'ok': False, 'erreur': "L'appli n'est pas encore activée sur le serveur (deploy/setup-admin.sh)."})

    # --- Espaces clients (voir espace144.py) : envoi du site (zip brut) et aperçu côté Studio ---
    import espace144
    m_envoi = re.fullmatch(r'/api/admin/envoi/([0-9a-f]{10})', chemin)
    if (m_envoi and methode == 'POST') or (chemin.startswith('/api/admin/apercu/') and methode == 'GET'):
        origine = handler.headers.get('Origin')
        if methode == 'POST' and origine and origine not in ORIGINES:
            return _reponse(handler, 403, {'ok': False, 'erreur': 'Origine refusée.'})
        if not _session_valide(handler):
            if methode == 'GET':
                return espace144._page(handler, 401, 'Connexion nécessaire', "Connecte-toi d'abord à l'appli 144 Devis.")
            return _reponse(handler, 401, {'ok': False, 'erreur': 'Connexion nécessaire.'})
        if m_envoi:
            return espace144.televerser(handler, m_envoi.group(1), cfg, 'prevenir=1' in handler.path)
        return espace144.apercu_admin(handler, chemin)

    if methode == 'POST':
        # Protection contre les requêtes venant d'un autre site
        origine = handler.headers.get('Origin')
        if origine and origine not in ORIGINES:
            return _reponse(handler, 403, {'ok': False, 'erreur': 'Origine refusée.'})
        if 'application/json' not in (handler.headers.get('Content-Type') or ''):
            return _reponse(handler, 415, {'ok': False, 'erreur': 'JSON attendu.'})
        try:
            corps = _corps_json(handler)
        except Exception:
            return _reponse(handler, 400, {'ok': False, 'erreur': 'Requête invalide.'})
    else:
        corps = {}

    # --- Connexion (seule route accessible sans session) ---
    if chemin == '/api/admin/connexion' and methode == 'POST':
        maintenant = time.time()
        echecs = [t for t in _echecs.get(ip, []) if maintenant - t < 900]
        if len(echecs) >= 5:
            return _reponse(handler, 429, {'ok': False, 'erreur': 'Trop d\'essais. Réessaie dans 15 minutes.'})
        if not _verifier_mdp(str(corps.get('mot_de_passe') or ''), cfg['ADMIN_PASS_HASH']):
            echecs.append(maintenant)
            _echecs[ip] = echecs
            time.sleep(1)
            return _reponse(handler, 401, {'ok': False, 'erreur': 'Mot de passe incorrect.'})
        _echecs.pop(ip, None)
        jeton = _creer_session()
        cookie = '%s=%s; Path=/api/admin; Max-Age=%d; HttpOnly; Secure; SameSite=Strict' % (COOKIE, jeton, SESSION_DUREE)
        return _reponse(handler, 200, {'ok': True}, cookie=cookie)

    if not _session_valide(handler):
        return _reponse(handler, 401, {'ok': False, 'erreur': 'Connexion nécessaire.'})

    if chemin == '/api/admin/deconnexion' and methode == 'POST':
        _fermer_session(handler)
        return _reponse(handler, 200, {'ok': True}, cookie='%s=; Path=/api/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict' % COOKIE)

    if chemin == '/api/admin/moi' and methode == 'GET':
        return _reponse(handler, 200, {'ok': True, 'push': bool(vapid()), 'statuts': STATUTS})

    if chemin == '/api/admin/demandes' and methode == 'GET':
        with _verrou:
            return _reponse(handler, 200, {'ok': True, 'demandes': _lire('demandes.json', [])})

    m = re.fullmatch(r'/api/admin/demandes/([0-9a-f]{10})', chemin)
    if m and methode == 'POST':
        with _verrou:
            liste = _lire('demandes.json', [])
            for d in liste:
                if d['id'] == m.group(1):
                    if corps.get('supprimer'):
                        liste.remove(d)
                    else:
                        if corps.get('statut') in STATUTS:
                            d['statut'] = corps['statut']
                        if 'note' in corps:
                            d['note'] = str(corps['note'])[:3000]
                    _ecrire('demandes.json', liste)
                    return _reponse(handler, 200, {'ok': True})
        return _reponse(handler, 404, {'ok': False, 'erreur': 'Demande introuvable.'})

    if chemin.startswith('/api/admin/espaces'):
        return espace144.admin(handler, methode, chemin, corps, cfg)

    if chemin == '/api/admin/push/cle' and methode == 'GET':
        v = vapid()
        return _reponse(handler, 200, {'ok': bool(v), 'cle': v.publique if v else ''})

    if chemin == '/api/admin/push/abonner' and methode == 'POST':
        a = corps.get('abonnement') or {}
        ep, cles = str(a.get('endpoint') or ''), a.get('keys') or {}
        if not ep.startswith('https://') or len(ep) > 1000 or not cles.get('p256dh') or not cles.get('auth'):
            return _reponse(handler, 400, {'ok': False, 'erreur': 'Abonnement invalide.'})
        propre = {'endpoint': ep, 'keys': {'p256dh': str(cles['p256dh'])[:200], 'auth': str(cles['auth'])[:100]},
                  'appareil': str(corps.get('appareil') or '')[:80], 'depuis': time.strftime('%Y-%m-%d')}
        with _verrou:
            abos = [x for x in _lire('abonnements.json', []) if x['endpoint'] != ep][:19]
            abos.append(propre)
            _ecrire('abonnements.json', abos)
        return _reponse(handler, 200, {'ok': True})

    if chemin == '/api/admin/push/desabonner' and methode == 'POST':
        ep = str((corps.get('abonnement') or {}).get('endpoint') or '')
        with _verrou:
            _ecrire('abonnements.json', [x for x in _lire('abonnements.json', []) if x['endpoint'] != ep])
        return _reponse(handler, 200, {'ok': True})

    if chemin == '/api/admin/push/test' and methode == 'POST':
        notifier('144 Devis', 'Les notifications fonctionnent sur cet appareil.')
        return _reponse(handler, 200, {'ok': True})

    return _reponse(handler, 404, {'ok': False, 'erreur': 'Introuvable.'})
