# Sistema de Entregas e Sistema de Feedback

Dois sistemas que trabalham juntos depois da compra. Tudo o que o cliente recebe vai **só para a DM dele**: nunca para um canal, um ticket ou um e-mail.

- **Sistema de Entregas:** quando a loja registra a entrega de uma compra paga, o cliente recebe o produto na DM.
- **Sistema de Feedback:** depois da entrega, o cliente recebe um pedido de avaliação e lembretes até avaliar.

Os dois ficam em `/painel` → **Configurações** e vêm **desligados**.

## Ligar

1. **Loja da Ereemby conectada**, com a chave que tem `orders:read` e `customers:read`. Sem `customers:read` a loja não informa o Discord do cliente, e todas as compras ficam em **Clientes sem Discord ligado**.
2. **Configurações → Sistema de Entregas → Ligar.** Valem as compras pagas a partir desse momento. As antigas nunca são enviadas.
3. **Configurações → Sistema de Feedback → Ligar.** Ele precisa saber quem já avaliou: usa o mesmo aviso dos **Feedbacks do site** (Automações). Sem isso, ele não liga.
4. Escolha o **Canal de registros** de cada um. Deixe visível só para a equipe.

Só um servidor por vez pode ligar cada sistema, porque a loja é uma só.

## Para quem vai a entrega

O bot usa o Discord que o cliente **ligou à conta da loja**. Nome de usuário, e-mail ou um ID digitado nunca valem. Com **Conferir no site** ligado e a integração Rei dos Nitros ativa, o pedido também precisa estar na conta daquele Discord no site.

| Situação | O que acontece |
|---|---|
| Sem Discord ligado | Não envia. Avisa a equipe e confere de novo por 60 dias: se o cliente ligar, recebe |
| A loja e o site mostram contas diferentes | Não envia para nenhuma |
| DM fechada | Marca como **falha**, avisa a equipe e não insiste. Depois que o cliente abrir a DM, use **Reenviar** |
| Discord, loja ou site fora do ar | Espera e tenta de novo |
| Pedido devolvido ou cancelado | Cancela a entrega e os lembretes |
| Um item ainda sem entrega | Espera a compra inteira |

## Sem repetir

Existe um registro por pedido no banco do bot. Antes de cada envio ele anota que começou. Se o bot cair no meio, procura a mensagem na DM do cliente antes de mandar outra. Só uma pessoa da equipe consegue mandar a mesma entrega duas vezes, com confirmação.

## O conteúdo entregue

A conta, a chave ou o link ficam **só na loja**. O bot lê na hora de mandar e não guarda no banco, nos registros nem na confirmação ao site. Nenhuma tela da equipe mostra o conteúdo.

## Formatos

O bot reconhece **código ou key**, **conta**, **assinatura**, **arquivo digital** e **outro produto** pelo nome, pela categoria e pelo que foi entregue. Cada formato tem suas instruções, que você muda em **Mensagem**. Para escolher o formato de um produto, abra um pedido dele em **Ver entregas**.

Uma entrega grande vai num arquivo `entrega.txt`. Um link `https://` também vira botão. Para criar um formato novo, basta uma linha em `src/posvenda/formatos.ts`.

**Entrega manual:** o produto sai quando alguém registra a entrega na loja. Se o site tiver a rota descrita abaixo, ele também pode segurar um pedido com `liberado: false`.

## Lembretes

- A primeira mensagem sai depois da entrega; os lembretes, a cada **5 horas** (de 1 a 720).
- O máximo por pedido é **sem limite** enquanto o cliente não avaliar. Você pode pôr um número.
- Antes de cada lembrete o bot confere a avaliação, o pagamento e o Discord. Se não conseguir conferir, não manda.
- **Botão para parar os lembretes:** opcional. O cliente encerra os lembretes daquele pedido.
- **O botão de avaliar** abre o pedido em **Minhas compras**, onde o site recebe as avaliações hoje. A opção **página do produto** só serve quando essa página tiver a seção de avaliações.

O Discord limita bots que mandam muitas DMs repetidas e pode bloquear a abertura de novas conversas. O bot manda devagar, mas um máximo de lembretes e o botão para parar diminuem bastante esse risco.

## O que o site precisa ter

Sem nada disto os dois sistemas já funcionam com a loja da Ereemby. As rotas servem para o site segurar entregas, confirmar avaliações e receber o resultado de cada envio. Enquanto elas não existem, o bot guarda os resultados por 30 dias e manda quando elas aparecerem. Depois que o site responde pela primeira vez, uma falha dele segura os envios. Para o bot procurar as rotas de novo, desligue e ligue o sistema.

O pedido pronto para o site, com os formatos e um exemplo de assinatura, está em [`pedido-para-o-site.md`](pedido-para-o-site.md).
