#!/usr/bin/env bash
# Evully on the VPS, run from the repository root in Git Bash (BACKEND.md §12):
#   deploy/evully-vps.sh setup          Docker, /opt/evully and the secret files (once)
#   deploy/evully-vps.sh nginx          Nginx site and Let's Encrypt (after the DNS A records)
#   deploy/evully-vps.sh api hml|prod   deploys the API of the current commit
#   deploy/evully-vps.sh site           builds and publishes the site
#   deploy/evully-vps.sh site-rollback  goes back to the previous site version
#   deploy/evully-vps.sh status         containers, versions and health (read only)
# The repository is private, so the code goes as a git bundle (no git pull there).
set -euo pipefail

HOST=${EVULLY_VPS:-root@179.199.141.241}
KEY=${EVULLY_VPS_KEY:-$HOME/.ssh/id_ed25519}
OPS=/root/evully-ops
SSH=(ssh -i "$KEY" -o ConnectTimeout=15 "$HOST")
SCRATCH=$(mktemp -d)
trap 'rm -r -- "$SCRATCH"' EXIT

fail() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }
upload() { "${SSH[@]}" "install -m 0700 -d $OPS" && scp -q -i "$KEY" "$@" "$HOST:$OPS/"; }
remote() { "${SSH[@]}" "bash $OPS/$*"; }

[ -f deploy/compose.yml ] || fail 'rode a partir da raiz do repositório'

deploy_api() {
  local environment=${1:-} commit server_head range bundle
  case $environment in prod | hml) ;; *) fail 'uso: evully-vps.sh api hml|prod' ;; esac
  [ -z "$(git status --porcelain)" ] || fail 'há alterações não commitadas'
  commit=$(git rev-parse HEAD)
  if [ "$environment" = prod ] && [ "$(git rev-parse origin/main)" != "$commit" ]; then
    fail 'produção só recebe o commit de origin/main (git checkout main && git pull)'
  fi
  server_head=$("${SSH[@]}" 'git -C /opt/evully/src rev-parse --verify -q HEAD' || true)
  range=HEAD
  if [ -n "$server_head" ] && git merge-base --is-ancestor "$server_head" HEAD 2>/dev/null; then
    [ "$server_head" = "$commit" ] || range="$server_head..HEAD"
  fi
  bundle="$SCRATCH/evully.bundle"
  # Only what the server lacks; the whole history the first time (or after a rewind).
  git bundle create -q "$bundle" "$range"
  upload deploy/server/deploy-api.sh "$bundle"
  remote deploy-api.sh "$environment" "$OPS/evully.bundle" "$commit"
  local url=https://api.evully.com.br
  [ "$environment" = hml ] && url=https://api-hml.evully.com.br
  echo "Pelo domínio: $(curl -s --max-time 10 "$url/health/ready" || echo 'sem resposta (DNS ou Nginx ainda não configurados?)')"
}

deploy_site() {
  npm run site:build
  [ -f apps/site/out/index.html ] || fail 'o build do site não gerou apps/site/out/index.html'
  tar -czf "$SCRATCH/site.tar.gz" -C apps/site/out .
  upload deploy/server/deploy-site.sh "$SCRATCH/site.tar.gz"
  remote deploy-site.sh publish "$OPS/site.tar.gz"
  echo "Pelo domínio: $(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://www.evully.com.br/)"
}

case ${1:-} in
  setup)
    upload deploy/server/setup.sh
    remote setup.sh
    ;;
  nginx)
    upload deploy/server/nginx.sh deploy/nginx/evully-acme.conf deploy/nginx/evully.conf
    remote nginx.sh
    ;;
  api) deploy_api "${2:-}" ;;
  site) deploy_site ;;
  site-rollback)
    upload deploy/server/deploy-site.sh
    remote deploy-site.sh rollback
    ;;
  status)
    "${SSH[@]}" 'cd /opt/evully && docker compose --profile hml ps --format "table {{.Service}}\t{{.Status}}" \
      && for f in prod hml; do printf "%s: %s\n" "$f" "$(cat $f.tag 2>/dev/null || echo -)"; done \
      && printf "site: %s\n" "$(basename "$(readlink -f site/current)")"'
    ;;
  *) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//' && exit 1 ;;
esac
