# 144 Studio — site vitrine (144studio.fr)

Site statique : HTML, CSS et un peu de JavaScript. Pas de base de données, pas de cookies.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page d'accueil (offres, étapes, réalisations, contact) |
| `mentions-legales.html` | Mentions légales — **compléter statut/SIRET et adresse** |
| `404.html` | Page d'erreur |
| `assets/css/style.css` | Styles (couleurs en haut du fichier, dans `:root`) |
| `assets/js/main.js` | Réglages en haut : adresse mail et lien Discord |
| `assets/img/` | Captures des réalisations, image de partage `og.png` |
| `assets/fonts/` | Polices Unbounded, Inter, JetBrains Mono (hébergées ici) |
| `deploy/` | Configuration Nginx et script d'installation du VPS |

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
