# E-mails e códigos de verificação

O bot acompanha caixas de e-mail autorizadas, reconhece os códigos de verificação dos serviços (Disney+, Netflix, HBO Max, Prime Video, Spotify, Crunchyroll e os que você adicionar) e entrega cada código ao cliente certo, dentro do ticket dele. Fica em **/painel → Configurações → E-mails**.

O bot **nunca pede nem guarda a senha** do e-mail. No Gmail e no Outlook, o dono da caixa autoriza na página oficial do Google ou da Microsoft, só para leitura, e pode cancelar quando quiser.

## Antes de começar

- Conecte só caixas suas ou de quem autorizou você expressamente. O painel pede essa confirmação, e ela fica na auditoria.
- Confira os termos de cada serviço: alguns não permitem dividir ou revender o acesso à conta. O bot não muda isso.
- A chave da API da loja precisa estar conectada: antes de entregar um código, o bot confere se o pedido continua pago e se é daquele cliente.

## 1. Configurar o aplicativo (uma vez, só o dono do bot)

Configure o Google, a Microsoft ou os dois, conforme as caixas que você usa. É grátis.

### Google (Gmail e Google Workspace)

1. Entre em [console.cloud.google.com](https://console.cloud.google.com/) e crie um projeto.
2. Em **APIs e serviços → Biblioteca**, procure **Gmail API** e toque em **Ativar**.
3. Em **Tela de permissão OAuth** (Google Auth Platform), preencha o nome do app e o e-mail de contato e escolha o público **Externo**.
4. Em **Acesso a dados**, adicione o escopo `https://www.googleapis.com/auth/gmail.readonly`.
5. Em **Público-alvo**, toque em **Publicar app**. Se ele ficar em "Teste", o Google cancela a autorização a cada 7 dias.
6. Em **Clientes → Criar cliente**, escolha **App para computador**. Copie o **ID do cliente** e a **chave secreta**.
7. No Discord: **E-mails → Aplicativos → Google** e cole os dois. A chave fica cifrada e não aparece mais.

O app não precisa passar pela verificação do Google para poucas caixas (até 100 contas). Sem ela, a tela de autorização avisa que o app não foi verificado: toque em **Avançado** e continue, porque o app é seu.

### Microsoft (Outlook, Hotmail e Microsoft 365)

1. Entre em [portal.azure.com](https://portal.azure.com/) com uma conta do Azure (a gratuita serve) → **Microsoft Entra ID → Registros de aplicativo → Novo registro**.
2. Em **Tipos de conta com suporte**, escolha a opção que junta **qualquer locatário do Entra ID e contas pessoais da Microsoft**. Não precisa de URI de redirecionamento.
3. Em **Autenticação → Configurações avançadas**, coloque **Permitir fluxos de clientes públicos** em **Sim** e salve.
4. Em **Permissões de API**, adicione do Microsoft Graph, tipo **Delegada**: `Mail.Read` e `offline_access`.
5. Copie o **ID do aplicativo (cliente)** da página **Visão geral** e cole em **E-mails → Aplicativos → Microsoft**. Não há chave secreta.

**"A capacidade de criar aplicativos fora de um diretório foi preterida"**: a conta da Microsoft ainda não tem um diretório. Crie a [conta gratuita do Azure](https://azure.microsoft.com/pt-br/free/) com o mesmo login e volte ao passo 1. O cadastro pede cartão e telefone para confirmar a identidade; pode aparecer uma reserva de cerca de US$ 1, que é devolvida. O Programa para Desenvolvedores do M365, a outra opção do aviso, só aceita assinantes do Visual Studio, parceiros e clientes de suporte da Microsoft.

**Sem cartão**: use o Google. Conecte um Gmail e, na caixa do Outlook, crie uma regra que **redirecione** os e-mails do serviço para ele. Cadastre a conta com o e-mail original.

### E-mail de outro provedor

Fora o link do fornecedor (abaixo), o bot só lê caixas do Google e da Microsoft. Se a conta usa outro provedor (um domínio próprio, por exemplo), configure nele o **encaminhamento automático** para um Gmail ou Outlook e conecte esse. Cadastre a conta com o e-mail original: o bot usa o endereço para o qual o serviço escreveu.

### Caixa que você abre pelo link do fornecedor

Alguns fornecedores dão só um link para ver a caixa no site deles. O bot lê as do `hdbsoftware.com.br/email/…`, sem aplicativo do Google nem da Microsoft: veja "Link do site" no passo 2. Outro site precisa ser programado, porque cada um funciona de um jeito.

## 2. Conectar uma caixa

**E-mails → Conectar caixa** (dono do servidor ou Administrador).

- **Gmail**: abra o link, entre e autorize. O navegador vai para uma página `127.0.0.1` que não abre: é o esperado. Copie o endereço inteiro da barra e cole em **Colar o endereço**.
- **Outlook**: abra a página da Microsoft, digite o código curto que o bot mostra, autorize e toque em **Já autorizei**.
- **Link do site**: escolha o serviço, escreva o e-mail da conta e cole o link da caixa. O bot confere o link, conecta a caixa e já cadastra a conta. Outra conta na mesma caixa: use o mesmo link.
- **Vários links**: vários e-mails do mesmo serviço de uma vez, cada um com o seu link. Escolha o serviço e cole a lista, um por linha:

  ```
  conta1@email.com:https://hdbsoftware.com.br/email/conta1
  conta2@email.com:https://hdbsoftware.com.br/email/conta2
  ```

  - São até 25 por vez e 50 caixas por servidor. Também dá para separar por espaço na mesma linha.
  - O bot confere cada link e mostra o que entrou, o que precisa de atenção e o que não entrou, com o motivo. Um link errado não segura os outros.
  - Mandar a mesma lista de novo não duplica nada: quem já estava cadastrado é pulado.
  - Se a lista tiver a senha no meio (`e-mail:senha:link`), ela é ignorada e não fica guardada.
  - O mesmo formulário abre em **Mais e-mails**, dentro da caixa ou da conta, com o serviço já escolhido.

O que vale para as caixas por link:

- A senha da conta não é necessária e o bot não pede.
- Quem tem o link lê a caixa. O bot guarda o link cifrado, fora do backup, e não mostra de novo. Não mande o link para clientes.
- O site não informa se a assinatura do e-mail foi conferida (nas outras caixas o bot exige). Aqui valem o remetente e o filtro da própria caixa.
- A caixa é lida a cada 3 minutos, e a cada poucos segundos enquanto um cliente espera um código.
- Se o fornecedor trocar o link, use **Reconectar** na caixa: as contas e os pedidos ligados ficam.

## 3. Cadastrar as contas

Dentro da caixa, **Adicionar conta**: escolha o serviço e escreva o e-mail cadastrado nele. O bot só procura mensagens dos serviços cadastrados na caixa; as outras não são abertas nem registradas.

## 4. Ligar o pedido do cliente

Bastam dois e-mails: o **da compra** (o que o cliente usou no site) e o **da conta** (o que ele recebeu). Não é preciso ID de pedido nem confirmação.

**O cliente liga sozinho.** Ele escreve os dois no ticket, em qualquer ordem, ou no formulário do botão **Pegar código**. O bot procura uma compra paga e no prazo com esse e-mail:

- a loja registrou que **entregou essa conta** nela; ou
- ela é desse serviço e a loja não registrou conta nenhuma (entrega feita à mão). Nesse caso, cada compra vale para uma conta só.

Quem comprou com o Discord ligado à loja só precisa do e-mail da conta. Depois de ligado, o cliente não escreve mais nada: pede e recebe. Dá para desligar em **Regras → Ligar o pedido sozinho**.

**A equipe liga.** No ticket, **Painel Staff → Conta e códigos → Ligar pelos e-mails**: os mesmos dois e-mails. Vale mesmo que a loja não tenha registrado a entrega ou que a compra esteja noutro Discord, e fica na auditoria com o nome de quem ligou. Também dá para escolher um pedido da lista, ou ligar pela tela da conta (o cliente e o e-mail da compra).

O bot chama a equipe quando os e-mails não batem duas vezes, quando a compra está ligada na loja a outro Discord e quando a equipe já desligou aquele pedido.

> Quem sabe os dois e-mails de uma compra sem Discord ligado à loja consegue pegar o código dela. Peça aos clientes que não passem esses dados.

## 5. O cliente recebe o código

**Pela conversa.** O cliente escreve no ticket que precisa do código. A IA de atendimento pede os dois e-mails, procura a mensagem mais recente e manda o código **no canal do ticket**, com o e-mail mascarado. Onde a IA não atende (opção sem IA, a equipe assumiu, limite do dia, IA fora do ar), o bot reconhece o pedido sozinho e segue as mesmas regras.

- **Não funcionou ou expirou**: o cliente avisa, pede outro na tela do serviço e o bot procura de novo. Ele só manda um código **mais novo** que o último entregue.
- **Não chegou**: o bot explica o que fazer. Depois de três buscas sem código, chama a equipe.
- **De quem é a conta**: só o e-mail da conta não basta. Se faltar o da compra, o bot pede. A resposta é a mesma com o e-mail cadastrado ou não, e na segunda tentativa errada a equipe é chamada.
- Quem está no ticket (a equipe e as pessoas adicionadas) vê o código. Ele some da mensagem quando vence, em no máximo 10 minutos, e não aparece no transcript nem na conversa que a IA lê.
- Cada consulta fica em **Histórico → Consultas** e no canal de logs: ticket, cliente, e-mail mascarado, serviço, horário, se achou, se foi reenvio e o resultado.

**Pelo botão.** O cliente pede o código na tela do serviço e toca em **Pegar código**. Na primeira vez, escreve os dois e-mails. O bot procura por cerca de 75 segundos e mostra o código **só para ele**. Com o código pela conversa desligado em **Regras**, quem escreve pedindo um código recebe este botão.

O bot não entrega quando:

- o pedido foi reembolsado, é de outra pessoa, passou do prazo ou foi desligado;
- a loja não respondeu e não deu para conferir;
- a mensagem não veio mesmo do serviço (o Gmail e o Outlook conferem a assinatura);
- a mensagem é de troca de e-mail ou de telefone, exclusão da conta ou compra;
- a mensagem é de recuperação de senha, a não ser que você ligue isso em **Regras** (vem desligado, porque quem recebe pode trocar a senha; numa conta com mais de um cliente, nunca sai);
- há dois números que podem ser o código;
- o cliente passou do limite por hora (**Regras**, 5 por padrão).

Numa conta dividida por vários clientes, cada código vai para uma pessoa só e as buscas são uma de cada vez.

**Netflix, "acesso temporário" e "residência"**: essas mensagens trazem um link, e não um código. O bot não encaminha links; a equipe resolve pela caixa.

## Serviços novos

Em **E-mails → Serviços** dá para adicionar um serviço (nome, domínios de onde ele escreve e tamanho do código) ou ajustar os prontos, sem mexer no código do bot. Se as mensagens de um serviço aparecem no histórico como "não veio mesmo do serviço", confira o domínio do remetente.

## Segurança

| O quê | Como fica |
|---|---|
| Senha do e-mail | Nunca é pedida |
| Autorização da caixa e chave do Google | Cifradas (AES-256-GCM) no arquivo de dados, fora do backup do servidor |
| Código de verificação | Só na memória, cifrado, até vencer (no máximo 30 minutos). Nunca vai para o disco, os registros ou o histórico |
| Histórico | Serviço, caixa, data, situação, pedido e cliente. Só quem tem a função vê |
| Auditoria | Quem conectou, removeu, ligou, desligou ou editou, e quando |

A chave da cifra é criada sozinha em `data/cofre.chave`. Leve esse arquivo junto se trocar de hospedagem: sem ele, as caixas precisam ser conectadas de novo. Se preferir, defina `COFRE_CHAVE` no `.env` **antes** de conectar as caixas.

## Quando algo falha

| O que aparece | O que fazer |
|---|---|
| Precisa reconectar | A autorização venceu ou foi cancelada: **Reconectar**, na caixa. As contas e os pedidos ficam |
| O Gmail negou o acesso | Ative a Gmail API no projeto do Google Cloud |
| Reconecta toda semana | O app do Google está em "Teste": publique |
| Pediu para esperar | Limite do provedor: o bot espera e volta sozinho |
| Mais de um número parece o código | Ajuste o tamanho do código em **Serviços** |

## Para quem mexe no código

Tudo está em `src/emails/`: `servicos.ts` (os serviços), `leitor.ts` (acha o código), `provedores/` (um arquivo por provedor, com listar, ler, renovar e revogar), `monitor.ts` (lê as caixas), `entrega.ts` (a busca e o botão do cliente), `conversa.ts` (o código pela conversa do ticket), `ligar.ts` (liga pedidos), `esconder.ts` (tira o código dos textos), `conectar.ts`, `painel.ts` e `dados.ts`. Um provedor novo é um arquivo em `provedores/` com o tipo `Provedor`, mais a entrada em `PROVEDORES` (`monitor.ts`).
