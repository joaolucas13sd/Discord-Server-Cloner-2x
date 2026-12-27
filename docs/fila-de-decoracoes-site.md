# Fila de entregas das Decorações de Perfil: o que o site manda para o bot

Pedido para o chat do site. O bot já segue este documento (`src/filas/`): cada compra de Decoração de Perfil aprovada abre um canal privado no Discord, com o cliente e os entregadores, e o site fica sabendo de cada mudança.

É igual à [fila do Discord Nitro](fila-de-nitro-site.md), mas é **outra fila**: rotas, eventos, pedidos e canais próprios. Nada muda na do Nitro. O que troca:

| | Discord Nitro | Decorações de Perfil |
|---|---|---|
| Rotas | `/v1/bot/nitro/...` | `/v1/bot/decoracoes/...` |
| Eventos | `NITRO_ORDER_...` | `PROFILE_DECORATION_ORDER_...` |
| `tipo` do item | `discord_nitro` | `profile_decoration` |
| Recusa de outro produto | `nao_e_nitro` | `nao_e_decoracao` |

É a mesma conexão das outras rotas `/v1/bot/...`: mesmo endereço, mesmo `BOT_SEGREDO` e a mesma assinatura. Nada de URL do bot nem de segredo novo: a hospedagem do bot não recebe chamadas de fora, então é ele que busca, a cada 15 segundos.

## O que fazer no site

1. Marcar quais produtos são da categoria Decorações de Perfil. Só o site decide isso.
2. Quando o pagamento de um pedido com uma decoração for aprovado, pôr um aviso `PROFILE_DECORATION_ORDER_PAID` na fila. Um aviso **por pedido**, não por item.
3. Criar as quatro rotas abaixo e **assinar as respostas** delas.
4. Guardar a situação que o bot manda em `decoracoes/status` e mostrar ao cliente e no painel do site.
5. Não marcar a decoração como entregue por conta própria: quem diz é o bot, com `entregue`.

**Compra com Nitro e decoração:** mande um aviso em cada fila, com o mesmo `pedido.id`. Cada um abre o próprio canal, e o `total_centavos` de cada um é só o dos itens dele. A situação também é separada: o Nitro pode estar entregue, e a decoração, não.

