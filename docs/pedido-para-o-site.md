# Pedido para o site: entregas por DM e avaliações

O bot da Rei Dos Nitros já entrega os produtos e pede as avaliações na DM do cliente. Faltam duas rotas no serviço de pedidos (`pedidos-loja`) e um ajuste na página. As rotas usam o mesmo `BOT_SEGREDO` e a mesma assinatura das rotas `/v1/bot/...` que já existem. Não crie outro segredo.

## 1. Assinatura (igual à das rotas atuais)

Cabeçalhos: `webhook-id`, `webhook-timestamp` (segundos) e `webhook-signature`.

O texto assinado é `<webhook-id>.<webhook-timestamp>.POST <caminho>\n<corpo exato>`, com HMAC-SHA256 em base64 e o prefixo `v1,`. Recuse com 401 uma assinatura errada ou com mais de 5 minutos, comparando em tempo constante.

Exemplo para testar:

- segredo: `segredo-de-exemplo-com-32-caracteres!!`
- `webhook-id`: `bot_exemplo`
- `webhook-timestamp`: `1766500000`
- caminho: `/v1/bot/posvenda/pedidos`
- corpo: `{"pedidos":["ord_EXEMPLO"]}`
- resultado: `v1,ETjAdmsZHzoeN4sECNnoKs5uUIaO1ZyDeddSnLTqq28=`

## 2. `POST /v1/bot/posvenda/pedidos`

O bot pergunta antes de cada entrega e de cada lembrete, com até 50 pedidos por vez.

```json
{ "pedidos": ["ord_A", "ord_B"] }
```

Resposta:

```json
{
  "pedidos": [
    { "id": "ord_A", "discord_id": "123456789012345678", "liberado": true, "avaliado": false },
    { "id": "ord_B", "discord_id": null, "liberado": false, "avaliado": false }
  ]
}
```

| Campo | O que é |
|---|---|
| `discord_id` | O Discord verificado da conta que fez o pedido. `null` = a conta não tem Discord ligado. Nunca use um ID digitado pelo cliente |
| `liberado` | `false` segura a entrega (entrega manual ainda não autorizada). `true` libera |
| `avaliado` | `true` para os lembretes daquele pedido na hora |

Um campo que o site não sabe pode ficar de fora. Um pedido que o site não conhece também. **Não** responda `false` ou `null` no lugar de "não sei".

## 3. `POST /v1/bot/posvenda/resultado`

O bot conta o que aconteceu com cada envio, com até 50 resultados por vez.

```json
{
  "resultados": [
    {
      "id": "ord_A:entrega:0",
      "tipo": "entrega",
      "pedido": "ord_A",
      "discord_id": "123456789012345678",
      "mensagem_id": "987654321098765432",
      "status": "entregue",
      "motivo": null,
      "em": "2026-12-23T12:00:00.000Z"
    }
  ]
}
```

- `tipo: "entrega"`: `status` é `entregue`, `falhou` ou `cancelado`. Marque o pedido como entregue por DM **só** com `entregue`. Com `falhou`, deixe pendente.
- `tipo: "feedback"`: `status` é `pendente`, `concluido`, `cancelado` ou `erro`.
- `motivo` de uma falha: `dm_fechada`, `usuario_inexistente`, `recusada` ou `temporario`. Nos cancelamentos é um texto curto.
- O mesmo `id` pode chegar de novo com um `status` diferente (falhou e depois foi reenviado). Guarde por `id` e fique com o `em` mais novo. Repetir a chamada não pode duplicar nada.

Responda `200 {"ok":true}` depois de gravar. Com qualquer outra resposta o bot manda de novo.

O conteúdo entregue nunca vem nessa rota. Não registre `discord_id` em log público.

## 4. A avaliação

O botão da DM abre `/account/my_purchases?pedido=<ID do pedido>`. Faça essa página rolar até o pedido do endereço e abrir a avaliação dele. Confira na sessão que o pedido é de quem está logado: o ID no endereço não dá acesso a nada.

Se a avaliação voltar para a página do produto, use a âncora `#avaliacoes` na seção. O bot tem a opção de abrir `<página do produto>?pedido=<ID>#avaliacoes`.

O webhook `feedback_create` da Ereemby continua ligado na API do Kiro: é por ele que o bot sabe na hora que o cliente avaliou.

## 5. Antes de publicar

Teste a assinatura certa, errada e vencida, um pedido desconhecido, um pedido sem Discord, um não liberado, o mesmo resultado duas vezes e um `falhou` seguido de `entregue`.
