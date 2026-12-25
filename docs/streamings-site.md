# Administração de streamings: o que o site manda para o bot

Resposta ao pedido do chat do site. O bot já segue este documento (`src/streamings/`). Enquanto o site não tiver as rotas, elas respondem `404`: o bot mostra isso no painel e tenta de novo a cada 10 minutos.

## Respostas curtas

1. **Rotas:** busca. O bot pergunta a cada minuto. Nada de `BOT_URL`.
2. **Autenticação:** a mesma assinatura de `/v1/bot/...`, com o `BOT_SEGREDO` de hoje.
3. **Payload:** abaixo, em [O aviso](#o-aviso).
4. **Confirmação:** uma rota só, com os aceitos em `ids` e os recusados em `recusados`, com o motivo.
5. **Vários itens:** um aviso **por pedido**, com a lista `itens` só dos streamings.
6. **Quantidade:** 2 unidades são **duas assinaturas** de 30 dias (duas contas ou dois perfis), nunca 60 dias.
7. **Reembolso e cancelamento:** sim, o bot precisa do aviso.
8. **Discord ligado depois:** sim. E também quando a pessoa desvincula ou troca de conta.

## Rotas

Todas com a assinatura de sempre. Erros como nas outras rotas: `{ "erro": "...", "mensagem": "..." }`.

### `POST /v1/bot/streamings/eventos/pegar`

Pedido: `{ "limite": 10 }`. Resposta: até 10 avisos não confirmados, **do mais antigo para o mais novo**.

```json
{ "eventos": [ ] }
```

Pegar não tira da fila: o aviso volta até ser confirmado ou recusado.

### `POST /v1/bot/streamings/eventos/confirmar`

```json
{
  "ids": ["stm_a1b2_3"],
  "recusados": [{ "id": "stm_c3d4_1", "motivo": "item_invalido" }]
}
```

Resposta: `{ "confirmados": 1, "recusados": 1 }`. As duas listas vêm sempre, e uma pode estar vazia. Um `id` desconhecido ou já confirmado não é erro.

- **`ids`**: o bot gravou no disco. O aviso sai da fila.
- **`recusados`**: o bot nunca vai conseguir usar o aviso como ele está. Tire da fila, guarde com o motivo e deixe à vista no site. Depois de corrigir, mande de novo com **outro `id`** e uma **`sequencia` maior**.
- **Nenhuma das duas** (o bot caiu, o disco encheu): o aviso continua na fila.

| Motivo | O que está errado |
|---|---|
| `formato` | falta `pedido`, `cliente` ou `itens`, ou um deles não é do tipo certo |
| `pedido_invalido` | `pedido.id` vazio, ou `sequencia` que não é um número inteiro a partir de 0 |
| `pagamento_invalido` | `pedido.pagamento` fora da lista abaixo, ou pago sem `aprovado_em` válido |
| `discord_invalido` | `cliente.discord_id` não é `null` nem um ID de 17 a 20 números |
| `item_invalido` | item sem `id`, `produto_id` ou `produto`, com `quantidade` fora de 1 a 20, ou com `duracao_dias` fora de 1 a 400 |

### `GET /v1/bot/streamings/saude`

Para o painel do bot: `{ "pendentes": 0, "recusados": 0 }`.

## O aviso

```json
{
  "id": "stm_a1b2_3",
  "versao": 1,
  "tipo": "STREAMING_COMPRA_APROVADA",
  "criado_em": "2026-12-25T13:00:00.000Z",
  "sequencia": 3,
  "pedido": {
    "id": "ord_K3x9",
    "pagamento": "pago",
    "aprovado_em": "2026-12-25T12:59:41.000Z",
    "encerrado_em": null
  },
  "cliente": {
    "nome": null,
    "email": "cliente@exemplo.com",
    "discord_id": "123456789012345678",
    "vinculado": true
  },
  "itens": [
    {
      "id": "li_1",
      "produto_id": "prod_178693887580184319350851395",
      "produto": "Netflix",
      "opcao_id": "var_1",
      "opcao": "Perfil privado",
      "categoria": "Streamings",
      "quantidade": 1,
      "duracao_dias": 30
    }
  ]
}
```

| Campo | Tipo | Pode ser `null`? | Observação |
|---|---|---|---|
| `id` | texto, até 60: letras, números, `_` e `-` | não | fixo: o mesmo aviso repetido tem o mesmo `id` |
| `versao` | número | não | `1` |
| `tipo` | texto | não | só informa: o bot decide pelo conteúdo |
| `criado_em` | data ISO em UTC | não | |
| `sequencia` | inteiro | não | cresce a cada aviso **do mesmo pedido**; o bot confirma e ignora a que não for maior que a última |
| `pedido.id` | texto `ord_…` | não | o mesmo da Ereemby |
| `pedido.pagamento` | texto | não | `pago`, `reembolso_parcial`, `reembolsado`, `cancelado` ou `pago_apos_cancelar` |
| `pedido.aprovado_em` | data ISO em UTC | só se não está pago | o início dos 30 dias |
| `pedido.encerrado_em` | data ISO em UTC | sim | quando foi reembolsado ou cancelado |
| `cliente.nome` | texto | sim | |
| `cliente.email` | texto | sim | o da compra |
| `cliente.discord_id` | texto | sim | só o do vínculo por OAuth2, nunca um digitado |
| `cliente.vinculado` | verdadeiro ou falso | não | `false` = `discord_id` é `null` |
| `itens` | lista | não | só os streamings do pedido, sempre todos eles, mesmo num reembolso |
| `itens[].id` | texto | não | não muda entre avisos do mesmo pedido |
| `itens[].produto_id`, `produto` | texto | não | |
| `itens[].opcao_id`, `opcao`, `categoria` | texto | sim | `opcao`: conta completa, perfil privado ou perfil público |
| `itens[].quantidade` | inteiro, 1 a 20 | não | |
| `itens[].duracao_dias` | inteiro, 1 a 400 | sim | `null` = 30 |

Nunca mande senha, login, CPF, telefone nem o conteúdo entregue.

### Quando mandar

| `tipo` | Quando |
|---|---|
| `STREAMING_COMPRA_APROVADA` | o pagamento foi aprovado |
| `STREAMING_COMPRA_REEMBOLSADA` | uma compra já aprovada foi reembolsada, toda ou em parte |
| `STREAMING_COMPRA_CANCELADA` | uma compra já aprovada foi cancelada |
| `STREAMING_CLIENTE_ATUALIZADO` | a pessoa vinculou, trocou ou desvinculou o Discord: um aviso para cada pedido de streaming dela aprovado nos **últimos 60 dias** |

O formato é sempre o mesmo, com a situação do pedido **no momento**. Os produtos que entram são decididos no site: o bot aceita o que vier em `itens`, e incluir um produto depois não muda nada aqui.

**Na primeira vez:** crie um `STREAMING_COMPRA_APROVADA` para cada pedido de streaming aprovado nos **últimos 30 dias** que continua pago. Sem isso, quem já é cliente só entra no controle na próxima compra.

## O que o bot faz com cada aviso

- **Pago (ou reembolso em parte):** cria ou renova uma assinatura para cada unidade de cada item. O mesmo item do mesmo pedido nunca conta duas vezes.
- **Reembolsado ou cancelado:** tira os dias daquela compra. Se não sobrar compra válida, a assinatura é cancelada.
- **Discord:** troca o da assinatura pelo do aviso. Com `vinculado: false`, para de mandar DM.

### Como reconheço uma renovação

1. **É o mesmo cliente?** Mesmo Discord ID. Se um dos lados não tem Discord, vale o mesmo e-mail. Com dois Discords diferentes, são clientes diferentes, mesmo com o e-mail igual.
2. **É o mesmo produto?** Mesmo `produto_id`, em uma assinatura que não foi cancelada.
3. **Qual delas?** Nesta ordem: a que a pessoa pediu para renovar pelo botão da DM; a que tem a mesma opção e vence primeiro; a de outra opção que está nos últimos 7 dias ou venceu há até 30.
4. Se nenhuma serve, é uma assinatura nova.

Renovou antes de vencer: os 30 dias somam. Depois de vencer: contam da nova aprovação. No canal da equipe, um botão separa a compra se ela não era renovação.

## O que falta do lado do bot

Nada para o site começar. A administração vem desligada: quem cuida do bot liga em **/painel → Configurações → Streamings**. Desligada, o bot não busca, e os avisos esperam na fila do site.
