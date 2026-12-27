# Fila de entregas das Decorações de Perfil: o que o site manda para o bot

Cada compra aprovada de **Decorações de Perfil** abre um canal numa fila só dela, separada da fila do Nitro.

É a mesma integração do Nitro ([fila-de-nitro-site.md](fila-de-nitro-site.md)): as mesmas quatro rotas, o mesmo `BOT_SEGREDO`, a mesma assinatura nos pedidos e nas respostas, as mesmas regras de confirmar, recusar, repetir e desistir. Aqui está só o que muda. O que não estiver aqui vale como lá.

## O que muda

| | Nitro | Decorações |
|---|---|---|
| Buscar | `{ "limite": 10 }` | `{ "limite": 10, "filas": ["discord_nitro", "profile_decoration"] }` |
| Tipos de aviso | `NITRO_ORDER_PAID`, `NITRO_ORDER_UPDATED`, `NITRO_ORDER_CANCELLED` | `PROFILE_DECORATION_ORDER_PAID`, `PROFILE_DECORATION_ORDER_UPDATED`, `PROFILE_DECORATION_ORDER_CANCELLED` |
| Contar uma mudança | sem `fila` | `"fila": "profile_decoration"`, obrigatório |

O Nitro não muda: sem `filas`, o site responde como sempre e nunca manda uma decoração.

Uma compra pode ter Nitro e decoração: chegam dois avisos com o mesmo `pedido.id`, um de cada fila, e são dois canais. A `sequencia` também é contada em cada fila.

## Rotas

| Rota | O que muda |
|---|---|
| `POST /v1/bot/nitro/eventos/pegar` | Com `filas`, a resposta é `{ "filas": [ ... ], "eventos": [ ... ] }`, e cada aviso traz a sua `fila`. O `limite` vale para cada fila: com as duas, podem vir até 20 |
| `POST /v1/bot/nitro/eventos/confirmar` | Nada. Os `id` das duas filas podem ir juntos |
| `GET /v1/bot/nitro/saude?fila=profile_decoration` | Os números das decorações. Sem `fila`, os do Nitro |
| `POST /v1/bot/nitro/status` | Com `"fila": "profile_decoration"`. Sem ela, o site procura o pedido na fila do Nitro |

- O `filas` da resposta diz quais o site atendeu. **Se ele não vier, o site ainda não tem a fila de decorações:** o bot mostra isso no painel e segue com o Nitro.
- Fila com nome desconhecido: em `pegar` é ignorada; em `saude` e `status` a resposta é `400` com `fila_invalida`. `filas` que não é uma lista: `400` com `formato`.

## O aviso

```json
{
  "id": "pde_5f0c7f7e3a534d0c9d430a4a4a0a5a11",
  "versao": 1,
  "tipo": "PROFILE_DECORATION_ORDER_PAID",
  "fila": "profile_decoration",
  "criado_em": "2026-12-27T12:00:05.000Z",
  "sequencia": 1,
  "pedido": {
    "id": "ord_b25b4a1b0000400080000000000000a1",
    "pagamento": "pago",
    "aprovado_em": "2026-12-27T12:00:00.000Z",
    "total_centavos": 1099,
    "moeda": "BRL"
  },
  "cliente": {
    "nome": "Lorena",
    "discord_id": "123456789012345678",
    "discord_usuario": "lorena",
    "vinculado": true
  },
  "itens": [
    {
      "id": "li_1",
      "produto_id": "prod_decoracoes",
      "produto": "Decorações de Perfil",
      "opcao": "Decorações de R$15,99",
      "quantidade": 1,
      "decoracao": null,
      "descricao": "Uma decoração de avatar da faixa de R$ 15,99 da loja do Discord, à sua escolha, por menos do que no aplicativo.",
      "tipo": "profile_decoration"
    }
  ]
}
```

