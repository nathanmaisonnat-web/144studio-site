# CLAUDE.md — 144 Studio (144studio.fr + bots)

Dépôt **public** de 144 Studio (Nathan) : site vitrine 144studio.fr, appli « 144 Devis » (`admin/`), services du serveur (`deploy/`)
et programme des bots 144Hz + Aero CC Design (`deploy/bots/`). Détails : `README.md` et `deploy/bots/README.md`.
Réponds et écris en français (interface, commentaires, messages de commit).

## Dépôt public
- Jamais de jeton, mot de passe, clé, adresse IP de serveur ni donnée client dans le code ou les commits.
  Les secrets restent sur le serveur (`/etc/144studio-contact.env`, `/etc/144studio-bots.env`),
  les données dans `/var/lib/144studio/` et `/var/lib/144studio-bots/`.
- Ne pas committer de `__pycache__/`.

## Ce qui vit où
- Site vitrine : racine (`index.html`, `contact.html`, `pourquoi.html`, `assets/`), servi depuis `/var/www/144studio`.
- Formulaire de devis : `deploy/contact_server.py` (service `144studio-contact`, envoi vers contact@144studio.fr, codes `144-XXXXX`).
- Appli 144 Devis : `admin/` + `deploy/admin144.py`, `deploy/webpush144.py` (notification sur téléphone à chaque demande).
- Discord 144 Studio et son bot « 144 Bot » : `deploy/discord144.py`, `deploy/discord_setup.py`.
- Programme des bots (`deploy/bots/`, Node sans dépendance npm, service `144studio-bots`, port 3145) :
  - **Aero CC Design** (`sites/aerocc.js`) : bot et API du site de Corentin. Le site lui-même est dans `nathanmaisonnat-web/aerocc-site`.
  - **144Hz** (`sites/hz.js`) : bot partagé pour les sites clients qui n'ont pas leur propre bot.
- Trois bots distincts, à ne pas confondre : 144 Bot, 144Hz, Aero CC Design. Aucun ne passe par EDS Bot.
- EDS Bot et le site EDS sont dans un autre dépôt (`eds-bot`) : ne jamais y toucher depuis ici.

## Mise en ligne = push sur `main`
- Le serveur fait `git pull` toutes les 2 minutes : le site est en ligne aussitôt, et le programme des bots
  redémarre tout seul si un `.js` de `deploy/bots/` a changé.
- Avant de pousser une modification des bots : `node --test deploy/bots/test/*.test.js`.
- Notes de mise à jour 144Hz : un fichier `.md` dans `deploy/bots/notes/` (format dans `notes/LISEZMOI.md`), posté une seule fois.
- Sur le VPS partagé, ne jamais modifier les fichiers, services, crons ou blocs nginx d'EDS (`~/eds-bot`, pm2)
  ni d'un site client, sauf demande explicite.

## Identité 144 Studio
- Sobre et pro, qui ne « fait pas IA » : pas de coins arrondis partout. Site sombre épuré, polices locales
  Inter Tight (titres), Inter (texte), Unbounded (logo seulement) ; couleurs en haut de `assets/css/style.css`.
- Offre : sites et bots 100 % sur mesure, faits vite, un seul prix tout compris (hébergement + mises à jour), prix « sur devis ».
  Les fonctions de bots listées ne sont qu'un minimum.
- Après une modification du CSS ou du JS : incrémenter le `?v=` dans les pages HTML.
- Réalisations : captures 16:10 en WebP (~1280 px de large) dans `assets/img/`.

## Nouveau client
Hébergement et domaine pris en charge 1 an, puis tout est transféré au client sans garder d'accès.
Chaque site client a donc son propre dépôt, son dossier `/var/www/<client>` et son bloc nginx (modèle : `aerocc-site`),
sans dépendance à EDS ni aux autres clients.
