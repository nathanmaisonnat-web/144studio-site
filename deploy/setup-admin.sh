#!/usr/bin/env bash
# Active l'appli « 144 Devis » (https://144studio.fr/admin/) : à lancer en root, une fois.
# Usage : bash /var/www/144studio/deploy/setup-admin.sh
# Le mot de passe est demandé ici ; seule son empreinte est gardée sur le serveur.
set -euo pipefail

DIR="/var/www/144studio"
ENVF="/etc/144studio-contact.env"

git -C "$DIR" pull -q --ff-only
[ -f "$ENVF" ] || { echo "Lance d'abord : bash $DIR/deploy/setup-contact.sh"; exit 1; }

echo "== 1/4 Bibliothèque pour les notifications"
python3 -c 'import cryptography' 2>/dev/null || { apt-get update -q && apt-get install -y python3-cryptography; }

echo "== 2/4 Mot de passe de l'appli"
read -rsp "Choisis un mot de passe pour 144 Devis (12 caractères minimum, rien ne s'affiche) : " P1; echo
read -rsp "Retape-le : " P2; echo
if [ "$P1" != "$P2" ]; then echo "Les deux mots de passe sont différents. Relance le script."; exit 1; fi
if [ "${#P1}" -lt 12 ]; then echo "Trop court : 12 caractères minimum. Relance le script."; exit 1; fi
HASH=$(printf '%s' "$P1" | python3 -c "import sys; sys.path.insert(0, '$DIR/deploy'); import admin144; print(admin144.empreinte_mot_de_passe(sys.stdin.read()))")
unset P1 P2
TMP=$(mktemp)
grep -v '^ADMIN_PASS_HASH=' "$ENVF" > "$TMP" || true
printf 'ADMIN_PASS_HASH=%s\n' "$HASH" >> "$TMP"
install -m 600 -o root -g root "$TMP" "$ENVF"
rm -f "$TMP"

echo "== 3/4 Service (dossier de données /var/lib/144studio)"
cp "$DIR/deploy/144studio-contact.service" /etc/systemd/system/144studio-contact.service
systemctl daemon-reload
systemctl restart 144studio-contact

echo "== 4/4 Nginx"
nginx -t && systemctl reload nginx

sleep 1
if curl -s https://144studio.fr/api/admin/moi | grep -q 'Connexion'; then
  echo; echo "Terminé : ouvre https://144studio.fr/admin/ sur ton téléphone et connecte-toi."
else
  echo; echo "L'appli ne répond pas comme prévu : envoie-moi le résultat de"
  echo "  curl -s https://144studio.fr/api/admin/moi ; journalctl -u 144studio-contact -n 20 --no-pager"
fi
