# Restock, entregas e avaliações por DM

Três sistemas que seguem o contrato do site (`CONTRATO-BOT.md`). O site decide **o que** sai e **para quem**; o bot manda a DM e conta o resultado. Tudo vai **só para a DM do cliente**: nunca para um canal, um ticket ou um e-mail.

| Sistema | O que faz | Vem ligado? |
|---|---|---|
| **Notificações de restock** | Avisa quem tocou em **AVISAR QUANDO VOLTAR** no site | Sim: começa quando os Pedidos do site estão conectados |
| **Sistema de Entregas** | Manda o produto comprado | Não |
| **Sistema de Feedback** | Pede a avaliação depois da entrega e lembra até o cliente avaliar | Não |

Os três ficam em `/painel` → **Configurações**.

## Ligar

1. **Configurações → Pedidos do site → Conexão com a loja**, com o mesmo segredo que está no site. Também dá para pôr `BOT_SEGREDO` nas variáveis da hospedagem.
2. O servidor que recebe os Pedidos do site é onde os três sistemas funcionam.
3. O restock já começa. O botão **AVISAR QUANDO VOLTAR** aparece no site depois da primeira busca do bot, e some se ele ficar 3 dias sem buscar.
4. **Configurações → Sistema de Entregas → Ligar.** Compras pagas antes da primeira busca não são enviadas. Se você desligar e ligar de novo, o que ficou esperando no site também sai.
5. **Configurações → Sistema de Feedback → Ligar.** Precisa das Entregas ligadas: o site só libera a avaliação depois que a DM da entrega chega.
6. Escolha o **Canal de registros** de cada um e deixe visível só para a equipe.

## Sem repetir

Cada aviso, entrega ou pedido de avaliação tem um ID do site. O bot anota no disco que começou, manda e anota o resultado. Se cair no meio, procura a mensagem na DM antes de mandar outra. Se o site não recebeu a confirmação, o bot confirma de novo sem mandar nada. Os IDs saem depois de 90 dias.

| Situação | O que acontece |
|---|---|
| DM fechada, cliente fora do servidor ou conta que não existe | Conta o motivo ao site e não insiste |
| Discord fora do ar | Conta como `temporario`: o site devolve depois |
| Site fora do ar | Nada sai. O bot tenta de novo e avisa nos registros na terceira falha seguida |
| Link que não é da loja | Não manda, e a falha aparece no painel |

## Restock

A cada 30 segundos o bot reserva os avisos prontos e manda um de cada vez. Em **Envio** você muda a pausa entre as DMs e os outros sites aceitos nos links. Em **Mensagem**, o texto, o botão e as imagens.

O painel mostra quantos esperam, quantos estão na fila, os enviados e as falhas, contados pelo site. Os mesmos números aparecem em **Pedidos do site**. Os registros mostram só quantidades: quem pediu o aviso nunca aparece junto do produto.

### Novas inscrições

Cada pessoa que entra na lista de espera vira um aviso no **canal dos administradores**. Escolha o canal em **Restock → Novas inscrições** (ou em **Configurações → Canais**, que também cria um só para administradores). Já vem ligado; sem canal escolhido, as inscrições ficam guardadas.

- A cada 10 segundos o bot busca as inscrições novas, grava, confirma ao site e posta o aviso.
- A mesma pessoa no mesmo produto e opção não gera outro aviso, a não ser que a primeira inscrição já tenha terminado.
- Sem Discord vinculado, a inscrição é registrada e a mensagem diz isso.
- Canal que quem não é da equipe vê não serve: o bot não posta e o painel diz por quê.
- Sem permissão no canal ou Discord fora do ar: a inscrição fica guardada, o canal de registros avisa (sem o cliente) e o bot tenta de novo em 1, 2, 5, 10, 15 e depois 30 minutos.
- **Ver lista de espera**, **Ver cliente** e **Remover da lista** só funcionam para administradores, e a resposta só aparece para quem clicou. A lista e a remoção são sempre as do site.
- No canal o e-mail sai mascarado; inteiro, só em **Ver cliente**.
- No disco, o e-mail fica cifrado. As inscrições encerradas saem depois de 90 dias.

