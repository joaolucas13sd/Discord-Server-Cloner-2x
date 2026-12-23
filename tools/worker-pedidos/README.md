# Worker de pedidos: do site ao Discord

O formulário "Sob encomenda" manda o pedido para este Worker da Cloudflare. As páginas da raspadinha e da roleta mandam o resgate do prêmio (veja [`docs/premios.md`](../../docs/premios.md)). Ele confere, guarda numa fila e o bot busca a cada 5 segundos, posta no canal da equipe e confirma. Aí o Worker apaga os dados do cliente.

**O formulário do site não muda:** o endereço, os campos e as respostas são os mesmos do Worker que já está no ar.

- Só o site da loja pode enviar (`ALLOWED_ORIGINS`), com armadilha para robôs e limites: 3 por minuto e 10 por hora de cada endereço, 120 por hora no total. Os limites da raspadinha, da roleta e das encomendas são separados.
- O mesmo pedido enviado duas vezes em 10 minutos conta uma vez só, e cada um tem um ID único.
- Só o bot lê a fila, com o `SEGREDO_BOT`. O IP e o telefone não ficam escritos nos controles: viram um resumo que não dá para desfazer sem o segredo.
- Se o bot ficar fora do ar, o pedido espera na fila por até 30 dias. Com `DISCORD_WEBHOOK` gravado, a equipe é avisada pela webhook enquanto isso, e o bot não avisa em dobro quando volta.
- Cabe no plano grátis: são uns 17 mil acessos por dia, de 100 mil permitidos.

## Atualizar pelo painel da Cloudflare (sem instalar nada)

1. **Criar o banco:** em [dash.cloudflare.com](https://dash.cloudflare.com), abra **D1 SQL database** → **Create Database**. Dê o nome `pedidos-rei-dos-nitros` e crie. As tabelas aparecem sozinhas no primeiro uso.
2. **Ligar o banco ao Worker:** em **Workers & Pages**, abra o `discord-server-cloner-2x` → aba **Bindings** → **Add binding** → **D1 database**. Em **Variable name** escreva `DB` (maiúsculas), escolha o banco e salve.
3. **Gravar o segredo do bot:** no mesmo Worker, em **Settings** → **Variables and Secrets**, adicione um do tipo **Secret** com o nome `SEGREDO_BOT`. O valor precisa ter 32 caracteres ou mais, sem espaços: use um gerador de senhas e guarde, porque você cola o mesmo no bot. **Não apague** o `DISCORD_WEBHOOK` que já existe: ele vira o aviso de reserva.
4. **Trocar o código:** abra **Edit code**, apague tudo, cole o conteúdo de [`worker.js`](worker.js) e toque em **Deploy**.
5. **Conferir:** abra `https://SEU-WORKER.workers.dev/v1/saude`. Precisa aparecer `"pronto":true`. Se aparecer `false`, falta o passo 2 ou o 3.

> **O Worker está ligado ao GitHub?** (Settings → Build mostra um repositório.) Então cada mudança naquela branch publica de novo o código de lá, por cima do que você colou. Aponte a branch e a pasta (Root directory) para `tools/worker-pedidos` desta versão, ou desligue essa ligação.

## Ou pelo terminal

Precisa do Node.js. Nesta pasta:

```bash
npx wrangler login
npx wrangler d1 create pedidos-rei-dos-nitros   # copie o database_id para o wrangler.toml
npx wrangler secret put SEGREDO_BOT             # pede o valor; ele não fica no histórico
npx wrangler deploy
```

O `DISCORD_WEBHOOK` e as variáveis que você já criou continuam lá.

## Ligar no bot

1. `/painel` → **Configurações** → **Encomendas** → **Conexão com o site** → **Conectar**. Cole o endereço do Worker e o mesmo `SEGREDO_BOT` (só o dono do bot).
2. Volte, escolha o canal, toque em **Enviar teste** e depois em **Ligar avisos**.
3. Faça um pedido de verdade no site para conferir o caminho todo.

O canal precisa ser só da equipe: se @everyone ou os cargos de membro conseguem ver, o bot não posta ali.

## Rotas

| Rota | Quem usa | O que faz |
|---|---|---|
| `POST /` | O formulário do site | Recebe `{ jogo, descricao, orcamento, nome, whatsapp, pagina, site }`. Responde `{ "ok": true }` ou `{ "erro": "…" }` |
| `GET /v1/saude` | Qualquer um | `{ "ok": true, "servico": "pedidos", "versao": 3, "pronto": true, "compras_assinadas": false }` |
| `POST /resgate` | As páginas da raspadinha e da roleta | `{ produto, codigo, contato, nome, valor, site }`. Nunca diz se o código vale |
| `POST /v1/site/premio` | O servidor do site, com assinatura (`SEGREDO_SITE`) | Uma compra confirmada de um dos dois produtos |
| `GET /v1/bot/fila?depois=&limite=` | O bot (`Authorization: Bearer SEGREDO_BOT`) | Os itens novos da fila e o último número |
| `POST /v1/bot/confirmar` | O bot | `{ "ate_seq": 12 }`: apaga os dados do que já foi guardado |

Trocar o segredo: grave o novo na Cloudflare e cole no bot em **Conexão com o site** → **Trocar**. Os pedidos que chegarem no meio esperam na fila.
