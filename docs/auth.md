# Auth: verificação das contas e migração de emergência

A pessoa confirma que a conta é dela com o **login oficial do Discord** e ganha acesso ao servidor. Se um dia o servidor cair, for invadido ou precisar ser trocado, quem autorizou recebe o convite do servidor reserva.

Painel: `/painel` → **Auth**, ou `/auth` (Administrador, ou os cargos com a função **Auth**). Os clientes usam o botão do painel de verificação. O `/verificar` faz o mesmo e só aparece para administradores.

## Como a verificação funciona

1. A pessoa toca em **Verificar minha conta** no canal. Só ela vê a resposta.
2. O bot cria um link só para ela, que vale por 10 minutos e uma vez.
3. Ela autoriza na página do Discord. O bot pede só `identify`: o nome e o ID.
4. O Discord manda a pessoa de volta para o Worker da loja, e o bot busca o resultado lá.
5. O bot confere quem fez o login, dá os cargos escolhidos e a mensagem muda sozinha, no Discord e na página.

**Quem fizer o login precisa ser a mesma pessoa que tocou no botão.** Um link repassado para outra conta não registra nada.

### O que o bot guarda, e o que não guarda

| Guarda | Não guarda |
|---|---|
| O ID e o nome do Discord | Senha, e-mail, telefone ou IP |
| Quando a pessoa se verificou, e até quando vale | Nenhum token: o do login é cancelado assim que o Discord diz quem é a pessoa |
| O que ela respondeu sobre o servidor reserva, e quando | A lista de servidores dela |

A pessoa se desvincula quando quiser no botão do painel de verificação → **Desvincular**. A equipe também pode desvincular, ou apagar todos os dados de alguém, em **Usuários**.

## Ligar pela primeira vez

1. **Atualize o Worker.** Troque o código pelo de [`tools/worker-pedidos/worker.js`](../tools/worker-pedidos/worker.js): é o mesmo Worker das encomendas ([passo a passo](../tools/worker-pedidos/README.md)). Se o site ainda não está conectado ao bot, conecte em **Configurações → Encomendas do site → Conexão com o site**.
2. **Cadastre o endereço de retorno.** `/painel` → **Auth** → **OAuth2** mostra o endereço pronto para copiar. No portal do Discord, abra **OAuth2 → Redirects → Add Redirect**, cole e salve.
3. **Cole o Client Secret** em **Client ID e Secret** (ele está na mesma página do portal). Só o dono do bot faz isso. Fica cifrado, e ninguém consegue ver depois.
4. Toque em **Testar**. As três linhas precisam aparecer certas.
5. Escolha os **Cargos**, publique em **Painel no canal** e toque em **Ligar**.

Tudo fica guardado: depois de reiniciar, não precisa configurar nada de novo.

Quem prefere o arquivo `.env` pode usar `AUTH_CLIENT_SECRET` (e `AUTH_CLIENT_ID`, se o aplicativo do login não for o do próprio bot). O `.env` vale mais que o painel.

## O painel

| Botão | O que tem |
|---|---|
| **OAuth2** | Client ID, Client Secret, endereço de retorno e o teste. Vale para todos os servidores do bot |
| **Painel no canal** | Textos, botão, cor, imagem, prévia e em quais canais ele fica (até 5) |
| **Cargos** | O que a pessoa ganha e perde, o cargo de quem ainda não se verificou, a validade (nunca, 30, 90, 180 dias ou 1 ano) e **Aplicar a todos** |
| **Mensagens** | O que a pessoa lê quando dá certo e quando não dá |
| **Canais de log** | O canal de cada registro, e quais ficam ligados |
| **Usuários** | A lista, a busca por nome ou ID, os filtros, a ficha de cada um e **Exportar** |
| **Estatísticas**, **Histórico** e **Erros** | Os números, tudo o que aconteceu, e só o que não deu certo |
| **Migração** | A migração de emergência (abaixo) |
| **Reiniciar processos** | Recomeça o que estiver travado, sem mexer em quem já se verificou |

O bot só mexe nos cargos escolhidos aqui. Os outros cargos da pessoa nunca mudam. Um cargo que não deu para entregar fica anotado, e ele tenta de novo sozinho.

## Segurança