#### Pelo WhatsApp

O bot não manda WhatsApp: quem chama o cliente é a equipe.

- O site só oferece essa opção quando o canal dos administradores está escolhido e funcionando (o bot manda `"whatsapp": true` ao buscar).
- O aviso mostra o número, se a pessoa autorizou e o botão **Abrir WhatsApp** (também em **Ver cliente**), que abre a conversa. Sem autorização, não há botão e o bot nunca pede para chamar.
- Quando o produto volta, sai no mesmo canal **PRODUTO VOLTOU: AVISAR NO WHATSAPP**, com **Abrir conversa** (mensagem pronta), **Já avisei** e **Número sem WhatsApp**. Sai mesmo com os avisos de novas inscrições desligados.
- O link só é usado se for do WhatsApp e do número daquele cliente. Senão, o bot abre a conversa sem a mensagem pronta.
- Se o produto esgotar e voltar antes de alguém chamar, sai outro aviso e o anterior fecha.
- Quando a inscrição termina, as mensagens do canal passam a mostrar só `+55 (11) 9••••-5678`. No disco, o número e o link ficam cifrados e são apagados nessa hora.
- O número nunca vai para o console nem para o canal de registros.

**Depende do site:** as rotas estão em [`pedido-lista-de-espera.md`](pedido-lista-de-espera.md). Enquanto elas não existem, o painel mostra que o site ainda não manda as inscrições.

## Entregas

Só recebe quem ligou o Discord à conta do site, com o e-mail do Discord confirmado. Os outros continuam recebendo o produto no site.

Em **Ver entregas** a equipe procura um pedido e pode:

- **Liberar** uma entrega que espera preparação, com o conteúdo e as instruções. Robux e Gamepass não: a confirmação sai sozinha quando o pedido fica **entregue** em **Pedidos do site**.
- **Reenviar** uma que falhou, depois que o cliente abrir a DM ou entrar no servidor.
- **Cancelar** a entrega por DM. O pagamento não muda.
- Escolher o **Formato do produto**, se ele sai sozinho ou só com a liberação da equipe, e as instruções.

**O conteúdo entregue** (a conta, a chave, o link) vem do site na hora e vai direto para a DM. O bot não guarda no banco, nos registros nem em nenhuma tela. Uma entrega grande vai num arquivo `entrega.txt`.

## Avaliações

- A primeira mensagem sai depois da DM da entrega; os lembretes, a cada **5 horas** (de 1 a 720).
- Antes de cada um o bot pergunta ao site se ainda pode. Avaliou, cancelou ou devolveu: para.
- O bot repassa ao site as avaliações que a loja manda para ele. Se faltar algo, o aviso do site aparece no painel.
- O máximo por pedido é **sem limite** enquanto o cliente não avaliar. O Discord limita bots que mandam muitas DMs repetidas: um máximo de 3 a 5 e o **botão para parar** diminuem bastante esse risco.

## Rotas usadas

Todas em `LOJA_URL`, assinadas com o `BOT_SEGREDO` pelo `src/pedidos/rdn-loja.mjs`.

| Sistema | Rotas (`/v1/bot/...`) |
|---|---|
| Restock | `restock/pegar`, `restock/resultado`, `restock/saude` |
| Novas inscrições | `restock/inscricoes/pegar`, `confirmar`, `lista`, `detalhe`, `remover` e `restock/whatsapp/resultado` (assinadas em `src/pedidos/api.ts`) |
| Entregas | `entrega/pegar`, `resultado`, `lista`, `detalhe`, `liberar`, `reenviar`, `cancelar`, `formatos`, `formato`, `saude` |
| Feedback | `feedback/pegar`, `confirmar`, `lembrete`, `encerrar`, `avaliacoes`, `saude` |

O contrato não descreve os campos das respostas de `lista`, `detalhe`, `formatos` e `saude`. O painel lê os nomes mais prováveis, e um número que ele não reconhece aparece como "o site não informou".
