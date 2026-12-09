# Bot de Anúncios e Boas-vindas para Discord

Bot oficial do Discord (discord.js v14 + TypeScript) com três comandos, todos com painéis no visual novo do Discord e ícones minimalistas próprios.

## `/anúncio`

Abre um editor só para você, onde cada mudança fica salva no rascunho:

| Parte do painel | O que faz |
|---|---|
| **Formato** | Container (padrão: caixa com linha divisória e os botões dentro), Embed clássico ou Texto simples |
| **Texto** | Título e descrição (até 4.000 caracteres, com negrito, listas, links, ícones e `-#` para texto pequeno). Uma linha só com `---` vira uma linha divisória |
| **Imagem** | Link direto ou arquivo enviado do celular/PC, como imagem grande ou miniatura |
| **Vídeo** | Arquivo enviado do celular/PC (MP4, MOV ou WEBM), link direto de um vídeo ou link do YouTube |
| **Aparência** | Cor (prontas ou código hex), rodapé, data/hora do envio e a linha antes dos botões |
| **Botões de link** | Até 5 botões com texto, link e emoji (`:loja:`, `:nome_do_emoji:`, 🛒 ou `<:nome:id>`) |
| **Canal e menção** | Canal, quem notificar (ninguém, @everyone, @here ou um cargo) e publicar para quem segue o canal |
| **Ícones** | Mostra todos os ícones do bot e o nome de cada um, para usar no texto e nos botões |
| **Pré-visualizar** | Mostra só para você o anúncio exatamente como vai ficar |
| **Salvar modelo** | Guarda o anúncio para o servidor reutilizar depois |
| **Enviar** | Fica liberado quando não falta nada; o painel diz o que falta |
| **Agendar** | Em vez de enviar agora, o bot envia sozinho no dia e horário que você escolher (veja `/mensagens_automáticas`) |

No início do comando aparecem o rascunho salvo, os **modelos do servidor** (até 25) e as **mensagens automáticas**. Depois de enviar, dá para abrir a mensagem, **reaproveitar** o anúncio ou começar outro.

Só a menção escolhida em "Canal e menção" notifica; menções escritas no texto não avisam ninguém.

### Linha divisória

No formato **Container** (e também no Texto simples):

- Escreva uma linha só com `---` no meio da descrição para dividir o texto em partes, com um risco entre elas (até 10).
- **Linha antes dos botões**, em Aparência, coloca o risco entre o texto e os botões de link. Já vem ligada.

O Embed clássico não tem linha divisória (é uma limitação do Discord): nele o `---` aparece como texto.

### Vídeos

No botão **Vídeo** do editor, envie o arquivo do celular ou PC, ou cole um link:

- **Arquivo ou link direto** (MP4, MOV ou WEBM): no Container e no Texto simples, o vídeo toca dentro do anúncio. No Embed clássico ele vai junto, fora da caixa.
- **Link do YouTube**: no Container e no Texto simples, aparece a capa do vídeo com um botão **Assistir no YouTube** (o Discord não toca YouTube no formato novo). No Embed clássico, o link vai na mensagem e o Discord mostra o player.

O tamanho máximo é o limite de envio do seu servidor no Discord, que aumenta com o nível de impulso; o formulário mostra quanto é. O bot guarda o vídeo na pasta `data/videos` e o envia de novo a cada anúncio, inclusive nas mensagens automáticas.

### Ícones

O bot vem com 91 ícones minimalistas de traço branco. Ao ligar, ele os envia ao Discord como emojis do próprio aplicativo: não ocupam vaga de emoji do servidor e funcionam em qualquer servidor onde o bot estiver. Na primeira vez isso leva uns 30 segundos.

- **No texto** (anúncios e boas-vindas): escreva o nome entre dois-pontos, como `:carrinho: Loja aberta!`. O botão **Ícones** do editor mostra todos os nomes.
- **Nos botões**: no campo Emoji, escreva `:loja:`.
- Emojis do servidor e os outros emojis do aplicativo também funcionam pelo nome: `:nome_do_emoji:`.

Os ícones são brancos para combinar com o tema escuro, então no tema claro quase não aparecem. Se o seu servidor usa muito o tema claro, gere os ícones em cinza, que aparece nos dois temas:

```bash
npm install --no-save lucide-static @resvg/resvg-js
COR_ICONES=#80848E npm run icones
```

No Windows (PowerShell): `$env:COR_ICONES="#80848E"; npm run icones`. Depois reinicie o bot: ele envia os ícones novos e apaga os antigos.

