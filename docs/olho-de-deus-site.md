# Olho de Deus: o que o site manda para o bot

O formato é o que o site definiu, e o bot segue (`src/olho/`). O site audita tudo uma vez por hora e confere o que impede vender a cada 5 minutos. **Ele decide o que é problema, a gravidade e quando avisar; o bot só publica.**

É a mesma conexão dos [presentes](presentes-site.md) e das [streamings](streamings-site.md): mesmo endereço, mesma assinatura e mesmo `BOT_SEGREDO`, com uma busca por minuto.

## Rotas

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/olho/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }` |
| `POST /v1/bot/olho/eventos/confirmar` | `{ "ids": ["olh_..."], "recusados": [{ "id": "olh_...", "motivo": "formato" }] }` | igual às outras filas |
| `GET /v1/bot/olho/saude` | | `{ "pendentes": 0, "recusados": 0, "ultima_auditoria_em": "...", "vivo_em": "..." }` |

- O bot confirma depois de gravar no disco. Se um canal falhar, o aviso espera no bot.
- Os últimos 1.000 `id` ficam no disco: um repetido não sai de novo, nem depois de reiniciar.
- `404` = o site ainda não tem as rotas: o bot tenta de novo a cada 10 minutos.

## Eventos

Todos têm `id` (`olh_` + 32 hex), `versao`, `tipo`, `criado_em`, `sistema`, `problema` e `auditoria` (um dos dois últimos é `null`).

| `tipo` | O que o bot faz |
|---|---|
| `OLHO_PROBLEMA` | publica em `🌐・logs-site` e, se for `critico`, também em `🔴・alertas-criticos` |
| `OLHO_ATUALIZADO` | edita a mensagem do problema e publica um aviso curto. Virou `critico`? Sai também nos alertas críticos |
| `OLHO_RESOLVIDO` | edita a mensagem para "Resolvido" e publica a recuperação em `✅・sistemas-restaurados` |
| `OLHO_AUDITORIA` | publica o relatório em `🛡️・olho-de-deus` |

Os avisos saem na ordem em que chegaram. Depois de horas parado, sai só o último relatório. Uma piora ou recuperação de um problema que o bot nunca recebeu também é publicada.

### `problema`

| Campo | Como o bot usa |
|---|---|
| `id`, `titulo`, `gravidade` | obrigatórios. Gravidade: `critico`, `alto`, `medio` ou `baixo` |
| `gravidade_anterior` | no `OLHO_ATUALIZADO`: "de ALTO para CRÍTICO" |
| `area`, `alvo`, `tipo`, `codigo_erro` | podem faltar. Um `tipo` novo é aceito |
| `pagina` | só `https://`, sem o que vem depois do `?` |
| `descricao`, `causa`, `sugestao` | até 700, 400 e 400 caracteres. `null` = a linha não aparece |
| `evidencias` | as 6 primeiras, `{ "nome", "valor" }` |
| `aberto_em`, `visto_em`, `vezes`, `reaberturas` | aparecem na mensagem ou no histórico do painel |
| `resolvido_em`, `duracao_s` | no `OLHO_RESOLVIDO`. Sem `duracao_s`, conto de `aberto_em` até `resolvido_em` |

### `auditoria`

O bot usa `fim_em`, `completa`, `passos_pulados`, `situacao` (`ok`, `atencao`, `alerta`, `critico`; obrigatória), `paginas_verificadas`, `funcionalidades_verificadas`, `problemas` e `monitor_bloqueado`. Um número que falta aparece como "o site não informou".

- Dois relatórios seguidos sem nenhum problema: o bot edita a última mensagem em vez de publicar outra.
- O relatório geral do bot só diz **TODOS OS SISTEMAS OPERACIONAIS** com uma auditoria do site `ok`, completa, sem bloqueio e com menos de 90 minutos.
- Mais de 90 minutos sem auditoria (pelo último relatório ou por `ultima_auditoria_em`): o bot avisa uma vez que o monitor do site parou, e uma vez quando volta.

## Recusa

O único motivo é `formato`: outro `tipo` de evento, problema sem `id`, `titulo` ou `gravidade` válida, ou auditoria sem `situacao` válida.

## Segurança

- Todo texto do site sai escapado e cortado, e nunca menciona ninguém. O único cargo marcado é o escolhido no painel, uma vez por problema.
- O site já tira os dados de clientes. O bot ainda apaga e-mails, CPF, senhas e chaves que reconhecer.
- Só escreve em canal que `@everyone` não vê.

Vem desligado: ligue em **/painel → Configurações → Olho de Deus**. Desligado, o bot não busca, e os avisos esperam no site.
