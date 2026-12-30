# Hospedar o bot 24 horas

O bot precisa ficar rodando em algum lugar o tempo todo. Escolha uma das opções:

| Opção | Preço | Memória | Bom para |
|---|---|---|---|
| [Discloud](https://discloud.com) | Tem plano grátis | Bots a partir de 100 MB | Começar sem pagar, tudo pelo navegador ou pelo Discord |
| [Square Cloud](https://squarecloud.app) | Pago (plano Hobby a partir de ~R$ 10–12/mês) | Bots a partir de 256 MB | Mais folga de memória; token direto no painel |
| VPS ou PC próprio | Varia | Sobra | Quem já tem um servidor ou um PC que fica ligado |

O bot usa uns 70 a 80 MB de memória ligado, então cabe no plano de 100 MB. Vídeos não pesam na memória: o bot os envia lendo o arquivo aos poucos. Com os Produtos ou o Sorteio diário ligados, o bot guarda um resumo da loja (sem as descrições dos produtos), o que soma uns 4 MB. Com a IA dos tickets conectada, o bot guarda o texto do site da loja e, com o Claude, carrega a biblioteca da Anthropic: uns 7 MB a mais (com o Groq, menos). Com o Canal de Saídas configurado, ele guarda os membros do servidor na memória (até 5.000), o que soma alguns MB; se o bot tiver muitos servidores grandes, prefira 256 MB.

> **Só deixe uma cópia ligada por vez.** Duas cópias com o mesmo token respondem juntas, se atrapalham e podem enviar as mensagens automáticas duas vezes.

## Antes de ligar

No [Developer Portal](https://discord.com/developers/applications), abra o seu aplicativo → **Bot** e ative em *Privileged Gateway Intents*:

- **Server Members Intent**: boas-vindas, Cargo de Membro, avisos de entrada e saída, Invite Tracker e Enviar DM.
- **Message Content Intent**: a IA dos tickets e dos canais de dúvidas, anti-invite, self-bot e análise dos feedbacks.

Se esquecer, o bot liga mesmo assim e mostra no log quais funções ficam paradas. Depois de ativar, clique em **Save Changes** e reinicie o bot.

Convide o bot com a permissão **Administrator** (OAuth2 → URL Generator → scopes `bot` e `applications.commands`) e, nas configurações do servidor, arraste o cargo dele para o topo da lista de cargos. O Anti-Raid só consegue punir quem tem um cargo abaixo do dele.

### Chave da loja (Produtos e Sorteio diário)

Os Produtos e o Sorteio diário leem a sua loja na Ereemby. Crie uma chave **v2** com a permissão `products:read` no painel da Ereemby (página de API); para o Canal de compras, marque também `orders:read` (e `customers:read`, se quiser mostrar quem comprou); para as Vendas no Discord, `coupons:read`, `orders:read` e `customers:read`. Com o bot ligado, cole no Discord: `/painel` → **Produtos** → **Conectar loja** (só o dono do bot vê o formulário funcionar). Não precisa mexer no zip nem reiniciar.

Se preferir, coloque a chave em `EREEMBY_API_KEY`, nas variáveis da hospedagem ou no `.env`, e reinicie o bot. A chave do `.env` vale mais que a do painel.

### Pedidos do site (BOT_SEGREDO)

O bot conversa com o serviço de pedidos da loja com um segredo que os dois conhecem. Coloque em `BOT_SEGREDO`, nas variáveis da hospedagem ou no `.env`, o mesmo valor gravado no serviço de pedidos, e reinicie o bot. Ou, com o bot ligado, cole no Discord: `/painel` → **Configurações** → **Pedidos do site** → **Conexão com a loja** → **Conectar** (só o dono do bot). Nunca mande esse segredo por chat. Detalhes em [`docs/pedidos-da-loja.md`](docs/pedidos-da-loja.md).

### E-mail de verificação (Sistema de Compras)

Para o cliente provar que o e-mail da compra é dele, o bot manda um código pela **Brevo** ou pela **Resend**. Com o bot ligado, conecte no Discord: `/painel` → **Configurações** → **Sistema de Compras** → **E-mail de verificação** (só o dono do bot). A chave da loja precisa de `orders:read`. Passo a passo em [`docs/identificacao-de-compras.md`](docs/identificacao-de-compras.md).

### Chave pública da loja (Feedbacks do site)

Os Feedbacks do site leem as avaliações pela parte pública da loja, com a **chave pública** (começa com `pk_`), não com a chave secreta. A documentação da Ereemby não diz em que tela ela fica: procure na página de API do painel da loja e, se não achar, peça ao suporte da Ereemby. Com o bot ligado, cole no Discord: `/painel` → **Produtos** → **Feedbacks do site** → **Colocar chave** (só o dono do bot). Ou coloque a chave em `EREEMBY_PUBLIC_KEY`, nas variáveis da hospedagem ou no `.env`, e reinicie o bot. Nunca coloque a chave secreta (`sk_...`) aqui: o bot recusa. A loja também precisa estar conectada (a chave da seção anterior), para o bot conferir os produtos avaliados.

### Token do tema (Atualizações do site)

As Atualizações do site leem a página Novidades do tema da sua loja. Na Ereemby, abra **Templates** → **3 pontinhos** ao lado de **Publicar** → **Editar localmente** → **Gerar token** e, com o bot ligado, cole o token no Discord: `/painel` → **Produtos** → **Atualizações do site** → **Conectar tema** (só o dono do bot). Ou coloque o token em `EREEMBY_THEME_TOKEN`, nas variáveis da hospedagem ou no `.env`, e reinicie o bot. O bot só lê o tema, mas o token permite editar o tema: não compartilhe.

### Chave da IA (Tickets)

A IA de atendimento dos tickets usa o Claude, da Anthropic (pago: crie a chave em [platform.claude.com](https://platform.claude.com/keys/api-keys) → **API Keys**; o uso é cobrado na conta dona da chave), ou o Groq (grátis, com limite de pedidos por dia: crie a chave em [console.groq.com](https://console.groq.com/keys) → **API Keys**). Com o bot ligado, cole no Discord: `/painel` → **Tickets** → **IA de atendimento** → **Chave da IA** (só o dono do bot). Ou coloque a chave em `ANTHROPIC_API_KEY` ou `GROQ_API_KEY`, nas variáveis da hospedagem ou no `.env`, e reinicie o bot. Sem chave, os tickets funcionam só com a equipe. A IA precisa da **Message Content Intent**.

### Segundo bot (Enviar DM)

O Enviar DM usa um segundo bot para mandar a mensagem no privado de quem entra. No Developer Portal, crie outro aplicativo → **Bot** → **Reset Token** e, com o bot principal ligado, cole o token no Discord: `/painel` → **Automações** → **Enviar DM** → **Conectar segundo bot** (só o dono do bot). Depois, toque em **Convidar** para colocar o segundo bot no servidor (sem nenhuma permissão). Ou coloque o token em `DM_BOT_TOKEN`, nas variáveis da hospedagem ou no `.env`, e reinicie o bot. O segundo bot não precisa ficar ligado em lugar nenhum: o bot principal manda as DMs por ele. Não compartilhe esse token.

## O arquivo .zip

A Discloud e a Square Cloud recebem o bot como um `.zip` com o código já compilado, a pasta de ícones (`emojis/`), o banner do painel (`assets/`) e os arquivos de configuração delas (`discloud.config` e `squarecloud.app`). Cada uma lê o seu arquivo e ignora o da outra.

Para gerar o zip (precisa do Node.js 22 ou mais novo):

```bash
npm install
npm run pacote                  # bot-hospedagem.zip, sem o token
npm run pacote -- --com-token   # bot-hospedagem-PRIVADO.zip, com o .env e o token
```

- **Com token** (`-PRIVADO`): é só enviar e o bot liga. **Não compartilhe esse arquivo**: quem tiver o token controla o bot.
- **Sem token**: coloque `DISCORD_TOKEN` nas variáveis de ambiente da hospedagem ou num arquivo `.env`.

O zip sem token não leva nenhuma chave. O `-PRIVADO` leva o `.env` como ele estiver, com a chave da loja, o token do tema e as chaves da IA se você colocou eles lá. O mais simples é deixar as chaves fora do zip e conectar pelo `/painel` depois que o bot ligar (veja [Chave da loja](#chave-da-loja-produtos-e-sorteio-diário)).

Não coloque `node_modules` no zip: as hospedagens instalam as dependências sozinhas a partir do `package.json`.

Na primeira vez que liga, o bot envia os ícones ao Discord como emojis do aplicativo (uns 30 segundos, aparece no log). Nas próximas vezes ele só confere se mudou algo.

## Discloud (grátis)

1. Entre em [discloud.com](https://discloud.com) e faça login com o Discord.
2. Envie o `bot-hospedagem-PRIVADO.zip` pela área de envio do site ou pelo [bot da Discloud no Discord](https://docs.discloud.com/en/how-to-host-using/discord-bot). Os dois funcionam pelo celular.
3. Pronto: em alguns segundos o bot aparece online.

A configuração já vai no zip (`discloud.config`): bot, arquivo principal `lib/index.js`, 5120 MB (5 GB) de RAM e `AUTORESTART=true` (religa sozinho se cair). **Num plano menor**, abra o `discloud.config` antes de enviar e troque `RAM=5120` pelo que o plano permite (no grátis, `RAM=100`, e apague a linha `AUTORESTART`). Num bot que já está na Discloud, a memória e o reinício automático mudam no painel do aplicativo ou com `/memoria` e `/autorestart`, no Discord da Discloud. O token vai no `.env`, que a Discloud lê da raiz do projeto. Guia oficial: [docs.discloud.com](https://docs.discloud.com/en/how-to-host/bots).

A opção `AUTORESTART` só vale do plano Platinum para cima. Sem ela, o bot ainda se religa sozinho depois de um erro, mas não quando a Discloud o desliga por falta de memória: aí ele fica desligado até alguém ligar de novo. Com 100 MB isso pode acontecer num servidor movimentado; se o seu plano tiver mais memória, aumente em **RAM**, no painel do aplicativo.

## Square Cloud (paga)

1. Crie a conta em [squarecloud.app](https://squarecloud.app) e assine um plano (o Hobby já serve).
2. No painel, envie o `bot-hospedagem.zip` (sem token) ou o `-PRIVADO`.
3. Se usou o zip sem token, adicione a variável de ambiente `DISCORD_TOKEN` nas configurações da aplicação e reinicie. As variáveis do painel valem mais que o `.env`, então é por ali que você troca o token depois. A chave da loja, a chave pública da loja, o token do tema, a chave da IA e o token do segundo bot também podem ir por ali (`EREEMBY_API_KEY`, `EREEMBY_PUBLIC_KEY`, `EREEMBY_THEME_TOKEN`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY` e `DM_BOT_TOKEN`), ou pelo `/painel`.

A configuração já vai no zip (`squarecloud.app`): `lib/index.js`, 256 MB, Node.js na versão recomendada, religar sozinho se cair. Guia oficial: [docs.squarecloud.app](https://docs.squarecloud.app/en/getting-started/quick-start).

## VPS ou PC próprio

### Com Docker
```bash
docker build -t bot-anuncios .
docker run -d --name bot-anuncios --restart unless-stopped \
  -e DISCORD_TOKEN=seu_token -v bot-dados:/app/data bot-anuncios
```
Para a chave da loja, acrescente `-e EREEMBY_API_KEY=sua_chave`, para a chave pública da loja, `-e EREEMBY_PUBLIC_KEY=pk_sua_chave`, para o token do tema, `-e EREEMBY_THEME_TOKEN=seu_token`, para a chave da IA, `-e ANTHROPIC_API_KEY=sua_chave` (Claude) ou `-e GROQ_API_KEY=sua_chave` (Groq), e para o segundo bot do Enviar DM, `-e DM_BOT_TOKEN=token_do_2o_bot` (ou conecte tudo pelo `/painel`). O volume `bot-dados` guarda tudo o que o bot salva (configurações, rascunhos, modelos, imagens, vídeos, mensagens automáticas, sorteios, leilões, tickets, o que a IA aprendeu, produtos, atualizações e avaliações do site já postados, a vitrine e os avisos de estoque das vendas, as chaves e os tokens colados no painel, backups, convites e proteção) entre atualizações.

### Com pm2
```bash
npm ci
npm run build
npx pm2 start ecosystem.config.cjs
npx pm2 save
npx pm2 startup   # mostra o comando para ligar o bot junto com o sistema
```
O token vai no arquivo `.env` (copie de `.env.example`).

## Atualizar o bot depois

1. Gere um zip novo (`npm run pacote`) com as mudanças.
2. Envie de novo na hospedagem (opção de atualizar ou reenviar a aplicação). Se ela guardar arquivos de uma versão antiga, eles não atrapalham: o bot só lê os da versão enviada.

A pasta `data/` (configurações, rascunhos, modelos, imagens, vídeos, mensagens automáticas, sorteios, produtos e atualizações já postados, a chave da loja e o token do tema colados no painel, convites e proteção) não vai no zip. Se a hospedagem apagar os arquivos ao reenviar, configure de novo pelo `/painel` (inclusive o **Conectar loja** e o **Conectar tema**). Antes de atualizar, evite deixar sorteios acontecendo: se os dados forem apagados, eles se perdem.

Os vídeos enviados ficam em `data/videos` e ocupam espaço em disco na hospedagem. O bot apaga sozinho os que nenhum rascunho, modelo ou mensagem automática usa mais.

## Fuso horário

O fuso do servidor da hospedagem não importa: o bot calcula os horários pelo horário de Brasília. Para usar outro, escolha em **/painel → Configurações → Fuso horário**. Se preferir, defina `FUSO_HORARIO` (ex.: `America/Manaus`, `America/Fortaleza`, `Europe/Lisbon`) nas variáveis de ambiente da hospedagem ou no `.env`, e reinicie o bot: ele vale enquanto ninguém escolher um fuso no painel.

## Trocar o token

Se o token vazar, ou só por segurança:

1. No [Developer Portal](https://discord.com/developers/applications), abra o seu aplicativo → **Bot** → **Reset Token**.
2. Coloque o token novo na hospedagem: variável `DISCORD_TOKEN` no painel (Square Cloud) ou no arquivo `.env` (Discloud, VPS ou PC).
3. Reinicie o bot.

O token antigo para de funcionar na hora, então o bot fica desligado até você colocar o novo.

### Token de outro aplicativo

Se o token novo for de **outro aplicativo** (outro bot no Developer Portal), além de trocar o token:

1. Ative as duas intents nesse aplicativo (veja [Antes de ligar](#antes-de-ligar)).
2. Convide esse bot para o servidor (OAuth2 → URL Generator) e coloque o cargo dele no topo.
3. Ligue o bot: na primeira vez ele registra os comandos e envia os ícones a esse aplicativo sozinho (uns 30 segundos).

O bot antigo pode ser tirado do servidor. As configurações ficam na pasta `data/` e continuam valendo se ela for junto.
