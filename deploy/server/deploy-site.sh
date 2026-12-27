#!/usr/bin/env bash
# Publishes the static site (BACKEND.md §12). Runs on the server as root, through
# `deploy/evully-vps.sh site` or `site-rollback`:
#   deploy-site.sh publish <archive.tar.gz>
#   deploy-site.sh rollback
# Each version goes to its own folder in site/releases; site/current is a symlink
# swapped in one step, so visitors never see a half-copied site.
set -euo pipefail

SITE=/opt/evully/site
RELEASES="$SITE/releases"
KEEP=5

fail() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }

# Points site/current at a release in one rename.
switch_to() {
  ln -sfn "$1" "$SITE/current.next"
  mv -T "$SITE/current.next" "$SITE/current"
  echo "Site no ar: $(basename "$1")"
}

case ${1:-} in
  publish)
    ARCHIVE=${2:?arquivo do site}
    RELEASE="$RELEASES/$(date -u +%Y%m%dT%H%M%SZ)"
    install -m 0755 -d "$RELEASE"
    tar -xzf "$ARCHIVE" -C "$RELEASE" --no-same-owner
    rm -f "$ARCHIVE"
    [ -f "$RELEASE/index.html" ] || fail 'o pacote não tem index.html'
    find "$RELEASE" -type d -exec chmod 755 {} + && find "$RELEASE" -type f -exec chmod 644 {} +
    switch_to "$RELEASE"
    # Removes the oldest releases, never the one in use.
    ls -1d "$RELEASES"/*/ | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do
      [ "$(readlink -f "$old")" = "$(readlink -f "$SITE/current")" ] || rm -r -- "${old%/}"
    done
    ;;
  rollback)
    CURRENT=$(readlink -f "$SITE/current")
    PREVIOUS=$(ls -1d "$RELEASES"/*/ | sed 's:/$::' | sort | awk -v c="$CURRENT" '$0 < c' | tail -n 1)
    [ -n "$PREVIOUS" ] || fail 'não há versão anterior'
    switch_to "$PREVIOUS"
    ;;
  *) fail 'uso: deploy-site.sh publish <arquivo> | rollback' ;;
esac
