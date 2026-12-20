#!/usr/bin/env python3
"""Formulaire de contact et appli « 144 Devis » de 144studio.fr.

Petit service local (127.0.0.1:3144) appelé par Nginx :
  POST /api/contact   → enregistre la demande, l'envoie par mail (SMTP IONOS) et notifie l'appli
  /api/admin/...      → appli 144 Devis (voir admin144.py)
Dépendances : bibliothèque standard ; python3-cryptography pour les notifications (facultatif).

Réglages (fichier lu au démarrage, jamais dans le dépôt) :
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_TO
  RECAPTCHA_SITE, RECAPTCHA_SECRET (facultatifs : active la case « Je ne suis pas un robot »)
  ADMIN_PASS_HASH (facultatif : active l'appli 144 Devis, créé par setup-admin.sh)
  DISCORD_* (facultatifs : bot 144 Bot, écrits par discord_setup.py — voir discord144.py)
Le chemin du fichier vient de systemd (LoadCredential) ou du 1er argument.
  python3 contact_server.py --test /etc/144studio-contact.env   → teste la connexion SMTP
"""
import json, os, re, smtplib, ssl, sys, threading, time, urllib.parse, urllib.request
from email.message import EmailMessage
from email.utils import formataddr
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import admin144
import discord144
import espace144

PORT = 3144
TYPES = {'Site vitrine', 'Pack duo', 'Bot Discord', 'Logiciel', 'Autre'}
EMAIL_RE = re.compile(r'^[^@\s<>"]{1,64}@[^@\s<>"]{1,190}\.[A-Za-z]{2,24}$')
MAX_PAR_HEURE = 5          # envois réussis par IP et par heure
MAX_ESSAIS = 15            # tentatives par IP en 10 minutes (protège le quota Google)
HOTES = {'144studio.fr', 'www.144studio.fr'}


def verifier_captcha(secret, jeton, ip):
    """Vérifie la case reCAPTCHA auprès de Google. Renvoie True si c'est un humain."""
    if not jeton or len(jeton) > 12000:
        sys.stderr.write('reCAPTCHA refusé : jeton %s (%d caractères)\n' % ('vide' if not jeton else 'trop long', len(jeton)))
        return False
    if os.environ.get('CONTACT_DRY_RUN'):
        return jeton == 'test-ok'
    data = urllib.parse.urlencode({'secret': secret, 'response': jeton}).encode()
    with urllib.request.urlopen('https://www.google.com/recaptcha/api/siteverify', data=data, timeout=10) as r:
        res = json.loads(r.read().decode())
    ok = bool(res.get('success')) and res.get('hostname') in HOTES
    if not ok:
        # Raison du refus dans le journal (journalctl -u 144studio-contact), sans le jeton
        sys.stderr.write('reCAPTCHA refusé : success=%s hostname=%s erreurs=%s jeton=%d car. (%s…)\n' % (res.get('success'), res.get('hostname'), res.get('error-codes'), len(jeton), jeton[:6]))
    return ok


def lire_reglages(chemin):
    cfg = {}
    with open(chemin, encoding='utf-8') as f:
        for ligne in f:
            ligne = ligne.rstrip('\n')
            if '=' in ligne and not ligne.lstrip().startswith('#'):
                k, v = ligne.split('=', 1)
                cfg[k.strip()] = v
    for k in ('SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_TO'):
        if not cfg.get(k):
            raise SystemExit('Réglage manquant : ' + k)
    return cfg


def chemin_reglages():
    if len(sys.argv) > 1 and not sys.argv[-1].startswith('--'):
        return sys.argv[-1]
    cred = os.environ.get('CREDENTIALS_DIRECTORY')
    if cred:
        return os.path.join(cred, 'contact.env')
    return '/etc/144studio-contact.env'


def smtp(cfg):
    ctx = ssl.create_default_context()
    port = int(cfg['SMTP_PORT'])
    if port == 465:
        s = smtplib.SMTP_SSL(cfg['SMTP_HOST'], port, context=ctx, timeout=20)
    else:
        s = smtplib.SMTP(cfg['SMTP_HOST'], port, timeout=20)
        s.starttls(context=ctx)
    s.login(cfg['SMTP_USER'], cfg['SMTP_PASS'])
    return s


def nettoyer(v, n):
    return re.sub(r'[\r\n\t]+', ' ', str(v or '')).strip()[:n]


