# Kiro Points: integração do site

Documento para quem desenvolve o site (reidosnitros.com.br). Explica como o site informa ao bot qual conta do Discord pertence a cada conta da loja, para o cliente ganhar **Kiro Points** pelas compras.

## Resumo

- **O site não manda compras.** O bot lê os pedidos direto na API da Ereemby (`GET /api/v2/orders`), credita 100 pontos por compra aprovada e tira os pontos se a compra for reembolsada. Nada de compra, valor ou pedido passa pelo site.
- **O site só manda o vínculo:** "a conta da loja com o e-mail X é da conta do Discord Y". Ele faz isso depois do **login com o Discord (OAuth2)** do cliente.
- **Para onde:** para a **API de vínculos**, um Cloudflare Worker (pasta `tools/kiro-points-api` deste repositório). A hospedagem do bot (Discloud) não recebe requisições de fora, então o site manda o vínculo para o Worker e o bot busca as mudanças lá a cada leitura (a cada 2 minutos, por padrão).
- **Quando o vínculo é usado:** o bot olha nesta ordem:
  1. o `customer.discord_id` do próprio pedido na Ereemby;
  2. a conta do Discord ligada ao cliente na Ereemby (se a chave da loja tiver a permissão `customers:read`);
  3. o vínculo mandado pelo site.

  Se a loja já liga o Discord do cliente sozinha, o vínculo do site é só uma garantia a mais. Mesmo assim, recomendamos mandar.
- **As compras que estavam esperando o vínculo** (pagas depois que os pontos foram ligados, mas sem Discord) ganham os pontos assim que o bot lê o vínculo, se ele chegar em até 90 dias (o dono do bot pode mudar esse prazo). O cliente recebe uma DM.

## Fluxo

```
Cliente logado no site
  → clica em "Ligar meu Discord"
  → Discord OAuth2 (escopo identify; email é opcional)
  → callback no BACKEND do site: troca o code pelo access_token
  → backend chama POST /v1/vinculos no Worker (assinado com HMAC)
  → Worker confere o token no Discord (GET /users/@me) e guarda o vínculo
  → o bot lê o vínculo (GET /v1/bot/mudancas) e dá os pontos das compras que esperavam
```

> **Tudo do lado do servidor.** O segredo `KIRO_SEGREDO_SITE` nunca pode ir para o navegador, para o app nem para o repositório. O navegador só fala com o backend do site.

### Login com o Discord (OAuth2)

Use o fluxo *authorization code* padrão do Discord:

1. Redirecione o cliente para
   `https://discord.com/oauth2/authorize?client_id=<DISCORD_CLIENT_ID>&response_type=code&redirect_uri=<DISCORD_REDIRECT_URI codificada>&scope=identify%20email&state=<valor aleatório guardado na sessão>`
   - O escopo `identify` é obrigatório (é o que dá o ID da conta). O `email` é opcional: com ele, o Worker anota se o e-mail do Discord é o mesmo da loja. Isso não bloqueia nada.
   - Confira o `state` na volta (proteção contra CSRF).
2. No callback, troque o `code` por um `access_token` com `POST https://discord.com/api/v10/oauth2/token` (`grant_type=authorization_code`, `code`, `redirect_uri`, e o `client_id`/`client_secret` do aplicativo).
3. Mande esse `access_token` para o Worker em `POST /v1/vinculos`. Ele é usado uma vez, para descobrir o ID da conta, e **não é guardado** nem registrado.

O aplicativo do OAuth2 pode ser o mesmo do bot (Discord Developer Portal → OAuth2 → adicione a `DISCORD_REDIRECT_URI` em *Redirects*) ou outro aplicativo só do site.

## Variáveis de ambiente do site

| Variável | Exemplo | O que é |
| --- | --- | --- |
| `KIRO_API_URL` | `https://kiro-points-api.sua-conta.workers.dev` | Endereço do Worker (sem barra no fim). |
| `KIRO_SEGREDO_SITE` | *(48+ caracteres aleatórios)* | Segredo do site. O dono do bot passa por um canal seguro. Não é o mesmo segredo do bot. |
| `DISCORD_CLIENT_ID` | `123456789012345678` | ID do aplicativo do OAuth2. |
| `DISCORD_CLIENT_SECRET` | *(do Developer Portal)* | Segredo do OAuth2. Só no servidor. |
| `DISCORD_REDIRECT_URI` | `https://reidosnitros.com.br/discord/callback` | Precisa estar cadastrada no Developer Portal. |

