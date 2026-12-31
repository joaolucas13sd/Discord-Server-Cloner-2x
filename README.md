# Bot do Discord com Painel de Controle

Bot oficial do Discord (discord.js v14 + TypeScript). Ele tem uma inteligência artificial (o [Kiro](docs/kiro.md)) que conversa, consulta e age com as ferramentas do bot conforme o acesso de cada pessoa, anúncios, mensagens automáticas, boas-vindas, tickets com atendimento por IA que aprende com a equipe, sorteios (inclusive um sorteio diário com produtos da loja), leilões, vendas dos produtos do site no próprio Discord (vitrine, estoque de agora, cupom e aviso de reestoque), a Loja de Pontos (Kiro Points: pontos por compra e uma loja de recompensas), posts automáticos da loja e das atualizações do site, automações, proteção do servidor, verificação das contas com o login do Discord e migração de emergência para um servidor reserva (o [Auth](docs/auth.md)), e personalização, tudo num painel só. Os painéis usam o visual novo do Discord e ícones minimalistas próprios.

Quem não tem a permissão **Administrador** do Discord só vê `/perfil` e `/perfil_afiliado`. Para mostrar outro comando a um cargo (os entregadores, por exemplo), abra **Configurações do servidor → Integrações**, toque no bot e no comando e adicione o cargo.

| Comando | O que faz |
|---|---|
| `/painel` | Abre o painel de controle, com um botão para cada função |
| `/kiro` | Pergunta ou pede algo ao Kiro, a IA da loja. Só você vê a resposta |
| `/anúncio` | Editor de anúncios com pré-visualização e agendamento |
| `/mensagens_automáticas` | Lista e gerencia os anúncios agendados |
| `/boas_vindas` | Mensagem automática para quem entra |
| `/dm user:@pessoa` | Envia uma mensagem no privado de alguém do servidor |
| `/entregar` | Entrega um produto da loja na DM de alguém, tirando do estoque |
| `/perfil`, `/cliente perfil` | O seu perfil de cliente em imagem: total gasto, posição no ranking e cargos |
| `/perfil_afiliado` | O seu perfil de afiliado em imagem |
| `/cliente consultar` | Mostra à equipe o cadastro, as compras e o nível de um cliente, pela pessoa ou pelo Discord ID |
| `/cargo_cliente` | Mostra se um cliente tem direito ao cargo de cliente, sincroniza e mostra o histórico. Só administradores |
| `/nitro` | A fila de entregas do Discord Nitro, ou um pedido dela: `/nitro pedido:ID`. Só os entregadores e quem cuida da fila |
| `/decoracoes` | A fila de entregas das Decorações de Perfil, ou um pedido dela. Só os entregadores dela e quem cuida dela |
| `/impulsos` | A fila de entregas dos Impulsos Discord, ou um pedido dela. Só os entregadores dela e quem cuida dela |
| `/entregas` | A Central de entregas: os pedidos para entregar e as entregas feitas. Os entregadores veem as próprias; os administradores, tudo |
| `/close_all_tickets` | Fecha todos os tickets abertos, depois de confirmar. Só administradores |
| `/backup` | Backup do servidor: `criar`, `restaurar`, `historico`, `verificar`, `status`, `comparar` e `configurar`. Só o dono do servidor e administradores |
| `/verificar` | Verifica a sua conta do Discord no servidor, ou mostra como ela está |
| `/auth` | O painel do Auth, ou a conta de uma pessoa: `/auth pessoa:@alguém` |
| `/loja` | A loja de Kiro Points só para você, com o seu saldo |
| `/extrato` | O extrato dos seus Kiro Points |
| `/ranking` | Quem tem mais Kiro Points no servidor |

## `/painel`

O painel de controle aparece só para quem chamou. No topo ficam um banner e um resumo do servidor; embaixo, um botão para cada função:

| Botão | O que abre |
|---|---|
| **Anúncios** | O editor do `/anúncio` |
| **Automações** | Mensagens automáticas, Lock-Unlock, Monitorar feedbacks e Invite Tracker |
| **Boas-vindas** | O painel do `/boas_vindas` |
| **Tickets** | Painéis de ticket, as configurações do atendimento, a IA de atendimento, os canais de dúvidas e o ranking da equipe |
| **Sorteios** | Criar e gerenciar sorteios (com requisitos para participar), o Sorteio diário com produtos da loja e a Validação de ganhadores |
| **Kiro** | A IA da loja: as ferramentas dela, quem alcança o quê, os cupons que ela divulga e o que já foi pedido |
| **Leilões** | Leilões com lances, dou-lhe e tópico de discussão, e os que estão acontecendo |
| **Pedir estoque** | Mensagem para os clientes pedirem produtos, com canal de logs e aviso de reestoque |
| **Loja de Pontos** | Os Kiro Points: a loja pública de recompensas, as recompensas, os resgates, os clientes e os saldos, os pedidos que deram pontos, as estatísticas e a auditoria |
| **Produtos** | A divulgação dos produtos, o canal de compras, os feedbacks do site, as Vendas no Discord (com os posts de produtos novos), posts automáticos de jogos e contas novos e as atualizações do site |
| **Enviar DM** | O formulário do `/dm` |
| **Customizar** | Nickname, avatar, banner, status e a call do bot |
| **Configurações** | Tudo o que o bot usa, por assunto: cargos, canais, registros, tema e fuso; atendimento; compras e entregas; sistemas automatizados; e o Diagnóstico |
| **Proteção** | Moderação, Sistema Anti-Raid e Backup |
| **Auth** | A verificação das contas com o login do Discord, os cargos dela, as contas, o histórico e a migração de emergência |
| **Fila de Nitro** | A fila de entregas do Discord Nitro: ligar, entregadores, o que acontece com os canais, textos e os pedidos |
| **Decorações de Perfil** | O mesmo, para as Decorações de Perfil |
| **Filas de entrega** | As duas filas lado a lado: quantos pedidos cada uma tem em cada situação, e o caminho para qualquer lista |
| **Ícones** | A lista de ícones do bot para usar nos textos |

Os botões das funções que a pessoa não pode usar aparecem desativados. O rodapé mostra o nome do bot e a versão.

## Configurações

Tudo o que o bot usa de cargos e canais fica aqui, separado por módulo. Cada módulo declara o que precisa, então a lista está sempre completa: um painel de tickets, um painel de estoque, um horário do Lock-Unlock ou uma recompensa nova aparece sozinho. Escolheu no menu, está salvo; para tirar, desmarque. As telas de cada função continuam mostrando a mesma escolha: é um lugar só, visto de dois jeitos.

Só ficam fora os canais e cargos de uma vez só (o canal de um anúncio, de um sorteio ou de um leilão), que você escolhe ao criar.

A entrada é separada por assunto (Geral, Atendimento, Compras e entregas, Sistemas automatizados), com a situação de cada um. Quem só cuida de alguns módulos vê só os dele.

