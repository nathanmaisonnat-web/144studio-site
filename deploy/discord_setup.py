#!/usr/bin/env python3
"""Crée (ou complète) le serveur Discord « 144 Studio » avec le bot 144 Bot.

Usage, sur le VPS ou n'importe quel PC avec Python 3 :
    python3 /var/www/144studio/deploy/discord_setup.py

Le jeton du bot est demandé (rien ne s'affiche) et n'est enregistré nulle part.
Le script peut être relancé sans risque : il ne recrée pas ce qui existe déjà
et ne poste pas deux fois les messages.
"""
import base64, getpass, json, os, subprocess, sys, time, urllib.error, urllib.request

API = os.environ.get('DISCORD_API', 'https://discord.com/api/v10')
SITE = 'https://144studio.fr'
VERT = 0xB8FF3B
ENVF = os.environ.get('ENV_144_FILE', '/etc/144studio-contact.env')
ENDPOINT = SITE + '/api/discord'
ICONE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'admin', 'icons', 'icon-512.png')

# Permissions Discord (bits)
P = dict(KICK=1 << 1, BAN=1 << 2, ADMIN=1 << 3, MANAGE_CHANNELS=1 << 4, REACTIONS=1 << 6, VIEW=1 << 10, SEND=1 << 11,
         HISTORY=1 << 16,
         MANAGE_MESSAGES=1 << 13, MENTION_EVERYONE=1 << 17, CONNECT=1 << 20, MUTE=1 << 22, MOVE=1 << 24,
         MANAGE_NICKNAMES=1 << 27, MANAGE_THREADS=1 << 34, PUBLIC_THREADS=1 << 35, PRIVATE_THREADS=1 << 36,
         SEND_IN_THREADS=1 << 38, MODERATE=1 << 40)
LECTURE_SEULE = P['SEND'] | P['PUBLIC_THREADS'] | P['PRIVATE_THREADS'] | P['SEND_IN_THREADS']
PERMS_STUDIO = (P['KICK'] | P['BAN'] | P['MANAGE_CHANNELS'] | P['MANAGE_MESSAGES'] | P['MENTION_EVERYONE'] | P['MUTE']
                | P['MOVE'] | P['MANAGE_NICKNAMES'] | P['MANAGE_THREADS'] | P['MODERATE'])

TOKEN = ''


def lancer(cmd):
    try:
        subprocess.run(cmd, shell=isinstance(cmd, str), check=False)
    except OSError:
        pass


