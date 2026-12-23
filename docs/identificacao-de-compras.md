# Sistema de Compras (identificação nos tickets)

O cliente informa o e-mail da compra ao abrir o ticket, confirma com um código que chega nesse e-mail e escolhe o pedido. A equipe vê o produto, o valor, a data, o pagamento e a entrega registrada na loja.

Com a [Integração com a Rei dos Nitros](integracao-clientes.md) ligada, quem conectou o Discord no site é reconhecido sozinho, e os passos do e-mail e do código viram uma segunda opção.

## Ligar

1. **Loja:** em **Produtos → Conectar loja**, com uma chave v2 da Ereemby que tenha `orders:read`. O botão **Testar o site** confere.
2. **E-mail de verificação** (só o dono do bot): em **/painel → Configurações → Sistema de Compras → E-mail de verificação**, conecte um serviço que envia e-mails:
   - **Brevo:** crie a chave em *SMTP & API → API Keys* e deixe o remetente ativo em *Senders*.
   - **Resend:** crie a chave em *API Keys* e use um remetente do domínio verificado em *Domains*.
   A chave fica cifrada e não aparece mais. Use **Enviar teste**.
3. **Ligar**, na mesma tela.
4. Em **Tickets → painel → opção → Identificação da compra**, ligue nas opções sobre produtos. Uma opção usa a identificação da compra ou o pedido de Gamepass, não os dois.

A caixa conectada em **E-mails** não serve para enviar: ela só tem permissão de leitura.

## O caminho do cliente

1. O formulário do ticket ganha a pergunta do e-mail (opcional). Com 5 perguntas na opção, o Discord não deixa pôr outra: o cartão dentro do ticket pede o e-mail.
2. O bot procura as compras e manda um código de 6 números. O cartão é igual com ou sem compras nesse e-mail, então digitar o e-mail de outra pessoa não revela nada.
3. Com o código certo, aparecem as compras, das mais novas para as mais antigas, com páginas.
4. Ao escolher, o canal muda de nome (`🔥・3-meses-de-nitrox`), e o cartão do pedido aparece no fim da conversa.

### E-mail cadastrado

Depois do código certo, o e-mail fica cadastrado para aquele Discord. Nos próximos tickets, o bot não pergunta de novo nem manda código: já mostra as compras. Se a opção não tem outras perguntas, o ticket abre direto, sem formulário.

**Mudar o e-mail cadastrado**, no cartão do ticket, troca o e-mail: o novo só vale depois do código que chega nele, e até lá continua o antigo. Deixar o campo vazio apaga o cadastro. Só quem abriu o ticket mexe nisso.

Em qualquer passo há **Não é sobre um produto adquirido**, **Usar outro e-mail** ou **Escolhi a compra errada**. O ticket nunca fecha nem trava por causa disso.

## Status da entrega

| Status | Quando |
|---|---|
| Produto entregue | A loja registrou uma entrega deste item |
| Aguardando entrega | Sem entrega registrada, mesmo que já esteja pago |
| Entrega com pendência | Outros itens da compra foram entregues, e este não |
| Pedido cancelado | Cancelado, vencido ou reembolsado |

Para Robux, Gamepass e prêmios, a Ereemby não sabe quando a equipe entrega. Com os **Pedidos do site** conectados, vale o status do serviço de pedidos.

## O que o cliente recebeu

**Ver produto entregue**, no cartão do pedido, mostra a conta, a chave ou o código que a loja entregou. Só administradores conseguem: o dono do servidor, quem tem a permissão **Administrador** e quem tem o **Cargo de Administrador** do bot. A resposta aparece só para quem clicou. O conteúdo não fica no canal, no transcript, nos registros nem no disco; os registros dizem só quem abriu, de qual pedido e em qual ticket.

## Equipe

**Consultar (equipe)**, no cartão, procura um pedido pelo ID e liga ele ao ticket (com a integração do site, abre antes o cadastro e o histórico do cliente). Pode usar quem atende o ticket ou, se você escolher cargos em **Sistema de Compras → Cargos**, só eles (e quem configura o sistema).

## Segurança

- O código vale 10 minutos, serve uma vez e para depois de 5 erros. Há 1 minuto entre os envios, até 5 pedidos por hora de cada pessoa e 4 para cada e-mail.
- O código fica só na memória. O e-mail só é guardado depois de confirmado, cifrado, e não vai para outro servidor no backup. No ticket e nos registros, o e-mail aparece escondido (`la•••@g•••.com`), e o código nunca aparece.
- O bot só lê a loja: não muda pedidos.
- **Aceitar o Discord** (desligado): se o cliente ligou este Discord à conta dele no site, as compras aparecem sem o código. Precisa de `customers:read` na chave da loja.

## O que acontece em cada falha

| Falha | O que o bot faz |
|---|---|
| E-mail com formato errado | Avisa antes de abrir o ticket |
| Nenhuma compra no e-mail | Não envia o código; o cartão explica e deixa trocar o e-mail |
| Site ou serviço de e-mail fora | Abre o ticket, avisa o cliente e deixa tentar de novo; a equipe vê o motivo nos registros e no Diagnóstico |
| Código errado ou vencido | Diz quantas tentativas restam ou pede outro código |
| Pedido que não existe mais | Avisa e deixa escolher outro |
| O canal não mudou de nome | O atendimento segue; o Discord só deixa trocar o nome 2 vezes a cada 10 minutos |
| O bot reiniciou antes do código | O cliente pede outro |
