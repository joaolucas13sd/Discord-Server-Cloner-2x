# Loja de Robux: o que o site manda para o bot

O combinado com o chat do site, já em uso. **O site não precisa fazer mais nada:** tudo vem nos eventos de Robux dos [Pedidos do site](pedidos-da-loja.md), pelas mesmas rotas, com o mesmo `BOT_SEGREDO` e a mesma assinatura.

No bot, quem usa esses eventos são os cartões e as telas dos Pedidos do site (`src/pedidos/`) e as [Compras de Robux](../README.md#compras-de-robux) (`src/robux/`).

## O que chega

- A página `/robux` vende para uma ou até 10 contas do Roblox na mesma compra.
- Vem **um pedido por conta, e um evento por conta**: `ROBLOX-0012` quando é uma só; `ROBLOX-0012-1`, `ROBLOX-0012-2`... quando são várias. O `pedido.id_loja` é o mesmo em todas: é ele que junta a compra.

| Evento | Quando | O que o bot faz |
|---|---|---|
| `ROBUX_PAYMENT_APPROVED` | depois que a loja confirma o pagamento | o cartão no canal de Robux e a mensagem das Compras de Robux, **esperando a entrega** |
| o mesmo, com `substitui` igual ao próprio número | a equipe trocou ou completou a conta no site, ou mandou de novo | outro cartão, **PEDIDO ATUALIZADO**, e a mensagem das Compras de Robux é corrigida |
| `ROBUX_DELIVERY_UPDATED` | a entrega mudou, ou a compra foi cancelada ou reembolsada | a mensagem no canal de Entregas, e a compra muda de situação |

Pagamento e entrega andam separados: só `ROBUX_DELIVERY_UPDATED` (ou a lista de pedidos do site, que o bot confere de hora em hora) diz que uma conta foi entregue. **Entregue** é sempre dito pela equipe, com o comprovante.

## Os campos

```json
{
  "pedido": { "numero": "ROBLOX-0001-1", "sequencia": 1, "status": "aguardando_entrega", "pagamento": "pago" },
  "cliente": { "nome": "Maria Silva", "email_mascarado": "ma***@exemplo.com", "discord_id": null },
  "roblox": { "usuario": "MariaRBX", "id": "156", "verificado": true, "nome_exibicao": "Maria ✨", "avatar_url": "https://tr.rbxcdn.com/...", "rosto_url": "https://tr.rbxcdn.com/...", "perfil_url": "https://www.roblox.com/users/156/profile" },
  "produto": { "nome": "1.000 Robux (conta 1 de 2)", "quantidade": 1, "metodo_entrega": "plus" },
  "valor": { "centavos": 4150, "texto": "R$ 41,50", "moeda": "BRL" },
  "robux": { "quantidade": 1000, "conta": 1, "contas": 2, "total_da_compra": 1500 },
  "compra": { "event": "robux.purchase.approved", "order_id": "ROBLOX-0001", "total_price": 62.25, "payment_method": "PIX" }
}
```

| Campo | Como o bot usa |
|---|---|
| `pedido.sequencia` | cresce a cada mudança. Um aviso atrasado não desfaz o que veio depois dele |
| `robux.quantidade` | quantos Robux esta conta recebe. Sem ela, vale o número do nome do produto, e só quando ele é claro |
| `robux.conta`, `contas`, `total_da_compra` | "1 de 2" e a soma da compra |
| `roblox.id` | quem manda. Se no Roblox ele for de outra pessoa, a mensagem das Compras de Robux mostra o nome certo e avisa |
| `roblox.usuario: null` | compra paga sem a conta: o cartão diz que falta, e a equipe completa no painel do site |
| `roblox.nome_exibicao` | o Display Name, ao lado do usuário |
| `roblox.avatar_url`, `rosto_url` | a skin e o rosto. Só valem de `https://….rbxcdn.com`; se faltarem ou vencerem, o bot pega a imagem de hoje na API oficial do Roblox |
| `roblox.perfil_url`, `compra.accounts[].profile_url` | não são usados: o link do perfil é montado com o `roblox.id` |
| `compra.payment_method` | `PIX`, `SALDO` ou `SALDO + PIX`. Só vem no evento do pagamento, então o bot guarda para os seguintes |
| `compra.total_price` | quanto a compra custou ao todo |
| `compra.accounts` | não é usado: cada conta já vem no evento dela |
| `teste: true` | aparece só no cartão dos Pedidos do site, dizendo que é um teste. Não vira compra |

Um campo novo que falte ou venha errado nunca segura o pedido: ele aparece como não informado. Os eventos no formato antigo, sem esses campos, continuam valendo.

O bot não recebe nem mostra e-mail completo, CPF ou telefone.

## Procurar um pedido

Em **Buscar pelo número**, a equipe digita o número de uma conta (`ROBLOX-0012-1`), o da compra (`ROBLOX-0012`) ou o ID da loja (`ord_...`). Os dois últimos mostram todas as contas da compra. O bot pergunta em `GET /v1/bot/pedido?numero=`; se o site só conhecer o número de cada conta, ele pergunta por elas uma a uma.
