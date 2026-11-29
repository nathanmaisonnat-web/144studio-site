#!/usr/bin/env bash
# Active Google reCAPTCHA sur le formulaire de 144studio.fr (à lancer en root).
# Usage : bash /var/www/144studio/deploy/setup-recaptcha.sh
# Les deux clés sont demandées ici et restent sur le serveur (/etc/144studio-contact.env).
set -euo pipefail

DIR="/var/www/144studio"
ENVF="/etc/144studio-contact.env"

git -C "$DIR" pull -q --ff-only
[ -f "$ENVF" ] || { echo "Lance d'abord : bash $DIR/deploy/setup-contact.sh"; exit 1; }

read -rp "Clé du site reCAPTCHA (site key) : " SITE
read -rsp "Clé secrète reCAPTCHA (secret key, rien ne s'affiche) : " SECRET; echo
if [ -z "$SITE" ] || [ -z "$SECRET" ]; then echo "Les deux clés sont nécessaires."; exit 1; fi

TMP=$(mktemp)
grep -v '^RECAPTCHA_' "$ENVF" > "$TMP" || true
printf 'RECAPTCHA_SITE=%s\nRECAPTCHA_SECRET=%s\n' "$SITE" "$SECRET" >> "$TMP"
install -m 600 -o root -g root "$TMP" "$ENVF"
rm -f "$TMP"; unset SECRET

systemctl restart 144studio-contact
nginx -t && systemctl reload nginx

# Mise à jour auto : redémarre le formulaire et recharge Nginx quand le site change
cat > /etc/cron.d/144studio <<CRON
*/2 * * * * root cd $DIR && A=\$(git rev-parse HEAD) && git pull -q --ff-only && [ "\$A" != "\$(git rev-parse HEAD)" ] && systemctl restart 144studio-contact && nginx -t -q && systemctl reload nginx || true
CRON
chmod 644 /etc/cron.d/144studio

sleep 1
if curl -s https://144studio.fr/api/contact | grep -qF "$SITE"; then
  echo; echo "Terminé : la case « Je ne suis pas un robot » est active sur https://144studio.fr/contact.html"
else
  echo; echo "Le captcha ne répond pas comme prévu : envoie-moi le résultat de"
  echo "  curl -s https://144studio.fr/api/contact ; journalctl -u 144studio-contact -n 20 --no-pager"
fi