## Autenticação: assinatura HMAC

Toda chamada do site (`/v1/vinculos`, `/v1/vinculos/consulta`, `/v1/vinculos/remover`) leva estes cabeçalhos:

| Cabeçalho | Valor |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Kiro-Timestamp` | Horário Unix **em segundos** (ex.: `1765900000`). Aceito até 5 minutos de diferença do relógio do Worker. |
| `X-Kiro-Nonce` | Valor aleatório **novo a cada requisição**, de 16 a 64 caracteres (`A-Z a-z 0-9 - _`). Um nonce repetido é recusado. |
| `X-Kiro-Assinatura` | `sha256=<hex>`: o HMAC-SHA256 da mensagem abaixo, com a chave `KIRO_SEGREDO_SITE`. |

A mensagem assinada é a junção, separada por `\n` (quebra de linha):

```
<timestamp>\n<nonce>\n<MÉTODO>\n<caminho com a query>\n<corpo exato>
```

Exemplo: `1765900000\nq7Hk2...\nPOST\n/v1/vinculos\n{"email":"cliente@exemplo.com","discord_access_token":"..."}`

- O corpo assinado precisa ser **exatamente** o texto enviado (gere o JSON uma vez, assine e mande essa mesma string).
- O caminho é só o path (e a query, se houver), sem o domínio: `/v1/vinculos`.
- Mantenha o relógio do servidor certo (NTP).
- Limite de corpo: 8 KB.

### Exemplo em Node.js (18 ou mais)

```js
import { createHmac, randomBytes } from 'node:crypto';

const API = process.env.KIRO_API_URL;          // https://kiro-points-api.sua-conta.workers.dev
const SEGREDO = process.env.KIRO_SEGREDO_SITE; // nunca no navegador

/** Chama a API de vínculos com a assinatura. Devolve { status, json }. */
export async function chamarKiro(caminho, dados) {
	const corpo = JSON.stringify(dados);
	const ts = String(Math.floor(Date.now() / 1000));
	const nonce = randomBytes(16).toString('hex'); // 32 caracteres
	const assinatura = createHmac('sha256', SEGREDO).update(`${ts}\n${nonce}\nPOST\n${caminho}\n${corpo}`).digest('hex');
	const r = await fetch(API + caminho, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-kiro-timestamp': ts,
			'x-kiro-nonce': nonce,
			'x-kiro-assinatura': `sha256=${assinatura}`,
		},
		body: corpo,
		signal: AbortSignal.timeout(15_000),
	});
	return { status: r.status, json: await r.json().catch(() => null) };
}

// No callback do OAuth2, depois de trocar o code pelo access_token:
const { status, json } = await chamarKiro('/v1/vinculos', {
	email: clienteLogado.email,            // e-mail da conta da LOJA
	discord_access_token: tokenDoDiscord,  // o access_token do OAuth2
	ereemby_cliente_id: clienteLogado.id,  // opcional: o ID do cliente na Ereemby (cus_...)
});
```

### Exemplo em Python

```python
import hashlib, hmac, json, os, secrets, time
import requests

API = os.environ["KIRO_API_URL"]
SEGREDO = os.environ["KIRO_SEGREDO_SITE"].encode()

def chamar_kiro(caminho, dados):
    corpo = json.dumps(dados, separators=(",", ":"))
    ts = str(int(time.time()))
    nonce = secrets.token_hex(16)
    mensagem = f"{ts}\n{nonce}\nPOST\n{caminho}\n{corpo}".encode()
    assinatura = hmac.new(SEGREDO, mensagem, hashlib.sha256).hexdigest()
    r = requests.post(API + caminho, data=corpo.encode(), timeout=15, headers={
        "content-type": "application/json",
        "x-kiro-timestamp": ts,
        "x-kiro-nonce": nonce,
        "x-kiro-assinatura": "sha256=" + assinatura,
    })
    return r.status_code, r.json()
