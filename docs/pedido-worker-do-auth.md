# Pedido para o outro Claude: publicar o Worker do Auth na Cloudflare

O bot da loja ganhou o **Auth**: a verificação das contas com o login oficial do Discord. A parte dele que fica na Cloudflare está pronta, no arquivo `worker.js`. Falta publicar.

**Não é um Worker novo.** É a versão 4 do `discord-server-cloner-2x`, que está no ar na versão 3 e recebe as encomendas, a raspadinha e a roleta. O bot fala com um Worker só, com um segredo só, então o login precisa ficar nele.

- **Endereço:** `https://discord-server-cloner-2x.reidosnitros.workers.dev`
- **Trabalho:** trocar **só o código**. Banco, segredos, variáveis e endereço continuam os mesmos.

## O que fazer

1. Anote o ID da versão que está no ar, para poder voltar.
2. Baixe o código que está no ar e compare com a versão 3 (link abaixo). Se ele tiver alguma rota ou regra que não está nem na 3 nem na 4, **pare e mostre a diferença ao dono da loja**: ela se perderia na troca.
3. Troque o código pelo `worker.js` que veio junto com este pedido.
4. Confira as respostas da [tabela](#como-conferir).
5. Responda as [perguntas do fim](#o-que-me-responder).

## O arquivo

| | |
|---|---|
| Código novo (versão 4) | [`worker.js`](https://raw.githubusercontent.com/joaolucas13sd/Discord-Server-Cloner-2x/8b709ca9e68d47a3f92cc8c6dc6454418df4eae1/tools/worker-pedidos/worker.js) |
| SHA-256 dele | `b5ca8b225d1662b132295a1903b5fbfc769181082bcdfac5c2d090808eefa645` |
| Para comparar com o que está no ar (versão 3) | [`worker.js` antigo](https://raw.githubusercontent.com/joaolucas13sd/Discord-Server-Cloner-2x/b2881eb02f82e9502eeed10e836781d8f83d04c0/tools/worker-pedidos/worker.js) |

É um módulo só, sem dependências e sem etapa de build. Publique como está: o bot depende das rotas e das assinaturas exatamente assim.

## O que não pode mudar

- **O nome e o endereço** do Worker: o formulário do site e o bot usam os dois.
- **O banco D1** ligado com o nome `DB`. É o mesmo de hoje. As tabelas novas (`auth` e `textos`) aparecem sozinhas no primeiro uso. Com outro banco, a fila começaria vazia, e o que o bot ainda não buscou se perderia.
- **Os segredos** `SEGREDO_BOT` e, se existirem, `DISCORD_WEBHOOK` e `SEGREDO_SITE`. O `SEGREDO_BOT` é o mesmo que está guardado no bot: trocar derruba as encomendas.
- **As variáveis** `ALLOWED_ORIGINS` e `LOJA`, se existirem.
- **O Worker `pedidos-loja`:** é outro serviço. Não mexa nele.

Não precisa de nenhum segredo novo. Não peça, não mostre e não escreva o valor de nenhum segredo no chat.

## Como publicar

Use o caminho que você tiver.

### Pelo terminal, com o wrangler

Primeiro, veja como está hoje:

```bash
npx wrangler deployments list --name discord-server-cloner-2x
npx wrangler versions view ID_DA_VERSAO --name discord-server-cloner-2x
```

O segundo comando mostra o ID do banco, a data de compatibilidade, as variáveis e o nome dos segredos (nunca o valor). Numa pasta só para isto, ponha o `worker.js` e este `wrangler.toml`, com os valores que apareceram:

```toml
name = "discord-server-cloner-2x"
main = "worker.js"
compatibility_date = "A_DATA_QUE_ESTÁ_NO_AR"
workers_dev = true
preview_urls = false
keep_vars = true            # sem isto, as variáveis do painel são apagadas

[[d1_databases]]
binding = "DB"
database_name = "NOME_DO_BANCO_QUE_JÁ_EXISTE"
database_id = "ID_DO_BANCO_QUE_JÁ_EXISTE"

[triggers]
crons = ["23 * * * *"]      # a limpeza de hora em hora
```

```bash
npx wrangler deploy --strict
```

- **Confira o `database_id` à mão antes de publicar.** Sem ele, e com um nome diferente do banco atual, o wrangler cria um banco vazio e liga no lugar do certo, sem perguntar.
- O `--strict` recusa a publicação se a configuração do arquivo for diferente da que está no ar, e mostra a diferença. Acerte o arquivo e repita. Ele **não** percebe um banco trocado.
- Uma ligação que está no Worker e não está no arquivo é retirada. Se o segundo comando mostrar mais alguma, copie para o arquivo. Os segredos ficam, e as variáveis também, por causa do `keep_vars`.

### Pela API, ou por um conector da Cloudflare que faça chamadas livres

São as mesmas duas chamadas que o wrangler faz:

1. `POST /accounts/{conta}/workers/scripts/discord-server-cloner-2x/versions`, em `multipart/form-data`, com o arquivo na parte `worker.js` (tipo `application/javascript+module`) e isto na parte `metadata`:

```json
{
  "main_module": "worker.js",
  "compatibility_date": "A_DATA_QUE_ESTÁ_NO_AR",
  "bindings": [{ "type": "inherit", "name": "DB" }],
  "keep_bindings": ["secret_text", "secret_key", "plain_text", "json"]
}
```

2. `POST /accounts/{conta}/workers/scripts/discord-server-cloner-2x/deployments`, com o ID que voltou: `{ "strategy": "percentage", "versions": [{ "version_id": "ID_DA_VERSAO_NOVA", "percentage": 100 }] }`.

### Sem acesso à conta da Cloudflare

Guie o dono da loja pelo painel, um passo por mensagem: [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → `discord-server-cloner-2x` → **Edit code** → apagar tudo → colar o `worker.js` inteiro → **Deploy**. Assim o banco, os segredos e as variáveis nem são tocados.

### A limpeza de hora em hora

O `wrangler.toml` acima já cria o agendamento. Pelos outros dois caminhos, veja em **Settings → Triggers → Cron Triggers** se existe `23 * * * *`, e crie se não existir. Ele apaga os logins e os pedidos que o bot já leu.

### O Worker está ligado ao GitHub?

Veja em **Settings → Builds**. Se houver um repositório ligado, cada mudança na branch dele publica o código de lá por cima deste. Nesse caso, não desligue nada sozinho: diga qual é o repositório e a branch no fim.

## Como conferir

Nenhuma destas chamadas cria pedido nem avisa a equipe. Se ainda aparecer a versão 3, espere um minuto e repita.

| Chamada | Resposta certa |
|---|---|
| `GET /v1/saude` | `200` e `{"ok":true,"servico":"pedidos","versao":4,"pronto":true,"auth":true,"compras_assinadas":false}` |
| `GET /auth/contingencia` | `200`, uma página com o título "Nenhuma mudança de servidor agora" |
| `GET /auth/retorno` | `400`, uma página com o título "Esse link não vale" (é o certo: faltou o link assinado) |
| `GET /v1/bot/auth`, sem segredo | `401`, "Segredo do bot ausente ou errado." |
| `GET /v1/bot/fila`, sem segredo | `401`, igual a hoje |
| `GET /` | `405`, "Use POST.", igual a hoje |
| `POST /` com `Origin: https://outro.site` e corpo `{}` | `403`, "Origem não permitida.", igual a hoje |

**Se `pronto` ou `auth` vier `false`, o Worker perdeu o banco ou o segredo, e as encomendas param de chegar ao bot.** Volte para a versão anterior na hora e só depois procure o motivo.

## Como voltar atrás

- **Terminal:** `npx wrangler rollback ID_DA_VERSAO_ANTERIOR --name discord-server-cloner-2x -y`
- **Painel:** o Worker → **Deployments** → os três pontos da versão anterior → **Rollback**

A versão 3 funciona normalmente com o banco que a 4 já usou.

## O que não é com você

- **O portal do Discord e o Client Secret.** Quem cadastra o endereço de retorno e cola o segredo é o dono da loja, direto no painel do bot. O Client Secret **nunca** vai para a Cloudflare nem para o chat.
- **O site e o bot.** Nada muda neles. O bot percebe a versão nova sozinho, em até 10 minutos.

## O que já foi testado

No motor da Cloudflare (`workerd`), num computador de teste, saindo da versão 3 para a 4 com o mesmo banco: o pedido feito na 3 continuou na fila, a numeração seguiu, o login foi até o fim e voltar para a 3 funcionou. As rotas que já existiam respondem igual. O Worker que está no ar responde como a versão 3 em todas as chamadas que não criam pedido. O login com o Discord de verdade só dá para testar depois da publicação.

## O que me responder

1. A resposta inteira de `/v1/saude`.
2. Por qual caminho publicou, e o ID da versão anterior.
3. Se o código que estava no ar era igual à versão 3, ou o que tinha de diferente.
4. Se o Worker está ligado a um repositório do GitHub, e qual é a branch.