def appel(methode, chemin, corps=None, essais=5):
    data = json.dumps(corps).encode() if corps is not None else None
    req = urllib.request.Request(API + chemin, data=data, method=methode, headers={
        'Authorization': 'Bot ' + TOKEN, 'Content-Type': 'application/json',
        'User-Agent': 'DiscordBot (https://144studio.fr, 1.0)'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            brut = r.read()
            return json.loads(brut) if brut else None
    except urllib.error.HTTPError as e:
        brut = e.read()
        if e.code == 429 and essais:
            attente = float(json.loads(brut or b'{}').get('retry_after', 1))
            time.sleep(attente + 0.2)
            return appel(methode, chemin, corps, essais - 1)
        try:
            detail = json.loads(brut)
        except Exception:
            detail = brut[:200]
        raise RuntimeError('%s %s → %s %s' % (methode, chemin, e.code, detail))


def etape(texte):
    print('\n== ' + texte, flush=True)


def main():
    global TOKEN
    print('Création du serveur Discord 144 Studio')
    TOKEN = os.environ.get('BOT_TOKEN') or getpass.getpass('Jeton du bot 144 Bot (rien ne s\'affiche) : ').strip()
    if not TOKEN:
        sys.exit('Jeton manquant.')

    moi = appel('GET', '/users/@me')
    print('Connecté en tant que %s' % moi.get('username'))
    serveurs = appel('GET', '/users/@me/guilds')
    if not serveurs:
        sys.exit("Le bot n'est sur aucun serveur : invite-le d'abord sur ton serveur 144 Studio (voir les instructions).")
    choix = [s for s in serveurs if '144' in s['name']] or serveurs
    if len(choix) > 1:
        for i, s in enumerate(choix, 1):
            print('  %d. %s' % (i, s['name']))
        n = input('Numéro du serveur à configurer : ').strip()
        g = choix[int(n) - 1]
    else:
        g = choix[0]
    gid = g['id']
    print('Serveur : %s' % g['name'])

    salons = appel('GET', '/guilds/%s/channels' % gid)
    roles = appel('GET', '/guilds/%s/roles' % gid)
    infos = appel('GET', '/guilds/%s' % gid)

    # --- Nettoyage d'un serveur tout neuf (salons créés par défaut par Discord) ---
    defauts = {'général', 'general', 'salons textuels', 'salons vocaux', 'text channels', 'voice channels'}
    if len(salons) <= 4 and all(c['name'].lower() in defauts for c in salons):
        etape('Suppression des salons par défaut')
        for c in salons:
            appel('DELETE', '/channels/%s' % c['id'])
            print('  supprimé : %s' % c['name'])
        salons = []

    # --- Rôles ---
    etape('Rôles')
    tous = next(r for r in roles if r['id'] == gid)  # @everyone

    def role(nom, couleur, permissions, hoist=True):
        r = next((x for x in roles if x['name'] == nom), None)
        if r:
            print('  existe déjà : %s' % nom)
            return r
        r = appel('POST', '/guilds/%s/roles' % gid, {'name': nom, 'color': couleur, 'hoist': hoist,
                                                     'mentionable': False, 'permissions': str(permissions)})
        roles.append(r)
        print('  créé : %s' % nom)
        return r

    studio = role('Studio', VERT, PERMS_STUDIO)
    client = role('Client', 0x5EC8FF, 0)
    membre = role('Membre', 0x8C93A0, 0, hoist=False)
    perms_tous = int(tous['permissions']) & ~P['MENTION_EVERYONE']
    if perms_tous != int(tous['permissions']):
        appel('PATCH', '/guilds/%s/roles/%s' % (gid, gid), {'permissions': str(perms_tous)})
        print('  @everyone ne peut plus mentionner tout le serveur')

    # --- Salons ---
    etape('Catégories et salons')

    def ow(cible, allow=0, deny=0):
        return {'id': cible, 'type': 0, 'allow': str(allow), 'deny': str(deny)}

    droits_cat = {}  # catégorie -> permissions, recopiées sur ses salons

    def salon(nom, type_, parent=None, sujet=None, overwrites=None):
        if overwrites is None and parent in droits_cat:
            overwrites = droits_cat[parent]
        c = next((x for x in salons if x['name'] == nom and x['type'] == type_ and x.get('parent_id') == parent), None)
        if c:
            if type_ == 4:
                droits_cat[c['id']] = [{'id': o['id'], 'type': o['type'], 'allow': o['allow'], 'deny': o['deny']} for o in c.get('permission_overwrites', [])]
            print('  existe déjà : %s' % nom)
            return c
        corps = {'name': nom, 'type': type_}
        if parent:
            corps['parent_id'] = parent
        if sujet:
            corps['topic'] = sujet
        if overwrites is not None:
            corps['permission_overwrites'] = overwrites
        c = appel('POST', '/guilds/%s/channels' % gid, corps)
        salons.append(c)
        if type_ == 4:
            droits_cat[c['id']] = overwrites or []
        print('  créé : %s%s' % ('' if type_ == 4 else ('#' if type_ == 0 else 'vocal '), nom))
        return c

    prive = [ow(gid, deny=P['VIEW']), ow(studio['id'], allow=P['VIEW'] | P['SEND'] | P['CONNECT'])]

    cat_infos = salon('Infos', 4, overwrites=[ow(gid, deny=LECTURE_SEULE), ow(studio['id'], allow=P['SEND'])])
    bienvenue = salon('bienvenue', 0, cat_infos['id'], "Qui on est, ce qu'on fait, comment nous contacter.")
    annonces = salon('annonces', 0, cat_infos['id'], 'Nouveautés et nouvelles réalisations.')
    realisations = salon('réalisations', 0, cat_infos['id'], 'Sites et bots livrés.')

    # Discussion : visible seulement après avoir répondu à la question de #bienvenue (rôle Membre ou Client)
    verrou = [ow(gid, deny=P['VIEW']), ow(membre['id'], allow=P['VIEW']), ow(client['id'], allow=P['VIEW']),
              ow(studio['id'], allow=P['VIEW'] | P['SEND'] | P['CONNECT'])]
    vocal_rdv = [ow(gid, deny=P['VIEW'] | P['CONNECT']), ow(membre['id'], allow=P['VIEW']),
                 ow(client['id'], allow=P['VIEW'] | P['CONNECT']), ow(studio['id'], allow=P['VIEW'] | P['CONNECT'])]
    cat_disc = salon('Discussion', 4, overwrites=verrou)
    disc = salon('discussion', 0, cat_disc['id'], 'Questions, idées, retours. Pas de pub sans accord.')
    devis = salon('demande-de-devis', 0, cat_disc['id'], 'Décris ton projet en deux lignes, on te recontacte en privé.')
    rdv = salon('Rendez-vous', 2, cat_disc['id'], overwrites=vocal_rdv)
    for c, droits in ((cat_disc, verrou), (disc, verrou), (devis, verrou), (rdv, vocal_rdv)):
        appel('PATCH', '/channels/%s' % c['id'], {'permission_overwrites': droits})
    print('  Discussion débloquée après la question d\'accueil')

    cat_clients = salon('Clients', 4, overwrites=prive)
    mode = salon('mode-d-emploi', 0, cat_clients['id'], 'Visible par le Studio uniquement.')

    cat_staff = salon('Studio', 4, overwrites=prive)
    salon('nouvelles-demandes', 0, cat_staff['id'], 'Demandes reçues via 144studio.fr.')
    salon('notes', 0, cat_staff['id'], 'Idées, tarifs, à faire.')

    # --- Messages (seulement si le salon est vide) ---
    etape('Messages')

    def poster(c, message, nom):
        if appel('GET', '/channels/%s/messages?limit=1' % c['id']):
            print('  déjà rempli : #%s' % nom)
            return
        appel('POST', '/channels/%s/messages' % c['id'], message)
        print('  posté dans #%s' % nom)

    def boutons(*liens):
        return [{'type': 1, 'components': [{'type': 2, 'style': 5, 'label': t, 'url': u} for t, u in liens]}]

    poster(bienvenue, {'embeds': [{
        'title': '144 Studio', 'url': SITE, 'color': VERT,
        'description': (
            'Sites web et bots Discord pour équipes esport, streamers, clubs et petites entreprises.\n\n'
            "**Ce qu'on fait**\nSites vitrines rapides, bots Discord sur mesure, configuration de serveurs.\n\n"
            '**Pour un projet**\nRemplis le formulaire de devis, ça prend deux minutes. '
            'Tu peux aussi écrire dans <#%s>. Le devis est gratuit et sans engagement.\n\n'
            '**Sur ce serveur**\nRespect, pas de pub sans accord, pas de spam. '
            'Les détails de ton projet se règlent en privé.' % devis['id'])}],
        'components': boutons(('Le site', SITE), ('Demander un devis', SITE + '/contact.html'))}, 'bienvenue')

    deja = appel('GET', '/channels/%s/messages?limit=30' % bienvenue['id']) or []
    if any('devis_oui' in json.dumps(m.get('components', [])) for m in deja):
        print('  déjà rempli : question d\'accueil')
    else:
        appel('POST', '/channels/%s/messages' % bienvenue['id'], {
            'content': ("**Avant de commencer : as-tu déjà fait une demande de devis sur 144studio.fr ?**\n"
                        "Oui : donne ton code, je t'ouvre un salon texte et vocal privé avec le Studio.\n"
                        "Non : le serveur se débloque et je te montre où décrire ton projet."),
            'components': [{'type': 1, 'components': [
                {'type': 2, 'style': 1, 'label': "Oui, j'ai un code", 'custom_id': 'devis_oui'},
                {'type': 2, 'style': 2, 'label': 'Non, pas encore', 'custom_id': 'devis_non'}]}]})
        print('  posté dans #bienvenue : question avec boutons Oui / Non')

    poster(annonces, {'content': '144studio.fr est en ligne : offres, réalisations et formulaire de devis.\n' + SITE}, 'annonces')

    poster(realisations, {'embeds': [
        {'title': 'EDS — Endurance Driving School', 'url': 'https://endurance-driving-school.fr', 'color': VERT,
         'description': "Site d'une écurie sim racing relié à son Discord : courses et line-ups mises à jour en direct, calendrier, espace membres.",
         'image': {'url': SITE + '/assets/img/eds-hero.webp'}, 'footer': {'text': 'Site web'}},
        {'title': 'Panel EDS + bot Discord', 'color': VERT,
         'description': "Inscriptions en direct, line-ups composées puis envoyées sur Discord en un clic : le bot crée les salons des voitures et prévient les pilotes.",
         'image': {'url': SITE + '/assets/img/panel-lineups.webp'}, 'footer': {'text': 'Panel admin + bot'}}]}, 'réalisations')

    poster(devis, {'embeds': [{
        'title': 'Demander un devis', 'color': VERT,
        'description': ('Le plus rapide : le formulaire, il arrive directement chez nous.\n\n'
                        'Sinon, écris ici en deux lignes : le type de projet (site, bot ou les deux), pour qui, '
                        'et le délai. On te recontacte en privé.')}],
        'components': boutons(('Formulaire de devis', SITE + '/contact.html'))}, 'demande-de-devis')

    poster(mode, {'content': (
        '**Un salon par client**\n'
        '1. Crée un salon texte dans cette catégorie, nommé `projet-nom-du-client`.\n'
        '2. Paramètres du salon › Permissions › ajoute le client avec « Voir le salon » et « Envoyer des messages ».\n'
        '3. Donne-lui le rôle Client : il pourra rejoindre le vocal Rendez-vous.')}, 'mode-d-emploi')

    # --- Réglages du serveur ---
    etape('Réglages du serveur')
    reglages = {'verification_level': 2, 'explicit_content_filter': 2, 'default_message_notifications': 1,
                'system_channel_id': None}
    if not infos.get('icon') and os.path.exists(ICONE):
        with open(ICONE, 'rb') as f:
            reglages['icon'] = 'data:image/png;base64,' + base64.b64encode(f.read()).decode()
    if infos.get('name') != '144 Studio':
        reglages['name'] = '144 Studio'
    appel('PATCH', '/guilds/%s' % gid, reglages)
    print('  icône, nom, vérification des membres, filtre de contenu, notifications : mentions seulement')

    try:
        appel('PUT', '/guilds/%s/members/%s/roles/%s' % (gid, infos['owner_id'], studio['id']))
        print('  rôle Studio donné au propriétaire')
    except RuntimeError:
        print("  (donne-toi le rôle Studio à la main : clic droit sur ton nom › Rôles)")

    # --- Lien d'invitation permanent ---
    inv = appel('POST', '/channels/%s/invites' % bienvenue['id'], {'max_age': 0, 'max_uses': 0, 'unique': False})
    invitation = 'https://discord.gg/%s' % inv['code']

    # --- Branchement du bot sur 144studio.fr ---
    etape('Branchement du bot sur 144studio.fr')
    appli = appel('GET', '/applications/@me')
    reglages_bot = {'DISCORD_TOKEN': TOKEN, 'DISCORD_APP_ID': appli['id'], 'DISCORD_PUBLIC_KEY': appli['verify_key'],
                    'DISCORD_GUILD_ID': gid, 'DISCORD_CAT_CLIENTS': cat_clients['id'], 'DISCORD_ROLE_STUDIO': studio['id'],
                    'DISCORD_ROLE_CLIENT': client['id'], 'DISCORD_ROLE_MEMBRE': membre['id'],
                    'DISCORD_SALON_DEVIS': devis['id'], 'DISCORD_INVITE': invitation}
    if os.geteuid() == 0 and os.path.exists(ENVF):
        try:
            import cryptography  # noqa: F401  (vérification des clics Discord)
        except ImportError:
            print('  installation de python3-cryptography…')
            lancer(['apt-get', 'install', '-y', '-q', 'python3-cryptography'])
        with open(ENVF, encoding='utf-8') as f:
            lignes = [l for l in f.read().splitlines() if not l.startswith('DISCORD_')]
        lignes += ['%s=%s' % kv for kv in reglages_bot.items()]
        tmp = ENVF + '.tmp'
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lignes) + '\n')
        os.replace(tmp, ENVF)
        lancer(['systemctl', 'restart', '144studio-contact'])
        lancer('nginx -t -q && systemctl reload nginx')
        print('  réglages du bot enregistrés sur le serveur, service redémarré')
        time.sleep(3)
        try:
            appel('PATCH', '/applications/@me', {'interactions_endpoint_url': ENDPOINT})
            print('  Discord envoie maintenant les clics à %s' % ENDPOINT)
        except RuntimeError as e:
            print("  Discord n'a pas pu valider l'adresse (%s)." % e)
            print('  Portail développeur › ton appli › General Information › Interactions Endpoint URL : %s' % ENDPOINT)
    else:
        print('  (lancé hors du VPS : relance ce script sur le serveur pour activer les boutons du bot)')

    print('\nTerminé. Lien d\'invitation permanent : %s' % invitation)
    print('Le site affiche maintenant les boutons « Rejoindre le Discord » avec ce lien.')

if __name__ == '__main__':
    try:
        main()
    except RuntimeError as e:
        sys.exit('\nErreur Discord : %s' % e)
    except KeyboardInterrupt:
        sys.exit('\nAnnulé.')