- **Contra login forjado:** cada link leva um `state` assinado, que só serve para uma sessão, e o login usa PKCE. Um código roubado não serve sem o que só o bot tem.
- **O Client Secret nunca sai do bot.** Não vai para o Worker, para os registros, para o console nem para o backup.
- **A página do navegador** nunca mostra o nome nem o ID de ninguém.
- **Limites:** 5 links por pessoa a cada 10 minutos; no Worker, 30 acessos por minuto de cada endereço e 3 mil logins por hora no total.
- **Permissões conferidas em cada clique**, não só ao abrir o painel. Cargos de administração, de bots ou acima do bot são recusados.
- **Registro:** tudo o que a equipe faz fica no histórico, com quem fez.

## Registros

São 19 tipos, cada um com o canal que você escolher em **Canais de log**: nova autenticação, concluída, falhou, sessão expirada, conta vinculada e desvinculada, verificação vencida, cargo entregue, falha de cargo, ação administrativa e erro de API. Os da migração: autorizada, não autorizada, autorização revogada, migração, convite enviado, convite não entregue, entrou no servidor reserva e queda do servidor.

O que muda na configuração vai para o registro **Alterações**, como nos outros módulos. Nenhum registro leva segredo, token ou código de login. O que a equipe faz, as migrações e as quedas ficam no histórico mesmo com o canal desligado.

# Migração de emergência

**Ninguém é colocado em servidor nenhum.** O bot só manda o convite, só para quem autorizou, e quem decide entrar é a pessoa.

## Prepare agora, não na emergência

1. **Crie um servidor vazio** no Discord, na sua conta, e adicione o bot com **Administrador**.
2. **Auth → Migração → Servidor reserva:** escolha o servidor. Só o dono do principal escolhe, e precisa ser dono ou administrador do reserva.
3. **Completar o servidor:** o bot copia do principal as categorias, os canais, os cargos, as permissões e os painéis de ticket e de verificação que faltam. **Não apaga nada.** Com **Igualar também**, o que já existe lá fica com as permissões e opções do principal.
4. **Publique as suas mensagens** (regras, avisos): elas não são copiadas.
5. **Entre no servidor reserva**, você e quem comanda. Se o principal sumir, o Discord só deixa o bot mandar DM a quem divide outro servidor com ele.
6. Faça uma **simulação**.

O bot confere o reserva todo dia e avisa se algo mudar. A conferência olha categorias, canais, cargos, permissões, atendimento, registros, verificação, mensagens da loja, convites, quem comanda e os banidos. **O que aparece como problema grave impede uma migração:** faltar muitos canais, não ter ticket, um canal da equipe aberto para todos ou alguém com mais poder que no principal.

## A autorização do cliente

Com o reserva escolhido, quem termina de se verificar vê o botão **Servidor reserva** na resposta que só ela vê. Ele também aparece para quem já é verificado e toca no botão do painel. Ele explica o que a pessoa autoriza e o que não acontece. Dizer não não muda mais nada para ela.

Quem autoriza recebe um comprovante na DM, com a data e dois botões: **Preciso do convite** e **Revogar autorização**. O painel mostra quem autorizou, quem não quis, quem revogou e quem ainda não respondeu.

## Começar

**Auth → Migração → Iniciar migração.** O bot confere a estrutura de novo, pede o motivo (o cliente lê) e a palavra `MIGRAR`. O painel abre em qualquer um dos dois servidores **e na DM de quem comanda**, então funciona mesmo sem o principal.

Cada pessoa tem três caminhos para o convite:

| Caminho | Quando serve |
|---|---|
| A DM que o bot manda, uma por vez | A pessoa divide algum servidor com o bot, e a DM está aberta |
| O botão **Preciso do convite** do comprovante | Mesmo sem nenhum servidor em comum |
| A **página de contingência** do site (`/auth/contingencia`) | Para quem perdeu a DM. Entra com o Discord, e só serve para quem já tinha a conta verificada |

O convite é um só por pessoa, serve para uma entrada e vale 7 dias. Quando o Discord permite, só a conta dela consegue usar.

Dá para **pausar**, **retomar**, **encerrar** (os convites que já saíram continuam valendo) e **cancelar** (eles deixam de valer). Se o bot reiniciar no meio, ele continua de onde parou, sem repetir ninguém.

