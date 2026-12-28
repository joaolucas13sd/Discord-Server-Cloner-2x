# Pedidos do site (Robux, Gamepass, Roleta e Raspadinha)

A loja registra o pedido, os dados do cliente e o prêmio. O bot recebe cada evento, avisa no canal certo, cuida do ticket de Gamepass e confirma a entrega. É o lado do bot do "Contrato entre a loja e o bot central".

## Ligar

1. No serviço de pedidos (Cloudflare Worker), grave o segredo `BOT_SEGREDO` com 32 caracteres ou mais.
2. No bot, conecte de um destes jeitos (só o dono do bot):
   - **/painel → Configurações → Pedidos do site → Conexão com a loja → Conectar**: confira o endereço do Worker, que já vem preenchido, e cole o mesmo segredo. Ele fica cifrado e não aparece mais.
   - ou na variável de ambiente `BOT_SEGREDO` (na Discloud, no arquivo `.env` da aplicação), e reinicie o bot. O endereço já vem pronto (`LOJA_URL` troca). Com o bot num servidor só, os pedidos chegam nele sozinhos; com mais de um, clique em **Receber neste servidor**.
3. Escolha os cinco canais em **Pedidos do site** ou em **Canais → Logs de produtos**. Todos precisam ser só da equipe: em canal que @everyone vê, o bot não posta.
4. Use **Enviar teste** em cada canal. O teste sai do bot, passa pela loja e volta como um pedido de verdade.
5. Para o Gamepass: **Tickets → painel → opção → Pedido de Gamepass → ligar**.

A hospedagem do bot não recebe requisições de fora, então o bot busca os eventos a cada 15 segundos (`GET /v1/bot/eventos`) e confirma só depois de gravar no disco. No serviço, deixe `BOT_URL` vazio.

As chamadas usam o módulo da loja, `src/pedidos/rdn-loja.mjs`, sem nenhuma mudança: para atualizar, troque o arquivo.

## Os canais

| Canal | O que chega |
|---|---|
| Robux | Compra paga |
| Gamepass | Compra paga, com o jogo e o link (só link do Roblox vira link) |
| Roleta Robux | Participação paga e resultado do giro |
| Raspadinha Pix | Compra paga e prêmio, com a chave Pix inteira |
| Entregas | Mudança de entrega, ticket de Gamepass, cancelamento depois do pagamento e reembolso |

Pedido criado e ainda sem pagamento só fica registrado. **Pedido não localizado** avisa em vermelho: confira o código antes de entregar. Canal desligado continua registrando, sem mensagem. Canal sem escolha ou com problema guarda os avisos até resolver.

O usuário do Roblox sai entre crases, para copiar com um toque.

Uma compra de Robux para várias contas do Roblox chega como um pedido por conta (`ROBLOX-0012-1`, `ROBLOX-0012-2`), e cada um é entregue em separado. O cartão mostra a skin da conta, o Display Name, **1 de 2**, quantos Robux ela recebe e a forma de pagamento. **Buscar pelo número** com `ROBLOX-0012` ou com o ID da loja mostra a compra inteira. Quando a equipe troca ou completa a conta no painel do site, sai outro cartão, **PEDIDO ATUALIZADO**: vale o mais novo. Os campos estão em [`robux-site.md`](robux-site.md).

