# Pedido para o chat do site: inscrições da lista de espera

O bot já está pronto para avisar, num canal do Discord só dos administradores, cada pessoa que entra na lista de espera ("AVISAR QUANDO VOLTAR"). Falta o serviço de pedidos (Cloudflare Worker) mandar essas inscrições. Hoje o contrato só traz os totais (`restock/saude`) e quem deve ser avisado quando o produto volta (`restock/pegar`).

**O que fazer:** acrescentar as cinco rotas abaixo ao serviço que já existe, com a tabela de inscrições que ele já usa. Não crie outro serviço, outra lista nem outro segredo, e não mude as rotas atuais.

## Regras gerais

- Mesmo endereço, mesmo `BOT_SEGREDO` e a mesma assinatura das outras rotas `/v1/bot/...` (`webhook-id`, `webhook-timestamp`, `webhook-signature`, sobre `MÉTODO caminho?busca\ncorpo`). Recuse o que vier sem assinatura ou com mais de 5 minutos.
- Erros como nas outras rotas: `{ "erro": "codigo", "mensagem": "texto em português" }`.
- Enquanto uma rota não existir, responda **404**: o bot entende e pergunta de novo a cada 10 minutos.
- O `discord_id` vem da conta vinculada e verificada no site, **nunca** do que a pessoa digitou ou do navegador.

## O objeto `inscricao`

```json
{
  "id": "ins_0f3c9a",
  "ativa": true,
  "criada_em": "2026-03-11T01:05:09Z",
  "discord_id": "700000000000000009",
  "cliente": { "nome": "Nome no site", "email": "cliente@exemplo.com" },
  "produto": { "id": "prod_123", "nome": "Nitro Gaming", "opcao_id": "var_1", "opcao": "1 mês", "link": "https://.../products/nitro?variant=var_1" },
  "posicao": 3,
  "interessados": 12
}
```

| Campo | Regra |
|---|---|
| `id` | Fixo e único por inscrição. Até 60 letras, números, `_` ou `-` |
| `criada_em` | Data e hora da inscrição, em ISO com fuso (UTC). O bot converte para Brasília |
| `discord_id` | Texto, não número. `null` se a pessoa não vinculou o Discord |
| `cliente.nome`, `cliente.email` | `null` se não houver. O e-mail vai completo: o bot mascara no canal e só mostra inteiro ao administrador que clicar em **Ver cliente** |
| `produto.id` | O ID do produto na loja. `opcao_id` e `opcao` são `null` se não houver variação |
| `produto.link` | Página do produto, no domínio da loja |
| `posicao` | Lugar na fila deste produto e opção, a partir de 1. `null` se não houver ordem |
| `interessados` | Quantas inscrições ativas há agora neste produto e opção |
| `ativa` | `false` quando a pessoa saiu, foi removida ou já foi avisada |

## As rotas

### 1. `POST /v1/bot/restock/inscricoes/pegar`

Recebe `{ "limite": 50 }`. Devolve os eventos não confirmados, do mais antigo para o mais novo:

```json
{ "eventos": [
  { "id": "iev_1", "tipo": "INSCRICAO_CRIADA", "inscricao": { "...": "o objeto completo" } },
  { "id": "iev_2", "tipo": "INSCRICAO_ENCERRADA", "inscricao": { "id": "ins_0f3c9a" } }
] }
```

- Grave o evento `INSCRICAO_CRIADA` **na mesma transação** que cria a inscrição.
- Se a pessoa já tem uma inscrição ativa no mesmo produto e opção, não crie outra nem gere evento.
- Só inscrições feitas **a partir da publicação** geram evento: não mande as antigas.
- Sem nada novo, devolva `{ "eventos": [] }`. O bot chama a cada 10 segundos.

### 2. `POST /v1/bot/restock/inscricoes/confirmar`

Recebe `{ "ids": ["iev_1", "iev_2"] }`, os IDs dos **eventos**. Tire-os da fila e devolva `{ "ok": true }`. Confirmar de novo não é erro.

### 3. `GET /v1/bot/restock/inscricoes/lista`

Recebe `?produto_id=...&opcao_id=...&pagina=1&limite=10` (`opcao_id` não vem se não houver opção). Devolve só as ativas, na ordem da fila:

```json
{ "inscricoes": [], "total": 12, "pagina": 1, "paginas": 2 }
```

### 4. `GET /v1/bot/restock/inscricoes/detalhe`

Recebe `?id=ins_0f3c9a`. Devolve `{ "inscricao": { } }`, também das encerradas (`ativa: false`), ou 404 se não existe.

### 5. `POST /v1/bot/restock/inscricoes/remover`

Recebe `{ "id": "ins_0f3c9a", "atendente": { "id": "ID do Discord", "nome": "usuário" } }`. Encerra **só essa** inscrição, guarda quem removeu e devolve `{ "ok": true }`. Se ela não existe ou já saiu, 404. A pessoa não recebe mais o aviso de restock dela.

## Como conferir

1. Entre na lista de espera de um produto esgotado com uma conta que tem o Discord vinculado: o aviso chega no canal em até 15 segundos.
2. Entre de novo no mesmo produto: não chega outra.
3. Entre com uma conta sem Discord: o aviso chega e diz que não há conta vinculada.
4. No aviso, use **Ver lista de espera**, **Ver cliente** e **Remover da lista**, e confira que só essa inscrição saiu do site.
