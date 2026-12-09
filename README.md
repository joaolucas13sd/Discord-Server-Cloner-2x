# Bot de Anúncios para Discord

Bot oficial do Discord (discord.js v14 + TypeScript) com o comando **`/anúncio`**.

## O que o comando faz

`/anúncio canal:#canal [mencionar] [cor] [imagem] [publicar]`

1. Você escolhe o canal e as opções.
2. Abre uma janela onde você escreve o **título** (opcional) e a **mensagem** (aceita várias linhas e formatação do Discord, até 4000 caracteres).
3. Aparece uma **prévia** só para você, mostrando o anúncio exatamente como vai ficar, o canal e quem será mencionado, com os botões:
   - ✅ **Enviar**: posta o anúncio no canal e te mostra o link da mensagem
   - ✏️ **Editar**: reabre a janela com o texto atual para você corrigir
   - 🗑️ **Cancelar**: descarta o anúncio

A prévia expira depois de 15 minutos sem uso.

| Opção | Descrição |
|---|---|
| `canal` | Canal de texto ou de anúncios (obrigatório) |
| `mencionar` | Cargo a mencionar, inclusive `@everyone` |
| `cor` | Azul (padrão), verde, amarelo, vermelho, roxo, laranja ou branco |
| `imagem` | Imagem exibida no anúncio |
| `publicar` | Em canais de anúncios, publica para os servidores que seguem o canal |

Só membros com a permissão **Gerenciar mensagens** veem o comando. Para mencionar `@everyone` ou um cargo não mencionável, a pessoa também precisa da permissão **Mencionar @everyone**.

## Como configurar

### 1. Criar o bot
1. Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e clique em **New Application**.
2. Em **General Information**, copie o **Application ID**: ele é o `CLIENT_ID`.
3. Na aba **Bot**, clique em **Reset Token** e copie o token: ele é o `DISCORD_TOKEN`. **Não compartilhe esse token com ninguém.**

### 2. Convidar o bot para o servidor
Na aba **OAuth2 > URL Generator**:
- Scopes: `bot` e `applications.commands`
- Bot Permissions: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files` (e `Mention Everyone` se for mencionar @everyone)

Abra o link gerado e escolha o seu servidor.

### 3. Configurar e rodar
É preciso ter o [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
cp .env.example .env   # no Windows: copy .env.example .env
```

Preencha o `.env`:
```
DISCORD_TOKEN=seu_token
CLIENT_ID=id_do_aplicativo
GUILD_ID=id_do_seu_servidor   # opcional, faz o comando aparecer na hora
```
> Para copiar o ID do servidor: ative o *Modo desenvolvedor* em Configurações > Avançado, depois clique com o botão direito no servidor e escolha **Copiar ID**.

```bash
npm run deploy   # registra o /anúncio (só precisa rodar de novo se mudar o comando)
npm start        # liga o bot
```

No Windows você também pode dar dois cliques em `start.bat`, que faz tudo isso.

## Scripts
- `npm start`: inicia o bot
- `npm run dev`: inicia e reinicia sozinho quando o código muda
- `npm run deploy`: registra os comandos de barra
- `npm run typecheck`: verifica os tipos do TypeScript
