#!/usr/bin/env bash
# Builds and starts one API environment (BACKEND.md §12). Runs on the server as root,
# through `deploy/evully-vps.sh api <prod|hml>`:
#   deploy-api.sh <prod|hml> <bundle file> <commit>
# Checks out the commit from the bundle, builds evully-api:<commit>, runs the
# migrations and starts the API. If the API does not become healthy, it starts the
# previous image again (migrations are not reverted: they must stay backward compatible).
set -euo pipefail

ROOT=/opt/evully
ENVIRONMENT=${1:?prod ou hml}
BUNDLE=${2:?arquivo do bundle}
COMMIT=${3:?commit}

fail() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }
log() { printf '\n== %s\n' "$*"; }

case $ENVIRONMENT in
  prod) SUFFIX=''; PORT=3100; PROFILE=() ;;
  hml) SUFFIX='-hml'; PORT=3101; PROFILE=(--profile hml) ;;
  *) fail "ambiente desconhecido: $ENVIRONMENT" ;;
esac
SERVICES=("migrate$SUFFIX" "api$SUFFIX")
ENV_FILE="$ROOT/api$SUFFIX.env"
TAG_FILE="$ROOT/$ENVIRONMENT.tag"

[ -f "$ENV_FILE" ] || fail "falta $ENV_FILE; rode o setup"
# Names only, never values.
for key in API_PUBLIC_URL DATABASE_URL AUTH_SECRET SMTP_URL MAIL_FROM; do
  grep -Eq "^$key=.+" "$ENV_FILE" || fail "$key vazio em $ENV_FILE"
done

log "Código $COMMIT"
git -C "$ROOT/src" fetch -q "$BUNDLE"
git -C "$ROOT/src" checkout -q --force --detach "$COMMIT"
rm -f "$BUNDLE"
install -m 0644 "$ROOT/src/deploy/compose.yml" "$ROOT/compose.yml"

TAG=${COMMIT:0:12}
log "Imagem evully-api:$TAG"
docker build -q -f "$ROOT/src/apps/api/Dockerfile" -t "evully-api:$TAG" "$ROOT/src"

PREVIOUS=$(cat "$TAG_FILE" 2>/dev/null || true)

up() { EVULLY_TAG=$1 docker compose --project-directory "$ROOT" "${PROFILE[@]}" up -d --wait "${SERVICES[@]}"; }
healthy() {
  for _ in $(seq 1 20); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health/ready")" = 200 ] && return 0
    sleep 3
  done
  return 1
}

log "Subindo $ENVIRONMENT"
if up "$TAG" && healthy; then
  echo "$TAG" >"$TAG_FILE"
  echo "API $ENVIRONMENT no ar com evully-api:$TAG."
else
  docker compose --project-directory "$ROOT" "${PROFILE[@]}" logs --tail 40 "${SERVICES[@]}" || true
  if [ -n "$PREVIOUS" ]; then
    printf '\nDesfazendo: voltando para evully-api:%s.\n' "$PREVIOUS" >&2
    up "$PREVIOUS" && healthy || true
  fi
  fail "a API $ENVIRONMENT não ficou saudável com evully-api:$TAG"
fi

# Keeps the images in use plus the three newest; older ones are removed.
KEEP=$(cat "$ROOT"/*.tag 2>/dev/null | sort -u)
docker image ls evully-api --format '{{.Tag}}' | tail -n +4 | while read -r old; do
  grep -qx "$old" <<<"$KEEP" || docker image rm -f "evully-api:$old" >/dev/null || true
done
