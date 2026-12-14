# 144 Studio — site vitrine (144studio.fr)

Site statique : HTML, CSS et un peu de JavaScript. Pas de base de données, pas de cookies.

## Fichiers

Comme pour le site EDS, **le code envoyé aux visiteurs est compacté** : on modifie les sources lisibles, puis on construit.

| Fichier | Rôle |
|---|---|
| `deploy/site/pages/*.html` | **Sources des pages** (accueil, pourquoi, contact, mentions légales, 404) |
| `deploy/site/style.css`, `deploy/site/main.js` | **Sources** du style et du script |
| `deploy/site/construire.js` | Compacte les sources vers les fichiers servis (`npm install` puis `node construire.js` dans `deploy/site/`) |
| `*.html`, `assets/css/style.css`, `assets/js/main.js` | **Générés** par `construire.js` : ne pas modifier à la main |
| `assets/img/`, `assets/fonts/` | Images et polices (Inter Tight, Inter, Unbounded pour le logo) |
| `deploy/` | Nginx, scripts d'installation, services ; jamais servi par le site |

**Protection** (`deploy/nginx-contact.conf`, rechargé tout seul) : un fichier `.js` ou `.css`, ou `/api/contact`, ouvert directement
dans le navigateur répond « Introuvable » ; les pages les chargent normalement.

## Réglages rapides

- **Lien Discord** : dans `assets/js/main.js`, remplir `discord: 'https://discord.gg/...'`. Les boutons Discord apparaissent tout seuls.
- **Adresse mail** : `contact@144studio.fr` dans `main.js`, `index.html` et `mentions-legales.html`.
- **Ajouter une réalisation** : copier un bloc `<article class="projet">` dans `index.html` et mettre les images dans `assets/img/` (format 16:10, WebP ~1280 px de large).

## Mise en ligne (VPS IONOS, même serveur que EDS)

Une seule fois, en SSH sur le serveur :

```
git clone https://github.com/nathanmaisonnat-web/144studio-site /var/www/144studio
bash /var/www/144studio/deploy/setup.sh ton@email.fr
```

Ensuite, chaque modification envoyée sur la branche `main` est en ligne en 2 minutes maximum.

## Formulaire de contact

`deploy/contact_server.py` (Python, sans dépendance) reçoit le formulaire sur `/api/contact` et l'envoie
par le SMTP IONOS dans contact@144studio.fr (Répondre = répondre au client). Anti-spam : champ piège et 5 envois/heure par IP.

Activation, une seule fois sur le serveur : `bash /var/www/144studio/deploy/setup-contact.sh`
(le mot de passe de la boîte est demandé et reste dans `/etc/144studio-contact.env`, jamais sur GitHub).

Case « Je ne suis pas un robot » (Google reCAPTCHA v2) : `bash /var/www/144studio/deploy/setup-recaptcha.sh`
(demande la clé du site et la clé secrète, stockées dans le même fichier). Sans clés, le formulaire marche sans captcha.

Après une modif du CSS ou du JS : changer le numéro `?v=` dans les pages HTML pour forcer le rechargement.

En cas de souci : `systemctl status 144studio-contact` et `journalctl -u 144studio-contact -n 30`.

## Appli « 144 Devis » (https://144studio.fr/admin/)

Appli web installable (téléphone) : liste des demandes, suivi (nouveau, en cours, devis envoyé, gagné, perdu),
notes perso, et **notification à chaque nouvelle demande** (Web Push, sans service tiers).

- Fichiers : `admin/` (interface, service worker, icônes) ; serveur : `deploy/admin144.py`, `deploy/webpush144.py`.
- Activation, une fois : `bash /var/www/144studio/deploy/setup-admin.sh` (choisir le mot de passe).
- Données : `/var/lib/144studio/` (demandes.json, sessions, abonnements, clé de notification). À sauvegarder.
- iPhone : ouvrir le site dans Safari, Partager › « Sur l'écran d'accueil », puis activer les notifications depuis l'appli.

