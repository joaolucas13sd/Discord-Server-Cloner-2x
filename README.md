# Bot de Anúncios e Boas-vindas para Discord

Bot oficial do Discord (discord.js v14 + TypeScript) com dois comandos, ambos usando painéis com o visual novo do Discord.

## `/anúncio`

Abre um editor só para você, onde cada mudança fica salva no rascunho:

| Parte do painel | O que faz |
|---|---|
| **Formato** | Embed (caixa clássica), Container (visual novo, com os botões dentro) ou Texto simples |
| **Texto** | Título e descrição (até 4.000 caracteres, com negrito, listas, links, emojis e `-#` para texto pequeno) |
| **Imagem** | Link direto ou arquivo enviado do celular/PC, como imagem grande ou miniatura |
| **Aparência** | Cor (prontas ou código hex), rodapé e data/hora do envio |
| **Botões de link** | Até 5 botões com texto, link e emoji (🛒, `<:nome:id>` ou `:nome:`) |
| **Canal e menção** | Canal, quem notificar (ninguém, @everyone, @here ou um cargo) e publicar para quem segue o canal |
| **Pré-visualizar** | Mostra só para você o anúncio exatamente como vai ficar |
| **Salvar modelo** | Guarda o anúncio para o servidor reutilizar depois |
| **Enviar** | Fica liberado quando não falta nada; o painel diz o que falta |

No início do comando aparecem o rascunho salvo e os **modelos do servidor** (até 25). Depois de enviar, dá para abrir a mensagem, **reaproveitar** o anúncio ou começar outro.

Só a menção escolhida em "Canal e menção" notifica; menções escritas no texto não avisam ninguém.

## `/boas_vindas`

Quando alguém entra no servidor, o bot envia uma mensagem automática. No painel você escolhe:

- **Mensagem**, com estas palavras trocadas na hora: `{membro}` (menciona quem entrou), `{nome}`, `{servidor}` e `{contagem}` (total de membros)
- **Canal** onde ela aparece
- **Apagar depois de**: nunca, 5 s, 10 s, 30 s, 1 min… ou um tempo personalizado (ex.: `45s`, `2m`, `1h`, até 24 horas)
- **Ligar/Desligar** sem perder a configuração, e **Enviar teste** para ver funcionando

Se o bot reiniciar antes da hora de apagar uma mensagem, ele apaga quando voltar. Bots que entram no servidor são ignorados.

## Como configurar

### 1. Criar o bot
1. Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e clique em **New Application**.
2. Na aba **Bot**, clique em **Reset Token** e copie o token. **Não compartilhe com ninguém.**
3. Ainda na aba **Bot**, ative **Server Members Intent** (em *Privileged Gateway Intents*) e salve. Sem isso o `/boas_vindas` não percebe quem entra (o `/anúncio` funciona mesmo assim).

### 2. Convidar o bot para o servidor
Na aba **OAuth2 > URL Generator**:
- Scopes: `bot` e `applications.commands`
- Bot Permissions: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files` e, se for mencionar @everyone, `Mention Everyone`

Abra o link gerado e escolha o seu servidor.

### 3. Configurar e ligar
É preciso ter o [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
cp .env.example .env   # no Windows: copy .env.example .env
```

Preencha o `.env`:
```
DISCORD_TOKEN=seu_token
GUILD_ID=id_do_seu_servidor   # opcional: faz os comandos aparecerem na hora
```

```bash
npm run build   # compila o TypeScript para a pasta lib/
npm start
```

Ao ligar, o bot registra os comandos sozinho. Sem `GUILD_ID`, eles podem levar alguns minutos para aparecer; se não aparecerem, reinicie o app do Discord. No Windows, também dá para dar dois cliques em `start.bat`.

> Para copiar o ID do servidor: ative o *Modo desenvolvedor* em Configurações > Avançado, depois clique com o botão direito no servidor e escolha **Copiar ID**.

## Hospedar 24 horas
Para o bot ficar online o tempo todo (Discloud, Square Cloud, VPS ou PC), veja o guia **[HOSPEDAGEM.md](HOSPEDAGEM.md)**. O comando `npm run pacote` gera o `.zip` pronto para enviar.

## Quem pode usar
- `/anúncio`: quem tem **Gerenciar mensagens**
- `/boas_vindas`: quem tem **Gerenciar servidor**

Dá para mudar isso em Configurações do servidor > Integrações > (seu bot).

## Dados salvos
Rascunhos, modelos, imagens enviadas e a configuração das boas-vindas ficam na pasta `data/`. Se trocar o bot de computador ou hospedagem, leve essa pasta junto. Para guardar em outro lugar, defina `DATA_DIR` no `.env`.

## Scripts
- `npm run build`: compila o código para `lib/`
- `npm start`: liga o bot (depois do build)
- `npm run dev`: liga direto do TypeScript e reinicia sozinho quando o código muda
- `npm run pacote`: gera o `.zip` para a hospedagem (`-- --com-token` inclui o `.env`)
- `npm run deploy`: só registra os comandos, sem ligar o bot
- `npm run typecheck`: verifica os tipos do TypeScript
