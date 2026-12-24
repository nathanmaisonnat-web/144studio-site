#!/usr/bin/env bash
# Module interne, chiffré (deploy/prive.bin). Sans la clé, ce script ne sert à rien.
#   prive.sh                  installe (en root)
#   prive.sh maj              met à jour si le module a changé
#   prive.sh ouvrir DOSSIER   déchiffre       prive.sh fermer DOSSIER   rechiffre
set -euo pipefail
BIN="$(cd "$(dirname "$0")" && pwd)/prive.bin"; CLE="${CLE:-/etc/144prive.cle}"; DEST=/opt/carnet
ouvrir() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$1" -in "$BIN" 2>/dev/null | tar -xzf - -C "$2" --no-same-owner 2>/dev/null; }
poser() {
  local v t; v="$(sha256sum "$BIN" | cut -d' ' -f1)"; t="$(mktemp -d /opt/.prive.XXXXXX)"
  if ! ouvrir "$1" "$t"; then rm -rf "$t"; return 1; fi
  echo "$v" > "$t/.version"; chmod -R u=rwX,go=rX "$t"
  rm -rf "$DEST.avant"; if [ -d "$DEST" ]; then mv "$DEST" "$DEST.avant"; fi
  mv "$t" "$DEST"
}
case "${1:-installer}" in
  ouvrir) mkdir -p "$2"; ouvrir "$CLE" "$2" || { echo "Clé refusée."; exit 1; } ;;
  fermer) T="$(mktemp)"; tar -czf - -C "$2" --exclude=.git --exclude=node_modules --exclude=.version . | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$CLE" -out "$T"; cat "$T" > "$BIN"; rm -f "$T" ;;
  maj)
    if [ ! -f "$CLE" ] || [ "$(cat "$DEST/.version" 2>/dev/null)" = "$(sha256sum "$BIN" | cut -d' ' -f1)" ]; then exit 0; fi
    poser "$CLE" && systemctl restart carnet ;;
  installer)
    [ "$(id -u)" = 0 ] || { echo "À lancer en root."; exit 1; }
    if [ ! -f "$CLE" ]; then
      read -rp "Clé : " K; T="$(mktemp)"; printf '%s\n' "$K" | tr -d ' \r' > "$T"
      if ! poser "$T"; then rm -f "$T"; echo "Clé refusée."; exit 1; fi
      install -m 600 -o root -g root "$T" "$CLE"; rm -f "$T"
    else poser "$CLE" || { echo "Clé refusée."; exit 1; }; fi
    bash "$DEST/deploy/installer.sh" ;;
  *) echo "Commande inconnue."; exit 1 ;;
esac