class Contact(BaseHTTPRequestHandler):
    cfg = None
    envois = {}  # ip -> [horodatages des envois réussis]
    essais = {}  # ip -> [horodatages des tentatives]

    @classmethod
    def menage(cls, maintenant):
        # Évite que la mémoire grossisse avec des milliers d'IP
        for tab, duree in ((cls.envois, 3600), (cls.essais, 600)):
            if len(tab) > 2000:
                for k in [k for k, v in tab.items() if not v or maintenant - v[-1] > duree]:
                    del tab[k]

    def log_message(self, fmt, *args):
        sys.stderr.write('%s %s\n' % (self.headers.get('X-Real-IP', '-'), fmt % args))

    def repondre(self, code, obj):
        corps = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(corps)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(corps)

    def do_GET(self):
        if self.path.startswith('/api/admin/'):
            return admin144.traiter(self, 'GET', self.cfg)
        if self.path.startswith(('/api/espace/', '/espace/apercu/')):
            return espace144.traiter(self, 'GET', self.cfg)
        # La page contact demande ici la clé publique reCAPTCHA (vide = pas de captcha)
        if self.path.split('?')[0] != '/api/contact':
            return self.repondre(404, {'ok': False, 'erreur': 'Introuvable.'})
        self.repondre(200, {'recaptcha': self.cfg.get('RECAPTCHA_SITE', '') if self.cfg.get('RECAPTCHA_SECRET') else '',
                            'discord': self.cfg.get('DISCORD_INVITE', '')})

    def do_POST(self):
        if self.path.startswith('/api/admin/'):
            return admin144.traiter(self, 'POST', self.cfg)
        if self.path.startswith('/api/espace/'):
            return espace144.traiter(self, 'POST', self.cfg)
        if self.path.split('?')[0] == '/api/discord':
            return discord144.traiter(self, self.cfg)
        if self.path.split('?')[0] != '/api/contact':
            return self.repondre(404, {'ok': False, 'erreur': 'Introuvable.'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > 16000:
                return self.repondre(413, {'ok': False, 'erreur': 'Message trop long.'})
            d = json.loads(self.rfile.read(n).decode('utf-8'))
        except Exception:
            return self.repondre(400, {'ok': False, 'erreur': 'Requête invalide.'})

        # Piège à robots : ce champ est invisible pour les humains
        if d.get('site_web'):
            return self.repondre(200, {'ok': True})

        nom = nettoyer(d.get('nom'), 100)
        email = nettoyer(d.get('email'), 254)
        typ = nettoyer(d.get('type'), 40)
        discord = nettoyer(d.get('discord'), 60)
        pour_qui = nettoyer(d.get('pour_qui'), 60)
        delai = nettoyer(d.get('delai'), 60)
        budget = nettoyer(d.get('budget'), 60)
        lien = nettoyer(d.get('lien'), 300)
        message = str(d.get('message') or '').strip()[:5000]
        if typ not in TYPES:
            typ = 'Autre'
        if len(nom) < 2:
            return self.repondre(400, {'ok': False, 'erreur': 'Indique ton nom.'})
        if not EMAIL_RE.match(email):
            return self.repondre(400, {'ok': False, 'erreur': 'Adresse mail invalide.'})
        if len(message) < 10:
            return self.repondre(400, {'ok': False, 'erreur': 'Décris ton projet en quelques mots.'})

        ip = self.headers.get('X-Real-IP') or self.client_address[0]
        maintenant = time.time()
        Contact.menage(maintenant)
        essais = [t for t in Contact.essais.get(ip, []) if maintenant - t < 600]
        if len(essais) >= MAX_ESSAIS:
            return self.repondre(429, {'ok': False, 'erreur': 'Trop de tentatives. Réessaie dans quelques minutes ou écris directement par mail.'})
        essais.append(maintenant)
        Contact.essais[ip] = essais

        if self.cfg.get('RECAPTCHA_SECRET'):
            try:
                humain = verifier_captcha(self.cfg['RECAPTCHA_SECRET'], str(d.get('captcha') or ''), ip)
            except Exception as e:
                sys.stderr.write('Erreur reCAPTCHA : %r\n' % e)
                return self.repondre(502, {'ok': False, 'erreur': 'Vérification anti-robot impossible pour le moment. Réessaie dans un instant.'})
            if not humain:
                return self.repondre(400, {'ok': False, 'erreur': 'Coche la case « Je ne suis pas un robot ».', 'captcha': True})

        recents = [t for t in Contact.envois.get(ip, []) if maintenant - t < 3600]
        if len(recents) >= MAX_PAR_HEURE:
            return self.repondre(429, {'ok': False, 'erreur': 'Trop de messages envoyés. Réessaie plus tard ou écris directement par mail.'})

        # 1. Enregistrement dans l'appli, avec le code pour le Discord (aucune demande perdue même si le mail échoue)
        try:
            demande = admin144.enregistrer_demande({'nom': nom, 'email': email, 'discord': discord, 'type': typ,
                                                    'pour_qui': pour_qui, 'delai': delai, 'budget': budget,
                                                    'lien': lien, 'message': message})
        except Exception as e:
            sys.stderr.write('Erreur enregistrement : %r\n' % e)
            demande = None
        code = demande['code'] if demande else ''
        invitation = self.cfg.get('DISCORD_INVITE', '')

        # 2. Mail dans contact@144studio.fr
        msg = EmailMessage()
        msg['Subject'] = 'Demande de devis — %s — %s%s' % (typ, nom, ' — ' + code if code else '')
        msg['From'] = formataddr(('Site 144 Studio', self.cfg['SMTP_USER']))
        msg['To'] = self.cfg['MAIL_TO']
        msg['Reply-To'] = formataddr((nom, email))
        lignes = [('Nom', nom), ('Mail', email), ('Discord', discord), ('Projet', typ), ('Pour qui', pour_qui),
                  ('Délai', delai), ('Budget', budget), ('Lien existant', lien), ('Code Discord', code)]
        infos = '\n'.join('%s : %s' % (k, v) for k, v in lignes if v)
        msg.set_content(
            'Nouvelle demande de devis depuis 144studio.fr\n\n%s\n\nProjet :\n%s\n\n'
            '— Réponds directement à ce mail pour écrire à %s.%s\n' % (
                infos, message, nom,
                ("\n— S'il rejoint le Discord avec le code %s, ses salons privés seront créés automatiquement." % code) if code else ''))

        # Accusé de réception au client, avec son code
        recu = None
        if code:
            recu = EmailMessage()
            recu['Subject'] = 'Ta demande de devis — 144 Studio'
            recu['From'] = formataddr(('144 Studio', self.cfg['SMTP_USER']))
            recu['To'] = formataddr((nom, email))
            recu['Reply-To'] = self.cfg['MAIL_TO']
            recu.set_content(
                'Bonjour %s,\n\n'
                'Merci, ta demande (%s) est bien arrivée. On te répond rapidement par mail.\n\n'
                'Ton code pour le Discord : %s\n%s\n'
                'Tu peux répondre directement à ce mail.\n\n'
                '— 144 Studio\nhttps://144studio.fr\n' % (
                    nom, typ, code,
                    ('Rejoins le serveur (%s) : le bot te demandera ce code et ouvrira un salon privé pour ton projet.\n' % invitation)
                    if invitation else 'Garde-le : il ouvrira un salon privé pour ton projet sur notre Discord.\n'))

        mail_ok = True
        try:
            if os.environ.get('CONTACT_DRY_RUN'):
                sys.stderr.write(msg.as_string() + '\n')
                if recu:
                    sys.stderr.write(recu.as_string() + '\n')
            else:
                with smtp(self.cfg) as s:
                    s.send_message(msg)
                    if recu:
                        try:
                            s.send_message(recu)
                        except Exception as e:
                            sys.stderr.write('Accusé de réception non envoyé : %r\n' % e)
        except Exception as e:
            sys.stderr.write('Erreur SMTP : %r\n' % e)
            mail_ok = False
        if not mail_ok and not demande:
            return self.repondre(502, {'ok': False, 'erreur': "L'envoi a échoué. Écris-nous directement par mail."})

        # 3. Notification sur le téléphone
        try:
            admin144.notifier('Nouvelle demande de devis', '%s — %s' % (typ, nom), '/admin/#%s' % (demande['id'] if demande else ''))
        except Exception as e:
            sys.stderr.write('Erreur notification : %r\n' % e)

        recents.append(maintenant)
        Contact.envois[ip] = recents
        return self.repondre(200, {'ok': True, 'code': code, 'discord': invitation})


def main():
    cfg = lire_reglages(chemin_reglages())
    if '--test' in sys.argv:
        with smtp(cfg):
            pass
        print('Connexion SMTP OK (%s:%s, %s)' % (cfg['SMTP_HOST'], cfg['SMTP_PORT'], cfg['SMTP_USER']))
        return
    Contact.cfg = cfg
    # Sites de clients déposés dans le dépôt (deploy/espaces/) → leur espace client
    threading.Thread(target=espace144.importer_depots, args=(cfg,), daemon=True).start()
    port = int(os.environ.get('CONTACT_PORT', PORT))
    print('Formulaire de contact prêt sur 127.0.0.1:%d' % port, flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Contact).serve_forever()


if __name__ == '__main__':
    main()
