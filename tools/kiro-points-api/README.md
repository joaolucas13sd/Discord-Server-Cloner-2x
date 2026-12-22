# Kiro Points: API de vínculos (Cloudflare Worker)

Guarda qual conta do Discord é de cada conta da loja, para o bot dar os Kiro Points das compras de quem fez login com o Discord no site.

Por que existe: a hospedagem do bot (Discloud, plano Gold) não recebe requisições de fora. O site manda o vínculo para este Worker, e o bot vem buscar as mudanças a cada leitura. **As compras não passam por aqui:** o bot lê os pedidos direto na Ereemby.

- O e-mail vira um hash (HMAC com `KIRO_CHAVE_DOS_HASHES`). O e-mail em texto só fica na fila até o bot confirmar a leitura.
- O access token do Discord é conferido uma vez (`GET /users/@me`) e não é guardado.
- Rotas, assinatura e exemplos para o site: [`docs/kiro-points-site.md`](../../docs/kiro-points-site.md).

## Instalar

Precisa de uma conta grátis na Cloudflare e do Node.js 18 ou mais novo. O uso fica bem abaixo do plano gratuito: com o intervalo padrão, o bot faz uns 720 pedidos de leitura por dia, mais os vínculos do site.

```bash
cd tools/kiro-points-api
npx wrangler login
```

### 1. Criar o banco D1

```bash
npx wrangler d1 create kiro-points
```

Copie o `database_id` que aparecer e cole no `wrangler.toml`, no lugar de `COLE_AQUI_O_DATABASE_ID`. As tabelas são criadas sozinhas na primeira requisição. Se preferir criar à mão: `npx wrangler d1 execute kiro-points --remote --file=./schema.sql`.

### 2. Gerar e gravar os 3 segredos

Cada segredo precisa ter 32 caracteres ou mais, e o do site precisa ser diferente do do bot. Gere 3 valores diferentes:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Grave cada um (o comando pede o valor, que assim não fica no histórico do terminal):

```bash
npx wrangler secret put KIRO_SEGREDO_SITE      # o site usa para assinar as chamadas
npx wrangler secret put KIRO_SEGREDO_BOT       # o bot usa para ler as mudanças
npx wrangler secret put KIRO_CHAVE_DOS_HASHES  # chave dos hashes dos e-mails (não mude depois)
```

Guarde os valores num gerenciador de senhas. **Nunca** coloque nenhum deles no `wrangler.toml`, no código ou no GitHub.

### 3. Publicar

```bash
npx wrangler deploy
```

O endereço aparece no fim, algo como `https://kiro-points-api.sua-conta.workers.dev`. Teste:

```bash
curl https://kiro-points-api.sua-conta.workers.dev/v1/saude
# {"ok":true,"versao":1}
```

### 4. Ligar no bot

Escolha um jeito:

- **Pelo painel (só o dono do bot):** no Discord, `/painel` → **Loja de Pontos** → **Vínculos do site** → **Configurar**. Cole o endereço e o `KIRO_SEGREDO_BOT`. O bot testa antes de salvar, e o segredo nunca aparece de novo.
- **Pelo `.env` do bot:** `KIRO_API_URL=https://kiro-points-api.sua-conta.workers.dev` e `KIRO_API_SEGREDO=<KIRO_SEGREDO_BOT>`. O `.env` vale mais que o painel.

### 5. Passar para quem faz o site

Mande por um canal seguro (não em chat público nem por e-mail sem criptografia) o endereço do Worker e o `KIRO_SEGREDO_SITE`, junto com o [`docs/kiro-points-site.md`](../../docs/kiro-points-site.md). O site **não** recebe o segredo do bot nem a chave dos hashes.

### 6. Feedbacks pelo webhook da Ereemby

Opcional: as avaliações da loja chegam ao canal de feedbacks sem a chave pública.

