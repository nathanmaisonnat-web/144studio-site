# Notes de mise à jour postées par 144Hz

Chaque fichier `.md` de ce dossier est posté **une seule fois** par le bot 144Hz, dans le salon indiqué en tête,
en mentionnant les personnes indiquées. Il suffit d'envoyer le fichier sur `main` : le serveur le récupère
et 144Hz le poste dans les 5 minutes, sans redémarrage. Ordre d'envoi : ordre alphabétique des noms de fichiers.

```
---
salon: 1576680470031106219
mention: aero_cc
---
Texte de la note (Markdown Discord).
```

- `salon` : identifiant du salon (144Hz doit être sur ce serveur et pouvoir y écrire).
- `mention` : identifiants Discord ou noms d'utilisateur, séparés par des virgules (facultatif).
- Déjà posté : noté dans `/var/lib/144studio-bots/notes-publiees.json`. Pour reposter une note, retirer sa ligne de ce fichier.
- Si l'envoi échoue (bot absent du serveur, droits manquants), nouvel essai toutes les 5 minutes (voir `journalctl -u 144studio-bots`).
