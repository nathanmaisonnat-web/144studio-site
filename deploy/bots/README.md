# Bots Discord de 144 Studio : 144Hz et Aero CC Design

Programme à part, **indépendant d'EDS Bot** (EDS Bot ne sert qu'à EDS). Il tourne sur le VPS en service systemd
`144studio-bots`, écoute sur `127.0.0.1:3145` derrière Nginx, et n'a besoin d'aucun paquet npm.

| Bot | Pour qui | Ce qu'il fait |
|---|---|---|
| **Aero CC Design** | Corentin (designedbyc.fr) | devis du site → code `ACC-XXXXX`, MP à Corentin, `/commande` → ticket privé sur son Discord (renommable par Corentin : bouton « ✏️ Renommer le salon » ou `/renommer`), connexion Discord au panel `/admin/` |
| **144Hz** | les sites clients **sans bot à eux** | envoie un code de connexion ou un message privé pour le compte d'un site (API avec clé) |

Si un client n'a pas son bot, son site passe par 144Hz. Pour Aero CC : sans `AEROCC_TOKEN`, c'est 144Hz qui gère
les tickets (il faut alors `AEROCC_GUILD_ID` et `HZ_CLIENT_SECRET`).

## Installation (une seule fois, en root sur le VPS)

1. Sur https://discord.com/developers/applications, crée l'application **Aero CC Design** (et **144Hz** si besoin) :
   - Bot → Reset Token : copie le jeton (aucun intent privilégié à activer).
   - OAuth2 → Client Secret : copie-le (Aero CC Design).
   - OAuth2 → Redirects : ajoute `https://designedbyc.fr/api/aerocc/admin/discord/retour`.
2. `bash /var/www/144studio/deploy/bots/install.sh` : demande les jetons, reprend les demandes, le contenu et les photos
   gardés par EDS Bot (copie, sans rien y modifier), lance le service, bascule `designedbyc.fr/api/aerocc/` dessus,
   déclare les adresses des interactions chez Discord et affiche les liens d'invitation.
