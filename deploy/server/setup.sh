#!/usr/bin/env bash
# Prepares the VPS for Evully (BACKEND.md §12). Runs on the server as root, through
# `deploy/evully-vps.sh setup`. Safe to run again: it never overwrites an existing
# secret file and never touches anything outside Docker and /opt/evully.
# If Docker breaks the other site on the host (PZ Rank), it removes Docker again.
set -euo pipefail

ROOT=/opt/evully
OTHER_SITE_HEALTH=http://127.0.0.1:3000/health

log() { printf '\n== %s\n' "$*"; }
fail() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail 'rode como root'
grep -q '^ID=ubuntu' /etc/os-release || fail 'esperado Ubuntu'

other_site_ok() { [ "$(curl -s -o /dev/null -w '%{http_code}' "$OTHER_SITE_HEALTH")" = 200 ]; }
OTHER_SITE_WAS_OK=false
if other_site_ok; then OTHER_SITE_WAS_OK=true; fi

install_docker() {
  log 'Instalando o Docker (repositório oficial)'
  apt-get update -q
  apt-get install -y -q ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    >/etc/apt/sources.list.d/docker.list
  if [ ! -f /etc/docker/daemon.json ]; then
    install -m 0755 -d /etc/docker
    # Bounded logs for every container; containers keep running while dockerd restarts.
    printf '%s\n' '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" }, "live-restore": true }' \
      >/etc/docker/daemon.json
  fi
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

remove_docker() {
  printf '\nDesfazendo: removendo o Docker.\n' >&2
  apt-get purge -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin || true
  rm -f /etc/apt/sources.list.d/docker.list
  systemctl restart nginx || true
}

if command -v docker >/dev/null 2>&1; then
  log "Docker já instalado: $(docker --version)"
else
  install_docker || { remove_docker; fail 'a instalação do Docker falhou'; }
  docker info >/dev/null 2>&1 || { remove_docker; fail 'o Docker não respondeu'; }
  sleep 3
  if $OTHER_SITE_WAS_OK && ! other_site_ok; then
    remove_docker
    fail 'o outro site do servidor parou de responder depois do Docker; Docker removido'
  fi
fi
docker compose version >/dev/null || fail 'docker compose ausente'

log "Criando $ROOT"
# 711: Nginx (www-data) atravessa até o site, mas não lista a pasta nem lê os segredos.
install -m 0711 -d "$ROOT"
install -m 0700 -d "$ROOT/src" "$ROOT/backups"
install -m 0755 -d "$ROOT/site" "$ROOT/site/releases"
[ -d "$ROOT/src/.git" ] || git -C "$ROOT/src" init -q

secret() { openssl rand -base64 48 | tr -d '/+=\n' | cut -c1-"$1"; }

# Writes the env files of one environment (prod or hml) once; later edits are by hand.
write_env() {
  local suffix=$1 public_url=$2 jobs=$3 from=$4
  local pg="$ROOT/postgres$suffix.env" api="$ROOT/api$suffix.env"
  local host="postgres$suffix" password
  if [ -f "$pg" ] && [ -f "$api" ]; then
    echo "$(basename "$api") e $(basename "$pg") já existem; mantidos."
    return
  fi
  [ ! -f "$pg" ] && [ ! -f "$api" ] || fail "só um de $(basename "$api")/$(basename "$pg") existe; confira à mão"
  password=$(secret 32)
  umask 077
  printf 'POSTGRES_USER=evully\nPOSTGRES_DB=evully\nPOSTGRES_PASSWORD=%s\n' "$password" >"$pg"
  cat >"$api" <<EOF
NODE_ENV=production
API_PUBLIC_URL=$public_url
DATABASE_URL=postgres://evully:$password@$host:5432/evully
AUTH_SECRET=$(secret 64)
# Resend: smtps://resend:<API key>@smtp.resend.com:465 (preencha no servidor)
SMTP_URL=
MAIL_FROM=$from
# E-mails que podem criar conta, separados por vírgula.
SIGNUP_ALLOWLIST=
TRUST_PROXY=172.30.0.1
JOBS_ENABLED=$jobs
GOOGLE_CLIENT_ID=
EOF
  umask 022
  chmod 600 "$pg" "$api"
  echo "Criados $(basename "$api") e $(basename "$pg") (modo 600)."
}

log 'Arquivos de configuração'
write_env '' https://api.evully.com.br true 'Evully <nao-responda@evully.com.br>'
write_env '-hml' https://api-hml.evully.com.br false 'Evully Homologação <nao-responda@evully.com.br>'

log 'Pronto'
echo "Falta preencher SMTP_URL e SIGNUP_ALLOWLIST em $ROOT/api.env e $ROOT/api-hml.env:"
echo "  nano $ROOT/api-hml.env"
if $OTHER_SITE_WAS_OK && other_site_ok; then echo 'Outro site do servidor: ok.'; fi