Para trocar um ícone específico, coloque na pasta `emojis/` uma imagem com o mesmo nome (como `emojis/loja.png`; PNG, GIF animado ou WebP, quadrada e com até 256 KB) e reinicie o bot.

## `/mensagens_automáticas`

Anúncios que o bot envia sozinho no dia e horário que você escolher.

**Para criar:** monte o anúncio no `/anúncio` como sempre e clique em **Agendar** em vez de Enviar. Depois escolha:

- **Repetir**: uma vez, todo dia ou em alguns dias da semana (marque quais)
- **Horário**: `18:00`, `18h`, `9h30`…
- **Data** (só para "uma vez"): `25/12`, `25/12/2026`, `hoje` ou `amanhã`
- **Apagar a mensagem anterior**: a cada envio, o bot apaga a mensagem que mandou da última vez, para o canal não acumular cópias

**Para gerenciar:** use `/mensagens_automáticas` ou o botão **Gerenciar** no início do `/anúncio`. A lista mostra cada mensagem com o próximo envio. Abrindo uma, dá para editar a mensagem ou o horário, ver a prévia, pausar e retomar, enviar agora ou apagar.

- Até 25 mensagens automáticas por servidor.
- Os horários seguem o horário de Brasília. Para outro fuso, defina `FUSO_HORARIO` no `.env` ou na hospedagem (ex.: `America/Manaus`, `Europe/Lisbon`).
- O bot precisa estar ligado na hora. Se estava desligado e voltou mais de 10 minutos depois do horário, ele pula esse envio (o painel avisa) e segue com os próximos.
- Se um envio falhar (canal apagado, bot sem permissão…), o motivo aparece no painel da mensagem.

## `/boas_vindas`

Quando alguém entra no servidor, o bot envia uma mensagem automática. No painel você escolhe:

- **Mensagem**, com estas palavras trocadas na hora: `{membro}` (menciona quem entrou), `{nome}`, `{servidor}` e `{contagem}` (total de membros). Ícones (`:sino:`) e emojis do servidor pelo nome também funcionam
- **Canal** onde ela aparece
- **Apagar depois de**: nunca, 5 s, 10 s, 30 s, 1 min… ou um tempo personalizado (ex.: `45s`, `2m`, `1h`, até 24 horas)
- **Ligar/Desligar** sem perder a configuração, e **Enviar teste** para ver funcionando

Se o bot reiniciar antes da hora de apagar uma mensagem, ele apaga quando voltar. Bots que entram no servidor são ignorados.

## Como configurar

### 1. Criar o bot
1. Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e clique em **New Application**.
2. Na aba **Bot**, clique em **Reset Token** e copie o token. **Não compartilhe com ninguém.**
3. Ainda na aba **Bot**, ative **Server Members Intent** (em *Privileged Gateway Intents*) e salve. Sem isso o `/boas_vindas` não percebe quem entra (o resto funciona mesmo assim).

### 2. Convidar o bot para o servidor
Na aba **OAuth2 > URL Generator**:
- Scopes: `bot` e `applications.commands`
- Bot Permissions: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Use External Emojis` e, se for mencionar @everyone, `Mention Everyone`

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
GUILD_ID=id_do_seu_servidor      # opcional: faz os comandos aparecerem na hora
FUSO_HORARIO=America/Sao_Paulo   # opcional: fuso das mensagens automáticas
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
- `/anúncio` e `/mensagens_automáticas`: quem tem **Gerenciar mensagens**
- `/boas_vindas`: quem tem **Gerenciar servidor**

Dá para mudar isso em Configurações do servidor > Integrações > (seu bot).

## Dados salvos
Rascunhos, modelos, imagens e vídeos enviados, mensagens automáticas e a configuração das boas-vindas ficam na pasta `data/`. Se trocar o bot de computador ou hospedagem, leve essa pasta junto. Para guardar em outro lugar, defina `DATA_DIR` no `.env`.

## Scripts
- `npm run build`: compila o código para `lib/`
- `npm start`: liga o bot (depois do build)
- `npm run dev`: liga direto do TypeScript e reinicia sozinho quando o código muda
- `npm run pacote`: gera o `.zip` para a hospedagem (`-- --com-token` inclui o `.env`)
- `npm run deploy`: só registra os comandos, sem ligar o bot
- `npm run typecheck`: verifica os tipos do TypeScript
- `npm run icones`: gera de novo os ícones da pasta `emojis/` (veja [Ícones](#ícones))

## Créditos
Ícones da [Lucide](https://lucide.dev), sob a licença ISC; alguns vêm do Feather, sob a licença MIT. Os textos das licenças estão em [`emojis/LICENSE-lucide.txt`](emojis/LICENSE-lucide.txt).