| Situação | O que o bot faz |
|---|---|
| DM fechada, ou nenhum servidor em comum | Anota em **Sem entrega**. A pessoa ainda tem o botão e a página, e dá para tentar de novo |
| O Discord falhou | Espera e tenta de novo, até 6 vezes |
| O Discord pediu para ir mais devagar | Pausa por 30 minutos e continua sozinho |
| O bot perdeu a permissão de criar convites | Para e avisa quem comanda na DM |
| A pessoa revogou ou desvinculou a conta | Sai da fila, e o convite dela é apagado |
| A pessoa já estava no reserva | Conta como migrada, sem mandar nada |
| O convite venceu | A pessoa pede outro no próprio botão da mensagem |

O **relatório** mostra elegíveis, autorizados, notificações entregues, entradas confirmadas, pendências, revogações e a taxa de conclusão, e sai em arquivo.

### Quem pode o quê

| | Acompanhar e simular | Começar, pausar, cancelar, preparar | Escolher o reserva, quem comanda e a recuperação automática |
|---|---|---|---|
| Quem usa o Auth no principal | sim | | |
| As pessoas escolhidas em **Ajustes** | sim | sim | |
| O dono do principal e o dono do bot | sim | sim | sim |

**Se o servidor muda de dono, quem manda continua sendo o anterior por 3 dias.** Assim, quem toma um servidor não leva os clientes.

### Quem foi banido do principal

Não recebe o convite por nenhum caminho, mesmo que tenha autorizado. A exceção é um banimento em massa (5 pessoas que autorizaram em 10 minutos), que é o que acontece numa invasão: elas continuam na migração, quem comanda recebe um aviso, e a decisão fica em **Pessoas → Banidas do principal**.

## Quando o servidor cai

O bot confere o principal a cada minuto. Uma queda só vira aviso depois de 2 minutos. Aí ela entra no histórico, abre uma ocorrência no [Olho de Deus](olho-de-deus-site.md) (se ele estiver ligado em outro servidor) e chega na DM de quem comanda.

**Nenhuma migração começa por uma falha de conexão.** Só a equipe começa, ou a **recuperação automática**, que vem desligada. Ligada, ela só age se o Discord confirmar que o servidor não existe mais para o bot (apagado, ou o bot foi removido), depois das horas que você escolher, e só com o reserva pronto. Se o principal voltar, uma migração que começou sozinha é pausada.

## Simulação

Usa o mesmo motor, com respostas de mentira no lugar do Discord: nenhum convite é criado, e nenhuma mensagem sai. **Tudo certo** usa a fila de quem já autorizou; **Com falhas** usa pessoas de teste com DM fechada, convite vencido, autorização revogada e o Discord falhando no meio. Os relatórios aparecem marcados como **SIMULAÇÃO**.

## Depois

- **O principal voltou:** encerre a migração. Nada precisa ser desfeito.
- **O reserva virou o principal:** use primeiro **Proteção → Backup → Restaurar** no servidor novo, para trazer as configurações, os tickets e o histórico. Depois toque em **Virou o principal** e prepare outro reserva.

## O que o Discord não permite

- **Colocar alguém no servidor.** Por isso não há garantia de que todos cheguem.
- **DM para quem não divide nenhum servidor com o bot** (erro 50278) ou fechou a DM. Os outros dois caminhos existem por isso.
- **Muitas DMs seguidas.** O ritmo padrão é uma a cada 10 segundos: 100 pessoas levam uns 17 minutos.
- Mais de 1000 convites ao mesmo tempo num servidor. O bot espera abrir espaço.

# Onde os dados ficam

As contas, as autorizações, as migrações e o histórico ficam em `data/auth.db` (SQLite, do próprio Node: nada para instalar). Todo dia sai uma cópia em `data/backups-auth/`, por 14 dias. Se o arquivo estragar, o bot volta para a cópia mais nova e avisa no painel.

As escolhas do painel ficam com as configurações do servidor e entram no [backup](backup.md) dele. O Client Secret fica fora do backup.

| O que | Por quanto tempo |
|---|---|
| Histórico e migrações | 1 ano |
| Conta desvinculada | 90 dias |
| Simulações de migração | 30 dias |
| Sessões de login | 31 dias |

O [Kiro](kiro.md) também responde "estou verificado?" (só para a própria pessoa, com o botão certo) e, para a equipe do Auth, "como está a verificação?". Ele só mostra: quem verifica, autoriza ou migra são os botões.

O código está em `src/auth/` (verificação) e `src/auth/migracao/` (migração). Os testes: `npm test -- auth`.
