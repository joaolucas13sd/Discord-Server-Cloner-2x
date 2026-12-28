# Compras de Robux: o que o site manda para o bot

Pedido para o chat do site. O bot já segue este documento (`src/robux/`): cada compra de Robux aprovada vira uma mensagem no Discord, com a skin do cliente. Uma compra para várias contas do Roblox vira uma mensagem para cada conta.

Hoje ele já faz isso com os eventos de Robux dos Pedidos do site, que trazem uma conta por pedido. O aviso daqui traz a compra inteira: todas as contas, quantos Robux foram para cada uma, o jeito de pagar e a skin.

É a mesma conexão da [administração de streamings](streamings-site.md): mesmo endereço, mesmo `BOT_SEGREDO` e a mesma assinatura das rotas `/v1/bot/...`. Nada de URL do bot nem de segredo novo: a hospedagem do bot não recebe chamadas de fora, então é ele que busca, a cada 15 segundos.

## O que fazer no site

1. Quando o pagamento de um pedido de Robux for **aprovado**, pôr um aviso `robux.purchase.approved` na fila. Um aviso **por compra**, com todas as contas dela, e não um por conta.
2. Criar as três rotas abaixo e **assinar as respostas** delas.
3. Mandar só as compras aprovadas daqui em diante. O bot guarda sem mensagem as aprovadas há mais de 3 dias.
4. Continuar mandando os eventos de Robux de hoje, sem mudar nada: é por eles que o bot sabe da entrega.

