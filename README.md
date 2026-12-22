# Finanças da família: instalação no seu próprio servidor

Roda em qualquer computador que fique ligado: PC, notebook velho, NAS (Synology, QNAP, Unraid) ou Raspberry Pi. Os dados ficam só nessa máquina, no arquivo `dados.json`, com uma cópia automática por dia (`backup-AAAA-MM-DD.json`).

## O que o app faz

- **Mês:** saldo previsto, vencimentos dos próximos 7 dias e atrasados, alerta de orçamento, contas e faturas com marcação de pago.
- **Faturas:** fatura de cada cartão por mês, com parcelas e assinaturas.
- **Importar fatura:** na aba Faturas, envie o PDF do banco (ou CSV/OFX). O app mostra o que falta, o que está diferente e o que sobrou, e só grava quando você confirma. Dá para desfazer. O arquivo é lido no próprio aparelho: não é enviado para nenhum serviço nem guardado. PDF com senha funciona; foto ou PDF digitalizado, não.
- **Contas:** várias contas (corrente, poupança, carteira), saldo de hoje e previsto, extrato do mês e transferências entre contas.
- **Relatórios:** gráfico de entradas e saídas de 3, 6 ou 12 meses e gastos por categoria comparados com a média.
- **Metas:** metas de economia com quanto falta e quanto guardar por mês.
- **Ajustes e backup:** cartões, orçamento por categoria, lembretes (arquivo para o calendário do celular e avisos no aparelho) e backup.

## 1. Instalar (Linux, com um comando)

No servidor, rode:
```
curl -fsSL https://raw.githubusercontent.com/ecruz-acamps/financas-familia/main/instalar.sh | bash
```
Ou, se preferir baixar antes: `git clone https://github.com/ecruz-acamps/financas-familia.git && cd financas-familia && ./instalar.sh`.

O script baixa o app para `~/financas-familia`, instala o Docker se faltar (pergunta antes), pede a senha da família (fica só no arquivo `.env` do servidor, nunca vai para o GitHub), sobe o app e mostra o endereço. Se o Tailscale estiver instalado, ele oferece ativar o HTTPS para o celular. Para usar outra porta na primeira instalação: `PORTA=9000 ./instalar.sh`.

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

Rode de novo `~/financas-familia/instalar.sh`. Ele baixa a versão nova e reinicia o app. Os dados ficam no volume do Docker e não se perdem.
