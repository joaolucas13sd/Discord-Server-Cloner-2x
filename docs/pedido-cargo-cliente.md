# Pedido para o chat do site: avisos de compra para o cargo 👑 Cliente

O bot já dá e tira o cargo **👑 Cliente** sozinho. Falta o serviço de pedidos (Cloudflare Worker) avisar o bot de toda compra aprovada ou cancelada e de cada conta que liga o Discord. Hoje o contrato só manda eventos de Robux, Gamepass, Roleta e Raspadinha.

**O que fazer:** acrescentar as duas rotas abaixo ao serviço que já existe. Não crie outro serviço nem outro segredo, e não mude as rotas atuais.

O aviso **não dá o cargo**: ele só manda o bot conferir. Quem decide é a resposta da loja e da API de clientes (`/api/integrations/discord/customers/{id}`) naquela hora.

## Regras gerais

- Mesmo endereço, mesmo `BOT_SEGREDO` e a mesma assinatura das outras rotas `/v1/bot/...` (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Recuse o que vier sem assinatura ou com mais de 5 minutos.
- Erros como nas outras rotas: `{ "erro": "codigo", "mensagem": "texto em português" }`.
- Enquanto uma rota não existir, responda **404**: o bot pergunta de novo a cada 10 minutos.
- O `discord_id` vem da conta vinculada e verificada no site, **nunca** do que a pessoa digitou ou do navegador.

## 1. `POST /v1/bot/cargo-cliente/pegar`

Recebe `{ "limite": 50 }`. Devolve os avisos não confirmados, do mais antigo para o mais novo:

```json
{
  "eventos": [
    { "id": "ccl_1", "tipo": "COMPRA_APROVADA", "em": "2026-03-11T01:05:09Z", "discord_id": "700000000000000009", "pedido": { "id": "ord_123" } },
    { "id": "ccl_2", "tipo": "CONTA_VINCULADA", "em": "2026-03-11T01:06:00Z", "discord_id": "700000000000000010", "pedido": null }
  ]
}
```

| `tipo` | Quando |
|---|---|
| `COMPRA_APROVADA` | O pagamento foi aprovado, de qualquer produto. Pendente não gera aviso |
| `COMPRA_CANCELADA` | Uma compra aprovada foi cancelada, estornada ou reembolsada por inteiro |
| `CONTA_VINCULADA` | A pessoa ligou o Discord à conta. O bot confere as compras antigas dela |

| Campo | Regra |
|---|---|
| `id` | Fixo e único por aviso. Até 60 letras, números, `_` ou `-` |
| `discord_id` | Texto, não número. Sem Discord vinculado, não mande o aviso: mande `CONTA_VINCULADA` quando a pessoa ligar |
| `pedido.id` | O mesmo `id` da API de clientes. Se for da Ereemby, `ord_…` |

- O mesmo aviso volta até o bot confirmar. Repetir não dá o cargo duas vezes.
- Não mande nome, e-mail nem produtos: o bot não precisa.
- Sem nada novo, devolva `{ "eventos": [] }`. O bot chama a cada 15 segundos.

## 2. `POST /v1/bot/cargo-cliente/confirmar`

Recebe `{ "ids": ["ccl_1", "ccl_2"] }`. Tire-os da fila e devolva `{ "ok": true }`. Confirmar de novo não é erro.

## Como conferir

1. Compre com uma conta ligada ao Discord que está no servidor: o cargo chega em até 30 segundos.
2. Gere um Pix e não pague: nada acontece.
3. Compre com uma conta sem Discord e ligue depois: o cargo chega depois de ligar.
4. Reembolse a única compra: o cargo sai. Com outra compra paga, ele fica.
