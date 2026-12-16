#!/usr/bin/env bash
# Finanças da família: instala ou atualiza o app neste servidor (Linux).
# Uso:  ./instalar.sh
#   ou: curl -fsSL https://raw.githubusercontent.com/ecruz-acamps/financas-familia/main/instalar.sh | bash
set -euo pipefail

REPO_URL="https://github.com/ecruz-acamps/financas-familia.git"
PASTA_PADRAO="$HOME/financas-familia"
PORTA_CMD="${PORTA:-}"; PORTA="${PORTA:-8080}"  # outra porta: PORTA=9000 ./instalar.sh (na 1ª instalação)

ok()   { printf '\033[32m✔ %s\033[0m\n' "$*"; }
info() { printf '\033[36m→ %s\033[0m\n' "$*"; }
erro() { printf '\033[31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
# lê do teclado mesmo quando o script vem pelo "curl | bash"
pergunta() { local r; read -r -p "$1" r </dev/tty || true; printf '%s' "$r"; }

SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  command -v sudo >/dev/null 2>&1 && SUDO="sudo" || true
fi

# 1. Pasta do app (clona se o script foi rodado fora dela)
if [ -f "$(dirname "${BASH_SOURCE[0]:-$0}")/docker-compose.yml" ] && [ -f "$(dirname "${BASH_SOURCE[0]:-$0}")/server.js" ]; then
  cd "$(dirname "${BASH_SOURCE[0]:-$0}")"
else
  command -v git >/dev/null 2>&1 || { info "Instalando o git…"; $SUDO apt-get update -qq && $SUDO apt-get install -y -qq git || erro "Instale o git e rode de novo."; }
  if [ -d "$PASTA_PADRAO/.git" ]; then cd "$PASTA_PADRAO"
  else info "Baixando o app para $PASTA_PADRAO…"; git clone -q "$REPO_URL" "$PASTA_PADRAO"; cd "$PASTA_PADRAO"; fi
fi
PASTA="$(pwd)"

# 2. Atualiza o código, se for um clone do git
if [ -d .git ]; then
  info "Buscando a versão mais nova…"
  git pull -q --ff-only || info "Não consegui atualizar pelo git (sigo com a versão que está na pasta)."
fi

# 3. Docker
if ! command -v docker >/dev/null 2>&1; then
  r=$(pergunta "O Docker não está instalado. Instalar agora? [S/n] ")
  case "$r" in n|N) erro "O app precisa do Docker. Instale e rode de novo." ;; esac
  info "Instalando o Docker (pode levar alguns minutos)…"
  curl -fsSL https://get.docker.com | $SUDO sh
  [ -n "$SUDO" ] && $SUDO usermod -aG docker "$USER" || true
fi
DOCKER="docker"
docker info >/dev/null 2>&1 || DOCKER="$SUDO docker"
$DOCKER compose version >/dev/null 2>&1 || erro "Falta o plugin 'docker compose'. Atualize o Docker e rode de novo."
ok "Docker pronto"

# 4. Senha da família (fica só em .env, que não vai para o GitHub)
if [ ! -f .env ] || ! grep -q '^SENHA_FAMILIA=.\{6,\}' .env; then
  while :; do
    read -r -s -p "Escolha a senha da família (mínimo 6 caracteres): " S1 </dev/tty; echo
    read -r -s -p "Repita a senha: " S2 </dev/tty; echo
    [ "$S1" != "$S2" ] && { echo "As senhas não são iguais. Tente de novo."; continue; }
    [ "${#S1}" -lt 6 ] && { echo "A senha precisa ter pelo menos 6 caracteres."; continue; }
    case "$S1" in *$'\n'*|*\"*|*\$*) echo "Evite aspas e o símbolo \$ na senha."; continue ;; esac
    break
  done
  umask 077; printf 'SENHA_FAMILIA=%s\n' "$S1" > .env; unset S1 S2
  ok "Senha salva em $PASTA/.env"
else
  ok "Senha já configurada (para trocar, apague o arquivo .env e rode de novo)"
fi
# porta: a do .env, a menos que PORTA tenha sido passada no comando
if [ -z "${PORTA_CMD:-}" ] && grep -q '^PORTA=' .env; then PORTA=$(grep '^PORTA=' .env | cut -d= -f2); fi
porta_ocupada() {
  $DOCKER compose ps -q 2>/dev/null | grep -q . && $DOCKER compose port financas 8080 2>/dev/null | grep -q ":$1\$" && return 1
  if command -v ss >/dev/null 2>&1; then ss -ltn "sport = :$1" 2>/dev/null | grep -q LISTEN; else (exec 3<>/dev/tcp/127.0.0.1/"$1") 2>/dev/null; fi
}
while porta_ocupada "$PORTA"; do
  r=$(pergunta "A porta $PORTA já está em uso por outro programa. Qual porta usar? ")
  case "$r" in ''|*[!0-9]*) echo "Digite só o número da porta (ex.: 4013).";; *) PORTA="$r";; esac
done
sed -i '/^PORTA=/d' .env; echo "PORTA=$PORTA" >> .env

# 5. Sobe o app
info "Montando e iniciando o app…"
$DOCKER compose up -d --build
for i in $(seq 1 30); do
  curl -fs -o /dev/null "http://localhost:$PORTA/" && break
  sleep 1
done
curl -fs -o /dev/null "http://localhost:$PORTA/" || erro "O app não respondeu. Veja o motivo com: $DOCKER compose logs"
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
ok "App rodando: http://${IP:-localhost}:$PORTA"

# 6. HTTPS com Tailscale (necessário para instalar no celular)
if command -v tailscale >/dev/null 2>&1; then
  r=$(pergunta "Publicar o app com HTTPS pelo Tailscale (para instalar no celular)? [S/n] ")
  case "$r" in n|N) ;; *)
    if $SUDO tailscale serve --bg "$PORTA" >/dev/null 2>&1; then
      URL=$($SUDO tailscale serve status 2>/dev/null | grep -o 'https://[^ ]*' | head -1 || true)
      ok "HTTPS ativo: ${URL:-veja com 'tailscale serve status'}"
    else
      info "Não consegui ativar. No painel do Tailscale, ligue MagicDNS e HTTPS Certificates e rode: sudo tailscale serve --bg $PORTA"
    fi ;;
  esac
else
  info "Para usar no celular (e fora de casa), instale o Tailscale: curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up"
  info "Depois rode este script de novo para ativar o HTTPS."
fi

echo
ok "Pronto! Para atualizar no futuro, rode de novo: $PASTA/instalar.sh"
echo "   Backups diários ficam no volume do Docker. Para copiar: cd $PASTA && $DOCKER compose cp financas:/dados ./copia-dados"
