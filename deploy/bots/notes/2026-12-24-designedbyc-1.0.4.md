---
salon: 1576680470031106219
mention: aero_cc
---
**🎨 Designed by C — Mise à jour 1.0.4 · Sécurité**

Rien ne change pour toi ni pour tes clients : le site, le devis, le panel et les tickets marchent exactement comme avant. Cette mise à jour renforce la sécurité du site et du bot, à partir des failles qu'on retrouve le plus souvent sur les sites créés avec l'aide d'une IA (études Veracode, Escape.tech, Tenzai, Invicti).

**🎟️ Tickets Discord**
- Les codes de devis ne peuvent plus être devinés : au-delà de 8 codes faux en une heure, le compte Discord ne peut plus essayer. Personne ne peut donc ouvrir le ticket d'un autre client pour voir sa demande.

**🔐 Panel**
- **Accès lié à ton compte** : ton accès est désormais attaché à ton compte Discord lui-même, et plus seulement à ton nom d'utilisateur. Si tu changes de pseudo et que quelqu'un reprend l'ancien, il n'entre pas dans ton panel.
- **Actions venues d'un autre site refusées** : seule une modification envoyée depuis designedbyc.fr est acceptée (protection CSRF renforcée).
- **Rien n'est lu sans connexion** : sans session valide, le serveur refuse tout envoi avant même de le lire, y compris les grosses photos.
- **Réponse par e-mail** : l'adresse du client est encodée dans le lien. Une adresse piégée ne peut plus ajouter un destinataire caché à ta réponse.

**🌐 Site**
- **Politique de sécurité du contenu (CSP)** : le navigateur n'exécute que les scripts de designedbyc.fr. Un script injecté est bloqué.
- **HTTPS forcé (HSTS)** : le navigateur revient toujours sur la version sécurisée du site.
- **Permissions coupées** : caméra, micro, position et paiement sont désactivés sur le site.
- Les protections s'appliquent maintenant aussi aux images (elles étaient perdues sur ces fichiers), et la version du serveur web n'est plus affichée.

✅ Testé avant mise en ligne : toutes les pages sur PC et téléphone, le devis, les photos du panel, le logo animé, et les 35 tests automatiques du bot.