## Espace client (https://144studio.fr/espace/)

Pour montrer un site à un client **avant** sa mise en ligne sur son serveur et son nom de domaine.
- Dans l'appli 144 Devis, onglet **Espaces clients** : « + Nouvel espace » (nom, projet, compte Discord du client ou un client
  venu du formulaire), puis on dépose le site (dossier en `.zip` avec `index.html`, ou une page `.html`, 60 Mo au plus, liens relatifs).
  Chaque envoi crée une nouvelle version (retour possible à la précédente) ; le client peut être prévenu sur Discord.
- Le client tape son nom d'utilisateur Discord sur `/espace/`, **144 Bot lui envoie un code à 6 chiffres** en message privé
  (ou dans son salon projet si ses MP sont fermés), il tape le code : session de 30 jours.
- Il y voit l'avancement (en préparation → aperçu prêt → retours en cours → validé → en ligne), le mot du Studio, l'aperçu
  (ordinateur, tablette, téléphone, plein écran), envoie ses retours et valide son site. Chaque retour arrive en notification
  et dans son salon projet ; les réponses du Studio lui sont envoyées par 144 Bot.
- **Voir comme le client** (bouton dans un espace de l'appli) : ouvre son espace tel qu'il le voit, en lecture seule (aucun retour ni
  validation envoyé en son nom), sans rien envoyer sur Discord. Un code à 6 chiffres s'affiche aussi pour l'ouvrir sur un autre appareil
  (`/espace/` → « Code du Studio ») ; valable 10 minutes, une seule fois.
- Fichiers : `espace/` (page client), `admin/espaces.js`, serveur `deploy/espace144.py` ; données dans `/var/lib/144studio/`
  (`espaces.json`, `espaces-sessions.json`, `espaces/<id>/`). Rien à installer : actif dès la mise à jour (144 Bot et l'appli doivent être configurés).
- **Dépôt par le dépôt Git** : `deploy/espaces/<nom>/site/` (le site, avec `index.html`) + `deploy/espaces/<nom>/espace.json`
  (`discord`, `nom`, `projet`, `message`, `prevenir`). Au redémarrage du service (après chaque mise à jour), le site est importé
  dans l'espace de ce compte Discord (espace vide repris, sinon créé) ; une nouvelle version n'est créée que si les fichiers ont changé.
  Changer `discord` bascule l'espace sur un autre compte.

## Discord 144 Studio et bot 144 Bot

- Création / mise à jour du serveur : `python3 /var/www/144studio/deploy/discord_setup.py` (jeton du bot demandé).
  Le script enregistre les réglages du bot dans `/etc/144studio-contact.env` et branche Discord sur `https://144studio.fr/api/discord`.
- Chaque demande de devis reçoit un code (`144-XXXXX`) : affiché après l'envoi, dans le mail à contact@ et dans l'accusé de réception du client.
- À l'arrivée sur Discord, le message de #bienvenue demande s'il y a déjà eu une demande :
  Oui + code → salon texte et vocal privés (client + Studio) dans « Clients », rôle Client, résumé du devis ;
  Non → rôle Membre (débloque Discussion) et renvoi vers #demande-de-devis.
- Pas de processus permanent : les clics arrivent sur le service du formulaire (`deploy/discord144.py`), signatures vérifiées.

## Bots 144Hz et Aero CC Design (`deploy/bots/`)

Programme à part (service `144studio-bots`, port 3145), **indépendant d'EDS Bot** : EDS Bot ne sert qu'à EDS.
- **Aero CC Design** : le bot de Corentin (devis de designedbyc.fr, codes `ACC-XXXXX`, tickets `/commande`, connexion au panel).
- **144Hz** : bot partagé pour les sites clients qui n'ont pas le leur (codes de connexion et messages privés, API avec clé).
- Installation, une fois : `bash /var/www/144studio/deploy/bots/install.sh` (voir `deploy/bots/README.md`).
- 144 Bot (ci-dessus) reste le bot du Discord 144 Studio, il n'est pas concerné.