## Rotas

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/decoracoes/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/decoracoes/eventos/confirmar` | `{ "ids": ["dce_1"], "recusados": [{ "id": "dce_2", "motivo": "nao_e_decoracao" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/decoracoes/saude` | | `{ "pendentes": 0, "recusados": 0 }` |
| `POST /v1/bot/decoracoes/status` | [uma mudança](#as-mudanças-que-o-bot-conta) | `{ "ok": true }` |

- Pegar não tira da fila: o aviso volta até ser confirmado ou recusado.
- O bot confirma só depois de gravar no disco. `ids` e `recusados` vêm sempre, e um pode estar vazio. Um `id` desconhecido ou já confirmado não é erro.
- Recusado não volta a ser mandado: guarde com o motivo e deixe à vista no site. Depois de corrigir, mande de novo com **outro `id`** e uma **`sequencia` maior**.
- Erros como nas outras rotas: `{ "erro": "...", "mensagem": "..." }`. Sem a rota, `404`: o bot mostra isso no painel dele e tenta de novo a cada 10 minutos.

## As respostas também são assinadas

Como na fila do Nitro. Um aviso falso aqui abriria um canal, então o bot não usa nada de uma resposta `200` sem a assinatura certa.

| Cabeçalho | Valor |
|---|---|
| `webhook-id` | o mesmo `webhook-id` do pedido que o bot fez |
| `webhook-timestamp` | a hora da resposta, em segundos (vale por 5 minutos) |
| `webhook-signature` | `v1,` + base64 do HMAC-SHA256 de `id.timestamp.corpo`, com o `BOT_SEGREDO` |

`corpo` é o texto exato da resposta. No pedido, o que o bot assina continua sendo `MÉTODO caminho?busca\ncorpo`; na resposta é só o corpo. Respostas de erro não precisam de assinatura.

```js
/** A mesma conta que o site já faz para conferir os pedidos do bot. */
async function assinar(segredo, id, momento, conteudo) {
	const texto = new TextEncoder();
	const chave = await crypto.subtle.importKey('raw', texto.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const mac = await crypto.subtle.sign('HMAC', chave, texto.encode(`${id}.${momento}.${conteudo}`));
	return `v1,${btoa(String.fromCharCode(...new Uint8Array(mac)))}`;
}

async function responderAssinado(pedido, segredo, dados) {
	const corpo = JSON.stringify(dados);
	const id = pedido.headers.get('webhook-id');
	const momento = String(Math.floor(Date.now() / 1000));
	return new Response(corpo, {
		headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': momento, 'webhook-signature': await assinar(segredo, id, momento, corpo) },
	});
}
```

Para conferir a conta (este segredo é só de exemplo):

| | |
|---|---|
| segredo | `segredo-de-exemplo-com-mais-de-32-letras` |
| `webhook-id` | `bot_0d9c1f4e-6a2b-4c3d-8e5f-7a6b5c4d3e2f` |
| `webhook-timestamp` | `1798286400` |
| corpo da resposta | `{"eventos":[]}` |
| `webhook-signature` | `v1,2/XxJXcL+C5sK9KosFGMDIlp11AyNvqJPj85kXwJRMc=` |

## O aviso

```json
{
  "id": "dce_a1b2_1",
  "versao": 1,
  "tipo": "PROFILE_DECORATION_ORDER_PAID",
  "criado_em": "2026-12-26T12:00:05.000Z",
  "sequencia": 1,
  "pedido": {
    "id": "AM_b25b4a1b-0000-4000-8000-000000000001",
    "pagamento": "pago",
    "aprovado_em": "2026-12-26T12:00:00.000Z",
    "total_centavos": 1990,
    "moeda": "BRL"
  },
  "cliente": {
    "nome": "Lorena",
    "discord_id": "123456789012345678",
    "vinculado": true
  },
  "itens": [
    {
      "id": "li_1",
      "produto_id": "prod_aurora",
      "produto": "AURORA",
      "opcao": null,
      "quantidade": 1,
      "tipo": "profile_decoration"
    }
  ]
}
```

| Campo | Regra |
|---|---|
| `id` | até 60 letras, números, `_` e `-`. Fixo: o mesmo aviso repetido tem o mesmo `id` |
| `tipo` | `PROFILE_DECORATION_ORDER_PAID`, `PROFILE_DECORATION_ORDER_UPDATED` ou `PROFILE_DECORATION_ORDER_CANCELLED` |
| `sequencia` | inteiro que cresce a cada aviso **do mesmo pedido**. O bot confirma e ignora o que não for maior que o último |
| `pedido.id` | o número que o cliente vê no site, com as mesmas regras do `id`. Aparece inteiro na mensagem; o começo dele vai no nome do canal (`🎨・lorena・AM-b25b4a1b`) |
| `pedido.pagamento` | `pago`, `reembolso_parcial`, `reembolsado`, `cancelado` ou `pago_apos_cancelar` |
| `pedido.aprovado_em` | data ISO em UTC, obrigatória se está pago. É dela que sai o tempo de espera e a ordem da fila |
| `pedido.total_centavos` | o valor **das decorações**, inteiro em centavos. `null` = a linha do total não aparece |
| `pedido.moeda` | três letras maiúsculas; sem ela, `BRL` |
| `cliente.nome` | aparece só enquanto o cliente não conectou o Discord. Pode ser `null` |
| `cliente.discord_id` | só o do login com o Discord no site, nunca um digitado. Texto, não número. `null` se não conectou |
| `cliente.vinculado` | `false` faz o bot ignorar o `discord_id` |
| `itens` | de 1 a 50. Só os que têm `tipo: "profile_decoration"` contam; se mandar os outros, o bot ignora |
| `itens[].produto`, `opcao` | o nome da decoração. O bot escreve o tipo antes, uma vez só: `AURORA` e `Decoração de Perfil: AURORA` aparecem como `1x DECORAÇÃO DE PERFIL - AURORA`. `opcao` pode ser `null`; se vier, aparece no fim: `… - AURORA - 1 ANO` |
| `itens[].quantidade` | inteiro de 1 a 100 |
| `versao`, `criado_em`, `itens[].id`, `produto_id` | não são usados |

Nunca mande e-mail, CPF, telefone, senha nem o conteúdo entregue.

### Quando mandar

| `tipo` | Quando | `pagamento` |
|---|---|---|
| `PROFILE_DECORATION_ORDER_PAID` | o pagamento foi aprovado | `pago` |
| `PROFILE_DECORATION_ORDER_UPDATED` | o cliente conectou, trocou ou desconectou o Discord, houve reembolso em parte ou os itens mudaram | o de agora: `pago`, `reembolso_parcial`, `reembolsado`, `cancelado` ou `pago_apos_cancelar` |
| `PROFILE_DECORATION_ORDER_CANCELLED` | o pedido foi cancelado ou todo reembolsado | `reembolsado`, `cancelado` ou `pago_apos_cancelar` |

O formato é sempre o mesmo, com a situação do pedido **no momento**. Quem comprou sem conectar o Discord também entra na fila: o canal é criado só com a equipe, e o cliente ganha acesso quando chega um `PROFILE_DECORATION_ORDER_UPDATED` com o `discord_id`.

**Na primeira vez:** mande um `PROFILE_DECORATION_ORDER_PAID` só dos pedidos pagos que ainda não foram entregues. Os aprovados mais de 7 dias antes de a fila ser ligada voltam com `pedido_antigo`.

### Motivos de recusa

| Motivo | O que está errado |
|---|---|
| `tipo_invalido` | outro `tipo`. Um evento do Nitro aqui também volta assim: cada fila só aceita os dela |
| `formato` | falta `pedido`, `cliente` ou `itens`, ou um deles não é do tipo certo |
| `pedido_invalido` | `pedido.id` vazio, longo demais ou com outros caracteres, ou `sequencia` que não é um inteiro a partir de 0 |
| `pagamento_invalido` | `pagamento` fora da lista ou que não combina com o `tipo`, ou pago sem `aprovado_em` válido (também mais de um dia no futuro) |
| `pedido_antigo` | aprovado mais de 7 dias antes de a fila ser ligada |
| `discord_invalido` | `discord_id` que não é `null` nem um texto de 17 a 20 números |
| `nao_e_decoracao` | nenhum item com `tipo: "profile_decoration"` |
| `item_invalido` | decoração sem `produto` ou com `quantidade` fora de 1 a 100 |
| `valor_invalido` | `total_centavos` que não é um inteiro de 0 a 100000000, ou `moeda` sem 3 letras maiúsculas |

## As mudanças que o bot conta

`POST /v1/bot/decoracoes/status`, uma por vez e na ordem em que aconteceram:

```json
{
  "id": "dcb_5f0c7f7e-3a53-4d0c-9d43-0a4a4a0a5a11",
  "pedido_id": "AM_b25b4a1b-0000-4000-8000-000000000001",
  "situacao": "entregue",
  "anterior": "em_entrega",
  "em": "2026-12-26T12:40:10.000Z",
  "atendente": { "id": "223456789012345678", "nome": "Edu" },
  "motivo": null,
  "canal": { "id": "323456789012345678", "url": "https://discord.com/channels/423456789012345678/323456789012345678" }
}
```

| `situacao` | O que aconteceu |
|---|---|
| `aguardando` | está na fila, sem entregador |
| `em_atendimento` | um entregador assumiu |
| `em_entrega` | a entrega começou |
| `problema` | algo deu errado; `motivo` diz o quê, escrito pela equipe |
| `entregue` | terminou. `em` é a hora da entrega, e `atendente`, quem entregou |
| `cancelado` | a equipe cancelou, com o `motivo` |

- Com `anterior` igual a `situacao`, o pedido não mudou: o canal acabou de ser criado (ou criado de novo). Guarde o `canal.url` para o botão "Ver entrega" do cliente, e tire o botão quando o pedido for entregue ou cancelado, porque o canal pode ser apagado depois.
- `atendente` é `null` quando não foi uma pessoa. `canal` é `null` se ele ainda não existe. O `motivo` e o `atendente` são para o painel do site: não mostre ao cliente.
- Um pedido entregue ou cancelado pode **voltar** para `aguardando` ou `problema` se a equipe reabrir. Vale sempre a última mudança.
- O mesmo `id` pode chegar duas vezes, se a resposta se perder. Responda `200` nas duas e não repita nada.
- O cancelamento que veio do site não volta como mudança: o site já sabe.
- Cancelar no Discord **não** devolve o dinheiro. O reembolso continua sendo feito no site.

| Resposta do site | O que o bot faz |
|---|---|
| `200` assinada | passa para a próxima |
| `404` com `{ "erro": "pedido_nao_encontrado" }`, `400`, `409`, `410` ou `422` | desiste desta mudança e avisa a equipe nos registros |
| `404` sem esse código | entende que a rota ainda não existe: guarda e tenta a cada 10 minutos |
| `429`, `5xx`, sem resposta ou sem a assinatura certa | guarda e tenta de novo, cada vez com mais espera, com o mesmo `id` |

## O que o bot garante

- **Um canal por pedido nesta fila.** Aviso repetido, fora de ordem ou de um pagamento não aprovado não abre outro. Um cancelamento que chega antes da compra também impede o canal.
- **Só quem precisa vê:** o cliente, os entregadores, os administradores e o bot. Se o cliente trocar de Discord no site, o antigo perde o acesso.
- **Uma fila não depende da outra.** Se uma rota do Nitro falhar, as decorações continuam, e o contrário também.
- **Nada se perde:** os pedidos e as mudanças ficam no disco. Com o Discord ou o site fora do ar, o bot continua de onde parou.

## Como testar

1. No bot: **/painel → Decorações de Perfil → Ligar**. A tela mostra se o site já responde às rotas.
2. No site, um pedido de teste com o seu Discord: o canal aparece em até 20 segundos, e o site recebe `aguardando` com o `canal`.
3. **Já foi Entregue** no canal: o site recebe `entregue`.
4. O mesmo aviso outra vez: nenhum canal novo.
5. Uma resposta sem assinatura: o painel do bot mostra que não usou nada dela.

A fila vem desligada. Desligada, o bot não busca, e os avisos esperam no site.