Estas mensagens são o lugar onde a equipe atende, com **Abrir pedido**. As [Compras de Robux](../README.md#compras-de-robux), que mostram cada compra com a skin do cliente, têm o canal delas: use outro canal, ou desligue o Robux daqui, para a mesma compra não aparecer duas vezes.

### As mensagens

Todas seguem o mesmo padrão: o título, um destaque, uma frase, os dados em lista, a skin do cliente ao lado do título e os botões. Os textos ficam em `src/pedidos/canal.ts`.

| Evento | Título |
|---|---|
| Compra de Robux ou de Gamepass | NOVO PEDIDO — ROBUX, NOVO PEDIDO — GAMEPASS ROBLOX |
| Participação na Roleta | NOVA PARTICIPAÇÃO — ROLETA ROBUX |
| Compra da Raspadinha | NOVA COMPRA — RASPADINHA PIX |
| Resultado do giro ou da raspadinha | RESULTADO — … |
| Mudança de entrega | ATUALIZAÇÃO DE ENTREGA |

O **Status** da mensagem acompanha o pedido: quando ele muda, a mesma mensagem é editada. Na Roleta as etapas são separadas: participação confirmada, resultado definido, aguardando entrega, em entrega e entregue. Se a skin não carrega, vai a imagem da loja, e a mensagem diz isso.

### Frases variadas

Com **Usar frases variadas**, no painel dos Pedidos do site (vem desligado), a compra paga (Robux, Gamepass, Roleta e Raspadinha) e o resultado da Roleta e da Raspadinha têm títulos e frases que mudam, e cada passo da entrega também: ticket aberto, em atendimento, aguardando entrega, em entrega, entregue e prêmio entregue. O título e a frase mudam a cada mensagem, e uma combinação só volta depois de todas as outras (70 para cada compra, resultado e entrega concluída; 12 para os passos do meio). Os textos ficam em `src/pedidos/festas.ts`; ao mudar, mantenha a quantidade de títulos e de frases sem divisor em comum (7 e 10, por exemplo). No canal das entregas, a mensagem mostra também o caminho do pedido, com os passos feitos marcados. Cancelado e reembolsado saem em vermelho, avisando para não entregar. Pedido não localizado sai sem festa, com o alerta.

## Status

| Categoria | Caminho | Quem muda |
|---|---|---|
| Robux | Aguardando entrega → Em entrega → Entregue | Cargo de Suporte e quem usa os pedidos do site |
| Gamepass | Ticket aberto → Assumir → Aguardando entrega → Entregue | Os mesmos, e os cargos da opção do ticket (dentro dele) |
| Roleta e Raspadinha | Prêmio pendente → Em entrega → Prêmio entregue | Quem cuida dos pagamentos de prêmios |

O passo final é sempre o botão **Produto Entregue**: ele mostra a prévia, pede o comprovante, publica na [Central de entregas](central-de-entregas.md) e só então marca o pedido. Os cargos de entregador da Central também confirmam. Nada se conclui sozinho, e pagamento, cancelamento e reembolso só mudam pela loja.

## Chave Pix e e-mail

- A chave completa sai no canal da Raspadinha, entre crases, para copiar com um toque. Quem vê o canal vê a chave: deixe só para quem paga. O bot não posta se @everyone ou os cargos de membro enxergam o canal.
- Nos outros lugares ela sai escondida. **Ver chave Pix**, em **Abrir pedido**, mostra a completa para quem cuida dos pagamentos, numa mensagem que só a pessoa vê. A loja guarda cada consulta no histórico do pedido.
- Até o aviso sair, a chave espera no disco cifrada, e depois é apagada. Ela não vai para os registros nem para o console.
- O e-mail que o cliente digita no ticket vai só para a loja conferir. Cinco tentativas erradas pedem uma espera de 10 minutos.

## Pedidos do site ou Prêmios?

O módulo **Prêmios** reconhece as compras da Roleta e da Raspadinha sozinho, com um estoque de chaves no bot. Aqui quem define o prêmio é a loja. Os dois controlando a mesma compra fariam a equipe pagar duas vezes, então só um cuida de cada produto:

- com os Prêmios ligados, esses dois canais ficam parados aqui;
- para ligar os Prêmios com a loja conectada, desligue antes o canal do produto em **Pedidos do site**.

## Se algo falhar

| Situação | O que o bot faz |
|---|---|
| A loja não responde | Tenta 3 vezes, espera mais a cada falha (até 5 minutos) e avisa nos registros na terceira seguida |
| O bot caiu ou o disco encheu | Não confirma: a loja manda de novo por cerca de 4 dias. Depois, **Reenviar falhas** |
| O mesmo evento chegou duas vezes | Ignora pelo `id` |
| Evento atrasado (`sequencia` menor) | Não volta o status |
| A loja caiu com o cliente abrindo o ticket | Oferece abrir sem o pedido; se o ticket já abriu, avisa a loja depois |
| Tipo de evento que o bot não conhece | Registra a falha e segue com os outros |