### Cargos
- **Cargos de Administrador** (até 10): usam todas as funções do bot, mesmo sem as permissões do Discord (a Proteção é a exceção, veja abaixo). Só o dono do servidor e quem tem a permissão **Administrador** escolhem.
- **Cargos de Suporte** (até 10): atendem os [Tickets](#tickets). Veem os tickets das opções que não têm cargos próprios, e a IA aprende com o que eles escrevem.
- **Quem usa cada função**: um cargo pode usar só os anúncios, só os sorteios, só os tickets e assim por diante, sem ser administrador. Só quem tem **Administrador** libera, e a Proteção não pode ser liberada.
- **Cargos de Membro** (até 10): o bot dá a todo mundo que entra (menos bots). Se o servidor pede para aceitar as regras, vem depois que a pessoa aceita.
- **Cargo de cliente** e **Cargo de cliente VIP**: para quem compra na loja (veja [Vendas no Discord](#vendas-no-discord)).
- Os cargos de cada opção de ticket, painel, recompensa, leilão e proteção aparecem no módulo deles.

Escolher um cargo que o bot dá às pessoas pede a permissão **Gerenciar cargos** do Discord, e o cargo precisa estar abaixo do seu. O bot não dá cargos de integração nem com permissões de moderação.

### Canais
Uma lista com uma linha por canal: os mais usados na primeira página e os outros em **Mais canais**. Um ícone de aviso marca o que precisa de atenção (canal apagado, sem permissão, do tipo errado).

- **Clique aqui para redefinir algum canal**: escolha na lista, aponte o canal e pronto. **Tirar canal** deixa vazio.
- **Criação automática**: o bot procura no servidor os canais que já servem pelo nome (como `logs-vendas` ou `compras-aprovadas`) e cria os que faltam: os de logs numa categoria que só a equipe vê, os outros visíveis para todos e só para leitura. Antes de fazer, ele mostra a lista e você desmarca o que não quiser. O que já está escolhido não muda. Você e o bot precisam da permissão **Gerenciar canais** para criar.
- **Resetar tudo**: volta os canais para "Não definido", depois de confirmar. Nenhum canal do servidor é apagado. Ficam os que não podem ficar vazios e os que você não tem permissão para mudar.

A tela **Cargos** funciona do mesmo jeito, sem os dois últimos botões.

### Registros (logs)
Em **Configurações → Registros** você escolhe o que o bot registra e onde. **Nada é registrado até você escolher um canal** (os canais de entradas, saídas, tickets e proteção que você já usava continuam valendo). O Kiro é a exceção: ele cria o canal privado dele, **logs-kiro**, uma vez.

1. **Canal padrão** (na tela Canais, **Logs gerais**): recebe tudo o que não tem um canal próprio. Deixe visível só para a equipe.
2. **Por módulo**: marque o que é registrado e, se quiser, um canal só para o módulo.
3. **Por evento**: ligue ou desligue, escolha um canal só para ele e toque em **Enviar teste**.

Vale o canal do evento; sem ele, o do módulo; sem ele, o padrão. Cada registro mostra quem fez, quem foi afetado, os detalhes, a data e a hora, e não marca ninguém.

| Módulo | O que dá para registrar (* vem desligado) |
|---|---|
| Alterações | O que a equipe mudou nas configurações: quem, o que, antes → depois (os toques seguidos viram um registro só; textos e chaves nunca aparecem) |
| Comandos | Comando da equipe, comando dos clientes *, acesso negado |
| Funcionamento do bot | Erro num botão ou comando, o bot ligou |
| Tickets | Aberto, fechado, assumido, entrega, ticket mudado * |
| Entrada e saída | Membro entrou, membro saiu |
| Vendas | Venda aprovada, pagamento devolvido, cargo de cliente dado, aviso de estoque mandado * |
| Produtos | Avaliação que não foi postada, post publicado *, post que não saiu, loja conectada ou desconectada, divulgação enviada *, divulgação que não saiu |
| Entregas | Produto entregue (nunca o conteúdo) |
| Sorteios | Enviado, encerrado, cancelado, outro ganhador, prova recebida, decisão sobre uma prova, prêmio entregue, prêmio que não chegou, ganhador sem DM, sorteio diário que não saiu |
| E-mails e códigos | Consulta de código pelo ticket, código entregue, código recusado, pedido ligado ou desligado, caixa conectada ou removida, falha numa caixa, contas e serviços (o código nunca aparece) |
| Prêmios (Raspadinha Pix e Roleta Robux) | Quatro canais: compras da Raspadinha, compras da Roleta, pagamentos e entregas, estoque de chaves e configuração (a chave Pix nunca aparece inteira) |
| Encomendas do site | Encomenda recebida, situação da encomenda, falha nas encomendas, conexão com o site (o contato do cliente nunca aparece) |
| Logs de produtos (pedidos do site) | Status de um pedido, consulta de chave Pix, ticket de Gamepass, falha nos pedidos, conexão com a loja (nestes registros a chave Pix nunca aparece) |
| Sistema de Compras | Compra escolhida, verificação de e-mail, ticket sem compra, pedido consultado pela equipe, produto entregue visto (nunca o conteúdo), falha nas compras, serviço de envio (o e-mail sai escondido, e o código nunca aparece) |
| Integração com a Rei dos Nitros | Cliente identificado, cliente sem vinculação, cliente consultado pela equipe, falha na API, erro de autenticação, falha de sincronização, conexão e ajustes, comunicação com a API * (a credencial e o e-mail nunca aparecem) |
| Reembolsos e garantias | Solicitação analisada (ticket, cliente, produto, resultado, regra e status), solicitação atualizada, chave PIX consultada, termos atualizados (a chave nunca aparece) |
| Sistema de Entregas | Entrega na DM (nunca o conteúdo), entrega que falhou, ação da equipe (liberar, reenviar, cancelar, formato), problema com o site, ajustes |
| Sistema de Feedback | Pedido de avaliação enviado, cliente avaliou, pedido que falhou, lembretes encerrados, problema com o site, ajustes |
| Notificações de restock | Quantos avisos saíram e falharam em cada reposição (nunca quem pediu), problema com o site, ajustes |
| Fila de Nitro e Fila de Decorações de Perfil | Pedido novo na fila, mudança de situação, entrega confirmada, cliente notificado, canal arquivado, criado de novo ou apagado (com a conversa), erro num pedido, problema com o site, ajustes (são dois módulos separados; os registros das decorações dizem **Tipo de produto: DECORAÇÃO DE PERFIL**) |
| Compras de Robux | Compra que não foi para o canal, ajustes |
| Central de entregas | Entrega confirmada, entrega que não foi publicada, DM que não chegou, entrega corrigida pela equipe, ajustes (a chave Pix nunca aparece) |
| Leilões | Enviado, encerrado, cancelado, lance removido, lance dado * |
| Pedir estoque | Cliente avisado do reestoque |
| Loja de Pontos | Resgate pedido, resgate aprovado, entregue ou recusado, pontos ajustados, recompensas mudadas, configuração da loja, pedido consultado * |
| Anúncios e mensagens automáticas | Anúncio enviado, modelo salvo ou apagado, mensagem automática mudada, que não saiu ou enviada * |
| DM | DM enviada pela equipe, DM de entrada mandada * |
| Automações | Canal fechado ou aberto (Lock-Unlock), feedback negativo |
| Customizar | Aparência do bot mudou, entrou ou saiu da call * |
| Auth | Autenticação nova, concluída, que falhou ou venceu, conta vinculada ou desvinculada, verificação vencida, cargo entregue ou que falhou, ação da equipe e erro de API; na migração: autorizada, não autorizada, revogada, andamento, convite enviado ou não entregue, entrada no servidor reserva e queda do servidor (nunca um segredo, token ou código) |
| Proteção | Self-bot, convite apagado, armadilha, limite passado, bot sem permissão, cargo sensível dado, URL protegida, backup feito, backup que não foi feito, servidor restaurado, canais recriados sozinho, canais que sumiram, servidor mudou, backup estragado |

As vendas e as devoluções vêm da loja (permissão **`orders:read`** da chave) e contam a partir de quando você liga o registro. O nome do cliente aparece encurtado e o e-mail nunca aparece.

Para o registro de saída mostrar a data de entrada e os cargos de quem entrou antes de o bot ligar, o bot guarda os membros na memória. Isso vale para servidores com até 5.000 membros; nos maiores, essas duas informações aparecem só para quem entrou depois que o bot ligou.

### Diagnóstico
Mostra o que impede cada módulo de funcionar: um canal ou cargo apagado, uma permissão que falta, um cargo acima do cargo do bot, o último erro. O `/painel` avisa quando há algum problema.

### E-mails
O **Gerenciamento de e-mails** acompanha caixas do Gmail, do Outlook e as que o fornecedor da conta mostra por um link (hdbsoftware.com.br), reconhece os códigos de verificação (Disney+, Netflix, HBO Max, Prime Video, Spotify, Crunchyroll e os serviços que você adicionar) e entrega o código ao cliente dentro do ticket: na conversa (a IA pede os dois e-mails, procura e manda o mais recente) ou pelo botão, só para ele.

- O dono da caixa autoriza na página oficial (OAuth 2.0), só para leitura. O bot nunca pede a senha.
- Em **Conectar caixa → Vários links**, cole uma lista de `e-mail:link` para cadastrar vários e-mails do mesmo serviço de uma vez.
- Para receber, o cliente só diz o **e-mail da compra** e o **e-mail da conta**, no ticket ou em **Pegar código**. A equipe também liga pelos mesmos dois, em **Painel Staff → Conta e códigos**.
- Antes de entregar, o bot confere de novo o ticket, o prazo e o pedido na loja. Cada código vai para uma pessoa só.
- O código nunca vai para o disco nem para os registros. O histórico mostra o serviço, a caixa, a data, o pedido e quem recebeu.

O passo a passo do Google e da Microsoft e tudo o que o bot não entrega estão em [`docs/emails.md`](docs/emails.md).

### Prêmios: Raspadinha Pix e Roleta Robux
**Configurações → Prêmios** reconhece as compras dos dois produtos na loja, acha o prêmio no estoque de chaves e guarda o pagamento ou a entrega até a equipe concluir.

- **Reconhecimento:** a cada 30 segundos o bot lê os pedidos pagos pela API da loja. Os resgates feitos na página e compras assinadas pelo servidor do site também entram, pelo Worker.
- **Valor do prêmio:** é sempre o cadastrado na chave. Se o site mostrar outro, ou a chave não existir, estiver desativada ou já usada, o prêmio vai para **Em análise** e a equipe é avisada.
- **Reabastecer estoque:** muitas chaves de uma vez, coladas ou por arquivo `.txt`. O bot mostra as novas, as repetidas e as já cadastradas antes de gravar.
- **Pagamentos:** o bot não transfere dinheiro. **Pago** só entra quando alguém da equipe confirma e digita o valor, e fica gravado quem foi e quando.
- **Chaves na página do site:** cada chave cadastrada vai sozinha para o site, e a removida ou desativada sai de lá. O painel mostra as recusadas, com o motivo.
- **Cada chave uma vez só:** a gravação é tudo ou nada, e prêmios nunca são apagados. O arquivo (`data/premios.json`) é cifrado nas partes sensíveis, tem 14 cópias diárias e fica fora do backup do servidor.

O passo a passo, os eventos do site e o que fazer em cada falha estão em [`docs/premios.md`](docs/premios.md).

### Pedidos do site
As compras de **Robux**, **Gamepass**, **Roleta Robux** e **Raspadinha Pix** do site, pelo serviço de pedidos da loja. Em **Configurações → Pedidos do site** (ou **Canais → Logs de produtos**):

- **Cinco canais** (Robux, Gamepass, Roleta, Raspadinha e Entregas), cada um com escolher, ligar, desligar e **Enviar teste**.
- **As mensagens** seguem um padrão só, com os dados do pedido, a skin do cliente e o status. O status muda na própria mensagem conforme o pedido anda. Com **Usar frases variadas**, no painel, cada mensagem ganha um título e uma frase diferentes.
- **Produto Entregue**, na mensagem ou em **Abrir pedido**, mostra a prévia, pede a confirmação e o comprovante (no Robux e na Roleta, pode ser o **Print do envio**, que aparece na publicação), publica na [Central de entregas](#central-de-entregas) e só então marca o pedido como entregue. Nada se conclui sozinho.
- **Robux para várias contas:** cada conta do Roblox é um pedido, com a skin dela, **1 de 2**, quantos Robux recebe e a forma de pagamento. Se a equipe trocar a conta no site, chega outro aviso dizendo que vale ele.
- **Buscar pelo número** aceita o número de um pedido, o da compra (`ROBLOX-0012`, que mostra todas as contas) ou o ID da loja.
- **Chave Pix:** sai inteira só no canal da Raspadinha, para copiar com um toque: deixe esse canal só para quem paga. No canal das entregas e em **Abrir pedido** ela sai escondida, e **Ver chave Pix** mostra só para quem cuida dos pagamentos.
- **Ticket de Gamepass:** ligue **Pedido de Gamepass** numa opção dos tickets. O cliente escolhe o pedido (ou confirma com o número e o e-mail da compra), e o ticket abre com o cartão do pedido e os botões **Assumir**, **Aguardando entrega** e **Produto Entregue**.
- **Prêmios:** a Roleta e a Raspadinha ficam com este módulo ou com o módulo Prêmios, nunca com os dois.

Como conectar e o que acontece em cada falha: [`docs/pedidos-da-loja.md`](docs/pedidos-da-loja.md).

### Sistema de Compras
Nos tickets sobre produtos, o cliente informa o e-mail da compra, confirma com um código e escolhe o pedido numa lista. Em **Configurações → Sistema de Compras**:

- **Verificação:** o código vai para o e-mail da compra, pela Brevo ou pela Resend. Sem ele, ninguém vê compras, nem digitando o e-mail de outra pessoa. Depois de confirmado, o e-mail fica cadastrado (cifrado), e os próximos tickets já abrem com as compras. O cliente troca ou apaga em **Mudar o e-mail cadastrado**, no ticket.
- **Pedido escolhido:** o canal ganha o nome do produto, e o cartão mostra valor, data, pagamento, entrega e ID do pedido.
- **Entrega:** vale o que a loja registrou. Pago não quer dizer entregue.
- **Ver produto entregue:** mostra aos administradores a conta, a chave ou o código que a loja entregou. Só quem clicou vê, e nada fica no canal.
- **Ajustes:** mensagens, status, nome do canal, compras por página, cargos que consultam e registros.
- **Compra com canal de entrega** (Nitro, Decorações de Perfil e Impulsos): quem comprou sem o Discord conectado e se identifica depois, pelo e-mail confirmado ou pela conta do site, ganha acesso ao canal que já foi criado. O ticket manda uma mensagem com o botão **Ir para a entrega**, e o cartão do pedido mostra o canal. Os tickets abertos são conferidos sozinhos, e quem conecta o Discord no site entra sem precisar de ticket. Escolher a compra pelo ID do pedido, na consulta da equipe, não dá acesso ao canal.

Ligue em cada opção: **Tickets → painel → opção → Identificação da compra**. Passo a passo e falhas: [`docs/identificacao-de-compras.md`](docs/identificacao-de-compras.md).

### Integração com a Rei dos Nitros
Quem conectou o Discord à conta do site é reconhecido ao abrir o ticket e já vê as compras dele, sem e-mail nem código. Em **Configurações → Rei dos Nitros**:

- **Conexão** (só o dono do bot): a URL da API, a credencial e a página em que o cliente conecta o Discord. De preferência, a URL e a credencial ficam nas variáveis `RDN_API_URL` e `RDN_API_KEY`.
- **Ligar, Testar e Limpar o cache.**
- **Cache e espera:** por quanto tempo reaproveitar uma consulta, quanto esperar e quantas vezes tentar.
- **Com a API fora do ar:** usar a última consulta ou o e-mail da compra, ou seguir direto com a equipe. O ticket abre de qualquer jeito.

A equipe vê o cadastro e o histórico em **Consultar (equipe)**, no ticket, ou com `/cliente consultar`. O formato que a API do site precisa seguir está em [`docs/integracao-clientes.md`](docs/integracao-clientes.md).

### Reembolsos e garantias
No ticket, a IA acha a compra do cliente, conta os prazos e confere os **termos oficiais do site**. Em **Configurações → Reembolsos e garantias**:

- **Dentro dos termos:** o cliente vê a regra usada. No reembolso, ele informa a chave PIX (ou escolhe saldo na loja); depois, os responsáveis são marcados. Quem paga e troca é sempre a equipe.
- **Fora dos termos:** ele vê o motivo, a regra e as alternativas, e pode pedir a análise de uma pessoa.
- **Sem certeza:** o bot confere se a regra existe nos termos e se o prazo bate com as datas. O que não fecha não é aprovado nem negado: vai para uma pessoa.
- **Chave PIX:** cifrada, mascarada em todo lugar e apagada no fim. Só os responsáveis abrem, e cada consulta fica registrada.
- **Ajustes:** cargos dos reembolsos e das garantias, canal das solicitações, análise automática, pedido da chave PIX e termos que a IA consulta.

Passo a passo e falhas: [`docs/reembolsos-e-garantias.md`](docs/reembolsos-e-garantias.md).

### Restock, entregas e avaliações por DM

Em `/painel` → **Configurações**. Os três seguem o contrato do site e só mandam mensagem na DM do cliente:

- **Notificações de restock:** avisa quem tocou em **AVISAR QUANDO VOLTAR** no site. Começa sozinho quando os **Pedidos do site** estão conectados; o botão aparece no site depois da primeira busca do bot. Em **Novas inscrições**, cada pessoa que entra na lista de espera vira um aviso no canal dos administradores, com botões para ver a lista, ver o cliente e remover. Quem se inscreveu pelo WhatsApp é chamado pela equipe: quando o produto volta, o bot posta ali o link da conversa com a mensagem pronta (rotas de [`docs/pedido-lista-de-espera.md`](docs/pedido-lista-de-espera.md)).
- **Sistema de Entregas:** manda o produto comprado, com os botões de avaliar, de atendimento (abre um ticket com o pedido) e do pedido. A equipe libera, reenvia, cancela e escolhe o formato de cada produto. Vem desligado.
- **Sistema de Feedback:** pede a avaliação depois da DM da entrega e lembra a cada 5 horas até o cliente avaliar. Intervalo, máximo, primeira mensagem, texto e botão para parar são ajustáveis. Vem desligado e precisa das Entregas ligadas.

O conteúdo entregue nunca fica no banco, nos registros nem nas telas da equipe. Um reinício no meio de um envio não gera uma segunda DM.

Passo a passo: [`docs/entregas-e-feedback.md`](docs/entregas-e-feedback.md).

### Administração de streamings
**Configurações → Streamings** controla o prazo de cada assinatura vendida no site. Vem desligada; ao ligar, o bot cria o canal privado `📺・admin-streamings` se você não escolheu outro.

- **Compras:** o site manda cada compra aprovada, reembolsada ou cancelada pela mesma conexão dos **Pedidos do site**. Cada unidade vira uma assinatura de 30 dias, com um código próprio (`ST-0001`). O contrato está em [`docs/streamings-site.md`](docs/streamings-site.md).
- **Canal da equipe:** assinatura nova, renovação, pedido de renovação, vencimento, aviso que não chegou, mudança de data e cancelamento. Os cartões têm o e-mail do cliente, então o bot não escreve ali se todo mundo vê o canal.
- **Aviso na DM:** um por dia, nos últimos 7 dias, a partir da hora escolhida (horário de Brasília). Depois de um tempo desligado, sai só o do dia. O botão **SOLICITAR RENOVAÇÃO** abre um ticket com o streaming já escrito.
- **Renovação:** a compra do mesmo cliente e do mesmo produto soma os dias na assinatura certa e recomeça os avisos. As outras assinaturas não mudam. Se a compra não era renovação, um botão no canal separa.
- **Situações:** 🟢 ativa, 🟡 próxima do vencimento, 🔴 vencida, 🔵 renovada e ⚫ cancelada.

| Comando | O que faz |
|---|---|
| `/streaming buscar` | Procura por código, pedido, produto, nome, e-mail ou ID do Discord |
| `/streaming listar` | Lista por situação, em páginas |
| `/streaming adicionar` | Registra uma assinatura à mão |
| `/streaming renovar` | Soma 30 dias, ou quantos você escrever |
| `/streaming cancelar` | Cancela e para os avisos |
| `/streaming vencimento` | Muda a data |
| `/streaming cliente` | As assinaturas de um cliente; em cada uma, **Histórico** mostra as compras e os avisos |

O nome e o e-mail ficam cifrados no disco e fora do backup do servidor.

### Filas de entrega: Discord Nitro, Decorações de Perfil e Impulsos Discord
Cada compra aprovada no site abre um canal privado, com o cliente e os entregadores. São três filas iguais e separadas: cada uma tem os próprios pedidos, canais, entregadores, textos e registros, e o que acontece numa não mexe nas outras. Todas vêm desligadas.

| | Discord Nitro | Decorações de Perfil | Impulsos Discord |
|---|---|---|---|
| Onde ligar | **/painel → Fila de Nitro** | **/painel → Decorações de Perfil** | **/painel → Impulsos Discord** |
| Comando | `/nitro` | `/decoracoes` | `/impulsos` |
| Canal | `🕕・lorena・am-b25b4a1b` | `🎨・lorena・ord-b25b4a1b` | `🚀・lorena・ord-b25b4a1b` |
| Categoria | `📂 FILA DE ESPERA` | `🎨 DECORAÇÕES DE PERFIL` | `🚀 IMPULSOS DISCORD` |
| Finalizados | `📁 PEDIDOS FINALIZADOS` | `📁 DECORAÇÕES FINALIZADAS` | `📁 IMPULSOS FINALIZADOS` |
| O que o site manda | [`docs/fila-de-nitro-site.md`](docs/fila-de-nitro-site.md) | [`docs/fila-de-decoracoes-site.md`](docs/fila-de-decoracoes-site.md) | [`docs/fila-de-impulsos-site.md`](docs/fila-de-impulsos-site.md) |

O bot acha as categorias pelo nome ou cria. Uma categoria de uma fila não serve para as outras.

- **Quem vê o canal:** o cliente daquele pedido, os cargos de entregador, os administradores e o bot. O cliente é o do login com o Discord no site. Se ele não conectou, ou não está no servidor, o canal fica só com a equipe e é liberado sozinho depois.
- **Já foi Entregue:** pede a confirmação, guarda quem entregou e quando, muda a mensagem, avisa o cliente e o site, publica na [Central de entregas](#central-de-entregas) e arquiva o canal.
- **Canal da equipe** (só nos impulsos): ao ligar, o bot cria `🚀・entregas-impulsos`, que só a equipe vê, com uma mensagem para cada pedido: cliente, quantidade, valor, convite do servidor, data e situação. **INICIAR ENTREGA** põe o pedido no nome de quem tocou primeiro, **PEDIDO ENTREGUE** pede a confirmação e **INFORMAR PROBLEMA** abre um formulário com o motivo. A mesma mensagem muda até o fim. Num canal que todo o servidor vê, o bot não posta nada.
- **Mudança pelo painel do site** (só nos impulsos): o que a equipe muda em `/painel/impulsos`, no site, também muda no Discord. Vale a mudança mais nova.
- **Convite do servidor** (só nos impulsos): se ele não chegou, o canal pede ao cliente. O bot mostra o convite, mas nunca entra no servidor nem impulsiona sozinho.
- **Captura obrigatória** (só nas decorações): sem uma captura de tela da decoração aplicada, o pedido não fica como entregue. O bot confere a imagem, mostra a prévia e deixa trocar.
- **Presentes:** quando alguém compra um presente destes produtos no site, o bot abre o canal da fila com quem comprou, que toca em **IDENTIFICAR PRESENTEADO** e escolhe a pessoa. Ela vira a cliente do pedido e entra no canal, e quem comprou sai. A transferência acontece uma vez só; depois dela, só a administração corrige. Em **Ajustes**, no painel da fila, ficam as palavras que dizem quais produtos entram. Precisa dos [Logs de presentes](#logs-de-presentes) ligados.
- **Notificar comprador:** abre um formulário e manda a mensagem no canal, marcando só o cliente.
- **Atualizar status:** em atendimento, em processo de entrega, problema, cancelado, e o histórico do pedido. Quando um entregador escreve no canal, o pedido passa sozinho para "em atendimento" (dá para desligar em **Ajustes**).
- **Depois da entrega:** arquivar na categoria dos finalizados (o padrão: o cliente vê, mas não escreve), arquivar e tirar o cliente, deixar como está ou apagar. Antes de apagar, a conversa vai para os registros. O Discord aceita até 500 canais por servidor: em **Ajustes** dá para apagar os arquivados depois de alguns dias.
- **A fila:** o comando ou **Abrir a fila** mostra quantos aguardam, estão em andamento, com problema e entregues, quanto cada um espera e os mais antigos primeiro.
- **Todas juntas:** **/painel → Filas de entrega** mostra os números de cada uma, separados, e abre qualquer lista. Cada pessoa só vê as filas em que entrega.
- **Entregadores das decorações e dos impulsos:** ao ligar pela primeira vez, a fila começa com os do Nitro, se você ainda não escolheu outros. Depois disso, cada uma tem os seus.
- **Qual decoração:** o cliente compra uma faixa de preço, e não uma decoração certa. A mensagem do canal pede a print da escolhida na loja do Discord e pergunta se é presente, mostra a faixa para a equipe conferir e avisa que ninguém pede a senha. Se o site já mandar o nome da decoração, a print não é pedida.
- **Perguntas** (nas decorações e nos impulsos): muda o título, a pergunta da decoração ou do convite e as outras, uma por linha (até 10). `{faixa}` e `{quantidade}` dizem o que o cliente comprou, e os dados de **Textos e cor** também valem. Um campo vazio não aparece. O aviso da senha e da garantia fica sempre embaixo, e o bot recusa uma pergunta que peça senha ou código de acesso.
- **Garantia:** a mensagem das decorações diz que são 7 dias e, depois da entrega, até quando vale.
- **Textos e cor:** o que a mensagem do canal diz, com `{cliente}`, `{pedido}` e `{produto}`. Ao salvar os textos ou as perguntas, os canais abertos mudam em instantes, e **Voltar ao padrão** desfaz tudo.
- **Pedido de teste:** cria um canal com você no lugar do cliente, sem avisar o site.
- **Sem repetir e sem perder:** um pedido nunca abre dois canais, nem depois de um reinício. Se alguém apagar o canal ou a mensagem, o bot faz de novo com os mesmos dados (até 3 vezes; depois, pelo botão **Criar o canal de novo**).

O bot busca os pedidos das filas ligadas numa chamada só ao site, a cada 15 segundos. Se o site ainda não tiver a fila de decorações, ou der erro só nela, a de Nitro segue igual, e o painel da outra diz o que falta.

Cancelar um pedido no Discord não devolve o dinheiro: o reembolso continua sendo feito no site. Uma compra com Nitro e decoração abre um canal em cada fila, com o mesmo número. Cada decoração também conta em **Precisam da equipe**, no Sistema de Entregas: o atendimento é um só, o canal da fila.

### Central de entregas
**/entregas** (ou **Configurações → Central de entregas**) junta as entregas de Robux, Gamepass, Roleta Robux, Raspadinha Pix, Discord Nitro e Decorações de Perfil: um registro só, uma publicação no tópico de cada produto e o histórico de tudo. Vem desligada; **Configurar sozinho** usa o canal `pedidos-entregues`, cria os tópicos, acha o cargo Entregador e liga.

- **Cada produto com a imagem dele:** a skin no Robux, na Gamepass e na Roleta; no Robux e na Roleta, também um cartão da loja com quantos Robux foram enviados e para qual conta ou, no lugar dele, o print que o entregador anexar; o registro do Pix na Raspadinha, com os dados pessoais censurados; o banner com o avatar no Nitro; e a captura de tela nas decorações.
- **Publicação primeiro:** se a mensagem não sai, o pedido do site não é marcado como entregue.
- **Sem repetir:** um pedido tem uma entrega só, mesmo com dois cliques, um aviso repetido ou um reinício no meio.
- **Pedidos manuais** (Nitro e Decorações): o cliente também recebe uma DM. Com a DM fechada, a entrega continua valendo, e a equipe fica sabendo pelos registros.
- **Entregadores:** confirmam, enviam a captura e veem as próprias entregas. Ajustes, correções e todas as entregas são dos administradores.

Como funciona cada produto e o que acontece em cada falha: [`docs/central-de-entregas.md`](docs/central-de-entregas.md).

### Logs de presentes
**Configurações → Presentes** avisa num canal privado quando um presente é criado no site e quando ele é resgatado. Vem desligado; ao ligar, o bot cria o canal `🎁・logs-presentes` se você não escolheu outro.

- **Criação:** produto, ID, link, valor, data, quem criou, os nomes do cartão e o pedido. O botão **ABRIR PRESENTE** deixa a equipe olhar sem marcar o presente como aberto.
- **Resgate:** produto, ID, cliente, e-mail, Discord, data e link. Se a pessoa abriu sem entrar na conta, o nome sai como não confirmado. O que o site não informa não é inventado.
- **Sem repetir:** no máximo uma mensagem de cada tipo por presente, mesmo depois de um reinício.
- **Quem vê:** os cargos de administrador do bot e, só para ler, os cargos com a função **logs de presentes** na hora em que o canal é criado. Quem vê o link pode resgatar o presente, então o bot não escreve em canal aberto a todos.

O que o site manda está em [`docs/presentes-site.md`](docs/presentes-site.md).

### Estoque esgotado
**Configurações → Estoque esgotado** avisa num canal privado quando um produto do site, ou uma variação dele, chega a zero. Vem desligado; ao ligar, o bot cria o canal `📦・logs-estoque` se você não escolheu outro. Só o dono do bot liga.

- **O alerta:** o produto, a variação, o estoque anterior, o atual e o horário, com barra vermelha. Sai **um por esgotamento**: vendas, avisos repetidos e reinícios não repetem. Depois de uma reposição, o mesmo alerta fica verde, e um novo esgotamento gera um alerta novo.
- **Editar estoque:** o botão abre, só para quem clicou, o estoque daquele item lido na loja na hora. Vale em alertas antigos. Nada muda sem confirmar, e se o item mudar na loja no meio, o bot mostra de novo antes de gravar.
- **Quem usa:** administradores e os cargos com a função **alertas de estoque esgotado**. Cada edição fica nos registros, com quem fez e de quanto para quanto.
- **Esgotados agora** lista o que está em zero. **Produtos sem alerta** tira os que se vendem uma vez só.

As permissões da chave e os detalhes estão em [`docs/estoque-esgotado.md`](docs/estoque-esgotado.md).

### Compras de Robux
**Configurações → Compras de Robux** publica uma mensagem para cada compra de Robux aprovada no site, com a skin do cliente. Vem desligado; ao ligar, o bot cria o canal `💎・compras-de-robux`, só da equipe, se você não escolheu outro. Vale para as compras aprovadas a partir dali.

- **A mensagem:** o usuário do Roblox, a skin, o cliente, a data, o User ID, quantos Robux, como são entregues, o valor, o jeito de pagar, o pedido e os botões **Ver Perfil** e **Adquirir também**. Num canal só da equipe, também o **Produto Entregue**. O que o site não informa aparece como não informado.
- **Várias contas na mesma compra:** uma mensagem para cada uma, com **Conta 1/3**, a skin e o perfil dela. O pedido é o mesmo em todas.
- **A skin:** o personagem inteiro ou, se não carregar, só o rosto. Se nenhum carregar, a mensagem sai assim mesmo, e o bot volta depois para colocar. **Skin grande** mostra ela embaixo do título, ocupando a largura da mensagem.
- **Num canal que todo mundo vê**, a mensagem sai sem o cliente e sem o número do pedido.
- **Sem repetir:** cada conta de uma compra tem uma mensagem só, mesmo que o site mande de novo ou o bot caia no meio. O que falha é mandado de novo sozinho; depois de 5 erros, espera por **Tentar de novo**.
- **Compra paga sem a conta do Roblox**, ou com a conta errada: a mensagem avisa, e se corrige sozinha quando a equipe completa ou troca a conta no site.
- **Pagamento e entrega são separados:** a compra aprovada fica **esperando a entrega** até o site avisar que entregou, uma conta de cada vez. Se uma conta for reembolsada, a mensagem dela avisa.
- **Ver as compras:** filtros, busca por pedido, conta do Roblox ou Discord, e tudo de cada compra. **Avisos do site** mostra cada aviso que chegou e o que ele mudou.
- **No Kiro:** cada cliente consulta só as próprias compras. Os administradores consultam todas, com os valores e as falhas.

As compras chegam pelos [Pedidos do site](#pedidos-do-site): sem eles conectados neste servidor, nada aparece aqui. O que o site manda está em [`docs/robux-site.md`](docs/robux-site.md).

As mensagens com **Abrir pedido**, dos [Pedidos do site](#pedidos-do-site), continuam sendo o lugar onde a equipe atende. Use canais diferentes, ou desligue o de lá: no mesmo canal, cada compra aparece duas vezes, e o painel avisa.

### Afiliados
**Configurações → Afiliados** manda uma DM ao afiliado a cada venda aprovada no site. Vem desligado; ao ligar, o bot cria o canal privado `🏆・logs-afiliados`.

- **A DM:** a saudação pelo horário de Brasília (Bom dia das 5h às 11h59, Boa tarde das 12h às 17h59, Boa noite no resto), a comissão e os botões **CONFERIR**, que abre a página do afiliado, e **VER PERFIL**.
- **VER PERFIL:** pergunta ao site os números de quem tocou e manda uma imagem PNG com o avatar, o cargo, o total, as vendas, a maior comissão, as posições geral e mensal, o total do mês, as recompensas e a linha de progresso. Cada um só vê o próprio perfil. Com o site fora do ar, mostra os últimos números e diz de quando são.
- **Recompensas:** R$ 2.500, 5.000, 10.000, 50.000, 100.000, 1.000.000, 5.000.000 e 10.000.000 em vendas. Se o site mandar a lista dele, ela vale no lugar desta, na imagem e nas DMs. As que faltam aparecem escuras, com um cadeado. Cada uma que abre vira uma DM.
- **Cargos:** as faixas de faturamento, em **Cargos**, com o nome, o valor e o cargo do Discord de cada uma. Quem sobe ganha o cargo novo, perde o anterior e recebe uma DM. Se o site mandar a lista, ela vale no lugar da do painel, e aqui você só escolhe o cargo do Discord.
- **Sem repetir:** uma DM por venda, mesmo que o site mande de novo ou o bot caia no meio. Se a venda for estornada, os números e o cargo voltam, sem DM.
- **Registros:** vendas e comissões, estornos, recompensas, cargos, mudanças de ranking, DMs que não chegaram e falhas da imagem. A mudança de ranking aparece quando os números daquele afiliado são conferidos: numa venda dele ou quando ele abre o perfil.
- **Testar:** **Testar a DM** manda uma marcada como teste, com R$ 0,00. **Ver a imagem** desenha o seu perfil com tudo em zero.

Os números e as posições são sempre os do site. O que ele precisa mandar está em [`docs/afiliados-site.md`](docs/afiliados-site.md): enquanto ele não tiver essas rotas, nenhuma DM sai, e o painel avisa.

#### Saques
**Configurações → Afiliados → Saques** leva cada saque pedido no site para um canal privado, com os botões da equipe. Vem desligado, com um botão só dele; ao ligar, o bot cria o canal `💸・saques-afiliados`.

- **A mensagem:** o afiliado, o ID do saque, o valor, o tipo e a chave Pix, e a data. Uma por saque, que muda junto com ele.
- **APROVAR SAQUE:** aceita o pedido. Não marca como pago.
- **PAGAMENTO REALIZADO:** só depois de aprovar. Pede o valor que você transferiu, e ele precisa ser o do saque. O bot não faz Pix.
- **REJEITAR SAQUE:** pede o motivo, que o afiliado lê na DM e no site. O saldo é com o site.
- **O site confirma tudo:** o saque só muda quando o site aceita. Se ele estiver fora do ar, a mensagem mostra que espera, os botões travam, e o bot insiste sozinho. Se ele não aceitar, o saque fica como estava, e a equipe vê o motivo. O que mudar no painel do site muda aqui também.
- **Sem repetir:** de dois cliques juntos, vale o primeiro. Um saque pago ou rejeitado não muda mais. Se ele já estava pago no site quando alguém registrou o pagamento aqui, a mensagem avisa para conferir se o Pix não saiu duas vezes.
- **DM:** o afiliado recebe uma a cada mudança. As que não chegaram aparecem no painel, em **Repetir as DMs**.
- **Quem pode:** só a administração. Para liberar outro cargo, use **os saques dos afiliados** em Configurações → Cargos: ele passa a ver o canal e a usar os botões. Quem cuida só dos afiliados não vê os saques.
- **A chave Pix:** aparece inteira só na mensagem do canal, e some quando o saque termina. O bot não a grava: se reiniciar, pergunta de novo ao site. Se outra pessoa conseguir ver o canal, o bot para de postar nele e avisa, e os saques esperam no site.
- **Ver os saques:** a lista e o histórico de cada um, com quem fez o quê e quando.

O que o site manda está em [`docs/saques-site.md`](docs/saques-site.md).

### Níveis de clientes
**Configurações → Níveis de clientes** dá um cargo ao cliente conforme o total que ele já gastou no site, e desenha o perfil dele. Vem desligado; ao ligar, o bot cria o canal privado `🏆・logs-clientes`.

| Nível | A partir de |
|---|---|
| Cliente Bronze | R$ 100 |
| Cliente Platina | R$ 250 |
| Cliente Ouro | R$ 500 |
| Cliente Esmeralda | R$ 750 |
| Cliente Safira | R$ 1.000 |
| Cliente Rubi | R$ 1.500 |
| Cliente Diamante | R$ 2.000 |

- **Cargos:** em **Cargos** você escolhe o cargo do Discord, o nome e o valor de cada nível. **Criar os que faltam** cria os cargos sem nenhuma permissão e aproveita os que já têm o mesmo nome. O cargo do bot precisa ficar acima deles.
- **Um só por vez:** quem muda de nível ganha o cargo novo e perde o anterior. Os cargos que não são destes sete (VIP, afiliado, equipe, 👑 Cliente) nunca mudam aqui.
- **Quando confere:** a cada compra aprovada, estorno ou vínculo que o site avisa, quando a pessoa entra no servidor, e uma vez por dia com a lista inteira de clientes. O nível sai sempre dos números do site: nada que a pessoa escreve conta.
- **DM:** quem sobe recebe os parabéns, uma vez por nível, depois que o cargo foi dado. Os clientes de antes ganham o cargo sem DM. Um estorno desce o nível em silêncio.
- **`/perfil` e `/cliente perfil`:** uma imagem PNG com o avatar, o cargo, o total, as compras, a maior transação, as posições, o total do mês e os sete cargos: os abertos acesos, os que faltam escuros e com cadeado. Todos no canal veem; com **so_eu**, só quem pediu vê. Não dá para pedir o de outra pessoa.
- **`/perfil_afiliado`:** a mesma coisa, com o perfil de afiliado.
- **`/cliente consultar`:** só da equipe. Mostra o cadastro, as compras e o nível de qualquer cliente. **Nível e cargo** abre a progressão, o cargo que ele tem e **Reprocessar**.
- **Conferir todos** acerta cargos errados de todo mundo, cerca de 24 clientes por minuto.
- **Registros:** novo nível, alteração, cargo dado ou tirado, falhas com o motivo, DMs que não chegaram e reprocessamentos.

Os números vêm da rota descrita em [`docs/niveis-de-cliente-site.md`](docs/niveis-de-cliente-site.md). O aviso `CLIENTE_CARGO_ALTERADO`, que o site manda quando o nível de alguém muda, só pede a conferência: quem decide é o total do perfil. Se a rota não existir, o bot soma as compras aprovadas pela API de clientes, e a posição no ranking é contada entre os clientes com o Discord vinculado.

### Olho de Deus
**Configurações → Olho de Deus** vigia o bot o dia inteiro, recebe os avisos do site e mostra tudo em canais privados. Vem desligado; ao ligar, o bot cria os canais que faltam e já faz a primeira auditoria.

| Canal | O que recebe |
|---|---|
| `🛡️・olho-de-deus` | O relatório de cada auditoria: o geral do bot e o do site |
| `🔴・alertas-criticos` | Os problemas críticos, na hora |
| `🌐・logs-site` | Os problemas do site |
| `🤖・logs-bot` | Os problemas do bot |
| `✅・sistemas-restaurados` | O que se resolveu, com o tempo parado quando dá para medir |

- **O tempo todo:** a conexão com o Discord, o disco onde ficam os dados, os serviços e as tarefas que rodam sozinhos, as APIs de fora, os comandos, botões e menus que dão erro ou demoram, os erros do console, a memória e o processador. A cada 5 minutos, os canais, cargos e permissões de cada módulo.
- **A cada 60 minutos:** tudo isso de novo, os comandos registrados no Discord, os eventos que o bot escuta e um teste de gravação no disco. Módulos e comandos novos entram sozinhos. Nada disso manda mensagem a clientes nem muda dados.
- **Sem repetir:** um problema que volta soma na mesma ocorrência (`OLHO-0001`), e a mensagem dela é atualizada. Se ele acontece cada vez mais, aparece como piorando.
- **Marcar como resolvida:** vale por 24 horas, mesmo que o problema continue. Ele só volta aos canais se piorar, ou se passar e acontecer de novo depois de mais de 1 hora. Enquanto isso, aparece no painel e no relatório como marcado, mas ainda acontecendo.
- **Causa e solução:** saem do erro que aconteceu. Quando ele não basta para saber, o alerta diz isso.
- **Recuperação automática:** liga de novo um serviço que falhou (até 5 vezes) ou uma tarefa que parou (até 2). Registrar os comandos de novo e reiniciar o bot só com a autorização da equipe, pelo botão da ocorrência. Dados, configurações e código nunca são alterados.
- **Dados:** e-mails, telefones, CPF, IDs, tokens e links com chave são apagados antes de guardar e de mostrar.
- **O que ele não vê:** com o bot desligado ninguém avisa. Quando ele volta, mostra quanto tempo ficou fora.
- **Site:** ele decide o que é problema e a gravidade, e o bot publica na ordem: o problema, a piora, a recuperação e o relatório. Se o monitor do site ficar mais de 90 minutos sem auditar, o bot avisa. O formato está em [`docs/olho-de-deus-site.md`](docs/olho-de-deus-site.md).
- **Avisos:** em **Avisos** você escolhe o cargo marcado nos problemas críticos (ou também nos altos) e liga ou desliga os relatórios. Relatórios e recuperações nunca marcam ninguém.

### Encomendas do site
Cada pedido do formulário **Sob encomenda** do site chega sozinho no canal da equipe, com o jogo, o que o cliente procura, o orçamento, o nome, o WhatsApp, a data e um número (`#ENCOMENDA-0001`).

- **Canal:** em **Configurações → Encomendas** ou em **Canais → Logs de encomendas**. O bot não posta em canal que @everyone ou os cargos de membro conseguem ver.
- **Enviar teste** e **Ligar/Desligar avisos** ficam na mesma tela, com a situação da integração com o site. Desligado, os pedidos esperam.
- **Atendimento:** os botões **Atender**, **Concluir**, **Cancelar** e **Abrir WhatsApp** ficam no próprio aviso. A cor mostra a situação: amarelo (aguardando), sem cor (em atendimento), verde (concluída) e vermelho (cancelada). **Abrir WhatsApp** já traz uma saudação escrita, para conferir e enviar. **Encomendas** mostra todas, por situação.
- **Falhas:** se o Discord ou o site ficar fora do ar, o pedido fica guardado e o bot tenta de novo, sem repetir o aviso.
- **Privacidade:** o nome, o WhatsApp e a descrição ficam cifrados no disco, não aparecem nos registros e são apagados (também do canal) depois do prazo que você escolher, de 1 a 365 dias (padrão: 90).

O site não fala direto com o bot, porque a hospedagem não recebe requisições de fora: o formulário manda para um Cloudflare Worker, e o bot busca a cada 5 segundos. O passo a passo está em [`tools/worker-pedidos`](tools/worker-pedidos/README.md).

### Entregas

Em **Configurações → Entregas** o **dono do bot** escolhe quem usa o [`/entregar`](#entregar) no servidor: só ele, os administradores ou também o suporte.

### Fuso horário

Em **Configurações → Fuso horário** o dono do servidor (ou o do bot) escolhe o fuso do bot inteiro: mensagens automáticas, Lock-Unlock, sorteio diário, atendimento dos tickets e as datas que o bot escreve. Ao trocar, o que já está marcado continua na mesma hora, no fuso novo. Sem escolha no painel, vale o `FUSO_HORARIO` do `.env` e, sem ele, o horário de Brasília.

### Tema da loja
A cor de todos os ícones do bot. Na primeira vez que o dono abre o `/painel`, a escolha do tema aparece antes do painel: um banner com os ícones na cor e, embaixo, as 12 cores (Branco, Cinza, Vermelho, Laranja, Amarelo, Verde, Turquesa, Ciano, Azul, Índigo, Roxo e Rosa). Depois de escolher a cor, o bot pede a chave da API da loja na Ereemby (veja [Como configurar](#3-configurar-e-ligar)); dá para pular e conectar depois em **Produtos → Conectar loja**.

- Todos os ícones mudam para a cor escolhida: nos painéis, nos botões e nas mensagens novas. Só as bolinhas que mostram uma cor (as cores do anúncio e as do próprio tema) ficam como são, senão elas deixariam de mostrar a cor delas.
- O bot pinta os ícones e os envia ao Discord em segundo plano. Enquanto isso, os painéis continuam com a cor anterior; quando todos ficam prontos, trocam juntos. **Atualizar** mostra quantos já foram.
- A cor vale para os ícones e para o desenho do comprovante das compras: as mensagens não têm linha colorida do lado. Só aparece uma linha quando a cor diz algo (verde deu certo, amarelo pede atenção, vermelho deu errado) ou quando a equipe escolhe uma cor para aquela mensagem.
- A divulgação, as mensagens do Pedir estoque, os painéis dos tickets e da verificação e os sorteios e leilões em andamento são atualizados sozinhos com a cor nova. As outras mensagens já enviadas continuam com a cor de antes (os ícones antigos ficam no Discord para elas não quebrarem).
- Cada cor usada fica guardada no Discord, então voltar para ela é na hora. Se o aplicativo chegar perto do limite de 2.000 emojis, o bot apaga primeiro a cor usada há mais tempo (nunca a que está em uso nem os emojis que você enviou).
- Só o dono do servidor e o dono do bot trocam o tema, porque ele vale para o bot inteiro. Quem tem acesso às Configurações vê a tela, mas não muda a cor.
- Para trocar depois: **Configurações → Tema da loja**.

## `/anúncio`

Abre um editor só para você, onde cada mudança fica salva no rascunho:

| Parte do painel | O que faz |
|---|---|
| **Formato** | Container (padrão: caixa com linha divisória e os botões dentro), Embed clássico, Texto simples ou **Só vídeo e botões** |
| **Texto** | Título e descrição (até 4.000 caracteres, com negrito, listas, links, ícones e `-#` para texto pequeno). Uma linha só com `---` vira uma linha divisória |
| **Imagem** | Link direto ou arquivo enviado do celular/PC, como imagem grande ou miniatura |
| **Vídeo** | Arquivo enviado do celular/PC (MP4, MOV ou WEBM), link direto de um vídeo ou link do YouTube |
| **Aparência** | Cor (prontas ou código hex), rodapé, data/hora do envio e a linha antes dos botões |
| **Botões de link** | Até 5 botões com texto, link e emoji (`:loja:`, `:nome_do_emoji:` ou `<:nome:id>`) |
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

### Só vídeo e botões

Para postar **só o vídeo com os botões embaixo**, sem título, descrição nem caixa em volta, escolha **Só vídeo e botões** no menu de formato, no topo do editor. O painel fica mais simples:

- **Vídeo**: o mesmo botão de sempre (arquivo do celular/PC, link direto ou YouTube). Neste formato, o vídeo é obrigatório e o texto não é pedido.
- **Linha antes dos botões**: o botão **Tirar a linha** / **Pôr a linha** liga e desliga o risco entre o vídeo e os botões.
- **Botões de link**, **Canal e menção**, **Pré-visualizar**, **Salvar modelo**, **Enviar** e **Agendar** funcionam como nos outros formatos.

A mensagem sai assim: o vídeo, a linha (se estiver ligada) e os botões de link. Se você escolher uma menção, ela aparece numa linha acima do vídeo (é assim que o Discord notifica). Um vídeo do YouTube aparece como capa com o botão **Assistir no YouTube**.

O texto, a imagem e a aparência que já estavam no rascunho continuam guardados: voltando para outro formato, eles reaparecem.

## `/mensagens_automáticas`

Anúncios que o bot envia sozinho no dia e horário que você escolher.

**Para criar:** monte o anúncio no `/anúncio` como sempre e clique em **Agendar** em vez de Enviar. Depois escolha:

- **Repetir**: uma vez, todo dia ou em alguns dias da semana (marque quais)
- **Horário**: `18:00`, `18h`, `9h30`…
- **Data** (só para "uma vez"): `25/12`, `25/12/2026`, `hoje` ou `amanhã`
- **Apagar a mensagem anterior**: a cada envio, o bot apaga a mensagem que mandou da última vez, para o canal não acumular cópias

**Para gerenciar:** use `/mensagens_automáticas`, o botão **Gerenciar** no início do `/anúncio` ou **Automações → Mensagens automáticas** no painel. Abrindo uma mensagem, dá para editar a mensagem ou o horário, ver a prévia, pausar e retomar, enviar agora ou apagar.

- Até 25 mensagens automáticas por servidor.
- Os horários seguem o horário de Brasília. Para outro fuso, veja [Fuso horário](#fuso-horário).
- O bot precisa estar ligado na hora. Se estava desligado e voltou mais de 10 minutos depois do horário, ele pula esse envio (o painel avisa) e segue com os próximos.
- Se um envio falhar (canal apagado, bot sem permissão…), o motivo aparece no painel da mensagem. Se foi o Discord que não respondeu, o bot tenta de novo depois de 1, 3 e 5 minutos, sem repetir a mensagem.

## `/boas_vindas`

Quando alguém entra no servidor, o bot envia uma mensagem automática. No painel você escolhe:

- **Mensagem**, com estas palavras trocadas na hora: `{membro}` (menciona quem entrou), `{nome}`, `{servidor}` e `{contagem}` (total de membros). Ícones (`:sino:`) e emojis do servidor pelo nome também funcionam
- **Canal** onde ela aparece
- **Apagar depois de**: nunca, 5 s, 10 s, 30 s, 1 min… ou um tempo personalizado (ex.: `45s`, `2m`, `1h`, até 24 horas)
- **Ligar/Desligar** sem perder a configuração, e **Enviar teste** para ver funcionando

Se o bot reiniciar antes da hora de apagar uma mensagem, ele apaga quando voltar. Bots que entram no servidor são ignorados.

## `/dm`

`/dm user:@pessoa` abre um formulário com título (opcional), mensagem (até 3.000 caracteres, com `---` e ícones) e a opção de mostrar quem enviou. A mensagem chega no privado da pessoa numa caixa com o nome e o ícone do servidor. Pelo painel, o botão **Enviar DM** abre o mesmo formulário com um campo para escolher a pessoa.

Se a pessoa não aceita mensagens na DM, o bot avisa e guarda o que foi escrito para tentar de novo.

## `/entregar`

`/entregar produto: categoria: para: quantidade:` manda um produto da loja na DM de alguém:

1. **produto**: comece a escrever o nome e escolha na lista (os produtos da Ereemby).
2. **categoria**: a opção desse produto (como "1 mês" ou "3 meses"), com o estoque de cada uma. Se o produto não tem opções, escolha **Produto único**.
3. **para**: quem vai receber. **quantidade**: de 1 a 25.

O bot mostra um resumo só para você, com **Entregar** e **Cancelar**. Ao confirmar, ele abre a DM, tira as unidades do estoque da loja (as primeiras da fila, como numa venda) e manda o conteúdo numa caixa com o banner e a cor do produto. Entregas grandes vão num arquivo.

- **Quem pode**: de fábrica, só o **dono do bot**, porque a chave da loja vale para o bot inteiro. No resumo, ele escolhe **Quem pode entregar neste servidor**: só ele, os administradores, ou os administradores e o suporte.
- **Permissão da chave**: a chave da loja precisa de **`stock:write`** (além das que você já usa). Crie uma chave nova na Ereemby e troque em **/painel → Produtos → Chave da loja**.
- **DM fechada**: nada sai do estoque. Se o envio falhar no fim, as unidades voltam para o fim da fila do estoque; se nem isso der, quem entregou recebe o conteúdo num arquivo, só para si.
- Se a loja não responder ao tirar uma unidade, o bot não manda essa unidade e diz o ID dela, para conferir na Ereemby.
- Produtos de **entrega manual** não têm conteúdo no estoque e não podem ser entregues assim. Produtos de conteúdo único (o mesmo texto para todos) vão uma vez e não saem do estoque.
- O conteúdo entregue não fica guardado nem aparece no console. Fica só o registro de quem entregou, para quem, o quê e quando. A entrega não cria pedido na Ereemby.

## Tickets

Os clientes escolhem o assunto num painel e o bot abre um canal privado com a equipe. O assistente virtual (IA) pode atender primeiro: ele responde com o que sabe do site e do que a equipe ensinou, aprende sozinho com o jeito da equipe atender e chama alguém quando não sabe ou quando o cliente pede uma pessoa.

No painel, **Tickets** mostra quantos estão abertos, quantos já abriram e fecharam, a nota média e a situação da IA. Embaixo ficam **Criar painel**, **Configurações**, **IA de atendimento** e **Equipe**.

### Painéis

Dá para ter até 10 painéis (por exemplo, um de atendimento e outro de financeiro), cada um com até 25 opções.

1. **Criar painel** já cria um painel com uma opção de exemplo.
2. **Textos e cor**: o título, a descrição e a cor da barra (vazia = sem barra). **Imagem**: um banner, por link ou arquivo.
3. **Estilo**: um botão para cada opção ou um menu para escolher o assunto. Com mais de 5 opções, o painel usa o menu.
4. **Canal** e **Enviar painel**. Depois de enviado, **Atualizar no canal** troca a mensagem com o que mudou.

Cada **opção** (o assunto) tem:

- **Textos**: o nome, a descrição, o emoji (um emoji comum ou do servidor) e a mensagem de boas-vindas do ticket.
- **Imagem no ticket**: o banner da primeira mensagem do ticket. Pode ser a mesma do painel (padrão), uma só dessa opção ou nenhuma.
- **Quem atende**: os cargos dessa opção. Sem cargos, atende o **Cargo de Suporte** (de [Configurações → Cargos](#cargos)). Só quem atende vê os tickets da opção.
- **Categoria dos tickets**: onde os canais são criados.
- **Formulário de abertura**: até 5 perguntas (curtas ou longas, obrigatórias ou não) que o cliente responde ao abrir. As respostas aparecem no começo do ticket e a IA já começa a responder por elas.
- **Assistente virtual**: a IA atende primeiro nessa opção (ligado por padrão).
- **Marcar a equipe**: marca quem atende quando o ticket abre ou, com a IA ligada, quando ela chama a equipe.
- **Subir**, **Descer** e **Remover opção**.

### O ticket

O canal se chama `🎫・assunto-0001` e começa com um embed: quem abriu, o assunto, as boas-vindas, as respostas do formulário, a imagem, o servidor e a hora. A cor é a do painel. Embaixo ficam o menu **Selecione um painel de opções** (**Painel Staff** e **Painel Membro**, que só quem escolheu vê) e os botões:

- **Notificar**: para o cliente, chama a equipe (uma vez a cada 10 minutos), e a IA para de responder. Para a equipe, avisa o cliente na DM, com o link do ticket.
- **Assumir Ticket**: alguém da equipe pega o ticket; a mensagem passa a mostrar quem atende. Com **Assumir ao responder** (ligado por padrão), quem da equipe responder primeiro assume sozinho.
- **Painel Staff** (só a equipe): **Largar** o ticket, **Passar para outro**, **Avisar cliente** (uma DM com o link do ticket), **Renomear**, **Adicionar pessoa** e **Tirar pessoa**, **Mudar assunto** (passa para outra opção, com os cargos e a categoria dela), **Criar call** (uma call privada do ticket), **Entregar produto**, **Conta e códigos** (liga o pedido do cliente à conta que ele recebeu, veja [E-mails](#e-mails)), **Resumo da IA**, **Ligar IA**/**Desligar IA**, **Transcript** e **Fechar ticket**.
- **Painel Membro**: quem atende, **Chamar atendente**, **Pegar código** (se houver contas com código) e **Fechar ticket**.
- **Deletar e Salvar**: fecha o ticket, salva a conversa (transcript na DM e nos registros, conforme a configuração) e apaga o canal. O cliente confirma antes; a equipe escreve o motivo.

Os tickets abertos antes dessa versão continuam sem o embed (o Discord não deixa trocar o formato de uma mensagem), mas ganham o menu e os botões novos.

**Entregar produto** manda na DM do cliente o produto, o conteúdo (login, senha, código, link...) e uma observação. O conteúdo vai só para o cliente: não aparece no ticket, no transcript, nos registros e não fica guardado no bot. No ticket fica só o aviso de que o produto foi entregue.

**Quando o ticket fecha**, o cliente recebe na DM o **transcript** (a conversa inteira, com as imagens, num arquivo para abrir no navegador) e o pedido de **avaliação**: uma nota de 1 a 5 e um comentário opcional, por até 7 dias. O canal some 10 segundos depois.

### Configurações dos tickets

- **Canal de registros**: cada ticket aberto e fechado, com o transcript, quem atendeu, a duração e o motivo. Deixe esse canal só para a equipe.
- **Canal de avaliações**: as notas e os comentários dos clientes (pode ser público, como prova do bom atendimento).
- **Limites e tempos**: tickets abertos por pessoa (1 a 5; padrão 1), a espera para abrir outro (padrão 2 minutos), em quantas horas o ticket fecha quando o cliente some depois da resposta (padrão 24 h; o cliente é avisado antes) e depois de quantas horas sem resposta o bot lembra a equipe (padrão 2 h).
- **Horário de atendimento**: fora dele, o cliente é avisado de quando a equipe volta e a IA continua atendendo. Pode passar da meia-noite (ex.: 18:00 às 02:00). Horário de Brasília.
- **Transcript na DM**, **Pedir avaliação** e **Assumir ao responder**: ligados por padrão.
- **Bloqueados**: até 25 pessoas que não podem abrir tickets.

**Equipe** mostra quem mais atendeu, a nota média de cada um e os tickets abertos agora. **Zerar** começa o ranking de novo.

### IA de atendimento

A IA usa o **Claude**, da Anthropic (pago, o melhor atendimento), ou o **Groq** (grátis, com limite de pedidos por dia). Para ligar, o **dono do bot** conecta a chave de uma delas (veja [Chave da IA](#3-configurar-e-ligar)); sem chave, os tickets funcionam normalmente só com a equipe. Ela precisa da **Message Content Intent** para ler as mensagens.

Em **/painel → Tickets → IA de atendimento**, o botão de **Atender neste servidor** mostra como ela está agora: **Ligado** (verde) ou **Desligado** (cinza); tocar nele troca. Ela já vem ligada. Se estiver ligada, mas sem conseguir responder (sem a chave, sem a Message Content Intent ou sem pedidos por hoje), o texto ao lado diz o que falta. Nos tickets, ela atende nas opções com o **Assistente virtual** ligado (já vem ligado em toda opção nova).

**No ticket:**

- Ela responde o cliente em poucos segundos (se ele escrever várias mensagens seguidas, ela espera e responde tudo junto) e lê as imagens que ele mandar, como prints de erro, no ticket e no canal de dúvidas. Com o Groq, quem lê as imagens é o **Qwen 3.8 27B** (o modelo do Groq que vê imagens): o bot passa para ele sozinho só quando chega imagem nova, com as mais recentes (até 3 por pedido, quantas couberem no limite por minuto da conta; cada imagem conta uns 2 mil tokens), e a conversa depois segue no modelo escolhido. Se a chave não tiver um modelo que vê imagens, ou se ele não responder (limite do dia, fora do ar), a IA responde sem ver a imagem e chama a equipe quando o print importa. As respostas saem como mensagens normais do bot, sem rodapé.
- Quando não sabe, quando o caso precisa da equipe (uma negociação, um problema que ela não resolve...) ou quando o cliente pede uma pessoa, ela marca quem atende e **para de responder**. Também para quando chega ao limite de respostas do ticket ou se a API ficar fora do ar.
- Quando alguém da equipe escreve no ticket, ela para na hora (se estava pensando numa resposta, a resposta não sai). A equipe pode ligar a IA de novo em **Painel Staff → Ligar IA**: ela responde o que o cliente escrever depois.
- Ela nunca inventa preço, prazo ou estoque que não esteja no que sabe, nunca pede senha e nunca promete reembolso. Os pedidos de reembolso e garantia passam pela [análise dos termos](#reembolsos-e-garantias).
- **Resumo da IA** (em Gerenciar) resume o ticket para quem vai assumir.

**Memória permanente** (em **/painel → Tickets → IA de atendimento → Memória permanente**): quem ela é e como atende. Vai **inteira em toda resposta**, na primeira mensagem de uma conversa também.

- **Personalidade**: identidade, como tratar os clientes, exemplos de comunicação e regras gerais. **Atendimento**: prioridades, quando mandar para o suporte e como usar os dados da loja. O que a equipe escreve em **Ensinar a IA** e nas **lições** vai junto, até 9.000 letras no total; o que passar disso vai quando tem a ver com a conversa.
- **Limpar o chat, apagar canais, fechar tickets ou reiniciar o bot não mexe nela.** São coisas separadas: a memória permanente e os conhecimentos ficam no banco do bot (`data/dados.json`); o histórico das conversas são as próprias mensagens do Discord, lidas na hora; e o estado de cada ticket fica com o ticket.
- Só quem pode usar o painel dos Tickets muda a memória. Ensinar pelo chat não grava nada: a IA avisa que é pelo painel.
- O painel mostra a **última atualização** (quando e por quem), **Ver tudo** (um arquivo com o que vai em cada resposta) e as **10 últimas versões**, para restaurar.
- **Apagar o que aprendeu** apaga só o que ela aprendeu sozinha: as lições escritas pela equipe ficam.
- Quando o bot liga, ele copia o `dados.json` para `dados.json.anterior`. Se o arquivo sumir ou estragar, ele volta para essa cópia sozinho.

**O que ela sabe:**

- **O site da loja**: com a [loja conectada](#3-configurar-e-ligar), ela lê os produtos ativos (com preço e link), os posts do blog e até 10 páginas do site (a inicial, perguntas frequentes, termos, garantia, entrega, contato...). Ela lê de novo a cada 6 horas; **Ler o site de novo** atualiza na hora.
- **Ensinar a IA**: regras e políticas, pagamento, entrega e outras informações. O que a equipe escreve aqui vale mais que o site.
- **O que aprendeu com a equipe** (com **Aprender com a equipe** ligado): quando fecha um ticket em que a equipe atendeu, ela estuda o atendimento e guarda o **jeito de escrever** da equipe (o tom, o tamanho das mensagens, como cumprimenta) e as **lições** (o problema e como a equipe resolveu). Ela também aprende com as respostas da equipe nos canais de dúvidas. Antes de estudar, o bot tira e-mails, CPF, telefones, logins, senhas, chaves e links com dados dos clientes.

Em **Ver lições** a equipe vê o que ela aprendeu, edita, apaga, escreve lições novas e corrige o jeito de escrever. Ela guarda até 150 lições: quando passa disso, as aprendidas mais antigas saem primeiro (as escritas pela equipe ficam).

**Canais de dúvidas:** em até 5 canais, a IA responde com o que sabe. Antes de mandar para a equipe, ela procura no que sabe e na conversa recente com aquela pessoa (até 8 mensagens das últimas 2 horas que ainda estão no canal), responde a parte que der e pergunta se faltar um detalhe. Quando não sabe mesmo, ela diz isso do jeito dela, com o canal onde abrir o ticket (o do primeiro painel ou o que você escolher). Se a IA falhar por um instante, ela tenta mais 2 vezes, e só então avisa que teve um problema. As respostas saem sem rodapé.

- **Responder todas as mensagens** ligado (o padrão): ela responde toda mensagem do canal, de membros e da equipe, sem precisar marcar o bot: perguntas, um *"oi"*, agradecimentos e respostas a outras pessoas (ela lê a mensagem respondida para entender a conversa). Só ficam sem resposta as mensagens com só emoji ou só a menção de alguém e as respostas da equipe a um membro (essas ela estuda).
- **Responder todas as mensagens** desligado: ela responde só as perguntas e ignora conversa. A equipe (quem tem o Cargo de Suporte ou pode mexer nos Tickets) só recebe resposta quando marca o bot, por exemplo *"@NomeDoBot quais as formas de pagamento?"*. Quem marca o bot recebe resposta até num *"oi"*.
- **Espera:** 20 segundos entre as respostas para a mesma pessoa (dá para mudar). Com **Responder todas as mensagens** ligado, o que a pessoa mandar nesse tempo é respondido junto quando a espera acaba (até as 5 mensagens mais novas); desligado, fica sem resposta. A equipe não espera.
- **Aprender:** quando alguém da equipe responde uma pergunta (respondendo a mensagem) ou corrige uma resposta da IA, ela estuda a resposta.
- Se alguém da equipe escrever e a IA estiver parada (sem a chave, sem a Message Content Intent ou sem pedidos por hoje), o bot responde dizendo o que falta (sem marcar o bot, uma vez a cada 10 minutos).
- Mensagens de outros bots e de webhooks são sempre ignoradas. No ticket, ela atende quem abriu, mesmo que seja da equipe.

**Nome e limites:** o nome com que ela se apresenta, quantas respostas ela dá por ticket antes de chamar a equipe (padrão 20) e quantos pedidos ela faz por dia no servidor (padrão 400), para proteger a conta da API. **Modelo** (só o dono do bot): com o Claude, Claude Opus 5.5 (padrão, o mais capaz), Claude Sonnet 5.5 (mais rápido e barato) ou Claude Haiku 5.5 (o mais barato); se o modelo recusar um pedido, a Anthropic passa o pedido para outro modelo sozinha. Com o Groq, GPT-OSS 120B (padrão, o mais capaz do plano grátis), GPT-OSS 20B ou outro modelo de conversa da chave (os pedidos com imagem vão para o Qwen 3.8 27B, que vê imagens); quando o Groq aposenta um modelo, o bot passa sozinho para o melhor que sobrar.

Com o Claude, o uso é cobrado na conta da Anthropic dona da chave; o bot guarda o que se repete em todo pedido (as instruções e o que ela sabe) para cada resposta sair bem mais barata. Com o Groq, é grátis dentro dos limites do plano: cada pedido é montado sob medida para caber (as regras, a memória permanente inteira, a conversa recente e só os trechos do site e do que a equipe ensinou que têm a ver com a conversa), o painel da IA mostra quantos pedidos restam e, quando o limite do dia acaba, a IA chama a equipe até o Groq liberar de novo.

Para abrir os tickets, o bot precisa de **Gerenciar canais**, **Ver canais**, **Enviar mensagens**, **Ler histórico de mensagens** e **Anexar arquivos**; para adicionar e tirar pessoas e mudar o assunto, também de **Gerenciar cargos**. O painel dos Tickets avisa o que falta. O bot guarda os últimos 300 tickets fechados de cada servidor (para as avaliações e o ranking).

## Kiro

A IA que entende o pedido, escolhe a ferramenta do bot, usa e conta o resultado, sem comandos. *"Qual é o status do meu pedido?"*, *"quantos pedidos estão pendentes?"*, *"verifique os últimos erros do bot"*: ela descobre pelo Discord quem está pedindo e só alcança o que o nível da pessoa permite (proprietário, administrador, equipe, cliente ou membro).

- **Onde:** `/kiro` (só aparece para administradores), marcando o bot em qualquer canal, nos canais de dúvidas e nos tickets com IA.
- **Mudar algo** pede a sua confirmação, com o que vai mudar. **Ações críticas** pedem também uma palavra digitada.
- **Num canal**, o que é particular vira um botão que só quem perguntou abre.
- **Tudo fica registrado** no canal **logs-kiro**, criado só para a administração, e no histórico.
- Ela usa a chave, a memória e o que a [IA de atendimento](#ia-de-atendimento) sabe. Desligada em **/painel → Kiro**, a IA dos tickets continua como antes, sem ferramentas.

Os níveis, as 64 ferramentas, a memória, os registros e o que ela não faz estão em [docs/kiro.md](docs/kiro.md).

## Auth

A pessoa confirma que a conta é dela com o login oficial do Discord (OAuth2) e ganha os cargos que você escolher. O bot pede só o nome e o ID: nada de senha, e-mail ou token guardado, e ninguém é colocado em servidor nenhum.

- **Verificação:** um botão no canal, com textos, cor e imagem seus, ou `/verificar` (só aparece para administradores). Dá para fazer valer por um tempo, dar um cargo a quem ainda não se verificou, buscar e exportar as contas e ver tudo no histórico.
- **Migração de emergência:** você prepara um servidor reserva, e o bot copia a estrutura do principal e confere todo dia se ele está pronto. O cliente autoriza, uma pessoa por vez, receber o convite. Se o principal cair, for invadido ou precisar ser trocado, a equipe começa a migração, e cada um que autorizou recebe o seu convite.
- **Simulação:** o mesmo motor, sem criar convite nem mandar mensagem.

A primeira configuração, o que o cliente autoriza, os três caminhos do convite, a recuperação automática e os limites do Discord estão em [docs/auth.md](docs/auth.md).

## Sorteios

No painel, **Sorteios** mostra quantos sorteios estão ativos, quantos já foram realizados e o total de participações.

1. **Realizar sorteio** abre um formulário: título, descrição (até 1.000 caracteres), quantos vencedores (1 a 50) e a duração em segundos, minutos, horas, dias ou meses (de 10 segundos a 12 meses).
2. Depois escolha o **canal**, os **cargos que podem participar** (vazio = todo mundo) e os **cargos com 2 entradas**.
3. Opcional: **Prêmio na DM**. O texto vai para a DM de quem ganhar, depois que a prova dele for aprovada. Marque **Um prêmio diferente para cada vencedor** para entregar códigos diferentes, um por linha.
4. Opcional: **Requisitos** (o que a pessoa precisa fazer antes de participar, com um link só deste sorteio) e **Prova** (o que o print do ganhador precisa mostrar).
5. **Enviar sorteio**: a mensagem aparece no canal com os botões **Participar** e **Sair**, o número de participantes e o horário do fim.

Quando o tempo acaba, o bot sorteia (quem tem 2 entradas tem o dobro de chance), avisa no canal mencionando só os ganhadores e pede na DM de cada um um print que comprove os requisitos. **Gerenciar sorteios** mostra cada sorteio, com as opções de encerrar agora, cancelar, mudar os requisitos, sortear outro ganhador e apagar do histórico.

Quem saiu do servidor ou perdeu o cargo exigido não pode ganhar. Se o bot estiver desligado na hora do fim, ele encerra o sorteio quando voltar. Até 25 sorteios em andamento ou em configuração por servidor.

### Requisitos e validação de ganhadores

- **Requisitos:** com eles ligados, o primeiro toque em **Participar** mostra o que falta fazer, com o link daquele sorteio, e o segundo pede a confirmação. Só a confirmação inscreve.
- **Validação:** **nenhum prêmio sai sem aprovação.** O ganhador manda o print na DM do bot, a imagem chega no canal privado `🔎・aprovação-sorteios`, e só o **administrador principal** (uma pessoa, escolhida pelo ID do Discord) aprova, rejeita ou pede outra prova. Depois de aprovar, o bot entrega o prêmio.

Configure em **Sorteios → Validação de ganhadores**. Os detalhes estão em [`docs/sorteios.md`](docs/sorteios.md).

### Sorteio diário

Em **Sorteios → Sorteio diário**, o bot faz sozinho um sorteio por dia com um produto da sua loja na Ereemby (precisa da chave da loja, veja [Como configurar](#3-configurar-e-ligar)).

- Escolha o **canal**, o **horário**, a **duração**, quantos **vencedores**, os **cargos que podem participar** e os **produtos** (e, em cada produto, os campos que podem sair).
- Todo dia, no horário, sai um dos produtos escolhidos com um dos campos dele. Cada produto sai uma vez por rodada, e os campos variam de uma rodada para outra. Com um produto só, o bot passa por todos os campos dele; os que têm estoque saem primeiro.
- A mensagem tem a imagem do produto e o botão **Ver na loja**. Os textos aceitam `{premio}`, `{produto}`, `{campo}`, `{preco}` e `{link}`; o texto do prêmio vai na DM do ganhador quando é a equipe que entrega (o padrão pede para abrir um ticket).
- Depois da aprovação, o bot tira uma unidade do estoque da loja e manda na DM, se o produto for de entrega automática e tiver estoque. Senão, a equipe entrega. Dá para desligar em **Prova e entrega**.
- No fim de cada rodada, o bot pergunta na DM se continua com os mesmos produtos ou se você quer escolher outros (dá para escolher pela própria DM). A DM vai para quem ligou o sorteio diário ou, se essa pessoa não puder mais mexer nos sorteios, para o dono do servidor.
- **Sortear agora** faz o sorteio do dia na hora. Se o sorteio não sair (canal apagado, loja fora do ar…), o bot tenta 3 vezes e avisa na DM.

## Leilões

No painel, **Leilões** mostra quantos leilões estão acontecendo, quantos itens foram vendidos e o total arrematado.

1. **Criar leilão** abre um formulário: o **item**, a **descrição** (opcional, até 1.000 caracteres), o **lance inicial**, o **incremento mínimo** (quanto cada lance novo precisa passar o atual) e a **duração** (de 1 minuto a 30 dias: `30 minutos`, `2h`, `1h30`, `1 dia e 6 horas`…). Os valores podem ser escritos como `10`, `10,50` ou `R$ 1.234,56`.
2. Depois escolha o **canal**, **quem vende** (você, se não escolher ninguém), os **cargos que podem dar lance** (vazio = todo mundo) e a **imagem** do item (um link ou um arquivo de até 8 MB).
3. **Enviar leilão**: a mensagem aparece no canal com a imagem, o **lance atual**, quem está na frente, quando termina e o botão verde **Dar lance**. Embaixo ficam o próximo lance mínimo, a taxa estimada de MM, os botões **Dar dole**, **Histórico** e **Configurações**, e quem está leiloando. A barra da mensagem sai na cor do [Tema da loja](#tema-da-loja).

Debaixo da mensagem, o bot abre um tópico **Discussão** para a conversa sobre o item, e conta lá o que acontece: as chamadas do dou-lhe, os lances no fim, o que a equipe mudou e o resultado.

**Como funcionam os lances:**

- **Dar lance** abre um formulário já preenchido com o lance mínimo. A mensagem se atualiza sozinha (vários lances seguidos viram uma edição só, para não travar no limite do Discord).
- Um lance 3 vezes maior que o mínimo (e pelo menos R$ 10 acima) pede confirmação, para ninguém arrematar por erro de digitação.
- Quem está na frente não cobre o próprio lance, e quem vende não dá lance no próprio item. Se dois lances iguais chegam juntos, só o primeiro entra; o outro é avisado.
- **Lance no fim adia o fim:** um lance nos últimos 2 minutos empurra o fim para 2 minutos depois dele. Assim ninguém ganha com um lance no último segundo.
- **Coberto:** quem perde a frente recebe uma DM com o novo valor e um botão para voltar ao leilão (no máximo uma por minuto em cada leilão).
- **Histórico** mostra os últimos 15 lances só para quem tocou.

**Dou-lhe:** a equipe toca em **Dar dole** e o bot começa a contagem: *Dou-lhe uma…*, *Dou-lhe duas…*, *Dou-lhe três…*, com 10 segundos entre cada chamada. Qualquer lance novo para a contagem. Se ninguém cobrir, o item é vendido na hora para quem está na frente. **Parar dole** para a contagem.

**No fim** (pelo tempo, pelo dou-lhe ou por **Encerrar agora**), a mensagem mostra o valor e o vencedor, e o bot responde a mensagem do leilão marcando só quem ganhou e quem vendeu. Quem ganhou recebe na DM o valor, a taxa estimada de MM e com quem falar para combinar o pagamento e a entrega; quem vendeu recebe o resultado. Se quem estava na frente saiu do servidor, o item vai para o maior lance de quem ainda está nele. O bot não cobra nem recebe nada: o pagamento e a entrega são combinados entre as pessoas e a equipe.

**Taxa de MM:** a taxa da intermediação (o "middleman"), só para informação: uma porcentagem do valor, com um mínimo (padrão: 10%, mínimo de R$ 0,50). Com as duas em 0, a linha some.

**Para a equipe:** **Configurações** (na mensagem do leilão) ou **Gerenciar leilões** (no painel) abrem o leilão com **Encerrar agora**, **Prorrogar**, **Tirar último lance** (para um lance errado ou de brincadeira; o anterior volta a valer), **Cancelar leilão**, **Parar dole**, **Editar** (o nome, a descrição e o incremento), **Reenviar mensagem** e **Apagar** (só depois do fim).

**Configurações dos leilões:**

- **Canal padrão**: os leilões novos já vêm com ele.
- **Regras**: a taxa de MM (0 a 50%) e a taxa mínima, quantos minutos do fim um lance adia o fim (0 a 60; 0 = nunca adia) e o tempo entre as chamadas do dou-lhe (5 a 120 segundos). Os leilões que estão acontecendo se atualizam na hora.
- **Avisar quem foi coberto** e **Tópico de discussão**: ligados por padrão.

Se o bot estiver desligado na hora do fim, ele encerra o leilão quando voltar. Uma contagem do dou-lhe que estava no meio volta do zero, porque ninguém pôde dar lance nesse tempo. Até 25 leilões em configuração ou acontecendo por servidor; o bot guarda os 30 últimos encerrados e os 300 maiores lances de cada leilão.

No canal, o bot precisa de **Ver canal** e **Enviar mensagens** (e **Anexar arquivos**, se a imagem for um arquivo). Para o tópico, de **Criar tópicos públicos** e **Enviar mensagens em tópicos**; sem elas, o leilão sai sem o tópico.

## Pedir estoque

Os clientes pedem produtos que ainda não estão na loja, e a equipe avisa cada um na DM quando o produto chega.

1. **Canal de logs**: o canal (de preferência só da equipe) onde cada pedido chega.
2. **Enviar mensagem**: escolha o canal onde fica a mensagem **Solicitar Produtos para Estoque**, com as seções *Como funciona?*, *O que incluir* e *Atenção* e o botão **Solicitar Produto**. **Prévia** mostra a mensagem antes de enviar.
3. Quem clica no botão preenche um formulário: **Nome do Produto** (obrigatório), **Descrição** (até 1.000 caracteres) e **Link de Referência**. O cliente recebe a confirmação só para ele.
4. O pedido chega no canal de logs com o cliente, o produto, a descrição, o link, a data e o botão **Notificar reestoque**.
5. Quando o produto chegar, alguém da equipe toca em **Notificar reestoque**, escreve um recado e um link do produto se quiser (os dois são opcionais) e o bot manda o aviso **Chegou no estoque!** na DM do cliente. O log fica verde, mostra quem avisou e o botão é desativado para ninguém avisar duas vezes.

Em **Personalizar** dá para mudar cada texto da mensagem e do formulário, a cor da barra e a espera entre pedidos da mesma pessoa (padrão: 3 minutos; 0 = sem espera). Em **Personalizar → Visual** você deixa a mensagem do seu jeito:

- **Mensagem livre**: a mensagem inteira num campo só, na ordem que você quiser. Já vem com a de agora para você mudar. Numa linha sozinha, `---` faz uma linha divisória, `{botao}` marca o lugar do botão e `{imagem}` o da imagem. Apague tudo para voltar às partes prontas.
- **Ícones**: troque o de cada parte por um emoji comum, um do servidor ou outro ícone do bot, ou tire.
- **Imagem grande** e **imagem pequena** (no canto, como um logotipo): enviadas do aparelho ou por link.
- **Botões**: a cor do botão de pedir e até 4 botões de link (o site, as regras...).
- **Estilo**: dentro ou fora da caixa, com ou sem linhas divisórias, a barra na cor da imagem, a imagem embaixo do texto ou no topo, e o botão embaixo ou do lado do texto. De fábrica: o texto, a imagem, uma linha e o botão cinza, sem barra de cor.

**Restaurar padrão** volta tudo ao que era. Se a mensagem já estiver no canal, o bot atualiza ela sozinho. O painel mostra quantos pedidos chegaram, quantos aguardam reestoque e quantos clientes já foram avisados. O bot guarda os últimos 500 pedidos de cada servidor.

Se o cliente não aceita mensagens na DM, a equipe fica sabendo e o pedido continua aguardando, para tentar de novo depois.

## Produtos

Posts automáticos da sua loja na Ereemby. Na primeira vez, o dono do bot toca em **Conectar loja** e cola a chave da API da loja (veja [Como configurar](#3-configurar-e-ligar)). Depois, **Produtos** tem estas opções:

- **Divulgação**, **Canal de compras**, **Feedbacks do site** e **Vendas no Discord**: explicados [abaixo](#divulgação).
- **Produtos novos** (dentro de **Vendas no Discord**): cada produto novo na loja, com estoque, vira um post com a imagem, o preço e o botão **Comprar Agora**. Os jogos da Steam, as contas e as categorias que você marcar ficam de fora.
- **Jogos**: cada jogo novo que entra na loja, com estoque, vira um post no canal escolhido, com a capa do jogo (da Steam, quando é um jogo da Steam), as unidades, o tipo de entrega e o botão **Comprar Agora**, que leva direto para a página do jogo no site. A barra do post sai com a cor que mais aparece na capa de cada jogo (azul no Resident Evil 4, vermelho no Red Dead…), então os posts não ficam todos da mesma cor.
  - **Postagem automática** (dentro de **Jogos**): de tempos em tempos, um jogo da loja sai no canal sozinho, mesmo sem jogo novo. Usa o canal, os produtos, a aparência e o cargo dos posts de Jogos.
    - O intervalo começa em **24 horas** e muda na hora, sem reiniciar o bot: escolha no menu (de 1 hora a 7 dias) ou **Outro tempo…** para escrever o seu (`36 horas`, `1h30`, `5 dias`; de 10 minutos a 30 dias). Também dá para escolher de 1 a 5 jogos por vez.
    - Só saem jogos com estoque na loja naquele momento, e um jogo só se repete depois que todos os outros já saíram. Sem nenhum jogo com estoque, o bot espera a próxima vez.
    - Ao ligar, o primeiro sai na hora. A hora do próximo fica guardada: reiniciar o bot não adianta nem repete um post. Se a loja ou o Discord falhar, o bot tenta de novo em 15 minutos e o motivo aparece no painel e nos registros.
    - **Postar agora** posta o próximo da fila e recomeça a contagem.
- **Contas**: cada conta nova no estoque vira um post com as informações da conta, o banner dela (a mesma imagem do site; se a conta não tiver imagem no site, aparecem os itens do vestiário), um código de identificação, o botão **Comprar**, o preço e as abas do vestiário (trajes, picaretas, gestos…). As abas ficam numa linha e o **Comprar** com o preço na linha de baixo. A barra do post sai com a cor principal do banner. Quando chega mais uma unidade da mesma conta, o post antigo sai e um novo aparece no fim do canal. Quando vende, o post é atualizado; quando acaba, o botão muda para **Vendido**. Se a conta sair da loja, o botão muda para **Indisponível**.
  - Cada aba do vestiário abre (só para quem tocou) uma imagem montada pelo bot com os itens dela, no estilo do jogo: no Fortnite, o armário com até 24 itens por imagem e as setas ◀ ▶ para as outras páginas.
  - **Brawl Stars**: o fundo amarelo do jogo e a coleção inteira numa imagem só (até 120 brawlers, 12 por linha), cada um com o retrato e um selo hexagonal na cor da raridade. Quando a loja escreve o nível ou o prestígio no nome do brawler ("Shelly (11)", "Colt [P2]"), o número aparece no selo. No topo vão os números curtos da descrição da conta (troféus, vitórias, nível…); e-mails e links ficam de fora.
  - **League of Legends**: as skins como splash arts, 6 por linha (24 por imagem), em cartões com a moldura vermelha dupla, o nome da skin embaixo e a raridade num selo, no fundo vermelho-escuro. As imagens do Data Dragon saem centralizadas no rosto do campeão; as de outros sites são cortadas na parte com mais detalhe.
  - **Brawl Stars com o perfil do jogador**: quando a descrição da conta tem a tag do jogador (`Tag: #8LQ9URJ2Y`, ou um link do Brawlify, Brawl Ace, BrawlStats ou Brawl Time) e o bot tem a chave da API do Brawl Stars, o post ganha os botões **Brawlers** e **Classes** no lugar da lista de brawlers da descrição. Os dois mostram o perfil de verdade, do jogo: no topo, o ícone, o nome, a tag e o clube do jogador, os troféus (atual e recorde), quantos brawlers a conta tem e os números da conta; embaixo, todos os brawlers do jogo, 11 por linha, numa imagem só (os que a conta ainda não tem saem em cinza, com o cadeado).
    - **Brawlers** (fundo verde): cada cartão na cor do nível do brawler, com o nível no canto (rosa quando ele tem a hipercarga) e, à direita, as estelares em cima e os acessórios embaixo. No topo: hipercargas, brawlers no nível 11, nível da conta, estelares, acessórios e engrenagens.
    - **Classes** (fundo azul): cada cartão na cor da faixa de troféus do brawler (madeira, bronze, prata, ouro e o prestígio, com o número). No topo: vitórias 3v3, solo e em dupla, prestígio total, brawlers com prestígio e nível da conta.
    - Para ligar: o dono do bot cria uma chave em [developer.brawlstars.com](https://developer.brawlstars.com) com o IP **45.79.218.79** (o IP fixo do proxy da RoyaleAPI, por onde o bot pergunta, porque a hospedagem não tem IP fixo) e cola o token em **/painel → Produtos → Contas → Brawl Stars → Conectar** (ou em `BRAWL_STARS_API_KEY` no `.env`). O perfil de cada tag fica guardado por 6 horas; se a API não responder, o botão mostra a lista da descrição com um aviso.

Em cada opção você escolhe o **canal dos posts**, os **produtos acompanhados** (o bot sugere os da loja que parecem jogos ou contas), a **cor da barra** e um **cargo para marcar** em cada post. **Prévia** mostra um post de exemplo só para você, e **Postar agora** posta um item na hora, fora da vez.

Nos Jogos, **Personalizar** abre a **aparência dos posts**:

- **Editar textos**: o **destaque** (a linha abaixo do nome do jogo), a **lista** (uma vantagem por linha), o **rodapé** e o **texto do botão**. Deixe o destaque, a lista ou o rodapé vazios para tirar essa parte do post.
- Os textos aceitam `{jogo}`, `{loja}`, `{preco}`, `{qtd}` (só o número), `{unidades}` (`[10] unidades disponíveis`) e `{entrega}` (`Entrega imediata` ou `Entrega pelo atendimento`). Em maiúsculas, como `{LOJA}`, o valor sai em maiúsculas. Ícones do bot também funcionam (`:raio:`, `:cadeado:`…). Linhas com `{qtd}` ou `{unidades}` somem quando a loja não controla o estoque daquele jogo. Exemplo de botão: `Comprar por {preco}`.
- **Mudar cor**: deixe vazio para usar a cor da capa de cada jogo, ou escreva um código (como `#895CF5`) para todos os posts saírem com a mesma cor. Quando a capa não abre (ou não é JPG, PNG nem WebP), o post usa essa cor.
- **Prévia** mostra o post com o jogo mais novo e o código da cor que o bot achou na capa. **Restaurar padrão** volta os textos, o botão e a cor ao que eram.

- O bot olha a loja a cada 2 minutos. O que já estava à venda quando você ligou não vira post, só o que entrar depois.
- No máximo 5 posts de cada tipo por vez; o resto sai nas próximas olhadas, para não lotar o canal.
- Nas Contas, só os itens com controle de estoque contam (é assim que o bot vê uma conta nova entrando).
- O bot só lê a loja: não vende nada sozinho e só abre o estoque (as contas e códigos que os clientes recebem) quando alguém autorizado usa o [`/entregar`](#entregar). **Comprar Agora** (Jogos) e **Comprar** (Contas) abrem direto a página do produto no site. Por serem botões de link, o Discord mostra eles em cinza, com uma setinha (não dá para deixar botões de link verdes).
- Se algo impedir os posts (canal apagado, bot sem permissão, loja fora do ar), o motivo aparece no painel.

### Divulgação

Uma mensagem com os produtos da loja, por categoria, com preço e link, montada pelo bot e postada de novo de tempos em tempos (de 1 em 1 hora até 1 vez por dia). Cada vez ela sai atualizada. Se ninguém falou no canal desde a última, o bot só atualiza a que já está lá.

- No painel: **Ligar**, o **canal**, de quanto em quanto tempo, um **cargo para marcar**, a **cor da barra**, os **textos** (título e frase de abertura, com `{loja}` e `{qtd}`), **Escolher** (os produtos da mensagem), **Esgotados** (aparecem como "esgotado" ou ficam de fora), **Prévia** e **Postar agora**.
- Produtos que as regras do Discord proíbem ficam de fora por padrão, com o motivo: contas e servidores do Discord, Nitro, impulsos e decorações fora da loja oficial, engajamento falso, conteúdo +18, apostas, cheats, pirataria e ferramentas de ataque. Trocar só o nome não resolve, porque a regra é sobre o que se vende. Em **Escolher** dá para marcar de volta, por sua conta e risco. Fontes: [política contra manipulação da plataforma](https://discord.com/safety/platform-manipulation-policy-explainer) e [diretrizes da comunidade](https://discord.com/terms/guidelines-march-2023).
- Nos nomes, palavrões viram palavras parecidas, e menções em massa, convites, encurtadores de link e caracteres invisíveis saem. O painel mostra as trocas.

### Canal de compras

Cada compra aprovada na loja vira uma mensagem no canal escolhido, com um comprovante desenhado pelo bot: um ingresso com o nome e o ícone da loja, os itens (com a foto de cada produto), quem comprou e a data. No canhoto vão o total, a forma de pagamento (Pix, cartão ou Litecoin) e um código de barras com os 4 últimos caracteres do pedido. O canhoto e a barra da mensagem saem na cor do [Tema da loja](#tema-da-loja). Embaixo, **Ver produto** e **Ir para a loja** levam ao site.

- No painel: **Ligar**, o **canal das compras**, **Quem comprou** (aparece ou fica escondido) e **Prévia**, que mostra um comprovante de exemplo com produtos da loja e você como cliente, só para você.
- A chave da loja precisa da permissão **`orders:read`**. Para mostrar quem comprou, também da **`customers:read`**: aparece a conta do Discord que o cliente ligou à loja (nome e foto) ou, sem ela, o primeiro nome com a inicial do sobrenome ("João S."). Sem essa permissão, ou com **Quem comprou** escondido, aparece "Cliente da loja".
- O bot nunca guarda nem mostra e-mail, CPF, telefone, endereço, código Pix ou o que foi entregue (as contas e códigos). Ele só lê: não marca pedidos como pagos nem mexe nas entregas.
- O bot olha a loja a cada 30 segundos. Só aparecem as compras aprovadas depois de ligar. As aprovadas há mais de 1 hora (por exemplo, com o bot desligado) não aparecem.
- No máximo 15 compras por vez, da mais antiga para a mais nova; o resto sai na olhada seguinte.
- Produtos que as regras do Discord proíbem aparecem como "Produto digital", sem link. Os que você colocou de volta na Divulgação aparecem com o nome.
- O bot precisa de **Ver canal**, **Enviar mensagens** e **Anexar arquivos** no canal. Se algo impedir a mensagem, o motivo aparece no painel.

### Feedbacks do site

Cada avaliação nova aprovada na sua loja vira uma mensagem no canal escolhido, nesta ordem:

1. o **banner de feedback** da Rei dos Nitros, com um brilho discreto passando;
2. as **estrelas**, quem avaliou e o **produto**, com a foto da pessoa ao lado (sem foto, ou anônima, fica o ícone da loja);
3. o **comentário** em destaque, com as tags e as fotos do cliente e a resposta da loja;
4. o botão **VER PRODUTO**, que abre a página do produto que a pessoa comprou. Se ele saiu do site, o bot procura o produto à venda com o mesmo nome; sem ele, o botão vira **VER A LOJA** e leva para a loja.

As cores são sempre as da marca: não há escolha de cor. Em **Personalizar → O que vai em cima da avaliação** dá para usar o banner parado, a **arte com a avaliação escrita** (uma imagem de 1400 × 1116 com o nome, a nota e o comentário), a foto do produto ou nenhuma imagem.

- O banner e a arte precisam da permissão **Anexar arquivos** no canal. Sem ela, sai a foto do produto.
- O banner fica em `assets/feedback/banner.png`; `tools/arte-feedback/banner.py` faz a versão com brilho.
- Na arte, o texto diminui para caber. O que não couber (ou tiver letras que a fonte não tem, como as japonesas) também vai escrito embaixo.

- No painel (**/painel → Produtos → Feedbacks do site**): **Ligar**, o **canal dos feedbacks**, a **nota mínima** (de "todas as notas" a "só 5 estrelas"), **Só com comentário** (as avaliações só de estrelas ficam de fora), **Fotos do cliente** (aparecem ou ficam escondidas, e a mensagem só diz quantas são) e **Quem avaliou** (o nome e a foto públicos do cliente no site, ou "Cliente da loja"; as avaliações anônimas nunca mostram quem foi). **Prévia** mostra, só para você, a avaliação mais nova do site que passa nos filtros (ou uma de exemplo, com você como cliente).
- **Postar as últimas**: ao ligar, as avaliações que já estavam no site não aparecem. Para trazer as mais novas, escolha 5, 10 ou 25: saem as que passam nos filtros, da mais velha para a mais nova, menos as que já foram postadas no servidor.
- **Webhook da Ereemby** (recomendado, não precisa da `pk_`): a Ereemby avisa cada avaliação nova à [API do Kiro](tools/kiro-points-api/README.md#6-feedbacks-pelo-webhook-da-ereemby) (o Worker da Cloudflare), e o bot busca de lá a cada minuto. Com a API ligada em **Loja de Pontos → Vínculos do site**, o painel dos feedbacks mostra o endereço para colar na Ereemby. O nome e a foto são os da conta do Discord que o cliente ligou à loja (precisa de `orders:read` e `customers:read`); sem ela, aparece "Cliente da loja". Ligue o **Auto Publicar** das avaliações na Ereemby: as aprovadas depois, à mão, não geram um novo aviso.
- **Chave pública da loja** (o outro jeito, sem o webhook): as avaliações vêm da parte pública da loja, que usa a **chave pública** (começa com `pk_`), e não a chave secreta da API. O dono do bot coloca em **Colocar chave**, no mesmo painel, ou em `EREEMBY_PUBLIC_KEY` no `.env` (veja [Como configurar](#3-configurar-e-ligar)). A loja também precisa estar conectada (a chave da API, com `products:read`): é com ela que o bot confere os produtos avaliados. Se a chave pública for de outra loja, ou se as avaliações estiverem desligadas no site, o painel avisa.
- O bot olha a loja a cada minuto. Só aparecem as avaliações aprovadas depois de ligar, e uma avaliação criada há mais de 30 dias não aparece (mesmo que tenha sido aprovada agora). No máximo 5 por vez, da mais antiga para a mais nova; o resto sai na olhada seguinte.
- Avaliações de produtos que as regras do Discord proíbem ficam de fora (o painel conta quantas), menos as dos produtos que você colocou de volta na [Divulgação](#divulgação) ou nas Vendas no Discord. As de uma opção com nome barrado (como "Steam Key +18") também ficam de fora.
- O texto do cliente aparece só como texto: menções, formatação (negrito, títulos, links com nome) e links não funcionam. Os endereços aparecem sem o `https://` e não viram link. Na resposta da loja, os links funcionam.
- O bot nunca mostra o e-mail nem o pedido de quem avaliou (a parte pública da loja nem envia esses dados) e só lê a loja.
- **Personalizar** (no mesmo painel): **o que vai em cima**, **com ou sem embed**, **resposta da loja** e **linhas divisórias** (aparecem ou não) e **Editar textos**: o cabeçalho, o comentário, a resposta, o rodapé e um texto extra, com variáveis como `{estrelas}`, `{cliente}`, `{nome_produto}`, `{produto}` (com link), `{nota}`, `{avaliacao}`, `{data}`, `{loja}`, `{coracoes}` e `{comentario}`. Deixe um campo vazio para tirar essa parte. **Editar botão** muda o texto do **VER PRODUTO** (vazio tira o botão), e **Atualizar** passa as últimas mensagens que já estão no canal (até 25) para o visual de agora. **Restaurar** volta tudo ao padrão.
- O bot precisa de **Ver canal**, **Enviar mensagens** e **Inserir links** no canal (e **Anexar arquivos**, para o banner). Se o Discord falhar, ele tenta de novo até 3 vezes, só no servidor que deu erro. Se algo impedir a mensagem, o motivo aparece no painel.

### Vendas no Discord

Os produtos do site à venda no próprio servidor (no lugar dos antigos posts de "Produtos"). O bot posta uma **vitrine** no canal escolhido: o banner e o nome da loja, as categorias com quantos produtos têm e o menor preço, os destaques e um menu. Cada toque abre uma resposta que só a pessoa vê:

- **Categoria → produto**: o cartão do produto com a imagem, a descrição, as opções (variações) com o preço e o **estoque de agora** (o bot pergunta à loja na hora), a entrega (automática ou manual), quantos já foram vendidos e os limites por compra. A opção mais em conta com estoque já vem escolhida, e um menu troca de opção.
- **Comprar no site**: abre direto a página do produto. O pagamento e a entrega são sempre os do site: a API da Ereemby não cria pedidos nem cobranças, então o bot não recebe pagamentos (e não precisa de conta no Mercado Pago nem em outro meio de pagamento).
- **Tenho um cupom**: o cliente digita o código e vê quanto fica na opção escolhida, com as regras do cupom (validade, compra mínima ou máxima, formas de pagamento, limite por cliente e os produtos, categorias ou opções em que vale). É só uma conferência: o desconto é aplicado no pagamento, no site. O cupom fica lembrado por 15 minutos nos outros produtos. Para ninguém ficar chutando códigos, são 5 tentativas a cada 10 minutos por pessoa, e um código que não existe recebe a mesma resposta de um desligado.
- **Avisar quando chegar**: num produto ou numa opção esgotada, o cliente pede um aviso e recebe uma DM quando o estoque volta, com o preço e o botão para comprar. Cada aviso vale uma vez, são até 10 por pessoa e os que não chegam somem depois de 60 dias. **Meus avisos** lista e cancela os pedidos. O bot só avisa quando a loja confirma o estoque de agora, e manda no máximo 30 DMs a cada 2 minutos.
- **Minhas compras**: as últimas compras aprovadas da conta da loja ligada àquele Discord (o cliente entra na conta dele no site e conecta o Discord), com a data, o total, a forma de pagamento e os itens. Nunca o que foi entregue, o e-mail ou o código Pix.

No painel (**/painel → Produtos → Vendas no Discord**):

- O **canal da vitrine**, **Postar vitrine**, **Atualizar agora**, **Postar de novo** (no fim do canal) e **Apagar vitrine**. Ao trocar o canal, a vitrine muda junto.
- **Produtos à venda**: marque os que aparecem (por padrão, todos os produtos ativos da loja). Os que as regras do Discord barram ficam de fora até você marcar, por sua conta, como na [Divulgação](#divulgação). Num produto que pode aparecer, as opções com nome barrado (como "Steam Key +18") ficam só no site; um produto barrado que você colocar de volta aparece com todas as opções.
- **Esgotados**: aparecem (com **Avisar quando chegar**) ou ficam de fora da vitrine.
- **Avisos de estoque**: ligados ou desligados. Desligados, os pedidos que já existem ficam guardados.
- **Postar produto**: o post de um produto só, no canal que você escolher, com as opções, o estoque, o botão **Detalhes e cupom** e o link do site. São até 25 posts; o menu **Apagar um post de produto** tira do canal.
- **Depois da compra**: uma **DM de agradecimento** (os itens, o total e o botão da loja) um **cargo de cliente** e um **cargo de cliente VIP** (para quem já gastou o valor que você escolher; as compras devolvidas não contam) para quem compra com o Discord ligado na conta da loja e está no servidor. Só contam as compras aprovadas depois de ligar, e cada compra ganha uma DM só. Os cargos precisam ficar abaixo do cargo do bot e não podem ter permissões de moderação.
  - **Cargo automático pelo site** (ligado por padrão): quem diz se a pessoa é cliente é o serviço de pedidos do site, pela conexão de **Pedidos do site**: Discord vinculado e pelo menos uma compra aprovada, acima de zero, que não foi cancelada nem reembolsada. O bot busca os avisos a cada minuto, confere quem entra no servidor e lê a lista inteira uma vez por dia.
  - O bot só tira o cargo de quem **ele** deu. O que a equipe deu à mão fica. Sem uma resposta certa do site, ninguém perde o cargo.
  - Um aviso só é confirmado depois que o Discord aceitou. Se o cargo está acima do bot ou falta permissão, a equipe é avisada uma vez e ele tenta de novo sozinho.
  - Se o serviço ainda é o antigo (sem as rotas `/v1/bot/clientes/...`), o painel avisa, e o cargo continua saindo pelas compras que a loja mostra; nesse caso ele não é tirado.
  - **`/cargo_cliente`** (só administradores): a situação de uma pessoa, se ela tem direito, **Sincronizar cargo**, o histórico e **Conferir todos**.
  - Os registros são **Cargo de cliente dado ou tirado** e **Cargo de cliente pendente**: nome, Discord ID, compra, data da aprovação, cargo e motivo. O e-mail não aparece: está em `/cliente consultar`.
- **Aparência**: o título e a frase de abertura da vitrine (com `{loja}` e `{qtd}`), o texto do botão do site e a cor (vazio = sem cor).
- **Prévia** (só você vê), **Estatísticas** (as compras aprovadas no site hoje, em 7 e em 30 dias, o ticket médio, os mais vendidos e quantas compras tinham o Discord ligado) e **Pausar** (a vitrine e os posts avisam e não abrem os produtos; **Minhas compras** e **Meus avisos** continuam, e o site vende normalmente).
- **Produtos novos**: os posts automáticos de cada produto novo na loja (o antigo "Produtos").

Mais:

- A vitrine e os posts se atualizam sozinhos a cada 2 minutos, editando só o que mudou. Se alguém apagar a mensagem, o painel mostra e dá para postar de novo.
- Permissões da chave da loja: **`products:read`** (sempre), **`coupons:read`** (conferir cupons), **`orders:read`** (Estatísticas, Minhas compras e Depois da compra) e **`customers:read`** (Minhas compras e Depois da compra). Sem uma delas, só aquela parte avisa o que falta.
- O bot precisa de **Ver canal** e **Enviar mensagens** nos canais da vitrine e dos posts e, para o cargo de cliente, de **Gerenciar cargos**.
- O bot só lê a loja: não cria pedidos, não mexe em cupons nem em entregas e nunca abre o estoque (as contas e códigos que os clientes recebem).

### Atualizações do site

Cada atualização nova da página **Novidades** do seu site vira uma **Nota de Atualização** no canal escolhido: o título (`Nota de Atualização | nome da atualização`), uma saudação (Bom dia, Boa tarde ou Boa noite, com o cargo escolhido; o bot nunca marca @everyone), o resumo, os detalhes em lista com um título pela tag da atualização (Novo recurso, O que melhorou, Como aproveitar…), uma frase de fechamento, o banner e o botão **Conferir Atualização**, que leva direto para onde a atualização aconteceu no site:

- atualização de um produto (`PROD:Nome do produto` na lista) → a página do produto;
- `CATP:Nome do produto` → a página da categoria desse produto;
- `JOGOS` → a página dos Jogos Steam;
- um caminho (`/natal`, `/roleta`…) ou um link → esse endereço;
- sem link, ou com um produto que não existe na loja → a própria atualização na página Novidades.

As atualizações vêm da lista `RN_NOVIDADES` do tema do site (o arquivo da página Novidades, como `assets/rn-novidades2.js`), a mesma que a página mostra. Para o bot ler essa lista, o dono do bot toca em **Produtos → Atualizações do site → Conectar tema** e cola o token do tema (veja [Como configurar](#3-configurar-e-ligar)). A loja também precisa estar conectada: é dela que vêm o endereço do site e os produtos dos links.

No painel você escolhe o **canal**, a **animação** (ligada, o banner do post é a demonstração animada da atualização, em GIF; veja abaixo), o **banner** (um link ou uma imagem enviada do aparelho; sem banner, vai a imagem do produto da atualização, quando ela leva a um produto), a **cor da barra**, os **textos** (veja abaixo) e um **cargo para marcar**. **Prévia** mostra a atualização mais nova só para você e **Postar agora** manda na hora qualquer uma das 25 mais novas.

- O bot olha a página Novidades a cada 3 minutos. As atualizações que já estavam lá quando você ligou não viram mensagem, só as que você adicionar depois.
- No máximo 3 posts por vez, da mais antiga para a mais nova; o resto sai nas próximas olhadas.
- Se aparecerem mais de 10 atualizações desconhecidas de uma vez (por exemplo, quando a lista inteira é trocada), o bot entende que não são novidades: elas ficam como vistas, sem post, e o painel avisa. Use **Postar agora** se quiser mandar alguma.
- A cada 30 minutos o bot confere qual arquivo a página Novidades usa. Se o tema ganhar uma versão nova do arquivo (como `rn-novidades3.js`), ele passa a ler a nova sozinho.
- O bot só **lê** o tema: nunca muda nada no site.
- Se algo impedir os posts (tema ou loja desconectados, canal apagado, bot sem permissão, site fora do ar), o motivo aparece no painel.

**Textos.** Em **Editar textos** você muda o título, a saudação, o título da lista, a frase do fim e o texto do botão. Eles aceitam palavras que o bot troca em cada post: `{titulo}` (o nome da atualização), `{tag}` (Novo, Melhoria, Promoção…), `{data}` (o dia da atualização), `{loja}` (o nome da loja), `{saudacao}` (Bom dia, Boa tarde ou Boa noite), `{cargo}` (o cargo marcado; sem cargo, “pessoal”) e `{secao}` (Novo recurso, O que melhorou…, pela tag, com o ícone). Em maiúsculas (`{LOJA}`), o valor sai em maiúsculas, e ícones como `:sino:` viram emoji (no botão, o primeiro ícone vira o emoji do botão). Deixe uma parte vazia para tirá-la (o título vazio vira só o nome da atualização); só o botão é obrigatório. Uma palavra que o bot não conhece sai do jeito que está, e o painel avisa (com a certa, quando é só acento ou maiúscula, como `{seção}` → `{secao}`). Se os textos não usarem `{cargo}`, o cargo escolhido é marcado em cima do post. **Textos padrão** volta tudo ao original.

**Banner animado.** Na página Novidades, cada atualização tem uma demonstração: uma janela de navegador com a loja e um mouse mostrando o passo a passo (a cena própria da atualização, como a do “Leve 3, pague 2”, ou a automática, feita com os detalhes dela). Com a **Animação** ligada (o padrão), o bot refaz essa demonstração e manda como GIF no banner do post: a mesma janela com o endereço, as cores e a fonte da página (Inter), o mouse que anda e clica, os itens que acendem e a legenda com o número do passo, nos mesmos tempos da página, repetindo sem parar.

- O bot não abre um navegador (a hospedagem não tem como): ele desenha a demonstração. A automática sai igual à da página. Nas cenas próprias, a página monta telas com código do tema; o bot mostra os passos da cena (as legendas) como itens numerados, com o endereço e os tempos dela.
- Se a atualização aponta para uma cena que não existe no tema (a página não mostra animação nenhuma) ou se o GIF não puder ser feito, o post vai com o banner de sempre.
- O GIF tem uns 300 a 500 KB e fica pronto em menos de 1 segundo; a mesma atualização em vários servidores é desenhada uma vez só.

## Loja de Pontos (Kiro Points)

Programa de fidelidade: cada compra aprovada na loja vale pontos, e os clientes trocam os pontos por recompensas numa loja pública aqui no Discord. Tudo fica em **/painel → Loja de Pontos**. Na primeira vez, toque em **Ligar**: só as compras aprovadas a partir desse momento ganham pontos.

### Como os pontos chegam

- O bot lê os pedidos direto na API da Ereemby (a mesma chave do **Conectar loja**), a cada 2 minutos por padrão (de 1 a 60), respeitando o limite de consultas da Ereemby. O site não manda compras.
- Cada compra aprovada vale **100 pontos** (dá para mudar em **Configurar**, junto com a compra mínima). Pedidos pendentes, expirados ou cancelados não ganham nada, e um pedido reembolsado perde os pontos que deu. Cada pedido conta uma vez só.
- O cliente é reconhecido pelo **ID do Discord**, nunca pelo nome. O bot usa o Discord ligado ao pedido ou à conta do cliente na Ereemby (com a permissão `customers:read` na chave da loja) ou o vínculo mandado pelo site depois do login com o Discord (veja [Vínculos do site](#vínculos-do-site)). Uma compra sem Discord ligado espera o vínculo por até 90 dias.
- O cliente recebe uma DM quando ganha pontos e quando um reembolso tira pontos (dá para desligar essas DMs em **Configurar**).
- **Consultar pedido** (em **Pedidos**) busca um pedido pelo ID e aplica as regras na hora, sem repetir pontos já dados.

### A loja pública

Escolha o canal e toque em **Publicar**. A mensagem mostra o título, a descrição, como funciona, as recompensas ativas com o custo e um menu para resgatar, mais os botões **Meu saldo**, **Extrato**, **Ranking**, **Meus resgates** e o link da loja. O bot guarda o ID da mensagem e edita a mesma sempre que algo muda (estoque, recompensas, textos, pausa). **Postar de novo** manda uma mensagem nova e apaga a antiga. O título, a descrição, o "Como funciona?" e a cor mudam em **Textos da loja**.

Quem escolhe uma recompensa vê um cartão só para ele, com o saldo antes e depois, e confirma o resgate.

### Recompensas

Em **Recompensas** dá para criar (ou começar pelos exemplos: cupons de 5% e de 10%, Cargo VIP, roleta de recompensas, atendimento prioritário por 24h e vale-presente de R$30), editar o nome, a descrição, o custo e o estoque, ativar e desativar, excluir e ver quantas vezes cada uma foi resgatada. A loja mostra só as ativas e disponíveis. Cada recompensa tem:

- **Entrega:** a equipe entrega à mão; um cargo (para sempre ou por algumas horas); um código de uma lista (cupons e vale-presentes, um por resgate); ou uma roleta, que sorteia pontos ou outra recompensa.
- **Modo automático:** confere o saldo, pede a confirmação, desconta, entrega na hora e manda a DM.
- **Modo manual:** confere, pede a confirmação, desconta e abre um **tópico privado** com o cliente e a equipe (os Cargos de Administrador do bot e, se quiser, os de Suporte, que são mencionados). A mensagem do tópico traz o cliente, o ID do Discord, a recompensa, o custo, a data, o ID do resgate, o status e os botões **Aprovar resgate**, **Recusar resgate** e **Marcar como entregue**. Fica registrado quem aprovou, recusou ou entregou. Se o canal não permite tópico privado (canal de anúncios ou sem a permissão), o bot abre um canal privado só para o cliente e a equipe e explica o motivo no painel.
- **Regras:** limite por pessoa, horas entre dois resgates da mesma pessoa e cargo exigido.

Os atendimentos abrem no canal da loja ou num canal escolhido em **Resgates**.

### Segurança dos pontos

- O saldo nunca fica negativo e ninguém resgata sem saldo. Dois cliques ao mesmo tempo nunca resgatam duas vezes.
- Todo crédito e débito fica no extrato. Um resgate recusado, ou que não pôde ser entregue, devolve os pontos (e o código ou a unidade do estoque) na hora.
- Cada pessoa pode ter até 3 resgates esperando a equipe.
- Toda ação da equipe (ajustes de saldo, aprovações, recusas, configurações) fica na **Auditoria**, com quem fez e quando.
- Se o bot reiniciar no meio de uma entrega, ele termina sozinho quando volta (e abre os atendimentos que faltaram).
- O banco dos pontos fica em `data/kiro-points.json`, com uma cópia por dia em `data/backups-pontos/` (as últimas 14). Os e-mails dos clientes nunca são guardados, só um hash.

Para a equipe: **Clientes** (saldo, extrato e ajuste de pontos de qualquer pessoa, sempre com motivo), **Pedidos**, **Resgates** (os que esperam, com aprovar, recusar e entregar), **Estatísticas** e **Auditoria**.

### Vínculos do site

Para o site avisar qual conta do Discord é de cada conta da loja (pelo login com o Discord), existe a API de vínculos: um Cloudflare Worker grátis em [`tools/kiro-points-api`](tools/kiro-points-api/README.md), porque a hospedagem do bot não recebe requisições de fora. O site manda o vínculo para o Worker, e o bot lê os vínculos novos a cada leitura. A documentação para quem faz o site está em [`docs/kiro-points-site.md`](docs/kiro-points-site.md). Só o dono do bot configura a API: em **Loja de Pontos → Vínculos do site** ou com `KIRO_API_URL` e `KIRO_API_SEGREDO` no `.env`.

### Mais de um servidor

A carteira de cada pessoa vale para o bot inteiro. Cada servidor tem a sua loja e as suas recompensas, mas ligar e desligar os pontos, a configuração geral e os ajustes de saldo só mudam no servidor onde os pontos foram ligados (ou pelo dono do bot).

## Automações

**Automações** abre um menu com cinco opções:

### Mensagens automáticas
O mesmo do `/mensagens_automáticas`.

### Lock-Unlock
Fecha um canal para todo mundo num horário e abre em outro, todos os dias (ex.: fecha às 22:00 e abre às 11:00). Ao fechar, o bot tira "Enviar mensagens" de @everyone. Ao abrir, a permissão volta exatamente como estava. Ele pode mandar um aviso no canal ao fechar e ao abrir.

Dá para fechar ou abrir à mão a qualquer momento (vale até o próximo horário), pausar e apagar. Até 10 horários por servidor. O bot precisa da permissão **Gerenciar permissões** no canal.

### Monitorar feedbacks
Nos canais escolhidos (até 5, de texto, anúncios ou fórum), o bot:

- **reage** a cada feedback com os emojis que os administradores escolherem (até 5);
- **analisa o texto**: se o feedback parece negativo ("péssimo", "golpe", "não recomendo", "0/10", 😡…), manda na DM a **Possível Avaliação Negativa**:
  - informações do autor (tag, ID e perfil) e o texto do feedback;
  - **Avaliação** (a nota, se a pessoa deu: "0/10", "nota 2", "1 estrela", ★★☆☆☆), **Tempo de Espera** ("2 dias", "demorou muito"), **Palavras-chave** e **Categorias** (Atendimento, Entrega, Produto, Preço / Pagamento, Golpe / Fraude, Reembolso);
  - os botões **Apagar Mensagem**, **Não é Negativa** e **Ir para o Canal**. Quando alguém decide, o **Status da Mensagem** aparece na DM de todo mundo que recebeu o alerta.

Quem recebe: o dono do servidor e quem tem o Cargo de Administrador (até 10 pessoas), ou as pessoas escolhidas em **Destinatários**. O botão **Testar alerta** manda um exemplo na sua DM, para ver como fica e conferir se a sua DM está aberta.

A análise entende frases como "não demorou" e "nada a reclamar", que não são negativas. **Precisa da Message Content Intent** (veja a configuração): sem ela, o bot só reage aos feedbacks e o painel principal avisa que falta ativar.

### Invite Tracker
Num canal escolhido, o bot avisa quem convidou cada pessoa que entra: *"@membro1 convidou @membro2 e agora tem 5 convites"*. A mensagem é personalizável, com `{convidou}`, `{convidou_nome}`, `{membro}`, `{membro_nome}`, `{convites}`, `{convites_texto}`, `{codigo}`, `{servidor}` e `{contagem}`. Também há mensagens próprias para quando a pessoa entra pelo link personalizado do servidor e para quando não dá para saber quem convidou.

- **Recompensas**: ao chegar numa quantidade de convites, a pessoa recebe na DM a mensagem que os administradores escreveram (até 10 recompensas).
- Quem sai do servidor desconta o convite de quem convidou; se voltar, conta de novo.
- O painel mostra o ranking de quem mais convidou.

O bot precisa da permissão **Gerenciar servidor** para ver os convites.

### Enviar DM
Quando alguém entra no servidor, um **segundo bot** manda uma mensagem no privado da pessoa, numa caixa com o nome e o ícone do servidor. A mensagem tem título (opcional) e texto de até 3.000 caracteres, com `---` e ícones, e aceita as palavras `{usuario}` (menciona a pessoa), `{nome}`, `{servidor}` e `{membros}`. O botão **Testar** manda a mensagem no seu privado, para ver como ela chega. O comando `/dm` continua igual.

Para configurar:

1. No [Developer Portal](https://discord.com/developers/applications), crie **outro** aplicativo (**New Application**). Na aba **Bot**, clique em **Reset Token** e copie o token. Esse segundo bot não precisa de intents nem de permissões.
2. No `/painel`, toque em **Automações → Enviar DM → Conectar segundo bot** e cole o token. Só o **dono do bot** consegue. O bot confere o token no Discord antes de guardar e mostra o nome do segundo bot; o token não aparece em nenhum painel nem registro. Para trocar, use **Token do segundo bot**; para desconectar, deixe o campo vazio. Também dá para colocar o token em `DM_BOT_TOKEN` no `.env` e reiniciar (o do `.env` vale mais que o do painel).
3. Toque em **Convidar** e escolha o servidor. O segundo bot entra sem nenhuma permissão: ele só precisa estar no servidor para poder mandar DM a quem entra. Ele aparece offline, e tudo bem.
4. Toque em **Ligar**.

Como as DMs saem:

- Normalmente, a mensagem chega na hora; com várias pessoas entrando juntas, sai uma por segundo.
- Se entrarem **30 pessoas em 3 minutos**, as DMs passam a sair **uma a cada 15 segundos**, até a fila acabar e o movimento diminuir. O painel mostra quantas pessoas estão na fila.
- A fila guarda até 500 pessoas; quem entrar com ela cheia fica sem DM e aparece no painel como "sem DM (fila cheia)". Ela fica salva: se o bot reiniciar, quem esperava recebe quando ele voltar (até 1 hora depois de entrar).
- Bots que entram não recebem, e quem sai antes da vez também não. Ao desligar, a fila do servidor é apagada.
- Se o Discord pedir para ir mais devagar, a pessoa volta para a frente da fila e as DMs passam a sair a cada 15 segundos.

O painel mostra quantas DMs saíram, quantas pessoas estavam com a DM fechada e o último problema:

- **DM fechada**: a pessoa não aceita mensagens diretas do servidor. Ela entra na conta e a fila segue.
- **Segundo bot fora do servidor**: o painel avisa e mostra o botão **Convidar** de novo.
- **Token recusado** (o token foi trocado ou o bot foi apagado no Developer Portal): o painel avisa e o dono do bot precisa conectar de novo (ou trocar o `DM_BOT_TOKEN`).

Os ícones do bot (como `:sino:`) são emojis do aplicativo do bot principal, que o segundo bot não pode usar: na DM, eles viram o emoji comum parecido (🔔). Os emojis do servidor funcionam normalmente. **Precisa da Server Members Intent** do bot principal, para ele saber quem entra.

## Proteção

Moderação, Sistema Anti-Raid e Backup. Só o dono do servidor e quem tem a permissão **Administrador** do Discord mexem aqui: o Anti-Raid existe para segurar até staff comprometido, então o Cargo de Administrador do bot não basta.

### Moderação
Três módulos, com um canal de logs em comum. Cada um tem a sua punição: só apagar a mensagem, castigo (de 1 minuto a 28 dias), expulsar ou banir.

- **Self-bot imagem + link**: pega contas que mandam várias imagens ou links em canais diferentes em poucos segundos (o padrão é 4 em 12 s, ou 3 se os arquivos se chamarem `IMG_...` ou `Untitled`, como nos golpes). Apaga tudo o que a conta mandou nesse tempo.
- **Anti-invite**: apaga convites de outros servidores do Discord. Convites do próprio servidor são liberados, assim como até 10 cargos escolhidos.
- **Canal armadilha**: quem mandar qualquer coisa nos canais escolhidos (até 5) é punido. Bots de spam costumam escrever em todos os canais.

Administradores e quem tem **Gerenciar mensagens** nunca são punidos pelo self-bot e pelo anti-invite. No canal armadilha, só administradores ficam de fora.

### Sistema Anti-Raid
Segura quem tenta destruir o servidor (normalmente uma conta de staff hackeada):

| Proteção | Padrão |
|---|---|
| Exclusão de cargos | mais de 2 por minuto ou 3 por hora |
| Exclusão de canais | mais de 2 por minuto ou 4 por hora |
| Banimentos em massa | mais de 3 por minuto ou 4 por hora |
| Expulsões em massa | mais de 3 por minuto ou 3 por hora |
| Cargos sensíveis | desfaz cargos com permissões perigosas dados por quem não é imune |
| Adição de bots | expulsa bots adicionados por quem não tem um cargo de **Perm. Bots** |

Os limites mudam no menu **Configurar Proteções Individuais**. Quem passa do limite recebe a punição escolhida: remover todos os cargos, expulsar ou banir. Também no painel:

- **Proteção URL**: se alguém trocar o link personalizado do servidor, o bot pune e tenta voltar ao link antigo.
- **Cargos Imunes**: quem tem esses cargos nunca é punido. O dono do servidor também nunca é.
- **Canal de Logs**: cada ação do Anti-Raid fica registrada.

Para o Anti-Raid funcionar, o bot precisa da permissão **Ver registro de auditoria**, e o cargo dele deve ficar **no topo da lista de cargos**: o bot não consegue punir quem tem um cargo acima do dele.

### Backup
Guarda o servidor, acompanha o que muda e recria sozinho o que sumir. O funcionamento inteiro, com os limites do Discord, está em [`docs/backup.md`](docs/backup.md).

- **Fazer Backup do Servidor** (ou `/backup criar`): guarda os cargos, as categorias e os canais (com as permissões, a posição, os tópicos, o modo lento, os fóruns e as etiquetas), para onde vai cada registro (log), os webhooks (sem o endereço), as configurações do bot e os feedbacks dos clientes (até 1.000). Cada backup vira uma **versão** conferida.
- **Automático:** o primeiro backup já liga. Depois é um por hora, um logo depois de cada mudança importante e um antes de cada restauração. Se o servidor parece atacado (sumiu metade ou mais dos canais ou dos cargos), o automático não troca o backup bom e avisa o dono na DM.
- **Recriar sozinho o que sumir:** um canal ou categoria apagado volta em segundos, no lugar, com as permissões e com os registros religados. O aviso diz quem apagou. **Foi de propósito? Apague de novo**, e o bot não recria. Para arrumar o servidor, use **Configurar → Pausar 1 hora**.
- **O que mudou** (nome, permissões, categoria, cargos) não é desfeito sozinho: aparece nos registros com o botão **Desfazer**. Um canal escondido que ficou visível para todos ganha um aviso vermelho.
- **Restaurar** (ou `/backup restaurar`): escolha a versão e veja antes o que vai ser criado. No mesmo servidor, só entra o que falta; **Voltar também o que mudou** mostra o que vai ser trocado e pede outra confirmação. Se o bot cair no meio, ele continua de onde parou.
- **Verificar**, **Comparar** e **Histórico**: conferem as versões e os módulos, mostram a diferença entre duas versões e guardam as restaurações, as mudanças e tudo o que passou pelos registros. O histórico fica fora do Discord, e nenhuma restauração apaga nada dele.
- **As mensagens do bot voltam junto:** os painéis (tickets, verificação, pedir estoque, vitrine, sorteios...) e os anúncios, com as imagens e os botões funcionando. O que ainda está no canal não é publicado de novo, e um anúncio que alguém apagou à mão só volta com **Restaurar com os apagados**. No fim, o relatório conta categorias, canais, mensagens, painéis, botões e falhas.
- **Mensagens:** a lista do que está guardado e do que falta, com **Reconstruir painéis**, **Painéis e anúncios**, **Conferir agora** e **Guardar uma mensagem** (cole o link de uma mensagem antiga do bot, como um regulamento).
- **Restaurar num servidor novo** (ligado): se o servidor cair e o dono, quem fez o backup ou um administrador adicionar o bot num servidor novo com a permissão **Administrador**, o bot recria tudo lá, reenvia os feedbacks por webhook (com o nome e a foto de cada cliente), publica os painéis e os anúncios, e manda o relatório na DM. Os canais que o Discord cria sozinho num servidor novo ("geral" e as categorias padrão) saem.
- Se o servidor encolheu muito desde o último backup, **Fazer Backup** pergunta antes de trocar o completo por um menor.
- A **Loja de Pontos** acompanha: no mesmo servidor, ela passa a usar os canais e cargos recriados; num servidor novo, ela muda para lá com as recompensas e os resgates (os saldos valem em qualquer servidor).
- As **caixas de e-mail** e os pedidos ligados a elas não vão para outro servidor: a autorização foi dada para aquele.

Para restaurar, o bot precisa da permissão **Administrador** (para criar os cargos e dar as permissões de cada canal).

## Customizar

- **Nickname, Avatar e Banner**: mudam só neste servidor (o perfil global do bot continua igual). Avatar e banner aceitam arquivo enviado ou link; dá para voltar ao padrão.
- **Status 1 e Status 2**: a atividade do perfil (Jogando, Assistindo, Ouvindo, Competindo ou um texto personalizado). Com os dois definidos, eles se revezam a cada 30 segundos. Use `{membros}` e `{servidores}` para mostrar números que se atualizam sozinhos. O status vale em todos os servidores do bot.
- **Call do bot**: o bot entra numa call (ou palco) do servidor e fica lá 24 horas, com o microfone e o áudio como você escolher. É só presença: ele não fala nem toca nada. Se for desconectado ou mandado para a call de ausentes, ele volta sozinho; se for movido para outra call, fica nela. Se for tirado 5 vezes em 5 minutos, ele para de voltar. Quando o bot reinicia, ele entra de novo. O painel mostra se ele está na call e o último problema (sem permissão, call cheia, call apagada).

## Ícones

O bot vem com 164 ícones minimalistas de traço branco, usados em todos os painéis no lugar dos emojis comuns (a cor muda no [Tema da loja](#tema-da-loja)). Ao ligar, ele os envia ao Discord como emojis do próprio aplicativo: não ocupam vaga de emoji do servidor e funcionam em qualquer servidor onde o bot estiver. Na primeira vez isso leva uns 30 segundos; enquanto isso, os painéis usam emojis comuns.

- **No texto** (anúncios, boas-vindas, DM, Invite Tracker, prêmios): escreva o nome entre dois-pontos, como `:carrinho: Loja aberta!`. O botão **Ícones** mostra todos os nomes.
- **Nos botões**: no campo Emoji, escreva `:loja:`.
- Emojis do servidor e os outros emojis do aplicativo também funcionam pelo nome: `:nome_do_emoji:`.

Os ícones brancos combinam com o tema escuro do Discord, mas no tema claro quase não aparecem. Se o seu servidor usa muito o tema claro, escolha uma cor no [Tema da loja](#tema-da-loja) (o **Cinza** aparece nos dois temas). Também dá para gerar os arquivos dos ícones já em outra cor:

```bash
npm install --no-save lucide-static @resvg/resvg-js
COR_ICONES=#80848E npm run icones
```

No Windows (PowerShell): `$env:COR_ICONES="#80848E"; npm run icones`. Depois reinicie o bot: ele envia os ícones novos e apaga os antigos.

Para trocar um ícone específico, coloque na pasta `emojis/` uma imagem com o mesmo nome (como `emojis/loja.png`; PNG, GIF animado ou WebP, quadrada e com até 256 KB) e reinicie o bot. Para trocar o banner do `/painel`, substitua `assets/painel.png` (o ideal é 1200×400) ou gere outro com `npm run banner`.

## Como configurar

### 1. Criar o bot
1. Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e clique em **New Application**.
2. Na aba **Bot**, clique em **Reset Token** e copie o token. **Não compartilhe com ninguém.**
3. Ainda na aba **Bot**, em *Privileged Gateway Intents*, ative e salve:
   - **Server Members Intent**: boas-vindas, Cargo de Membro, avisos de entrada e saída, Invite Tracker e Enviar DM.
   - **Message Content Intent**: a IA dos tickets e dos canais de dúvidas, anti-invite, self-bot e a análise dos feedbacks.

   Sem elas, o bot liga mesmo assim e avisa no log o que fica parado. Depois de ativar, clique em **Save Changes** e reinicie o bot.

### 2. Convidar o bot para o servidor
Na aba **OAuth2 > URL Generator**:
- Scopes: `bot` e `applications.commands`
- Bot Permissions: **Administrator** (recomendado: o Anti-Raid, o Lock-Unlock, os cargos e os registros precisam de muitas permissões)

Abra o link gerado e escolha o seu servidor. Depois, em Configurações do servidor → Cargos, arraste o cargo do bot para o topo da lista.

> Prefere não dar Administrador? O mínimo é: Ver canais, Enviar mensagens, Inserir links, Anexar arquivos, Usar emojis externos, Adicionar reações, Gerenciar mensagens, Gerenciar cargos, Gerenciar canais, Gerenciar servidor, Ver registro de auditoria, Expulsar, Banir, Castigar membros, Mudar apelido e, para mencionar @everyone, Mencionar todos.

### 3. Configurar e ligar
É preciso ter o [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
npm install
cp .env.example .env   # no Windows: copy .env.example .env
```

Preencha o `.env`:
```
DISCORD_TOKEN=seu_token
GUILD_ID=id_do_seu_servidor      # opcional: faz os comandos aparecerem na hora
FUSO_HORARIO=America/Sao_Paulo   # opcional: fuso dos horários (dá para escolher pelo painel)
EREEMBY_API_KEY=sua_chave        # opcional: chave da loja (dá para colar pelo painel)
EREEMBY_PUBLIC_KEY=pk_sua_chave  # opcional: chave pública da loja, para os Feedbacks do site (dá para colar pelo painel)
EREEMBY_THEME_TOKEN=seu_token    # opcional: token do tema do site, para as Atualizações do site (dá para colar pelo painel)
ANTHROPIC_API_KEY=sua_chave      # opcional: chave do Claude, a IA paga dos tickets (dá para colar pelo painel)
GROQ_API_KEY=sua_chave           # opcional: chave do Groq, a IA grátis dos tickets (dá para colar pelo painel)
DM_BOT_TOKEN=token_do_2o_bot     # opcional: token do segundo bot do Enviar DM (dá para colar pelo painel)
```

**Primeiro `/painel`:** na primeira vez que o dono abre o painel, aparece a escolha do [Tema da loja](#tema-da-loja) (a cor dos ícones). Ao escolher a cor, o bot já pede a chave da loja, explicada abaixo.

**Chave da loja (Ereemby):** os Produtos e o Sorteio diário leem a sua loja pela API da Ereemby. No painel da sua loja na Ereemby, na página de API, crie uma chave **v2** com a permissão **`products:read`**. Para o [Canal de compras](#canal-de-compras), marque também **`orders:read`** e, se quiser mostrar quem comprou, **`customers:read`**. Para as [Vendas no Discord](#vendas-no-discord), marque **`coupons:read`** (conferir cupons), **`orders:read`** e **`customers:read`** (Minhas compras, Depois da compra e Estatísticas). Depois, conecte de um destes jeitos:

- **Pelo Discord** (mais fácil): no `/painel`, toque em **Produtos → Conectar loja** e cole a chave. O bot confere a chave na Ereemby antes de guardar e mostra o nome da loja. Só o **dono do bot** (a conta dona do aplicativo no Developer Portal) consegue fazer isso, porque a chave vale para o bot inteiro. Para trocar ou desconectar, use o botão **Chave da loja** no mesmo lugar.
- **Pelo `.env`**: coloque a chave em `EREEMBY_API_KEY` e reinicie o bot. A chave do `.env` vale mais que a do painel.

Sem a chave, o resto do bot funciona normalmente e essas duas opções explicam o que falta. Trate a chave como o token: não compartilhe, não envie para o GitHub nem mostre em prints. Se ela vazar, apague-a na Ereemby, crie outra e conecte de novo.

**Chave pública da loja (Feedbacks do site):** os [Feedbacks do site](#feedbacks-do-site) leem as avaliações pela parte pública da loja, que usa outra chave: a **chave pública**, que começa com `pk_` (como `pk_ereemby_...`). Ela só abre o que qualquer visitante do site vê, como os produtos e as avaliações aprovadas. A documentação da Ereemby não diz em que tela ela fica: procure na página de API do painel da loja e, se não achar, peça ao suporte da Ereemby. Nunca use a chave secreta (`sk_...`) no lugar dela: o bot recusa e não manda a chave secreta para lugar nenhum, porque a Ereemby trata isso como vazamento. Conecte de um destes jeitos:

- **Pelo Discord**: no `/painel`, toque em **Produtos → Feedbacks do site → Colocar chave** e cole a chave. Só o **dono do bot** consegue. O bot confere a chave na Ereemby antes de guardar e mostra o nome da loja. Para trocar, use **Trocar chave**; para tirar, deixe o campo vazio.
- **Pelo `.env`**: coloque a chave em `EREEMBY_PUBLIC_KEY` e reinicie o bot. A chave do `.env` vale mais que a do painel.

**Token do tema (Atualizações do site):** na Ereemby, abra **Templates**, toque nos **3 pontinhos** ao lado do botão **Publicar** do tema da loja → **Editar localmente** → **Gerar token**. O token é o código que vem depois de `ereemby login`. Conecte de um destes jeitos:

- **Pelo Discord**: no `/painel`, toque em **Produtos → Atualizações do site → Conectar tema** e cole o token (pode colar o comando `ereemby login ...` inteiro). Só o **dono do bot** consegue. O bot confere o token na Ereemby antes de guardar e mostra quantas atualizações achou. Para trocar ou desconectar, use o botão **Token do tema** no mesmo lugar.
- **Pelo `.env`**: coloque o token em `EREEMBY_THEME_TOKEN` e reinicie o bot. O token do `.env` vale mais que o do painel.

O bot usa o token só para ler a página Novidades, mas a Ereemby deixa esse token editar o tema. Guarde-o com o mesmo cuidado da chave: não compartilhe nem mostre em prints. Se ele vazar, gere um novo na Ereemby e troque no bot.

**Chave da IA (Tickets):** a [IA de atendimento](#ia-de-atendimento) usa uma destas duas:

- **Claude** (pago, o melhor atendimento e vê imagens): entre no [Claude Console](https://platform.claude.com/keys/api-keys) (o painel da API da Anthropic), crie uma chave em **API Keys** e coloque crédito na conta (o uso é cobrado lá). A chave começa com `sk-ant-`.
- **Groq** (grátis): entre em [console.groq.com](https://console.groq.com/keys), crie a conta (dá para entrar com o Google ou o GitHub), toque em **API Keys → Create API Key** e copie a chave na hora (ela começa com `gsk_` e só aparece uma vez). O plano grátis tem limite de pedidos por dia e de tokens por minuto (a página **Limits** do console mostra os da sua conta): dá para algumas dezenas de respostas por dia. As imagens vão para o Qwen 3.8 27B, que tem um limite próprio de pedidos por dia (também na página **Limits**).

Depois, conecte de um destes jeitos:

- **Pelo Discord**: no `/painel`, toque em **Tickets → IA de atendimento → Chave da IA**, escolha a IA e cole a chave (o bot também reconhece a IA pelo começo da chave). Só o **dono do bot** consegue. O bot confere a chave antes de guardar; ela não aparece em nenhum painel nem registro. Dá para guardar as duas: para trocar de IA sem colar de novo, escolha a outra e deixe a chave vazia; para desconectar, deixe a chave vazia com a IA de agora escolhida. Em **Modelo**, o dono escolhe o modelo da IA em uso.
- **Pelo `.env`**: coloque a chave em `ANTHROPIC_API_KEY` (Claude) ou `GROQ_API_KEY` (Groq) e reinicie o bot. A chave do `.env` vale mais que a do painel.

Sem chave, os tickets funcionam normalmente só com a equipe. Trate as chaves como o token: se uma vazar, apague-a no console dela e crie outra.

```bash
npm run build   # compila o TypeScript para a pasta lib/
npm start
```

Ao ligar, o bot registra os comandos sozinho. Sem `GUILD_ID`, eles podem levar alguns minutos para aparecer; se não aparecerem, reinicie o app do Discord. No Windows, também dá para dar dois cliques em `start.bat`.

> Para copiar o ID do servidor: ative o *Modo desenvolvedor* em Configurações > Avançado, depois clique com o botão direito no servidor e escolha **Copiar ID**.

## Hospedar 24 horas
Para o bot ficar online o tempo todo (Discloud, Square Cloud, VPS ou PC), veja o guia **[HOSPEDAGEM.md](HOSPEDAGEM.md)**. O comando `npm run pacote` gera o `.zip` pronto para enviar.

## Quem pode usar

O bot confere as permissões sozinho, na hora (por isso o Cargo de Administrador funciona em tudo):

| Função | Quem pode |
|---|---|
| Anúncios, mensagens automáticas, DM, sorteios (e o Sorteio diário), leilões e pedidos de estoque | **Gerenciar mensagens** |
| Boas-vindas, Tickets (painéis, configurações e IA), Lock-Unlock, feedbacks, Invite Tracker, Enviar DM, Produtos (e as Vendas no Discord), Loja de Pontos, Customizar (e a call), Encomendas do site, Pedidos do site, Sistema de Compras, Reembolsos e garantias e Configurações | **Gerenciar servidor** |
| Prêmios: estoque de chaves, produtos, canais e falhas | **Administrador**, ou os cargos com a função **gestão de prêmios** |
| Pagamentos e entregas dos prêmios, e ver a chave Pix inteira | **Administrador**, ou os cargos com a função **gestão de prêmios** ou **pagamentos e entregas de prêmios** |
| Mudar o status dos pedidos de Robux e Gamepass | O **Cargo de Suporte** e quem tem **Gerenciar servidor**; no ticket de Gamepass, também os cargos da opção |
| Mudar o status e ver a chave Pix dos prêmios dos pedidos do site | Os mesmos dos pagamentos e entregas dos prêmios |
| Ver produto entregue no ticket (Sistema de Compras) | **Administrador**, dono do servidor e **Cargo de Administrador** do bot |
| Consultar um pedido e trocar a compra no ticket (Sistema de Compras) | Quem atende o ticket ou, se houver cargos escolhidos, só eles e quem configura o sistema |
| Ver a chave PIX, assumir, concluir e recusar um reembolso ou uma garantia | Os cargos responsáveis por aquele tipo e quem administra os Reembolsos e garantias |
| Escolher o servidor que cuida dos prêmios | Só o **dono do bot** |
| Administração de streamings (painel, canal e `/streaming`) | **Administrador**, ou os cargos com a função **administração de streamings** |
| Fila de entregas do Nitro: ajustes, reabrir um pedido e criar um teste | **Administrador**, ou os cargos com a função **fila de entregas do Nitro** |
| Fila das Decorações de Perfil: o mesmo | **Administrador**, ou os cargos com a função **fila de entregas das Decorações de Perfil** |
| Entregar os pedidos de uma fila (`/nitro`, `/decoracoes`, `/impulsos` e os botões do canal) | Os mesmos, e os cargos de entregador escolhidos no painel dela |
| Logs de presentes | **Administrador**, ou os cargos com a função **logs de presentes** |
| Estoque esgotado e o botão Editar estoque | **Administrador**, ou os cargos com a função **alertas de estoque esgotado** (ligar: só o dono do bot) |
| Compras de Robux (painel, lista e mandar uma mensagem de novo) | **Administrador**, ou os cargos com a função **compras de Robux**. No Kiro, só os administradores consultam as compras de todos |
| Níveis de clientes (painel, cargos, reprocessar e histórico) | **Administrador**, ou os cargos com a função **níveis de clientes**. Escolher e criar os cargos pede também **Gerenciar cargos** |
| Central de entregas (ajustes, todas as entregas e correções) | **Administrador**, ou os cargos com a função **central de entregas** |
| Confirmar entregas e ver as próprias em `/entregas` | Os mesmos, os cargos de entregador escolhidos na Central e os das filas |
| Olho de Deus (painel, canais, autorizar uma correção) | **Administrador**, ou os cargos com a função **Olho de Deus** |
| Painel do Kiro | **Administrador**, ou os cargos com a função **Kiro**. O acesso de proprietário no Kiro, só o dono do servidor dá |
| `/close_all_tickets` | **Administrador**, dono do servidor e **Cargo de Administrador** do bot |
| `/backup` | **Administrador** e dono do servidor |
| `/cargo_cliente` (situação, sincronização e histórico do cargo de cliente) | **Administrador**, dono do servidor e **Cargo de Administrador** do bot |
| `/cliente consultar` (cadastro e compras de qualquer cliente) | Quem configura o Sistema de Compras e os cargos escolhidos em **Sistema de Compras → Cargos**; no ticket, quem atende consulta só o dono dele. E-mail inteiro, só para administradores |
| Atender as encomendas pelos botões do aviso | O **Cargo de Suporte** e quem tem **Gerenciar servidor** |
| Aprovar, recusar e entregar os resgates manuais dos Kiro Points | Quem pode usar a Loja de Pontos e, se a opção estiver ligada, o **Cargo de Suporte** |
| `/entregar` | O **dono do bot** e quem ele liberar em cada servidor (administradores, ou administradores e suporte) |
| Atender os tickets (Assumir, Gerenciar, fechar com motivo, Entregar produto) | O **Cargo de Suporte**, os cargos de cada opção e quem tem **Gerenciar servidor** |
| Proteção | Só o dono e quem tem **Administrador** |
| Auth (verificação, cargos, contas e histórico) | **Administrador**, ou os cargos com a função **Auth** |
| Migração de emergência | Acompanhar e simular: quem usa o Auth. Começar, pausar e cancelar: o dono do servidor principal e quem ele escolher. Escolher o servidor reserva: só o dono (e o dono do bot) |
| E-mails e códigos (ligar pedidos, histórico) | **Administrador** e quem tiver a função liberada; conectar e remover caixas, contas, serviços e regras, só o dono do servidor e quem tem **Administrador** |
| Conectar a loja, a chave pública da loja, o tema do site, a chave da IA, o segundo bot do Enviar DM, a API de vínculos dos Kiro Points, a conexão das encomendas, dos pedidos e dos clientes do site, o serviço que envia o código do Sistema de Compras, os aplicativos do Google e da Microsoft dos e-mails e o Client ID e o Client Secret do Auth, e trocar o modelo da IA (valem para o bot inteiro) | Só o **dono do bot** (a conta dona do aplicativo no Developer Portal) |

Em **Configurações → Cargos** dá para liberar uma função só para um cargo, sem as permissões da tabela.

O dono do servidor, quem tem **Administrador** e quem tem o **Cargo de Administrador** do bot usam tudo (menos a Proteção, no caso do cargo). Qualquer pessoa pode conversar com o Kiro (cada uma com as ferramentas do nível dela), abrir tickets (menos os bloqueados), participar dos sorteios, dar lance nos leilões (se o leilão pede um cargo, só quem tem), pedir produtos pela mensagem de estoque, usar a vitrine e os posts das Vendas no Discord (ver os produtos, conferir cupom, pedir aviso de estoque e ver as próprias compras), usar a loja de Kiro Points (os botões da mensagem da loja) e usar os botões dos posts de Produtos e das Atualizações do site; os botões **Notificar reestoque**, **Dar dole** e **Configurações** (do leilão) só funcionam para a equipe.

## Quando algo falha

O bot foi feito para terminar o que começou, mesmo que o Discord caia ou que ele reinicie no meio.

- **O Discord não respondeu**: isso não é tratado como "a pessoa saiu" nem como "a mensagem foi apagada". Ninguém perde um sorteio, um leilão, um resgate ou um cargo por causa de uma instabilidade: o bot espera e tenta de novo.
- **Serviço pela metade**: o fim de um sorteio ou leilão, os prêmios e avisos na DM, os comprovantes e cargos das compras, os resgates de pontos, a fila do Enviar DM e os canais de tickets fechados ficam salvos. Ao voltar, o bot faz só o que faltou, sem repetir o que já saiu.
- **Uma parte com problema não derruba as outras**: cada serviço liga separado, e o `/painel` avisa se algum não ligou.
- **O bot caiu**: ele se religa sozinho, esperando um pouco mais a cada queda seguida.
- **O arquivo de dados estragou**: o bot volta com a cópia anterior (`dados.json.anterior`), sem começar do zero. Se o disco encher, ele continua funcionando com o que está na memória, tenta gravar de novo a cada 30 segundos e avisa no `/painel`.
- **Botões que apagam ou desconectam algo** perguntam antes. Um botão de um painel antigo responde "Esse botão é de um painel antigo" em vez de falhar.

## Dados salvos
Tudo o que o bot salva fica na pasta `data/`: configurações, rascunhos, modelos, imagens e vídeos, mensagens automáticas, sorteios, leilões (com os lances e a imagem), pedidos de estoque, os tickets (os abertos, os 300 últimos fechados, as avaliações e o ranking da equipe), o que a IA sabe e aprendeu (o que a equipe ensinou, as lições, o jeito de escrever e o texto lido do site), os produtos e as atualizações do site que já viraram post (e o banner delas), as avaliações do site já postadas (só o código e a data de cada uma), a vitrine, os posts e os avisos de estoque das Vendas no Discord, a chave da loja, a chave pública da loja, o token do tema, as chaves da IA (Claude e Groq) e o token do segundo bot colados no painel, o que o Kiro lembra de cada pessoa (cifrado), os backups do servidor (`data/backups/`), o histórico dos registros (`data/historico/`), as mensagens permanentes (`data/permanentes.db`, com cópias em `data/backups-permanentes/`, e as imagens delas em `data/permanentes/`), convites e as regras de proteção. Os Kiro Points ficam num arquivo só deles, `data/kiro-points.json` (carteiras, extrato, pedidos processados, recompensas, resgates e auditoria), com uma cópia por dia em `data/backups-pontos/`. As contas verificadas, as autorizações, as migrações e o histórico do Auth ficam em `data/auth.db`, com uma cópia por dia em `data/backups-auth/`. Os pedidos das filas de entrega, com o histórico de cada um, ficam em `data/nitro.db` e `data/decoracoes.db`, com cópias em `data/backups-nitro/` e `data/backups-decoracoes/`. As compras de Robux ficam em `data/robux.db`, com cópias em `data/backups-robux/`. As vendas e os números dos afiliados ficam em `data/afiliados.db`, com cópias em `data/backups-afiliados/`, e as últimas imagens do perfil em `data/afiliados-imagens/`. As validações dos ganhadores dos sorteios ficam em `data/sorteios.db`, com cópias em `data/backups-sorteios/`, e as imagens em `data/provas-sorteios/`. Os níveis de clientes e a progressão de cada um ficam em `data/niveis.db`, e as últimas imagens do perfil em `data/niveis-imagens/`. As entregas confirmadas ficam em `data/entregues.db`, com cópias em `data/backups-entregues/`, e as capturas em `data/entregues-provas/`. As chaves coladas no painel (loja, tema, IA, Brawl Stars, segundo bot e Client Secret do Auth) e as autorizações das caixas de e-mail ficam cifradas, e a chave da cifra é o arquivo `data/cofre.chave` (ou `COFRE_CHAVE`, no `.env`). Se trocar o bot de computador ou hospedagem, leve essa pasta junto. Para guardar em outro lugar, defina `DATA_DIR` no `.env`.

## Scripts
- `npm run build`: compila o código para `lib/` e tira de lá o que não existe mais em `src/`
- `npm start`: liga o bot (depois do build)
- `npm run dev`: liga direto do TypeScript e reinicia sozinho quando o código muda
- `npm run pacote`: gera o `.zip` para a hospedagem (`-- --com-token` inclui o `.env`)
- `npm run deploy`: só registra os comandos, sem ligar o bot
- `npm run typecheck`: verifica os tipos do TypeScript
- `npm test`: roda os testes da pasta `testes/` com um Discord e uma loja de mentira (não liga o bot nem mexe na pasta `data/`); `npm test -- tickets loja` roda só esses
- `npm run icones`: gera de novo os ícones da pasta `emojis/` (veja [Ícones](#ícones))
- `npm run banner`: gera de novo o banner do `/painel` (`assets/painel.png`)

## Créditos
Ícones da [Lucide](https://lucide.dev), sob a licença ISC; alguns vêm do Feather, sob a licença MIT. Os textos das licenças estão em [`emojis/LICENSE-lucide.txt`](emojis/LICENSE-lucide.txt). O banner usa a fonte [Inter](https://rsms.me/inter), sob a licença SIL Open Font. As fontes que o bot usa nos desenhos, [Barlow Condensed](https://github.com/jpt/barlow) (banners das contas) e Inter (banner animado das atualizações), estão em `assets/fontes`, também sob a licença SIL Open Font (texto em [`assets/fontes/OFL.txt`](assets/fontes/OFL.txt)).
