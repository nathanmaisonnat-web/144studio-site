#!/usr/bin/env bash
# Module interne, chiffré (deploy/prive.bin). Sans la clé, ce script ne sert à rien.
#   prive.sh                  installe (en root)
#   prive.sh maj              met à jour si le module a changé
#   prive.sh ouvrir DOSSIER   déchiffre       prive.sh fermer DOSSIER   rechiffre
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; BIN="$ICI/prive.bin"; BIN2="$ICI/prive-2.bin"; CLE="${CLE:-/etc/144prive.cle}"; DEST=/opt/carnet
un() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$1" -in "$3" 2>/dev/null | tar -xzf - -C "$2" --no-same-owner 2>/dev/null; }
# Deux paquets : le code, et les fichiers lourds qui changent rarement.
ouvrir() { un "$1" "$2" "$BIN" && { [ ! -f "$BIN2" ] || un "$1" "$2" "$BIN2"; }; }
version() { cat "$BIN" $([ -f "$BIN2" ] && echo "$BIN2") | sha256sum | cut -d' ' -f1; }
chiffrer() { local t; t="$(mktemp)"; openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$CLE" -out "$t"; cat "$t" > "$1"; rm -f "$t"; }
empreinte() { (cd "$1" 2>/dev/null && find . -type f | LC_ALL=C sort | xargs -d '\n' sha256sum | sha256sum) || true; }
poser() {
  local v t; v="$(version)"; t="$(mktemp -d /opt/.prive.XXXXXX)"
  if ! ouvrir "$1" "$t"; then rm -rf "$t"; return 1; fi
  echo "$v" > "$t/.version"; chmod -R u=rwX,go=rX "$t"
  rm -rf "$DEST.avant"; if [ -d "$DEST" ]; then mv "$DEST" "$DEST.avant"; fi
  mv "$t" "$DEST"
}
case "${1:-installer}" in
  ouvrir) mkdir -p "$2"; ouvrir "$CLE" "$2" || { echo "Clé refusée."; exit 1; } ;;
  fermer)
    LOURD=(); for d in public/frigo outils; do if [ -d "$2/$d" ]; then LOURD+=("./$d"); fi; done
    tar -czf - -C "$2" --exclude=.git --exclude=node_modules --exclude=.version "${LOURD[@]/#/--exclude=}" . | chiffrer "$BIN"
    if [ "${#LOURD[@]}" -gt 0 ]; then
      T="$(mktemp -d)"; if [ -f "$BIN2" ]; then un "$CLE" "$T" "$BIN2" || true; fi; mkdir -p "$T/n"; tar -cf - -C "$2" "${LOURD[@]}" | tar -xf - -C "$T/n"; N="$(empreinte "$T/n")"; rm -rf "$T/n"
      if [ "$(empreinte "$T")" != "$N" ]; then tar -czf - -C "$2" "${LOURD[@]}" | chiffrer "$BIN2"; echo "paquet 2 refait"; fi; rm -rf "$T"
    fi ;;
  maj)
    if [ ! -f "$CLE" ] || [ "$(cat "$DEST/.version" 2>/dev/null)" = "$(version)" ]; then exit 0; fi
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
