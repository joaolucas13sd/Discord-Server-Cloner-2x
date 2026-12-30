# Fila dos Impulsos Discord: o que o site manda para o bot

Cada compra aprovada de **Impulsos Servidor** entra numa fila só dela. A entrega é manual, feita pela equipe.

É a mesma integração do Nitro ([fila-de-nitro-site.md](fila-de-nitro-site.md)) e das Decorações ([fila-de-decoracoes-site.md](fila-de-decoracoes-site.md)): as mesmas quatro rotas, o mesmo `BOT_SEGREDO`, a mesma assinatura, as mesmas regras de confirmar, recusar, repetir e desistir. Aqui está só o que muda.

## O que muda

| | Impulsos |
|---|---|
| Buscar | `{ "limite": 10, "filas": ["discord_nitro", "profile_decoration", "discord_boost"] }` |
| Tipos de aviso | `DISCORD_BOOST_ORDER_PAID`, `DISCORD_BOOST_ORDER_UPDATED`, `DISCORD_BOOST_ORDER_CANCELLED` |
| Contar uma mudança | `"fila": "discord_boost"`, obrigatório |
| Números | `GET /v1/bot/nitro/saude?fila=discord_boost` |

- Sem `discord_boost` em `filas`, o site nunca manda um aviso de impulsos: eles esperam, e as outras filas não mudam.
- O `filas` da resposta diz quais o site atendeu. Sem `discord_boost` nele, o site ainda não tem esta fila.
- **A equipe também muda a situação pelo painel do site** (`/painel/impulsos`). O bot recebe essa mudança num `DISCORD_BOOST_ORDER_UPDATED`, com a situação nova em `entrega`.

## O aviso

```json
{
  "id": "ibe_5f0c7f7e3a534d0c9d430a4a4a0a5a11",
  "versao": 1,
  "tipo": "DISCORD_BOOST_ORDER_PAID",
  "fila": "discord_boost",
  "criado_em": "2026-12-30T12:00:05.000Z",
  "sequencia": 1,
  "pedido": {
    "id": "ord_b25b4a1b0000400080000000000000a1",
    "pagamento": "pago",
    "aprovado_em": "2026-12-30T12:00:00.000Z",
    "total_centavos": 3493,
    "moeda": "BRL"
  },
  "cliente": {
    "nome": "Lorena",
    "discord_id": "123456789012345678",
    "discord_usuario": "lorena",
    "email": "lo***@exemplo.com",
    "vinculado": true
  },
  "servidor": "https://discord.gg/exemplo",
  "impulsos": 14,
  "entrega": { "situacao": "aguardando", "texto": "AGUARDANDO ENTREGA MANUAL" },
  "itens": [
    {
      "id": "li_1",
      "produto_id": "prod_impulsos",
      "produto": "Impulsos Servidor",
      "opcao": "14 Impulsos Discord (MENSAL)",
      "quantidade": 1,
      "descricao": null,
      "impulsos": 14,
      "tipo": "discord_boost"
    }
  ]
}
```

| Campo | O que é |
|---|---|
| `servidor` | o convite escrito no carrinho, sempre `https://discord.gg/CODIGO`. `null` se faltar: o bot mostra "convite não informado", pede no canal e troca quando chegar um `DISCORD_BOOST_ORDER_UPDATED` com ele |
| `impulsos` | o total do pedido. `null` se o nome da opção não diz |
| `itens[].impulsos` | os daquele item, já multiplicados por `quantidade` |
| `itens[].opcao` | a opção comprada, que diz se é MENSAL ou TRIMENSAL |
| `cliente.email` | só para reconhecer a compra, com o meio escondido. O completo fica no painel do site e nunca vai para o Discord |
| `cliente.discord_id` | o ID do login com o Discord, nunca um digitado. `null` se não conectou |
| `entrega` | a situação da entrega agora |

Um `PAID` por pedido; o mesmo `id` pode vir de novo até ser confirmado.

**Recusas:** as mesmas do Nitro, com `nao_e_impulso` no lugar de `nao_e_nitro`.

## As mudanças que o bot conta

```json
{
  "id": "ntb_5f0c7f7e-3a53-4d0c-9d43-0a4a4a0a5a11",
  "fila": "discord_boost",
  "pedido_id": "ord_b25b4a1b0000400080000000000000a1",
  "situacao": "em_entrega",
  "anterior": "aguardando",
  "em": "2026-12-30T12:40:10.000Z",
  "atendente": { "id": "223456789012345678", "nome": "Edu" },
  "motivo": null,
  "canal": { "id": "323456789012345678", "url": "https://discord.com/channels/423456789012345678/323456789012345678" }
}
```

| `situacao` | Para o cliente, na Minha Conta |
|---|---|
| `aguardando` | Aguardando entrega manual |
| `em_atendimento` | Em processo de entrega |
| `em_entrega` | Em processo de entrega |
| `entregue` | Entregue |
| `problema` | Problema na entrega |
| `cancelado` | Cancelado |

Uma mudança com `em` mais antigo que a última feita no painel do site não vale: o site ignora.

## No canal

- Mostra o convite, a quantidade, a opção, o nome, o Discord, o número do pedido, o valor pago e a data.
- O convite é texto do cliente: o bot mostra, mas nunca entra no servidor.
- O bot nunca pede senha nem token.
- Marcar como entregue é da equipe: o bot não entrega impulsos sozinho.

## Como o bot faz

- **Dois lugares, um pedido só.** O canal privado do pedido, com o cliente, e uma mensagem no canal da equipe `🚀・entregas-impulsos`, com os botões **INICIAR ENTREGA**, **PEDIDO ENTREGUE** e **INFORMAR PROBLEMA**. Os dois mudam juntos.
- **INICIAR ENTREGA** conta `em_entrega`; **INFORMAR PROBLEMA** conta `problema`, com o motivo escrito pela equipe.
- **`entrega` só vale como mudança** se for outra que a última que o site conhecia, e se ninguém mexeu no Discord depois do `criado_em` do aviso. Uma mudança feita no site nunca volta para ele.
- `em_atendimento` e `em_entrega` contam como a mesma situação vinda do site: o cliente vê as duas igual.
- Um `servidor` que não seja `https://discord.gg/CODIGO` conta como não informado. Se o convite mudar, vale o novo, e o da compra continua à vista.
- `cliente.email` não é lido.

## Como testar

1. Ligue a fila de impulsos no bot: `/painel` → **Impulsos Discord** → **Ligar**.
2. No painel do site, em `/painel/impulsos`, use **Criar pedido de teste** (2 impulsos, convite `https://discord.gg/exemplo`).
3. O canal aparece no Discord com o convite, e a mensagem aparece em `🚀・entregas-impulsos`.
4. Marque como entregue: o painel do site mostra **Entregue**.