```

## Rotas

Base: `KIRO_API_URL`. Todas as respostas são JSON, com `"ok": true` ou `"ok": false`. Nos erros vêm também `"erro"` (código) e `"mensagem"` (texto).

### `POST /v1/vinculos`: criar ou atualizar um vínculo

Corpo:

| Campo | Obrigatório | Descrição |
| --- | --- | --- |
| `email` | sim | E-mail da conta da **loja** (Ereemby). O Worker passa para minúsculas, tira os espaços das pontas e guarda só um hash. |
| `discord_access_token` | sim* | O `access_token` do login com o Discord (escopo `identify`). É a prova de que o cliente é dono da conta do Discord. |
| `ereemby_cliente_id` | não | ID do cliente na Ereemby (`cus_...`), se o site souber. |
| `discord_id` | não | ID da conta do Discord. Se vier junto com o token, precisa ser o dono do token. |
| `substituir` | não | `true` para trocar um vínculo que já existe (veja "Contas já vinculadas"). |

\* O Worker exige o token, a não ser que o dono do bot desligue isso (`KIRO_EXIGIR_TOKEN_DISCORD="0"`). Aí o site pode mandar só o `discord_id`, mas sem prova da conta. Não recomendado.

Exemplo:

```json
{
  "email": "cliente@exemplo.com",
  "discord_access_token": "abcDEF123...",
  "ereemby_cliente_id": "cus_8f3k2"
}
```

Resposta `201` (criado) ou `200` (`atualizado`, `inalterado` ou `substituido`):

```json
{
  "ok": true,
  "status": "criado",
  "vinculo": {
    "discord_id": "123456789012345678",
    "ereemby_cliente_id": "cus_8f3k2",
    "verificacao": "oauth2",
    "email_discord_confere": true,
    "criado_em": "2026-12-17T12:00:00.000Z",
    "atualizado_em": "2026-12-17T12:00:00.000Z"
  }
}
```

- `verificacao`: `oauth2` quando o Discord foi provado pelo token; `site` quando veio só o `discord_id`. Um vínculo `oauth2` nunca volta a ser `site`.
- `email_discord_confere`: `true` ou `false` se o token tinha o escopo `email`, ou `null` sem ele. É só informativo.
- Mandar o mesmo vínculo de novo é seguro (idempotente): volta `inalterado`.

### `POST /v1/vinculos/consulta`: ver um vínculo

Corpo: `{ "email": "cliente@exemplo.com" }` **ou** `{ "discord_id": "123456789012345678" }` (só um dos dois).

- `200`: `{ "ok": true, "vinculo": { ... } }` (mesmo formato de cima).
- `404`: `{ "ok": false, "erro": "nao_encontrado", ... }`.

Use para mostrar na página da conta se o Discord já está ligado.

### `POST /v1/vinculos/remover`: desfazer um vínculo

Corpo: `{ "email": "..." }` **ou** `{ "discord_id": "..." }`.

- `200`: `{ "ok": true, "status": "removido", "vinculo": { ... } }`.
- `404`: nenhum vínculo.

Use quando o cliente clicar em "Desligar meu Discord".

### `GET /v1/saude`

Sem autenticação. `200 {"ok": true, "versao": 1}`. Serve para conferir se o endereço está certo.

### Rotas do bot (não use no site)

`GET /v1/bot/mudancas` e `POST /v1/bot/confirmar` são só do bot, com outro segredo (`KIRO_SEGREDO_BOT`).

## Contas já vinculadas

Cada e-mail da loja fica com **uma** conta do Discord, e cada conta do Discord com **um** e-mail.

- O mesmo cliente ligando de novo a mesma conta: volta `200 inalterado` (ou `atualizado`, se veio um dado novo como o `ereemby_cliente_id`).
- **`409 email_ja_vinculado`**: o e-mail da loja já está ligado a **outra** conta do Discord.
- **`409 discord_ja_vinculado`**: essa conta do Discord já está ligada a **outro** e-mail da loja.

Nos dois casos, mostre ao cliente algo como *"Esta conta já está ligada a outra. Quer trocar?"*. Só se ele confirmar, mande a **mesma chamada de novo** com `"substituir": true` (o cliente está logado na conta da loja e acabou de provar a conta do Discord com o OAuth2). Aí volta `200 substituido`: o vínculo antigo é desfeito e o novo passa a valer.

O que acontece com os pontos:

- As carteiras são pela **conta do Discord**. Os pontos já ganhos continuam na conta do Discord que os ganhou.
- Depois da troca, as próximas compras (e as que ainda esperavam um vínculo) vão para a conta do Discord nova.

Para **mudar** o Discord de um cliente, basta ele fazer o login com o Discord de novo (com `substituir: true` se for outra conta). Para só **desligar**, use `/v1/vinculos/remover`.

## Erros

| HTTP | `erro` | Quando | O que fazer |
| --- | --- | --- | --- |
| 400 | `corpo_invalido` | O corpo não é um objeto JSON, ou faltou/sobrou campo. | Corrija o corpo. |
| 400 | `email_invalido` | `email` ausente ou inválido. | Mande o e-mail da conta da loja. |
| 400 | `cliente_invalido` | `ereemby_cliente_id` fora do formato `cus_...`. | Mande o ID certo ou tire o campo. |
| 400 | `discord_id_invalido` | `discord_id` não é numérico. | |
| 400 | `discord_token_obrigatorio` | Faltou o `discord_access_token`. | Faça o login com o Discord. |
| 401 | `timestamp_invalido` | `X-Kiro-Timestamp` ausente ou fora da janela de 5 min. | Use segundos (não milissegundos) e acerte o relógio. |
| 401 | `nonce_invalido` | Nonce fora do formato. | 16 a 64 caracteres `A-Z a-z 0-9 - _`. |
| 401 | `assinatura_invalida` | Assinatura ausente ou errada. | Confira o segredo, a mensagem (com `\n`) e se o corpo assinado é o enviado. |
| 401 | `nonce_repetido` | O nonce já foi usado. | Gere um novo a cada chamada (inclusive ao tentar de novo). |
| 403 | `discord_token_invalido` | O Discord recusou o token (expirado, revogado, sem `identify`). | Peça o login com o Discord de novo. |
| 403 | `discord_id_nao_confere` | O `discord_id` não é o dono do token. | Não mande o `discord_id` junto, ou mande o certo. |
| 404 | `nao_encontrado` | Rota ou vínculo inexistente. | |
| 405 | `metodo_nao_permitido` | Método errado (veja o cabeçalho `Allow`). | Use `POST` nas rotas do site. |
| 409 | `email_ja_vinculado` / `discord_ja_vinculado` | Conta já ligada a outra. | Pergunte ao cliente e mande `substituir: true`. |
| 409 | `conflito` | Duas chamadas mexeram no mesmo vínculo ao mesmo tempo. | Tente de novo (com nonce novo). |
| 413 | `corpo_grande` | Corpo acima de 8 KB. | |
| 500 | `configuracao_incompleta` | O Worker está sem os segredos ou sem o banco D1. | Avise o dono do bot. |
| 500 | `erro_interno` | Falha inesperada. | Tente de novo depois. |
| 502 | `discord_indisponivel` | O Discord não respondeu. | Tente de novo depois. |

Em erros `5xx`, `409 conflito` ou de rede, pode tentar de novo algumas vezes com espera crescente, **sempre com um timestamp e um nonce novos**.

## Privacidade e segurança

- O Worker guarda o e-mail só como **hash** (HMAC com uma chave secreta do Worker). O e-mail em texto fica apenas na fila de mudanças até o bot ler e confirmar, e então é apagado. Se o bot nunca confirmar, ele é apagado em 90 dias.
- O `access_token` do Discord é usado uma vez e não é guardado nem registrado.
- O bot também guarda só o hash do e-mail, nunca o e-mail.
- Não registre (log) o `KIRO_SEGREDO_SITE`, o `client_secret` nem o `access_token`.
- O Worker não aceita chamadas do navegador (não tem CORS). Isso é proposital.
- Chame a API só quando o cliente ligar, trocar ou desligar o Discord, não a cada página.

## Testar

1. `GET <KIRO_API_URL>/v1/saude` → `{"ok":true,"versao":1}`.
2. Uma consulta assinada de um e-mail que não existe → `404 nao_encontrado`. Se a assinatura estiver errada, volta `401`.
3. Faça o login com o Discord com uma conta de teste e chame `/v1/vinculos` → `201 criado`.
4. No Discord, o dono do bot abre **/painel → Loja de Pontos → Vínculos do site**: a última leitura mostra a mudança. As compras dessa conta pagas depois de ligar os pontos ganham os pontos, e o cliente recebe uma DM.

## Quem guarda o quê

| Onde | Variáveis |
| --- | --- |
| **Worker** (Cloudflare) | Segredos `KIRO_SEGREDO_SITE`, `KIRO_SEGREDO_BOT` e `KIRO_CHAVE_DOS_HASHES` (32+ caracteres cada, todos diferentes); variável `KIRO_EXIGIR_TOKEN_DISCORD` (`"1"` por padrão); banco D1 `DB`. Veja `tools/kiro-points-api/README.md`. |
| **Bot** | `KIRO_API_URL` e `KIRO_API_SEGREDO` (= `KIRO_SEGREDO_BOT`) no `.env`, ou colados pelo dono do bot no painel. |
| **Site** | `KIRO_API_URL`, `KIRO_SEGREDO_SITE` e as variáveis do OAuth2 do Discord. |
