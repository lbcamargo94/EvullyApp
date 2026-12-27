#!/usr/bin/env bash
# Puts Evully on the host Nginx with a Let's Encrypt certificate (BACKEND.md §12).
# Runs on the server as root, through `deploy/evully-vps.sh nginx`, from the folder
# where evully-vps.sh copied evully-acme.conf and evully.conf.
# Backs up the Evully site file first; on any failure it restores it and reloads,
# and it checks that the other site on the host (PZ Rank) still answers.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
VPS_IP=179.199.141.241
DOMAINS=(evully.com.br www.evully.com.br api.evully.com.br api-hml.evully.com.br)
AVAILABLE=/etc/nginx/sites-available/evully
ENABLED=/etc/nginx/sites-enabled/evully
BACKUP="$AVAILABLE.bak-$(date +%Y%m%d%H%M%S)"
OTHER_SITE=https://www.pzrank.com.br/
CONTACT=evullyapp@gmail.com

log() { printf '\n== %s\n' "$*"; }
fail() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail 'rode como root'
for file in evully-acme.conf evully.conf; do [ -f "$HERE/$file" ] || fail "falta $file"; done

log 'Conferindo o DNS'
for name in "${DOMAINS[@]}"; do
  ip=$(getent ahostsv4 "$name" | awk 'NR==1 { print $1 }')
  [ "$ip" = "$VPS_IP" ] || fail "$name aponta para '${ip:-nada}', esperado $VPS_IP; crie o registro A e espere publicar"
  echo "$name -> $ip"
done

other_site_code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$OTHER_SITE"; }
OTHER_BEFORE=$(other_site_code)

HAD_SITE=false
if [ -f "$AVAILABLE" ]; then HAD_SITE=true; cp -a "$AVAILABLE" "$BACKUP"; echo "Backup: $BACKUP"; fi

restore() {
  printf '\nDesfazendo: restaurando a configuração anterior do Evully.\n' >&2
  if $HAD_SITE; then cp -a "$BACKUP" "$AVAILABLE"; else rm -f "$ENABLED" "$AVAILABLE"; fi
  nginx -t && systemctl reload nginx
}

# Installs one config file, tests it and reloads; restores the previous one on failure.
apply() {
  install -m 0644 "$HERE/$1" "$AVAILABLE"
  ln -sfn "$AVAILABLE" "$ENABLED"
  if ! nginx -t; then restore; fail "nginx -t recusou $1"; fi
  systemctl reload nginx
  sleep 2
  if [ "$OTHER_BEFORE" = 200 ] && [ "$(other_site_code)" != 200 ]; then
    restore
    fail 'o outro site do servidor parou de responder; configuração desfeita'
  fi
}

install -m 0755 -d /var/www/letsencrypt

if [ ! -f /etc/letsencrypt/live/evully/fullchain.pem ]; then
  log 'Passo 1: HTTP para o Let'"'"'s Encrypt validar os domínios'
  apply evully-acme.conf
  log 'Emitindo o certificado'
  args=()
  for name in "${DOMAINS[@]}"; do args+=(-d "$name"); done
  if ! certbot certonly --webroot -w /var/www/letsencrypt --cert-name evully "${args[@]}" \
    --non-interactive --agree-tos -m "$CONTACT" --deploy-hook 'systemctl reload nginx'; then
    restore
    fail 'o certbot não emitiu o certificado'
  fi
else
  echo 'Certificado evully já existe; a renovação é automática (certbot.timer).'
fi

log 'Passo 2: HTTPS'
apply evully.conf

log 'Conferindo'
for name in "${DOMAINS[@]}"; do
  printf '%-24s %s\n' "$name" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$name/")"
done
echo 'Esperado: evully.com.br 301; www 200 (ou 404 antes do primeiro deploy do site);'
echo 'api e api-hml 404 com a API no ar, ou 502 antes do primeiro deploy da API.'
