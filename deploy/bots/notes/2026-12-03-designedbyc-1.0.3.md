---
salon: 1576680470031106219
mention: aero_cc
---
**🎨 Designed by C — Mise à jour 1.0.3**

**Accueil : tes livrées défilent**
- Les photos de tes livrées défilent en haut de l'accueil (toutes celles avec photo, 12 max), dans l'ordre de ton panel.
- Changement automatique toutes les 5 s, en pause au survol. On peut aussi naviguer à la main : flèches, points, glisser au doigt sur téléphone, touches ← → au clavier.
- Un clic sur la photo ou sur « Voir l'équipe → » amène directement sur la partie de l'équipe dans la galerie.
- Légende retravaillée : flèche alignée, texte plus lisible, simple fondu entre les photos.

**🔒 Sécurité (le point technique)**
- **Connexion au panel** : Discord OAuth2, avec le seul accès « identify » (aucun accès à tes messages ni à tes serveurs). Le paramètre `state` est vérifié contre un cookie pour bloquer les connexions forgées (CSRF). Seuls ton compte et le mien sont autorisés.
- **Session** : jeton aléatoire de 256 bits, conservé côté serveur uniquement sous forme d'empreinte SHA-256. Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, limité à `/api/aerocc/admin`, valable 30 jours.
- **Écritures du panel** : uniquement en JSON (sinon refus 415), ce qui empêche un autre site de déclencher une action à ta place.
- **Contenu** : nettoyé côté serveur (textes limités en longueur, chemins d'images en liste blanche, liens en `https` uniquement) et échappé à l'affichage : impossible d'injecter du code via une livrée ou une équipe.
- **Photos** : vérification de la vraie signature du fichier (PNG, JPEG ou WebP), 4,5 Mo maximum, renommées avec un nom aléatoire.
- **Formulaire de devis** : champ piège anti-robot et limite de 5 demandes par heure et par adresse IP.
- **Discord** : chaque bouton et chaque `/commande` est vérifié par signature Ed25519. « Poster sur Discord » est limité à un post toutes les 5 s.
- **Serveur** : HTTPS partout. Le bot tourne sous un utilisateur sans privilèges, isolé par systemd (`NoNewPrivileges`, `ProtectSystem=strict`). Ses jetons sont dans un fichier lisible par root seulement. Les fichiers internes (`.git`, `deploy`) ne sont jamais servis, et les en-têtes `nosniff`, `X-Frame-Options` et `Referrer-Policy` sont actifs.
