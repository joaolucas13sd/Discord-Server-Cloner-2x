# Central de entregas

Todo pedido que a equipe entrega passa por aqui, seja do site, da Roleta ou das filas. Cada entrega vira um registro só, é publicada no tópico do produto com o cliente marcado e, nos pedidos manuais, avisa o comprador por DM. O código está em `src/entregues/`.

## Ligar

1. **/entregas** (ou **/painel → Configurações → Central de entregas**).
2. **Configurar sozinho**: usa o canal `pedidos-entregues` que já existe, cria os tópicos que faltam, acha o cargo **Entregador** e liga. Dá para fazer cada passo pelos menus.
3. **Ajustar ou testar um produto → Testar a publicação**: manda um exemplo no tópico, com a sua conta no lugar do cliente. Nada é registrado.

A Central vem desligada. Desligada, as entregas continuam sendo registradas, sem publicação nem DM. Ligada, vale para o que for entregue dali em diante.

O bot precisa de **Criar tópicos públicos** (ou **Criar posts**, num fórum), **Enviar mensagens em tópicos** e **Anexar arquivos** no canal principal. O painel avisa quando os clientes não veem o canal: a marcação não chega a quem não vê. O bot não muda essa permissão.

## Os produtos

| Produto | Tópico | O que é publicado | Quem confirma | DM |
|---|---|---|---|---|
| Robux | `💰・entregas-robux` | Os dados da compra e a skin de agora | **Produto Entregue**, no pedido | desligada |
| Gamepass | `🎮・entregas-gamepass` | O mesmo, com o jogo e a gamepass | **Produto Entregue**, no pedido ou no ticket | desligada |
| Roleta Robux | `💸・entregas-roleta-robux` | O mesmo padrão do Robux, com o prêmio que saiu no giro | **Produto Entregue**, na participação | desligada |
| Raspadinha Pix | `🎟️・entregas-raspadinha-pix` | O registro do Pix, em imagem | **Produto Entregue**, na compra | desligada |
| Discord Nitro | `💎・entregas-discord-nitro` | O banner, com o avatar e o usuário do cliente | **Já foi Entregue**, no canal da fila | ligada |
| Decoração de Perfil | `🎨・entregas-decoração` | A captura de tela enviada pela equipe | **Já foi Entregue**, no canal da fila | ligada |
| Impulsos Discord | `🚀・impulsos-entregues` | A quantidade e o valor, sem o convite do servidor | **PEDIDO ENTREGUE** ou **Já foi Entregue**, na fila | ligada |

A DM e o link do botão de comprar mudam no painel, produto por produto.

## Produto Entregue

1. O bot lê o pedido no site na hora e confere o cargo, o pagamento, o prêmio e se ele já foi entregue.
2. Mostra a prévia da mensagem e onde ela vai sair. Só quem clicou vê.
3. **Confirmar entrega** pede o comprovante. Na Raspadinha, pede também a data e a hora do Pix e, se houver, o ID da transação.
4. Publica. Só depois de a mensagem estar no tópico, marca o pedido como entregue no site.

| Situação | O que acontece |
|---|---|
| A publicação falha | O pedido continua como estava, e a pessoa vê o motivo |
| O destino está com problema antes de confirmar | A prévia diz o que falta. **Marcar e publicar depois** registra agora e publica quando der |
| O site recusa | A mensagem é apagada, e o registro fica como desfeito |
| O site não responde | A entrega vale, e o bot marca no site quando ele voltar |
| Dois cliques, duas pessoas ou o mesmo aviso de novo | Uma entrega só: o registro é único por servidor, produto e pedido |
| O bot cai no meio | Ao voltar, procura a mensagem no tópico antes de mandar outra |

O bot não envia Robux nem Pix. Ele registra o que a equipe já fez.

## O registro do Pix

A imagem mostra o valor do prêmio, a data e a hora que quem pagou informou e o usuário do Discord. CPF, chave Pix, instituição e nome aparecem como **CENSURADO**: esses dados nem chegam ao desenho. Sem ID da transação, a imagem diz **Não informado**, e o bot recusa um ID que pareça uma chave Pix. No rodapé: "Registro de entrega — Rei dos Nitros. Não é um comprovante bancário."

## Decoração de Perfil: a captura é obrigatória

**Já foi Entregue** abre o envio da captura. O bot confere se o arquivo é mesmo uma imagem, mostra a prévia e deixa trocar antes de confirmar. Sem uma captura válida, o pedido não fica como entregue, com a Central ligada ou desligada. A imagem fica guardada com a entrega, em **Ver comprovação**.

## Quem pode

| Ação | Quem |
|---|---|
| Ver os pedidos para entregar, confirmar, enviar a captura e consultar as próprias entregas | Os cargos de entregador e quem cuida de cada produto |
| Ver a chave Pix da Raspadinha | Quem cuida dos pagamentos. Os entregadores, só se **Mostrar a chave Pix** estiver ligado |
| Corrigir a chave Pix | Só quem cuida dos pagamentos |
| Canais, tópicos, cargos, todas as entregas, publicar de novo, reenviar a DM e desfazer um registro | **Administrador**, ou os cargos com a função **central de entregas** |

O bot confere o cargo em cada clique. Os cargos escolhidos aqui entregam todos os produtos; os do painel de cada fila, só os dela.

## O registro

Cada entrega guarda o pedido, o produto, a origem (site, entrega manual ou Roleta), o Discord ID e o usuário do cliente, quem entregou, a data, o status, o canal e o ID da mensagem, o comprovante, a captura e o histórico. **Ver as entregas** filtra e busca pelo pedido, pelo cliente ou pela conta do Roblox.

Fica em `data/entregues.db`, com uma cópia por dia, e as capturas ao lado. O que falha é tentado de novo sozinho, com espera cada vez maior, e aparece no filtro **Com falha** e no canal de registros. As DMs que não chegaram têm o filtro delas.

No Kiro, cada cliente consulta só as entregas dele, e os administradores consultam todas. O Kiro não confirma uma entrega que precise de captura.

## Outro produto no futuro

1. Uma entrada em `src/entregues/produtos.ts`: nome, ícone, tópico, botão de comprar, o tipo de imagem e se a DM vem ligada.
2. Quando a equipe confirmar, chame `registrarEntrega(...)` e, se ela for nova, `registrada(guild, entrega)`.

O painel, os tópicos, a publicação, a DM, o histórico, as permissões e as novas tentativas já servem para ele. A pasta `src/entregues/` não importa os módulos dos produtos: são eles que a chamam (`src/pedidos/central.ts`, `src/filas/central.ts` e `src/premios/entrega.ts`).
