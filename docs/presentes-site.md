# Logs de presentes: o que o site manda para o bot

O formato é o que o site definiu, e o bot segue (`src/presentes/`). É a mesma conexão da [administração de streamings](streamings-site.md): mesmo endereço, mesma assinatura das rotas `/v1/bot/...` e mesmo `BOT_SEGREDO`, com uma busca por minuto.

## Rotas

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/presentes/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/presentes/eventos/confirmar` | `{ "ids": ["gft_..."], "recusados": [{ "id": "gft_...", "motivo": "formato" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/presentes/saude` | | `{ "pendentes": 0, "recusados": 0 }` |

- Buscar não tira da fila: o aviso volta até ser confirmado ou recusado.
- O bot confirma depois de gravar no disco. Se o canal falhar, a mensagem espera no bot, cifrada.
- `ids` e `recusados` vêm sempre, e um pode estar vazio.
- Sem a rota, o site responde `404`: o bot mostra no painel e tenta de novo a cada 10 minutos.

## O aviso

```json
{
  "id": "gft_42dae0f28bd3406b87675cce40c750c6",
  "versao": 1,
  "tipo": "GIFT_REDEEMED",
  "criado_em": "2026-12-25T02:10:05.000Z",
  "presente": {
    "id": "prs_e0b640cb6c984b49b4dcf68ec4de02f8",
    "codigo": "RDN-Z85J4DUL",
    "produto": "Hades",
    "produto_id": "prod_1794481478469657583542909282683",
    "opcao_id": "var_abc123",
    "valor_centavos": 2099,
    "moeda": "BRL",
    "link": "https://…",
    "criado_em": "2026-12-25T01:16:38.000Z",
    "de": "João",
    "para": "Pedro"
  },
  "criador": { "nome": "João da Silva", "discord_id": "123456789012345678" },
  "pedido": { "id": "ord_K3x9" },
  "resgate": {
    "em": "2026-12-25T02:10:05.000Z",
    "identificado": true,
    "nome": "Pedro",
    "email": "pedro@exemplo.com",
    "discord_id": "223456789012345678"
  }
}
```

`GIFT_CREATED` tem o mesmo formato, com `resgate` em `null`.

| Campo | Como o bot usa |
|---|---|
| `tipo` | `GIFT_CREATED` ou `GIFT_REDEEMED`: uma mensagem para cada |
| `presente.id` | obrigatório. No máximo uma mensagem de cada tipo por presente |
| `presente.produto` | obrigatório |
| `presente.link` | até 2.300 caracteres, mostrado inteiro. `null` = "o site não informou", sem botão |
| `presente.valor_centavos`, `moeda` | sem valor, a linha não aparece; sem moeda, é real |
| `presente.criado_em`, `resgate.em` | a data de cada mensagem, em Brasília. Obrigatória no tipo dela |
| `presente.codigo`, `de`, `para`, `criador`, `pedido` | podem faltar: a linha não aparece |
| `resgate.identificado` | `false`: o nome sai como "nome do cartão, não confirmado", e o bot ignora e-mail e Discord |
| `presente.produto_id`, `opcao_id` | conferem na loja se o produto é de entrega manual ou automática (veja abaixo) |
| `versao`, `criado_em` | não são usados |

O botão **ABRIR PRESENTE** leva `&equipe=1`, para a equipe olhar sem marcar o presente como aberto. Se o link passar dos 512 caracteres que o Discord aceita num botão, ele responde com o link, só para quem clicou.

## Presentes que abrem um canal de entrega

Um `GIFT_CREATED` de um produto de entrega manual abre um canal na fila dele (Discord Nitro ou Decorações de Perfil), com quem comprou, os entregadores e a administração. Quem comprou escolhe quem recebe, e o atendimento passa para essa pessoa.

- **Qual fila:** pelo nome do produto, com as palavras escolhidas no painel da fila. A fila precisa estar ligada.
- **Entrega automática não abre canal:** o bot confere na loja, por `produto_id` e `opcao_id`. Se for automática, só registra.
- **Quem comprou** é o `criador.discord_id`. Sem ele, o canal fica com a equipe, que identifica a pessoa.
- **O link do presente não vai para o canal de entrega.** Ele continua só no canal privado dos logs de presentes.
- **O mesmo pedido, um canal só:** mande em `pedido.id` o mesmo ID que a compra usa na fila (`NITRO_ORDER_PAID`). Com IDs diferentes, o presente e a compra abrem dois canais.
- **O resgate** (`GIFT_REDEEMED`) entra no histórico do pedido e não muda quem recebe.

## Motivos de recusa

| Motivo | O que está errado |
|---|---|
| `formato` | falta `presente` (ou `resgate`, no `GIFT_REDEEMED`), ou um dos blocos não é um objeto |
| `tipo_invalido` | outro `tipo` |
| `presente_invalido` | `presente.id` ou `presente.produto` vazio, ou `id` com mais de 60 caracteres ou fora de letras, números, `_` e `-` |
| `link_invalido` | não começa com `https://`, tem espaço, parênteses, `<` ou `>`, ou passa de 2.300 caracteres |
| `data_invalida` | falta a data do evento, não é uma data ou está mais de um dia no futuro |
| `valor_invalido` | `valor_centavos` não é um inteiro de 0 a 100000000, ou `moeda` não tem 3 letras maiúsculas |
| `discord_invalido` | um `discord_id` que não é `null` nem tem de 17 a 20 números |

Depois de corrigir, o site manda de novo com outro `id` e o mesmo `presente.id`. Reenviar um presente que já foi para o canal não gera outra mensagem.

Os logs vêm desligados: ligue em **/painel → Configurações → Presentes**. Desligados, o bot não busca, e os avisos esperam no site.
