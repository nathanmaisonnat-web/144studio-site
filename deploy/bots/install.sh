#!/usr/bin/env bash
# Installe les bots de 144 Studio (144Hz + Aero CC Design) sur le VPS. À lancer en root ; peut être relancé.
# Usage : bash /var/www/144studio/deploy/bots/install.sh
#
# EDS Bot n'est PAS modifié : ses fichiers Aero CC (data.json, aerocc-contenu.json, aerocc-images/, .env)
# sont seulement lus pour reprendre les demandes, le contenu du site de Corentin et ses réglages.
set -euo pipefail

DIR=/var/www/144studio
BOTS=$DIR/deploy/bots
ENVF=/etc/144studio-bots.env
DATA=/var/lib/144studio-bots
EDS="${EDS_DIR:-/root/eds-bot}"
SNIP=/etc/nginx/snippets/aerocc-api-144studio.conf
SERVICE=144studio-bots
[ "$(id -u)" = 0 ] || { echo "À lancer en root."; exit 1; }

echo "== 1/7 Dernière version des dépôts"
git -C "$DIR" pull -q --ff-only || echo "   (144studio-site : pas de mise à jour)"
git -C /var/www/aerocc pull -q --ff-only || echo "   (aerocc-site : pas de mise à jour)"

echo "== 2/7 Node.js"
NODE="$(command -v node || true)"
case "$NODE" in
  /usr/*|/opt/*) ;;
  *) echo "   Node.js système absent : installation du paquet Ubuntu"; apt-get update -q && apt-get install -y -q nodejs; NODE=/usr/bin/node ;;
esac
"$NODE" -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' || { echo "Node.js 20 minimum requis ($("$NODE" --version))."; exit 1; }
echo "   $NODE $("$NODE" --version)$("$NODE" -e 'process.stdout.write(typeof WebSocket === "function" ? "" : " (bots affichés hors ligne : Node 22 pour les voir en ligne)")')"

echo "== 3/7 Jetons des bots"
verifier_jeton() { curl -s -m 10 -H "Authorization: Bot $1" https://discord.com/api/v10/users/@me | grep -o '"username": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/'; }
lire_eds() { [ -f "$EDS/.env" ] && grep -E "^$1=" "$EDS/.env" | tail -1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true; }
if [ -f "$ENVF" ]; then
  echo "   (déjà enregistrés dans $ENVF : pour les changer, modifie ce fichier puis : systemctl restart $SERVICE)"
else
  ACC_EDS="$(lire_eds AEROCC_TOKEN)"
  echo "   Bot de Corentin « Aero CC Design » (Discord Developer Portal → ton application → Bot → Reset Token)."
  if [ -n "$ACC_EDS" ]; then
    read -rsp "   Jeton du bot Aero CC Design (Entrée = reprendre celui déjà réglé dans EDS Bot) : " ACC; echo
    ACC="${ACC:-$ACC_EDS}"
  else
    read -rsp "   Jeton du bot Aero CC Design (rien ne s'affiche, Entrée = plus tard) : " ACC; echo
  fi
  ACC_SECRET=""
  if [ -n "$ACC" ]; then
    NOM="$(verifier_jeton "$ACC")"; [ -n "$NOM" ] || { echo "   Jeton Aero CC Design refusé par Discord. Relance le script."; exit 1; }
    echo "   ✓ Aero CC Design : $NOM"
    read -rsp "   Client Secret de la même application (OAuth2 → Client Secret, pour le panel de Corentin) : " ACC_SECRET; echo
  fi
  read -rsp "   Jeton du bot partagé 144Hz (Entrée = plus tard) : " HZ; echo
  HZ_SECRET=""
  if [ -n "$HZ" ]; then
    NOM="$(verifier_jeton "$HZ")"; [ -n "$NOM" ] || { echo "   Jeton 144Hz refusé par Discord. Relance le script."; exit 1; }
    echo "   ✓ 144Hz : $NOM"
    if [ -z "$ACC" ]; then read -rsp "   Client Secret de 144Hz (pour le panel de Corentin, puisqu'il n'a pas son bot) : " HZ_SECRET; echo; fi
  fi
  ( umask 077
    {
      echo "# Bots de 144 Studio — lisible par root seulement. Après une modification : systemctl restart $SERVICE"
      echo "AEROCC_TOKEN=$ACC"
      echo "AEROCC_CLIENT_SECRET=$ACC_SECRET"
      echo "HZ_TOKEN=$HZ"
      echo "HZ_CLIENT_SECRET=$HZ_SECRET"
      echo "# Réglages Aero CC repris d'EDS Bot (facultatifs, voir deploy/bots/README.md)"
      for k in AEROCC_ADMINS AEROCC_SITE_URL AEROCC_DESIGNERS AEROCC_INVITE AEROCC_GUILD_ID AEROCC_CATEGORY_ID OWNER_DISCORD_ID OWNER_USERNAME; do
        v="$(lire_eds $k)"; [ -n "$v" ] && echo "$k=$v"
      done
      true
    } > "$ENVF" )
  unset ACC ACC_SECRET HZ HZ_SECRET ACC_EDS
  echo "   Réglages enregistrés dans $ENVF"
fi

echo "== 4/7 Données (reprise depuis EDS Bot, sans rien y modifier)"
id -u bots144 >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bots144
mkdir -p "$DATA"
importer() { if [ -f "$EDS/data.json" ] || [ -d "$EDS/aerocc-images" ]; then BOTS_DATA="$DATA" "$NODE" "$BOTS/main.js" importer "$EDS" | sed 's/^/   /'; else echo "   (pas de dossier EDS Bot dans $EDS : rien à reprendre)"; fi; }
importer
chown -R bots144:bots144 "$DATA"; chmod 700 "$DATA"

echo "== 5/7 Service $SERVICE"
sed "s#__NODE__#$NODE#" "$BOTS/144studio-bots.service" > /etc/systemd/system/$SERVICE.service
systemctl daemon-reload
systemctl enable -q $SERVICE
systemctl restart $SERVICE
for i in $(seq 1 20); do curl -s -m 2 http://127.0.0.1:3145/api/144hz/etat | grep -q '"ok":true' && break; sleep 1; done
curl -s -m 2 http://127.0.0.1:3145/api/144hz/etat | grep -q '"ok":true' || { echo "Le service ne démarre pas : journalctl -u $SERVICE -n 40 --no-pager"; exit 1; }
sleep 4 # le temps de se connecter à Discord

echo "== 6/7 Nginx : designedbyc.fr/api/aerocc/ → ce service (au lieu d'EDS Bot) ; 144studio.fr/api/144hz/"
grep -q 'aerocc-api' /var/www/aerocc/deploy/nginx-regles.conf || { echo "   Le dépôt aerocc-site n'est pas à jour sur le serveur (git -C /var/www/aerocc pull), relance ensuite."; exit 1; }
# dernière reprise juste avant la bascule (demandes arrivées entre-temps), service arrêté pour ne rien écraser
systemctl stop $SERVICE
importer
chown -R bots144:bots144 "$DATA"
systemctl start $SERVICE
for i in $(seq 1 20); do curl -s -m 2 http://127.0.0.1:3145/api/144hz/etat | grep -q '"ok":true' && break; sleep 1; done
sleep 4
mkdir -p "$(dirname "$SNIP")"
echo 'set $acc_api 127.0.0.1:3145;  # créé par deploy/bots/install.sh (144studio-site) ; supprimer ce fichier = retour sur EDS Bot' > "$SNIP"
if ! nginx -t -q 2>/dev/null; then rm -f "$SNIP"; nginx -t; echo "   Nginx refuse la configuration : rien n'a été basculé."; exit 1; fi
systemctl reload nginx
grep -qF 'nginx-contact.conf' /etc/nginx/sites-available/144studio 2>/dev/null || echo "   ⚠ nginx-contact.conf n'est pas inclus pour 144studio.fr : /api/144hz/ ne sera pas joignable (lance deploy/setup-contact.sh)."

echo "== 7/7 Branchement chez Discord"
"$NODE" "$BOTS/main.js" brancher | sed 's/^/   /' || true

echo
if curl -s -m 10 https://designedbyc.fr/api/aerocc/infos | grep -q invite; then
  echo "Terminé : le site de Corentin passe par les bots 144 Studio. EDS Bot n'a pas été modifié."
else
  echo "designedbyc.fr ne répond pas comme prévu : journalctl -u $SERVICE -n 40 --no-pager"
fi
echo "Journal : journalctl -u $SERVICE -f    Retour en arrière : rm $SNIP && systemctl reload nginx"
