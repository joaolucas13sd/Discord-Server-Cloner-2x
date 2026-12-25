# Logs de presentes: o que o site manda para o bot

O bot já segue este documento (`src/presentes/`). Funciona igual à [administração de streamings](streamings-site.md): a mesma conexão, a mesma assinatura e o mesmo `BOT_SEGREDO`. Não há segredo, bot nem servidor novo. Enquanto o site não tiver as rotas, elas respondem `404`: o bot mostra isso no painel e tenta de novo a cada 10 minutos.

## Rotas

O bot busca a cada minuto. Todas com a assinatura de `/v1/bot/...`. Erros como nas outras rotas: `{ "erro": "...", "mensagem": "..." }`.

### `POST /v1/bot/presentes/eventos/pegar`

Pedido: `{ "limite": 10 }`. Resposta: até 10 avisos não confirmados, **do mais antigo para o mais novo**: `{ "eventos": [ ] }`. Pegar não tira da fila: o aviso volta até ser confirmado ou recusado.

### `POST /v1/bot/presentes/eventos/confirmar`

```json
{
  "ids": ["gft_a1b2"],
  "recusados": [{ "id": "gft_c3d4", "motivo": "link_invalido" }]
}
```

Resposta: `{ "confirmados": 1, "recusados": 1 }`. As duas listas vêm sempre, e uma pode estar vazia. Um `id` desconhecido ou já confirmado não é erro.

- **`ids`**: o bot gravou no disco. O aviso sai da fila.
- **`recusados`**: o bot não consegue usar o aviso como ele está. Tire da fila, guarde com o motivo e deixe à vista no site. Depois de corrigir, mande de novo com **outro `id`**.
- **Nenhuma das duas**: o aviso continua na fila.

| Motivo | O que está errado |
|---|---|
| `formato` | falta `presente`, ou `presente` ou `cliente` não é um objeto |
| `tipo_invalido` | `tipo` não é `GIFT_CREATED` nem `GIFT_REDEEMED` |
| `presente_invalido` | `presente.id` ou `presente.produto` vazio ou fora do formato |
| `link_invalido` | o link não começa com `https://`, tem espaço, parênteses ou mais de 512 caracteres; ou falta na criação |
| `data_invalida` | falta a data do evento, não é uma data ou está no futuro |
| `valor_invalido` | `valor_centavos` não é um inteiro de 0 a 100000000 |
| `discord_invalido` | `cliente.discord_id` não é `null` nem um ID de 17 a 20 números |

### `GET /v1/bot/presentes/saude`

Para o painel do bot: `{ "pendentes": 0, "recusados": 0 }`.

## Os avisos

### `GIFT_CREATED`

```json
{
  "id": "gft_a1b2",
  "versao": 1,
  "tipo": "GIFT_CREATED",
  "criado_em": "2026-12-25T13:00:00.000Z",
  "presente": {
    "id": "gift_K3x9",
    "produto": "Nitro Gaming 1 mês",
    "link": "https://…",
    "valor_centavos": 1990,
    "criado_por": "João",
    "criado_em": "2026-12-25T13:00:00.000Z",
    "resgatado_em": null
  },
  "cliente": null
}
```

### `GIFT_REDEEMED`

O mesmo formato, com `resgatado_em` e o cliente que resgatou:

```json
{
  "id": "gft_c3d4",
  "versao": 1,
  "tipo": "GIFT_REDEEMED",
  "criado_em": "2026-12-25T14:10:00.000Z",
  "presente": {
    "id": "gift_K3x9",
    "produto": "Nitro Gaming 1 mês",
    "link": "https://…",
    "valor_centavos": 1990,
    "criado_por": "João",
    "criado_em": "2026-12-25T13:00:00.000Z",
    "resgatado_em": "2026-12-25T14:10:00.000Z"
  },
  "cliente": {
    "nome": "Maria",
    "email": "cliente@exemplo.com",
    "discord_id": "123456789012345678"
  }
}
```

| Campo | Tipo | Pode ser `null`? | Observação |
|---|---|---|---|
| `id` | texto, até 60: letras, números, `_` e `-` | não | do aviso; o mesmo aviso repetido tem o mesmo `id` |
| `tipo` | texto | não | `GIFT_CREATED` ou `GIFT_REDEEMED` |
| `presente.id` | texto, até 60: letras, números, `_` e `-` | não | o mesmo na criação e no resgate. **Nunca** o código que resgata |
| `presente.produto` | texto, até 200 | não | mais de um: escreva todos no mesmo texto |
| `presente.link` | texto `https://…` | só no resgate | o link original, que o botão **ABRIR PRESENTE** abre |
| `presente.valor_centavos` | inteiro | sim | R$ 19,90 = `1990` |
| `presente.criado_por` | texto | sim | nome de quem criou |
| `presente.criado_em` | data ISO em UTC | só no resgate | |
| `presente.resgatado_em` | data ISO em UTC | só na criação | |
| `cliente.nome`, `cliente.email` | texto | sim | |
| `cliente.discord_id` | texto | sim | só o do vínculo por OAuth2, nunca um digitado |

Nunca mande senha, CPF, telefone nem o produto entregue.

## Regras

- Crie o `GIFT_CREATED` só depois que o presente foi gravado, e o `GIFT_REDEEMED` só depois que o resgate deu certo. Uma tentativa com erro não gera aviso.
- Crie o aviso junto com a mudança do presente (na mesma transação), para um não existir sem o outro.
- Mande só o que o site sabe. O que faltar vai como `null`: o bot não inventa.
- Cada presente é resgatado **uma vez**. O bot posta no máximo uma mensagem de criação e uma de resgate por `presente.id`, mesmo que chegue outro aviso.
- Não mande os presentes antigos: só os criados e resgatados a partir de agora.

Os logs vêm desligados. Quem cuida do bot liga em **/painel → Configurações → Presentes**. Desligados, o bot não busca, e os avisos esperam na fila do site.