3. Invite Aero CC Design sur le serveur de Corentin avec le lien affiché (il s'y installe tout seul : `/commande`).

Les jetons restent dans `/etc/144studio-bots.env` (root seulement), jamais sur GitHub.
Données : `/var/lib/144studio-bots/` (`aerocc.json`, `aerocc-contenu.json`, `aerocc-images/`, `144hz-cles.json`) : à sauvegarder.

## Au quotidien

- Journal : `journalctl -u 144studio-bots -f` ; redémarrer : `systemctl restart 144studio-bots`.
- Mise à jour : envoyer sur `main`. Le serveur récupère le dépôt toutes les 2 minutes et le programme se relance tout seul.
- Retour sur l'ancien chemin (EDS Bot) en cas de souci : `rm /etc/nginx/snippets/aerocc-api-144studio.conf && systemctl reload nginx`.

## Réglages (`/etc/144studio-bots.env`, puis `systemctl restart 144studio-bots`)

| Réglage | Rôle |
|---|---|
| `AEROCC_TOKEN`, `AEROCC_CLIENT_SECRET` | bot Aero CC Design et connexion au panel |
| `HZ_TOKEN`, `HZ_CLIENT_SECRET` | bot 144Hz |
| `AEROCC_ADMINS` | comptes Discord autorisés sur le panel (par défaut `aero_cc`) ; le propriétaire a toujours accès |
| `OWNER_DISCORD_ID` / `OWNER_USERNAME` | propriétaire (par défaut `arcadia7736`) |
| `AEROCC_DESIGNERS` | qui reçoit les tickets (identifiants, noms ou rôles) ; par défaut le propriétaire du serveur de Corentin |
| `AEROCC_GUILD_ID`, `AEROCC_CATEGORY_ID`, `AEROCC_INVITE` | serveur et catégorie des tickets, lien Discord affiché sur le site |
| `AEROCC_ACCUEIL_ID` | salon du message d'accueil (par défaut 1549493179223515260, le salon des arrivées de Corentin) ; s'il n'existe pas : un salon « bienvenue / accueil / welcome », sinon le salon des arrivées de Discord, sinon le bot crée `👋┃bienvenue`. `AEROCC_ACCUEIL=off` pour couper |
| `AEROCC_BIENVENUE` | `off` pour ne plus mentionner chaque nouveau membre (sinon : il faut **Server Members Intent** activé dans le portail Discord → Bot ; sans lui, le bot tourne quand même, sans les arrivées) |
| `AEROCC_ANNONCES_ID` | salon où annoncer les livrées (par défaut 1549494781090988152, le salon des livrées de Corentin) ; s'il n'existe pas : un salon dont le nom contient « livrée », sinon le bot crée `🎨┃nouvelles-livrées` (lecture seule). `AEROCC_ANNONCES=off` pour couper |
| `HZ_STATUT`, `AEROCC_STATUT` | statut affiché sous le nom des bots |

**Accueil sur le Discord de Corentin** : le bot poste (et épingle) un message permanent avec deux boutons :
« J'ai déjà un code de devis » (une fenêtre où coller `ACC-XXXXX` → salon privé, comme `/commande`) et « Faire mon devis »
(page devis du site, qui donne le code). Remis en place au démarrage s'il a été supprimé.

**Bienvenue** : à chaque arrivée sur le Discord de Corentin, le bot mentionne le nouveau membre dans le salon d'accueil
avec les deux mêmes boutons. Nécessite **Server Members Intent** (portail Discord → application Aero CC Design → Bot).

**Annonce des livrées** : quand Corentin enregistre une nouvelle livrée **avec photo** dans son panel, le bot Aero CC Design
la publie sur son Discord (photo, équipe, voiture, numéro, boutons « Voir sur le site » et « Commander la mienne »).
Bouton **« Poster sur Discord »** du panel (`POST /api/aerocc/admin/annoncer`) : publie une livrée à la demande, même déjà annoncée ou sans photo.
Chaque livrée n'est annoncée qu'une fois ; celles déjà en ligne au moment de l'installation ne le sont pas. 5 au plus par enregistrement.

Logos d'équipes envoyés depuis le panel (PNG) : servis **sans leurs marges vides** (transparentes ou fond uni), pour qu'ils aient
tous la même taille sur le site. Calculé une fois, gardé dans `aerocc-logos-rognes/` ; l'original n'est pas modifié.
Le contenu public ajoute `?logo=1` à ces logos pour que les navigateurs reprennent la version recadrée.

Les prix des livrées sont à deux endroits : `TARIFS` dans `sites/aerocc.js` et dans `livrees.js` du dépôt aerocc-site.

## Twitch de Corentin

Onglet **Twitch** du panel : chaîne, salon Discord des annonces, mention (personne, @here, @everyone), bouton de test.
Le bot vérifie toutes les 2 minutes s'il est en live (decapi.me, sans clé ; `TWITCH_SOURCE` pour changer de service) :
annonce au début du live, message passé en « Live terminé » à la fin (après deux vérifications hors ligne).
`GET /api/aerocc/live` → `{ live, login, url, titre, jeu, depuis }` pour le bandeau « En live » de l'accueil.

## Protection des données publiques

Comme sur le site EDS : `/api/aerocc/contenu`, `/api/aerocc/live` et `/api/aerocc/infos` répondent « Introuvable »
quand on les ouvre directement dans un navigateur (en-tête `Sec-Fetch-Site` à `none` ou `cross-site`).
Le site de Corentin les reçoit normalement ; la connexion Discord du panel et les photos ne sont pas concernées.

## Notes de mise à jour (144Hz)

Déposer un fichier `.md` dans `deploy/bots/notes/` (mode d'emploi : `notes/LISEZMOI.md`) et l'envoyer sur `main` :
144Hz le poste **une seule fois** dans le salon indiqué en tête du fichier, en mentionnant les personnes indiquées,
dans les 5 minutes et sans redémarrage. Il faut `HZ_TOKEN` réglé et 144Hz invité sur le serveur du salon.

## 144Hz pour un nouveau site

1. Inviter 144Hz sur le Discord du client (lien donné par `node main.js brancher`).
2. Créer une clé : `node /var/www/144studio/deploy/bots/main.js cle nom-du-site` (affichée une seule fois).
3. Depuis le serveur du site, avec l'en-tête `Authorization: Bearer <clé>` :
   - `POST https://144studio.fr/api/144hz/code` `{ "a": "<id Discord>", "nom": "Nom du site" }` → `{ "id": "…" }`
     (avec un nom d'utilisateur : `{ "a": "pseudo", "serveur": "<id du serveur>" }`) ;
   - `POST https://144studio.fr/api/144hz/code/verifier` `{ "id": "…", "code": "123456" }` → `{ "ok": true, "utilisateur": { … } }` ;
   - `POST https://144studio.fr/api/144hz/mp` `{ "a": "…", "texte": "…", "titre": "facultatif" }`.
   Un site sur le même VPS peut appeler directement `http://127.0.0.1:3145/api/144hz/…`.
   Codes valables 10 minutes (`duree`, 1 à 30), 5 essais ; la personne doit avoir un serveur en commun avec 144Hz.

## Tests

`node --test deploy/bots/test/*.test.js` (faux Discord en local, aucune connexion réelle).
