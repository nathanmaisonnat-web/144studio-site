#!/usr/bin/env bash
# Installation du site 144studio.fr sur le VPS (à lancer en root, une seule fois).
# Usage : bash /var/www/144studio/deploy/setup.sh ton@email.fr
# Ne touche pas au site EDS : ajoute seulement un bloc Nginx pour 144studio.fr.
set -euo pipefail

DOMAIN="144studio.fr"
DIR="/var/www/144studio"
CONF="/etc/nginx/sites-available/144studio"
EMAIL="${1:-}"

echo "== 1/4 Outils (nginx, git, certbot)"
command -v nginx >/dev/null || { apt-get update && apt-get install -y nginx; }
command -v git >/dev/null || apt-get install -y git
command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx

echo "== 2/4 Configuration Nginx"
if [ ! -f "$CONF" ]; then
  cp "$DIR/deploy/nginx-144studio.conf" "$CONF"
  ln -sf "$CONF" /etc/nginx/sites-enabled/144studio
else
  echo "   (déjà en place, on n'y touche pas)"
fi
nginx -t
systemctl reload nginx

echo "== 3/4 Certificat HTTPS"
if [ -n "$EMAIL" ]; then
  certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --redirect --non-interactive --agree-tos -m "$EMAIL"
else
  certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --redirect --non-interactive --agree-tos --register-unsafely-without-email
fi

echo "== 4/4 Mise à jour automatique depuis GitHub (toutes les 2 minutes)"
echo "*/2 * * * * root git -C $DIR pull -q --ff-only" > /etc/cron.d/144studio
chmod 644 /etc/cron.d/144studio

echo
echo "Terminé : https://$DOMAIN"