| Campo | O que é |
|---|---|
| `pedido.id` | o número completo do pedido |
| `pedido.pagamento` | a situação do pagamento. Só compra aprovada entra na fila |
| `pedido.aprovado_em` | data e hora da aprovação, em UTC |
| `pedido.total_centavos` | o valor **dos itens de decoração**, em centavos. Pode ser `null` |
| `cliente.nome` | o nome de quem comprou. Pode ser `null` |
| `cliente.discord_id` | o ID do login com o Discord, nunca um digitado. `null` se não conectou: o canal fica só com a equipe até chegar um `PROFILE_DECORATION_ORDER_UPDATED` com ele |
| `cliente.discord_usuario` | o nome de usuário, só para mostrar: a pessoa pode trocar. Quem identifica é o `discord_id`. Pode ser `null` mesmo com `discord_id` |
| `itens[].opcao` | a faixa de preço que o cliente comprou |
| `itens[].decoracao` | o nome da decoração, se o cliente escreveu na compra (até 120 letras). Hoje vem `null`: a loja ainda não pergunta |
| `itens[].descricao` | a descrição pública do produto, até 300 letras. Pode ser `null` |
| `itens[].quantidade` | de 1 a 100 |
| `itens[].tipo` | sempre `profile_decoration` |

**Recusas:** as mesmas do Nitro, com `nao_e_decoracao` no lugar de `nao_e_nitro`.

## As mudanças que o bot conta

```json
{
  "id": "ntb_5f0c7f7e-3a53-4d0c-9d43-0a4a4a0a5a11",
  "fila": "profile_decoration",
  "pedido_id": "ord_b25b4a1b0000400080000000000000a1",
  "situacao": "em_entrega",
  "anterior": "aguardando",
  "em": "2026-12-27T12:40:10.000Z",
  "atendente": { "id": "223456789012345678", "nome": "Edu" },
  "motivo": null,
  "canal": { "id": "323456789012345678", "url": "https://discord.com/channels/423456789012345678/323456789012345678" }
}
```

| `situacao` | No painel do site | Para o cliente, na Minha Conta |
|---|---|---|
| `aguardando` | Aguardando entrega | Aguardando entrega |
| `em_atendimento` | Em atendimento | Em processo de entrega |
| `em_entrega` | Em processo de entrega | Em processo de entrega |
| `entregue` | Entregue | Entregue |
| `problema` | Problema na entrega, com o `motivo` | Problema na entrega |
| `cancelado` | Cancelado, com o `motivo` | Cancelado |

Enquanto o pedido está aberto, o `canal.url` vira o botão **Ver entrega** do cliente.

## No canal

- **O cliente compra uma faixa de preço, não uma decoração certa.** Se `decoracao` vier `null`, o bot pede a print da decoração escolhida na loja do Discord.
- Ele também pergunta se é para o cliente ou de presente para outra pessoa: a página do produto promete as duas coisas.
- A faixa (`opcao`) aparece no cartão, para a equipe conferir se a decoração escolhida cabe nela.
- O bot nunca pede a senha. A garantia é de 7 dias, contados da entrega.
- Estas são as perguntas de fábrica. A equipe pode mudá-las em `/painel` → **Decorações de Perfil** → **Perguntas**, menos o aviso da senha e da garantia. O site não muda nada por isso.
- A mesma compra também entra na conta **Precisam da equipe** da Entrega por DM, porque o estoque deste produto manda abrir um ticket. O atendimento é um só, o da fila.

## Como o bot faz

- **Pede só as filas ligadas, numa chamada só.** Uma fila desligada fica de fora de `filas`, e os avisos dela esperam no site. Só com a de Nitro ligada, o pedido é o de antes, sem `filas`.
- Um aviso de uma fila que ele não pediu fica como está: não é confirmado nem recusado.
- **Um problema numa fila não para a outra.** Se a chamada das duas der erro, ele pede cada uma sozinha na hora. A que continuar com erro espera (1, 2, 5, 10, 15 e depois 30 minutos), e a outra segue a cada 15 segundos.
- **Sem `filas` na resposta,** pergunta pelas decorações de novo a cada 10 minutos. Enquanto isso, guarda as mudanças delas: um site que não conhece `fila` procuraria o pedido na fila do Nitro.
- **`400` com `fila_invalida` em `status`** vale como a rota que ainda não existe: guarda a mudança e tenta de novo em 10 minutos.
- `cliente.discord_usuario` só aparece quando não há `cliente.nome`. A `descricao` não é usada.

## Como testar

1. Ligue a fila de decorações no bot: `/painel` → **Decorações de Perfil** → **Ligar**.
2. No painel do site, em **Fila de Decorações**, use **Criar pedido de teste** com um Discord que já entrou na Minha Conta. O endereço é `/painel/decoracoes`, no mesmo lugar da Fila do Nitro.
3. O canal aparece, e o painel do site mostra o canal e o responsável.
4. **Já foi Entregue** no canal: o painel do site mostra Entregue.
5. Um pedido de teste na Fila do Nitro abre canal só na fila do Nitro.
