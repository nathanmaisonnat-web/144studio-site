#!/usr/bin/env bash
# Module interne, chiffré (deploy/prive.bin). Sans la clé, ce script ne sert à rien.
#   prive.sh                  installe (en root)
#   prive.sh maj              met à jour si le module a changé
#   prive.sh ouvrir DOSSIER   déchiffre       prive.sh fermer DOSSIER   rechiffre
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; BIN="$ICI/prive.bin"; BIN2="$ICI/prive-2.bin"; BIN3="$ICI/prive-3.bin"; CLE="${CLE:-/etc/144prive.cle}"; DEST=/opt/carnet
un() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$1" -in "$3" 2>/dev/null | tar -xzf - -C "$2" --no-same-owner 2>/dev/null; }
# Trois paquets : le code, et deux lots de fichiers lourds qui changent rarement.
ouvrir() { un "$1" "$2" "$BIN" && { [ ! -f "$BIN2" ] || un "$1" "$2" "$BIN2"; } && { [ ! -f "$BIN3" ] || un "$1" "$2" "$BIN3"; }; }
version() { cat "$BIN" $([ -f "$BIN2" ] && echo "$BIN2") $([ -f "$BIN3" ] && echo "$BIN3") | sha256sum | cut -d' ' -f1; }
chiffrer() { local t; t="$(mktemp)"; openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$CLE" -out "$t"; cat "$t" > "$1"; rm -f "$t"; }
empreinte() { (cd "$1" 2>/dev/null && find . -type f | LC_ALL=C sort | xargs -d '\n' sha256sum | sha256sum) || true; }
# Un lot lourd n'est refait que si son contenu a changé.
lot() {
  local src="$1" bin="$2" t n; shift 2; if [ "$#" = 0 ]; then return 0; fi
  t="$(mktemp -d)"; if [ -f "$bin" ]; then un "$CLE" "$t" "$bin" || true; fi; mkdir -p "$t/n"; tar -cf - -C "$src" "$@" | tar -xf - -C "$t/n"; n="$(empreinte "$t/n")"; rm -rf "$t/n"
  if [ "$(empreinte "$t")" != "$n" ]; then tar -czf - -C "$src" "$@" | chiffrer "$bin"; echo "$(basename "$bin") refait"; fi; rm -rf "$t"
}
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
    A=(); B=(); for d in public/frigo outils; do if [ -d "$2/$d" ]; then A+=("./$d"); fi; done; if [ -d "$2/public/vision" ]; then B=(./public/vision); fi; LOURD=("${A[@]}" "${B[@]}")
    tar -czf - -C "$2" --exclude=.git --exclude=node_modules --exclude=.version "${LOURD[@]/#/--exclude=}" . | chiffrer "$BIN"
    lot "$2" "$BIN2" "${A[@]}"; lot "$2" "$BIN3" "${B[@]}" ;;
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
