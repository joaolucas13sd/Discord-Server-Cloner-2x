# Reembolsos e garantias

No ticket, a IA entende que o cliente quer um reembolso ou usar a garantia, acha a compra, confere os termos oficiais da loja e responde. O que se encaixa vai para os responsáveis já conferido. O que não dá para confirmar vai para uma pessoa. O bot nunca paga nem troca nada: quem conclui é a equipe.

Fica em **/painel → Configurações → Reembolsos e garantias**.

## Antes de começar

1. **IA**: a chave conectada, a IA ligada e a opção do ticket com a IA (Tickets → painel → opção). Numa opção sem IA, os pedidos continuam indo direto para a equipe.
2. **Loja**: conectada, com a permissão `orders:read`. É de lá que vêm o produto, as datas, o pagamento e a entrega.
3. **Termos**: com o tema do site conectado, o bot lê sozinho a página de termos (`pages/regras.liquid` e parecidas), só para leitura, a cada 6 horas. Em **Termos** dá para ler na hora, baixar o texto que a IA usa e escrever **Regras da equipe** para o que não está no site.
4. **Cargos**: um ou mais para reembolsos e para garantias. Sem eles, o bot marca quem atende o ticket.
5. **Canal**: um canal só da equipe para os cartões das solicitações.

**Política de Reembolso:** os termos do site citam essa página, mas ela não está no tema. Copie o texto oficial em **Termos → Regras da equipe** (ou mande um `.txt`). Enquanto ela não estiver lá, o que depender dela vai para uma pessoa.

## Como funciona

1. O cliente explica o problema com as palavras dele. Uma dúvida ("qual é o prazo da garantia?") é só respondida.
2. O bot acha a compra: a que foi escolhida no Sistema de Compras, as do e-mail já confirmado ou as da conta da loja ligada ao Discord. Com mais de uma, o cliente escolhe. Sem nenhuma, ele confirma o e-mail pelo Sistema de Compras. Um e-mail ou número de pedido só escrito na conversa não basta.
3. A IA lê os termos inteiros, os dados da compra com os dias já contados e a conversa (sem dados pessoais).
4. O bot confere a resposta dela e só então avisa o cliente.

| Resultado | O que acontece |
|---|---|
| Reembolso dentro dos termos | O cliente vê a regra e escolhe **PIX** ou **saldo na loja**. Depois, os responsáveis são marcados |
| Garantia válida | Os responsáveis são marcados com o produto, o pedido e o motivo |
| Fora dos termos | O cliente vê o motivo, a regra e as alternativas, e tem o botão **Pedir análise de uma pessoa** |
| Falta um dado | A IA pergunta (até 3 vezes) |
| Não dá para confirmar | Vai para os responsáveis, com o que falta conferir |

### O que o bot confere sozinho

A IA não decide sem prova. O caso vai para uma pessoa quando:

- a regra apontada não está escrita, palavra por palavra, nos termos ou no anúncio;
- o prazo não aparece na regra, ou não bate com os dias que passaram;
- os termos ou o anúncio podem dar um prazo maior para aquele produto;
- a loja não registrou a data da entrega, ou o pagamento não consta como aprovado;
- o cliente relata um defeito dentro do prazo e a IA negaria por outro motivo;
- a mesma compra já tem uma solicitação aberta ou concluída;
- a loja, a IA ou os termos não estão disponíveis.

Os dias são corridos, pelo fuso do bot, e o último dia ainda vale.

## A chave PIX

- O cliente informa pelo botão. Se ele escrever no ticket, o bot guarda e apaga a mensagem (precisa de **Gerenciar mensagens**).
- Ela fica cifrada e só aparece inteira para os responsáveis por reembolsos e para quem administra este módulo, em **Ver a chave PIX**. Só quem clicou vê, e cada consulta fica registrada.
- No ticket, no cartão e nos registros ela aparece mascarada. Quando a solicitação termina, ela é apagada.
- **Não pedir a chave PIX** deixa a equipe combinar a devolução com o cliente.

## O trabalho da equipe

O cartão mostra o ticket, o cliente, o produto, o pedido, o motivo, o resultado, a regra, o responsável e o status, e se atualiza sozinho. Os botões:

- **Assumir**: você fica como responsável.
- **Marcar como reembolsado** ou **Marcar como atendida**: use depois de pagar ou trocar. O cliente é avisado no ticket, ou na DM se ele já fechou.
- **Recusar**: o motivo que você escrever vai para o cliente.

Se o cliente aprovado não disser em 1 hora como quer receber, a equipe é avisada.

## Quando algo falha

| O que aparece | O que fazer |
|---|---|
| "Falta os termos" | Conecte o tema do site ou escreva as regras em **Termos** |
| "Não consegui reler os termos do site" | O bot usa a última leitura e tenta de novo em 1 hora |
| Tudo vai para uma pessoa por falta do anúncio | O produto do pedido não existe mais na loja, ou mudou de nome |
| A IA não analisa | Veja se a análise está ligada e se a opção do ticket tem a IA |

## Para quem mexe no código

`src/solicitacoes/`: `analise.ts` (o pedido à IA e a conferência), `caso.ts` (o caminho no ticket), `cliques.ts` (botões), `mensagens.ts` (cartões), `painel.ts` e `dados.ts`. Os termos são lidos em `src/loja/termos.ts`. Testes: `npm test -- solicitacoes`.