1. Se o Worker já estava publicado, atualize com `npx wrangler deploy`.
2. Na Ereemby, em **Integrações → Webhook → Criar webhook**, cole `https://kiro-points-api.sua-conta.workers.dev/v1/ereemby/webhook` e marque o evento de avaliação nova (`feedback_create`).
3. Grave o **Secret** que ela mostrar (trate como senha): `npx wrangler secret put EREEMBY_SEGREDO_WEBHOOK`.
4. Ligue o **Auto Publicar** das avaliações na Ereemby. As aprovadas depois, à mão, não geram um novo aviso.
5. No Discord, `/painel` → **Produtos** → **Feedbacks do site**: escolha o canal e toque em **Ligar**.

O Worker confere a assinatura de cada aviso e guarda só o que o post usa: nada de e-mail.

## Configuração

| Nome | Tipo | Para quê |
| --- | --- | --- |
| `DB` | banco D1 | Vínculos, fila de mudanças e nonces. |
| `KIRO_SEGREDO_SITE` | segredo | HMAC das chamadas do site. |
| `KIRO_SEGREDO_BOT` | segredo | `Authorization: Bearer` do bot. |
| `KIRO_CHAVE_DOS_HASHES` | segredo | Chave dos hashes dos e-mails. Trocar invalida os vínculos já guardados. |
| `EREEMBY_SEGREDO_WEBHOOK` | segredo (opcional) | O Secret do webhook da Ereemby, para receber as avaliações. |
| `KIRO_EXIGIR_TOKEN_DISCORD` | variável | `"1"` (padrão): o site precisa mandar o access token do login com o Discord. `"0"`: aceita só o `discord_id`, sem prova da conta. Use só se o site já confere o login de outro jeito. |

Sem algum segredo (ou sem o banco), a API responde `500 configuracao_incompleta` e registra só os **nomes** do que falta, nunca os valores.

## Manutenção

- **Limpeza automática** (de hora em hora, pelo cron do `wrangler.toml`, e no máximo a cada 10 minutos quando o bot confirma uma leitura): apaga nonces com mais de 10 minutos, mudanças já lidas com mais de 30 dias (a última fica) e e-mails de mudanças que o bot nunca confirmou depois de 90 dias.
- **Ver erros:** `npx wrangler tail`. Os registros não trazem segredos, tokens nem e-mails.
- **Trocar um segredo:** `npx wrangler secret put <NOME>` com o valor novo e atualize quem usa (o bot no painel ou no `.env`; o site no ambiente dele). Não troque a `KIRO_CHAVE_DOS_HASHES` sem necessidade: os vínculos guardados deixam de ser achados por e-mail.
- **Banco recriado:** se o D1 for apagado e criado de novo, o bot percebe (`ultimo_seq` menor que o que ele já leu) e volta a ler do começo. Os vínculos que o bot já tinha lido continuam valendo nele.
- **Rodar no computador:** crie um `.dev.vars` (já ignorado pelo Git) com os 3 segredos e use `npx wrangler dev`.

## Rotas

| Rota | Quem | Autenticação |
| --- | --- | --- |
| `POST /v1/vinculos` | site | HMAC (`X-Kiro-Timestamp`, `X-Kiro-Nonce`, `X-Kiro-Assinatura`) |
| `POST /v1/vinculos/consulta` | site | HMAC |
| `POST /v1/vinculos/remover` | site | HMAC |
| `GET /v1/bot/mudancas?depois=<seq>&limite=<1-100>` | bot | `Authorization: Bearer <KIRO_SEGREDO_BOT>` |
| `POST /v1/bot/confirmar` `{"ate_seq": n}` | bot | `Authorization: Bearer <KIRO_SEGREDO_BOT>` |
| `POST /v1/ereemby/webhook` | Ereemby | HMAC com o `EREEMBY_SEGREDO_WEBHOOK` |
| `GET /v1/bot/avaliacoes?depois=<seq>&limite=<1-100>` ou `?ultimas=<n>` | bot | `Authorization: Bearer <KIRO_SEGREDO_BOT>` |
| `GET /v1/saude` | qualquer um | nenhuma |

Detalhes, exemplos e erros: [`docs/kiro-points-site.md`](../../docs/kiro-points-site.md).
