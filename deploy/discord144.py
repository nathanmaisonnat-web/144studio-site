"""Bot « 144 Bot » sans processus permanent : Discord envoie les clics à POST /api/discord.

À l'arrivée sur le serveur, le message de #bienvenue demande « As-tu déjà fait une demande de devis ? »
  - Oui → fenêtre de saisie du code → salon texte + vocal privés (membre + Studio), rôle Client
  - Non → rôle Membre (débloque le serveur) et renvoi vers #demande-de-devis

Réglages (fichier du service, écrits par discord_setup.py) :
  DISCORD_TOKEN, DISCORD_APP_ID, DISCORD_PUBLIC_KEY, DISCORD_GUILD_ID, DISCORD_CAT_CLIENTS,
  DISCORD_ROLE_STUDIO, DISCORD_ROLE_CLIENT, DISCORD_ROLE_MEMBRE, DISCORD_SALON_DEVIS, DISCORD_INVITE
"""
import json, os, re, sys, threading, time, unicodedata, urllib.error, urllib.request

import admin144

try:
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    from cryptography.exceptions import InvalidSignature
    CRYPTO = True
except Exception:
    CRYPTO = False

API = os.environ.get('DISCORD_API', 'https://discord.com/api/v10')
EPHEMERE = 64
VERT = 0xB8FF3B
VIEW, SEND, EMBED, ATTACH, HISTORY, CONNECT, SPEAK, STREAM = 1 << 10, 1 << 11, 1 << 14, 1 << 15, 1 << 16, 1 << 20, 1 << 21, 1 << 9
ACCES = VIEW | SEND | EMBED | ATTACH | HISTORY | CONNECT | SPEAK | STREAM


def actif(cfg):
    return CRYPTO and all(cfg.get(k) for k in ('DISCORD_TOKEN', 'DISCORD_PUBLIC_KEY', 'DISCORD_GUILD_ID', 'DISCORD_CAT_CLIENTS'))