## Rotas

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/robux/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/robux/eventos/confirmar` | `{ "ids": ["rbx_1"], "recusados": [{ "id": "rbx_2", "motivo": "valor_invalido" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/robux/saude` | | `{ "pendentes": 0, "recusados": 0 }` |

- Pegar não tira da fila: o aviso volta até ser confirmado ou recusado.
- O bot confirma só depois de gravar no banco dele. `ids` e `recusados` vêm sempre, e um pode estar vazio. Um `id` desconhecido ou já confirmado não é erro.
- Recusado não volta a ser mandado: guarde com o motivo e deixe à vista no site. Depois de corrigir, mande de novo com **outro `id`** e o mesmo `pedido.id`.
- As três respostas são assinadas como as da fila do Nitro: a conta, o código e um exemplo para conferir estão em [As respostas também são assinadas](fila-de-nitro-site.md#as-respostas-também-são-assinadas). Sem a assinatura certa, o bot não usa nada da resposta.
- Sem a rota, `404`: o bot continua com os Pedidos do site e tenta de novo a cada 10 minutos.

## O aviso

```json
{
  "id": "rbx_a1b2c3",
  "versao": 1,
  "tipo": "robux.purchase.approved",
  "criado_em": "2026-12-28T18:30:05.000Z",
  "teste": false,
  "pedido": {
    "id": "ord_K3x9",
    "numero": "ROBLOX-0012",
    "pagamento": "pago",
    "metodo": "pix",
    "metodo_entrega": "plus",
    "total_centavos": 8300,
    "moeda": "BRL",
    "aprovado_em": "2026-12-28T18:30:00.000Z"
  },
  "cliente": { "nome": "Lorena", "discord_id": "123456789012345678" },
  "contas": [
    {
      "user_id": 123456,
      "usuario": "lorena_rbx",
      "nome_de_exibicao": "Lorena",
      "avatar_url": "https://tr.rbxcdn.com/…/420/420/Avatar/Png/noFilter",
      "headshot_url": "https://tr.rbxcdn.com/…/420/420/AvatarHeadshot/Png/noFilter",
      "perfil_url": "https://www.roblox.com/users/123456/profile",
      "robux": 1000,
      "valor_centavos": 4150,
      "numero": "ROBLOX-0012"
    }
  ]
}
```

| Campo | Como o bot usa |
|---|---|
| `id` | obrigatório, até 60 letras, números, `_` e `-`. O mesmo `id` nunca vale duas vezes |
| `pedido.id` | obrigatório: o ID do pedido na loja, **o mesmo `id_loja`** dos eventos de hoje. É ele que impede uma compra de aparecer duas vezes |
| `pedido.numero` | pode faltar. Aparece na mensagem; sem ele, aparece o `pedido.id` |
| `pedido.pagamento` | sempre `pago` |
| `pedido.aprovado_em` | obrigatório: a data que aparece na mensagem |
| `pedido.metodo` | `pix`, por exemplo. Sem ele, o bot procura na loja |
| `pedido.metodo_entrega` | `plus`, `grupo`, `gamepass` ou `manual` viram "Via Plus", "Via Grupo", "Via Gamepass" e "Manual". Outro aparece como veio |
| `pedido.total_centavos` | pode faltar: o bot soma as contas |
| `pedido.moeda` | três letras maiúsculas. Sem ela, é real |
| `cliente.nome` | pode faltar. Aparece só em canal privado |
| `cliente.discord_id` | `null` se o site não souber. Mande só o Discord que o cliente **conectou no site**, nunca um digitado: é por ele que a pessoa vê a própria compra no Kiro |
| `contas` | de 1 a 25 |
| `contas[].user_id`, `usuario` | pelo menos um dos dois. O `user_id` é quem manda: se no Roblox ele for de outra pessoa, a mensagem mostra o nome certo e avisa |
| `contas[].robux` | obrigatório, inteiro, maior que zero |
| `contas[].valor_centavos` | pode faltar |
| `contas[].numero` | o número desta conta nos eventos de hoje, se cada conta tem o seu. É assim que a entrega de uma não vale para as outras |
| `contas[].avatar_url`, `headshot_url` | a imagem do corpo inteiro e a do rosto. Só valem de `https://….rbxcdn.com/`; com `null` ou com outro endereço, o bot procura a skin na API do Roblox |
| `contas[].perfil_url` | não é usado: o botão **Ver Perfil** sai do `user_id` |
| `teste` | `true`: a mensagem diz que é um teste, não conta nos totais e some do banco em 7 dias |
| `versao`, `criado_em` | não são usados |

As imagens vêm destas duas rotas públicas do Roblox, sem chave: `https://thumbnails.roblox.com/v1/users/avatar?userIds=123456&size=420x420&format=Png&isCircular=false` e a mesma com `avatar-headshot` no lugar de `avatar`. Use o `imageUrl` quando o `state` for `Completed`; se não vier, mande `null` e não segure o aviso.

## Motivos de recusa

| Motivo | O que está errado |
|---|---|
| `tipo_invalido` | outro `tipo` |
| `formato` | falta `pedido` ou `contas`, ou um dos blocos não é o que devia |
| `pedido_invalido` | `pedido.id` vazio, com mais de 60 caracteres ou fora de letras, números, `_` e `-`; ou `numero` fora do formato `ROBLOX-0012` |
| `pagamento_invalido` | `pagamento` diferente de `pago` |
| `data_invalida` | falta `aprovado_em`, não é uma data ou está mais de um dia no futuro |
| `valor_invalido` | `robux` não é um inteiro de 1 a 100000000, um valor em centavos não é um inteiro de 0 a 100000000, ou `moeda` não tem 3 letras maiúsculas |
| `discord_invalido` | um `discord_id` que não é `null` nem tem de 17 a 20 números |
| `contas_invalidas` | nenhuma conta ou mais de 25, uma conta sem `user_id` e sem `usuario`, ou um deles fora do formato |

Uma conta errada recusa o aviso inteiro: nenhuma conta fica sem mensagem sem ninguém saber.

## Pagamento e entrega

Este aviso só diz que o pagamento foi aprovado: no bot, a compra nasce **esperando a entrega**. O que muda a entrega é o `ROBUX_DELIVERY_UPDATED` de hoje, com `em_entrega`, `entregue`, `cancelado` ou `reembolsado`. Uma compra reembolsada ganha um aviso na mensagem que já saiu.

## O que o bot garante

- Uma mensagem por conta, uma vez só, mesmo que o aviso venha repetido, com outro `id` ou junto com os eventos de hoje, em qualquer ordem. Se a compra chega primeiro pelos eventos de hoje, ele espera 10 minutos por este aviso antes de mandar a mensagem com o que tem.
- Se ele cair no meio de um envio, procura a mensagem no canal antes de mandar outra.
- Se a skin não carregar, a mensagem sai assim mesmo, e ele volta depois para colocar.
- Num canal que todo mundo vê, a mensagem sai sem o cliente e sem o número do pedido.

## Como testar

1. No bot, ligue em **/painel → Configurações → Compras de Robux**. Antes disso ele não busca, e os avisos esperam no site.
2. Ponha na fila um aviso com `"teste": true`, outro `pedido.id` e uma conta que existe no Roblox. A mensagem sai em até 15 segundos, dizendo que é um teste.
3. Mande o mesmo aviso de novo, com outro `id`: nenhuma mensagem nova.
4. Mande um com `"pagamento": "pendente"`: ele volta em `recusados`, com `pagamento_invalido`.
5. No painel do bot, **Avisos do site** mostra cada um e o que ele fez.
