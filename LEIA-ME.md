# Finanças da família: instalação no seu próprio servidor

Roda em qualquer computador que fique ligado: PC, notebook velho, NAS (Synology, QNAP, Unraid) ou Raspberry Pi. Os dados ficam só nessa máquina, no arquivo `dados.json`, com uma cópia automática por dia (`backup-AAAA-MM-DD.json`).

## O que o app faz

- **Mês:** saldo previsto, vencimentos dos próximos 7 dias e atrasados, alerta de orçamento, contas e faturas com marcação de pago.
- **Faturas:** fatura de cada cartão por mês, com parcelas e assinaturas.
- **Contas:** várias contas (corrente, poupança, carteira), saldo de hoje e previsto, extrato do mês e transferências entre contas.
- **Relatórios:** gráfico de entradas e saídas de 3, 6 ou 12 meses e gastos por categoria comparados com a média.
- **Metas:** metas de economia com quanto falta e quanto guardar por mês.
- **Ajustes e backup:** cartões, orçamento por categoria, lembretes (arquivo para o calendário do celular e avisos no aparelho) e backup.

## 1. Subir o app (com Docker)

1. Instale o Docker (Docker Desktop no Windows/Mac; no Linux, `curl -fsSL https://get.docker.com | sh`).
2. Baixe o app na máquina: `git clone https://github.com/ecruz-acamps/financas-familia.git && cd financas-familia` (o repositório é privado: o git vai pedir seu usuário do GitHub e um token de acesso como senha).
3. Na pasta, crie um arquivo `.env` com a senha da família (mínimo 6 caracteres): `echo SENHA_FAMILIA=suasenha > .env`. Esse arquivo fica só na máquina e não vai para o GitHub.
4. Na pasta, rode:
   ```
   docker compose up -d --build
   ```
5. Abra `http://IP-DA-MAQUINA:8080` no navegador e entre com a senha.

Sem Docker: instale o Node.js 18 ou mais novo e rode `SENHA_FAMILIA=suasenha node server.js` (no Windows PowerShell: `$env:SENHA_FAMILIA="suasenha"; node server.js`).

## 2. Instalar no celular (precisa de HTTPS)

O celular só instala o app e deixa funcionar sem internet quando o endereço é **https**. O jeito mais fácil e gratuito é o **Tailscale**, que também deixa usar o app fora de casa sem abrir portas no roteador:

1. Crie uma conta em tailscale.com e instale o Tailscale na máquina do servidor e em cada celular da família (entrando na mesma conta, ou convidando a família).
2. No painel do Tailscale, em DNS, ative **MagicDNS** e **HTTPS Certificates**.
3. Na máquina do servidor, rode:
   ```
   tailscale serve --bg 8080
   ```
   Ele mostra um endereço como `https://servidor.seu-tailnet.ts.net`.
4. No celular, abra esse endereço:
   - **iPhone (Safari):** Compartilhar → Adicionar à Tela de Início.
   - **Android (Chrome):** menu ⋮ → Instalar app.

Alternativa: se você já tem um domínio, use o Caddy na frente (`caddy reverse-proxy --from financas.seudominio.com.br --to localhost:8080`), que gera o certificado sozinho.

## 3. Backup

- Automático: um arquivo por dia no volume `financas-dados` (`docker compose cp financas:/dados ./copia-dados` copia tudo para a pasta atual).
- Manual: no app, aba **Cartões e backup**, botões Copiar e Baixar planilha (CSV).

## Atualizar

Na pasta do app, rode `git pull` e depois `docker compose up -d --build`. Os dados ficam no volume e não se perdem.