def rest(cfg, methode, chemin, corps=None, essais=3):
    req = urllib.request.Request(API + chemin, data=json.dumps(corps).encode() if corps is not None else None, method=methode,
                                 headers={'Authorization': 'Bot ' + cfg['DISCORD_TOKEN'], 'Content-Type': 'application/json',
                                          'User-Agent': 'DiscordBot (https://144studio.fr, 1.0)'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            brut = r.read()
            return json.loads(brut) if brut else None
    except urllib.error.HTTPError as e:
        brut = e.read()
        if e.code == 429 and essais:
            time.sleep(float(json.loads(brut or b'{}').get('retry_after', 1)) + 0.2)
            return rest(cfg, methode, chemin, corps, essais - 1)
        raise RuntimeError('%s %s → %s %s' % (methode, chemin, e.code, brut[:200]))


def webhook(cfg, jeton, corps):
    """Modifie la réponse différée envoyée au membre (pas besoin du jeton du bot)."""
    req = urllib.request.Request('%s/webhooks/%s/%s/messages/@original' % (API, cfg['DISCORD_APP_ID'], jeton),
                                 data=json.dumps(corps).encode(), method='PATCH',
                                 headers={'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (https://144studio.fr, 1.0)'})
    with urllib.request.urlopen(req, timeout=15):
        pass


def slug(texte, maxi=60):
    t = unicodedata.normalize('NFKD', texte).encode('ascii', 'ignore').decode().lower()
    t = re.sub(r'[^a-z0-9]+', '-', t).strip('-')
    return t[:maxi].strip('-') or 'client'


def _reponse(handler, code, obj):
    corps = json.dumps(obj, ensure_ascii=False).encode()
    handler.send_response(code)
    handler.send_header('Content-Type', 'application/json')
    handler.send_header('Content-Length', str(len(corps)))
    handler.end_headers()
    handler.wfile.write(corps)


def signature_valide(cfg, handler, brut):
    sig = handler.headers.get('X-Signature-Ed25519') or ''
    ts = handler.headers.get('X-Signature-Timestamp') or ''
    try:
        if abs(time.time() - int(ts)) > 300:
            return False
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(cfg['DISCORD_PUBLIC_KEY'])).verify(bytes.fromhex(sig), ts.encode() + brut)
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def message(texte):
    return {'type': 4, 'data': {'content': texte, 'flags': EPHEMERE, 'allowed_mentions': {'parse': []}}}


def creer_salons(cfg, demande, membre, jeton):
    """En arrière-plan : salons privés, rôle Client, résumé du devis, puis réponse au membre."""
    gid, uid = cfg['DISCORD_GUILD_ID'], membre['user']['id']
    try:
        droits = [{'id': gid, 'type': 0, 'allow': '0', 'deny': str(VIEW)},
                  {'id': uid, 'type': 1, 'allow': str(ACCES), 'deny': '0'}]
        if cfg.get('DISCORD_ROLE_STUDIO'):
            droits.append({'id': cfg['DISCORD_ROLE_STUDIO'], 'type': 0, 'allow': str(ACCES), 'deny': '0'})
        nom = demande.get('nom') or membre['user'].get('global_name') or membre['user']['username']
        texte = rest(cfg, 'POST', '/guilds/%s/channels' % gid, {'name': 'projet-' + slug(nom), 'type': 0, 'parent_id': cfg['DISCORD_CAT_CLIENTS'],
                                                                'topic': 'Projet %s · %s · code %s' % (nom, demande.get('type', ''), demande['code']),
                                                                'permission_overwrites': droits})
        vocal = rest(cfg, 'POST', '/guilds/%s/channels' % gid, {'name': 'Vocal ' + nom[:80], 'type': 2,
                                                                'parent_id': cfg['DISCORD_CAT_CLIENTS'], 'permission_overwrites': droits})
        for role in ('DISCORD_ROLE_CLIENT', 'DISCORD_ROLE_MEMBRE'):
            if cfg.get(role):
                try:
                    rest(cfg, 'PUT', '/guilds/%s/members/%s/roles/%s' % (gid, uid, cfg[role]))
                except RuntimeError as e:
                    sys.stderr.write('Rôle non attribué : %s\n' % e)
        champs = [('Projet', demande.get('type')), ('Pour qui', demande.get('pour_qui')), ('Délai', demande.get('delai')),
                  ('Budget', demande.get('budget')), ('Lien', demande.get('lien'))]
        rest(cfg, 'POST', '/channels/%s/messages' % texte['id'], {
            'content': 'Salut <@%s>, voici ton espace privé avec le Studio : ce salon et le vocal <#%s>. '
                       'On reprend ta demande ici.' % (uid, vocal['id']),
            'allowed_mentions': {'users': [uid]},
            'embeds': [{'title': 'Ta demande de devis', 'color': VERT,
                        'description': (demande.get('message') or '')[:3500],
                        'fields': [{'name': k, 'value': str(v)[:1000], 'inline': True} for k, v in champs if v],
                        'footer': {'text': 'Code %s · reçue via 144studio.fr' % demande['code']}}]})
        admin144.lier_discord(demande['id'], {'membre': uid, 'pseudo': membre['user']['username'],
                                              'salon': texte['id'], 'vocal': vocal['id'], 'le': time.strftime('%Y-%m-%d %H:%M')})
        admin144.notifier('Client sur Discord', '%s a rejoint le Discord, salon créé.' % nom, '/admin/#' + demande['id'])
        webhook(cfg, jeton, {'content': "C'est prêt : ton salon privé <#%s> et ton vocal <#%s>. Seuls toi et le Studio y avez accès." % (texte['id'], vocal['id'])})
    except Exception as e:
        sys.stderr.write('Erreur création salons Discord : %r\n' % e)
        try:
            webhook(cfg, jeton, {'content': "Oups, je n'ai pas pu créer ton salon. Le Studio est prévenu et va le faire à la main."})
            admin144.notifier('Discord : salon à créer', 'Échec pour le code %s, à faire à la main.' % demande.get('code'), '/admin/#' + demande['id'])
        except Exception:
            pass


def traiter(handler, cfg):
    n = int(handler.headers.get('Content-Length') or 0)
    brut = handler.rfile.read(n) if 0 < n <= 64000 else b''
    if not actif(cfg):
        return _reponse(handler, 503, {'erreur': 'Bot Discord non configuré.'})
    if not signature_valide(cfg, handler, brut):
        return _reponse(handler, 401, {'erreur': 'Signature invalide.'})
    try:
        i = json.loads(brut)
    except Exception:
        return _reponse(handler, 400, {'erreur': 'JSON invalide.'})

    if i.get('type') == 1:  # PING de vérification de Discord
        return _reponse(handler, 200, {'type': 1})

    membre = i.get('member') or {}
    uid = (membre.get('user') or {}).get('id')
    devis = cfg.get('DISCORD_SALON_DEVIS')
    data = i.get('data') or {}

    if i.get('type') == 3:  # clic sur un bouton
        if data.get('custom_id') == 'devis_oui':
            return _reponse(handler, 200, {'type': 9, 'data': {
                'custom_id': 'devis_code', 'title': 'Ton code de devis',
                'components': [{'type': 1, 'components': [{
                    'type': 4, 'custom_id': 'code', 'label': 'Code reçu après ta demande sur le site', 'style': 1,
                    'min_length': 5, 'max_length': 12, 'placeholder': '144-AB2CD', 'required': True}]}]}})
        if data.get('custom_id') == 'devis_non':
            if uid and cfg.get('DISCORD_ROLE_MEMBRE'):
                try:
                    rest(cfg, 'PUT', '/guilds/%s/members/%s/roles/%s' % (cfg['DISCORD_GUILD_ID'], uid, cfg['DISCORD_ROLE_MEMBRE']))
                except RuntimeError as e:
                    sys.stderr.write('Rôle Membre non attribué : %s\n' % e)
            lieu = '<#%s>' % devis if devis else '#demande-de-devis'
            return _reponse(handler, 200, message(
                "Pas de souci, bienvenue ! Le serveur est débloqué. Pour un projet, décris-le en deux lignes dans %s "
                "ou remplis le formulaire : https://144studio.fr/contact.html" % lieu))

    if i.get('type') == 5 and data.get('custom_id') == 'devis_code':  # code saisi
        valeur = ''
        for ligne in data.get('components') or []:
            for c in ligne.get('components') or ([ligne.get('component')] if ligne.get('component') else []):
                if c and c.get('custom_id') == 'code':
                    valeur = c.get('value', '')
        demande = admin144.trouver_par_code(valeur)
        if not demande:
            return _reponse(handler, 200, message(
                "Code introuvable. Il ressemble à **144-AB2CD** et figure sur l'écran de confirmation et dans le mail reçu "
                "après ta demande. Réessaie avec le bouton « Oui, j'ai un code »."))
        lien = demande.get('discord') or {}
        if lien.get('membre'):
            if lien['membre'] == uid:
                return _reponse(handler, 200, message('Ton salon existe déjà : <#%s>' % lien.get('salon')))
            return _reponse(handler, 200, message('Ce code a déjà été utilisé par un autre compte. Écris-nous à contact@144studio.fr.'))
        # Réponse « en cours » immédiate (Discord attend moins de 3 s), la suite en arrière-plan
        threading.Thread(target=creer_salons, args=(cfg, demande, membre, i['token']), daemon=True).start()
        return _reponse(handler, 200, {'type': 5, 'data': {'flags': EPHEMERE}})

    return _reponse(handler, 200, message("Je n'ai pas compris cette action."))
