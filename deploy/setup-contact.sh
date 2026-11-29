#!/usr/bin/env bash
# Active le formulaire de contact de 144studio.fr (à lancer en root, une seule fois).
# Usage : bash /var/www/144studio/deploy/setup-contact.sh
# Le mot de passe de contact@144studio.fr est demandé ici et reste sur le serveur
# (fichier /etc/144studio-contact.env lisible par root seulement).
set -euo pipefail

DIR="/var/www/144studio"
ENVF="/etc/144studio-contact.env"
CONF="/etc/nginx/sites-available/144studio"
INC="include $DIR/deploy/nginx-contact.conf;"

echo "== 1/5 Dernière version du site"
git -C "$DIR" pull -q --ff-only

echo "== 2/5 Identifiants de la boîte mail"
if [ ! -f "$ENVF" ]; then
  read -rsp "Mot de passe de contact@144studio.fr (rien ne s'affiche, c'est normal) : " PASS; echo
  ( umask 077; printf 'SMTP_HOST=smtp.ionos.fr\nSMTP_PORT=465\nSMTP_USER=contact@144studio.fr\nSMTP_PASS=%s\nMAIL_TO=contact@144studio.fr\n' "$PASS" > "$ENVF" )
  unset PASS
else
  echo "   (déjà enregistrés)"
fi
if ! python3 "$DIR/deploy/contact_server.py" --test "$ENVF"; then
  rm -f "$ENVF"
  echo "Connexion à la boîte mail impossible : vérifie le mot de passe et relance ce script."
  exit 1
fi

echo "== 3/5 Service du formulaire"
cp "$DIR/deploy/144studio-contact.service" /etc/systemd/system/144studio-contact.service
systemctl daemon-reload
systemctl enable --now 144studio-contact
systemctl restart 144studio-contact

echo "== 4/5 Nginx"
if ! grep -qF "$INC" "$CONF"; then
  cp "$CONF" "$CONF.bak"
  sed -i "\#root $DIR;#a\    $INC" "$CONF"
fi
if ! nginx -t; then
  cp "$CONF.bak" "$CONF"
  echo "Configuration Nginx refusée : remise à l'état précédent."
  exit 1
fi
systemctl reload nginx

echo "== 5/5 Mise à jour automatique (redémarre le formulaire si besoin)"
cat > /etc/cron.d/144studio <<EOF
*/2 * * * * root cd $DIR && A=\$(git rev-parse HEAD) && git pull -q --ff-only && [ "\$A" != "\$(git rev-parse HEAD)" ] && systemctl restart 144studio-contact || true
EOF
chmod 644 /etc/cron.d/144studio

sleep 1
if curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' https://144studio.fr/api/contact | grep -q 400; then
  echo
  echo "Terminé : le formulaire de https://144studio.fr est actif."
else
  echo
  echo "Le service tourne mais ne répond pas comme prévu : envoie-moi le résultat de"
  echo "  systemctl status 144studio-contact --no-pager ; journalctl -u 144studio-contact -n 30 --no-pager"
fi
