# Kiro: a inteligência artificial da loja

O Kiro entende o que a pessoa pede, escolhe a ferramenta certa do bot, usa e conta o resultado. Ninguém precisa decorar comandos. Ele usa a mesma IA dos tickets (a chave, a memória e o que ela sabe da loja ficam em **Tickets → IA de atendimento**).

Painel: `/painel` → **Kiro** (Administrador, ou os cargos com a função **Kiro**).

## Onde ele atende

| Onde | Como |
|---|---|
| `/kiro` | Com a pergunta, ou sem nada para abrir um formulário. Só a pessoa vê a resposta, e o comando só aparece para administradores |
| Qualquer canal | Marcando o bot, ou respondendo uma mensagem dele. Dá para desligar no painel |
| Canais de dúvidas | O mesmo canal da IA dos tickets, agora com as ferramentas |
| Tickets com IA | O cliente conversa normalmente. A equipe pergunta marcando o bot, e isso não entra na conversa com o cliente |

Num canal, uma resposta que nem todos ali podem ver vira um botão que só quem perguntou abre, por 15 minutos.

## Níveis de acesso

O nível sai dos cargos e das permissões do Discord **na hora do pedido**. Nada do que a pessoa escreve muda isso.

| Nível | Quem é | Ferramentas |
|---|---|---|
| 1 · Proprietário | O dono do servidor, o dono do bot e os cargos escolhidos em **Kiro → Níveis de acesso** | 64 |
| 2 · Administrador | Quem tem **Administrador** ou o Cargo de Administrador do bot | 58 |
| 3 · Equipe de atendimento | Cargo de Suporte, cargos dos tickets e quem cuida de pedidos, encomendas e solicitações | 41 |
| 4 · Cliente | Quem tem uma compra confirmada pela loja, ou o cargo de cliente | 24 |
| 5 · Membro | Todas as outras pessoas | 22 |

Além do nível, cada ferramenta segue a regra do módulo dela. As do backup, por exemplo, são da Proteção: só o dono do servidor e quem tem a permissão **Administrador** usam, e não o Cargo de Administrador do bot.

## Ferramentas

**Membro e acima:** produtos, preços e estoque; cupons da loja; conferir cupom; avisar quando chegar; meus avisos de estoque; avaliações da loja; termos da loja; informações e regras do servidor; sorteios e leilões; horário do atendimento; abrir um ticket; meus tickets; fechar um ticket (o próprio); meu cadastro; a minha verificação; minhas assinaturas; minhas solicitações; minhas compras de Robux; o que posso fazer por você; o que eu lembro de você; esquecer de mim.

**Cliente e acima:** meus pedidos; garantia e reembolso da minha compra.

**Equipe e acima:** pedidos pendentes; consultar um pedido; mudar o status de um pedido; consultar um cliente; encomendas em aberto; mudar uma encomenda; tickets abertos; resumir um ticket; assumir um ticket; relatório de estoque; pedidos de estoque; lista de espera e reposições; reembolsos e garantias em aberto; conferir a garantia de um cliente; prêmios pendentes; entregas e avaliações por DM; assinaturas dos clientes.

**Administrador e acima:** resumo de vendas; compras de Robux; falhas das compras de Robux; pausar ou retomar as vendas; esconder ou mostrar um produto; decidir um reembolso ou garantia; resumo do atendimento; fechar todos os tickets; enviar uma mensagem no canal; mensagens automáticas; registros do bot; últimos erros; saúde do bot; o que falta configurar; verificação de contas (Auth); situação do backup; fazer um backup.

**Só o proprietário:** auditoria geral; atividade do Kiro; permissões do bot; mudar uma permissão do bot; autorizar uma correção; reiniciar o bot.

Em **Kiro → Ferramentas** dá para desligar qualquer uma. Desligada, ninguém usa, nem o dono.

## Execução segura

| Tipo | O que acontece |
|---|---|
| Consulta | Roda sozinha, para quem pode |
| Alteração | Mostra o que muda (antes e depois) e só faz depois do botão |
| Ação crítica | Além do botão, a pessoa digita uma palavra: `FECHAR TODOS`, `REINICIAR`, `LIBERAR`, `TIRAR`, `CORRIGIR` e o número, `CONCLUIR` ou `RECUSAR` e o número |

- A IA só escolhe a ferramenta e preenche os campos. Quem confere a pessoa, executa e registra é o bot.
- O nível, os cargos e a ferramenta são conferidos de novo no pedido **e** na confirmação. Quem perdeu o cargo no meio do caminho não confirma.
- A confirmação vale por 5 minutos, uma vez e só para quem pediu. Se algo mudou entre o pedido e o botão, ele mostra de novo em vez de fazer.
- Escrever "sim", "eu autorizo" ou "sou o dono" na conversa não confirma nem muda o nível.
- Se a ferramenta falha, ele diz que falhou e por quê. Um número ou preço que não veio de uma ferramenta não passa: ele consulta de novo ou mostra o dado como veio.
- Limites: 15 usos de ferramenta por minuto, 3 ferramentas por pergunta e, fora dos tickets, 30 perguntas por dia para clientes e membros. O total do dia é o mesmo da IA dos tickets.

## Memória

- Separada por pessoa e cifrada no disco. Nunca entra na conversa de outra pessoa.
- As últimas 12 mensagens, por 24 horas, e uma tarefa que ficou pela metade, por 1 hora.
- O que foi dito em particular não volta num canal aberto.
- Preferências ("prefiro respostas curtas"): até 8, e só depois que a pessoa toca no botão **Guardar**. Senha, CPF, e-mail, telefone, Pix e parecidos ele não guarda.
- "O que você lembra de mim?" mostra tudo, com um botão para apagar. Depois de 90 dias sem conversar, some sozinha.

## Registros

Cada uso de ferramenta vira um registro: quem pediu, Discord ID, nível e cargo, ferramenta, data e hora, parâmetros (sem senha, e-mail, telefone nem chave), onde, se foi autorizado, se foi confirmado e o resultado. Pedidos negados, falhas, confirmações canceladas e as que ninguém respondeu também.

Na primeira vez, o bot cria o canal **logs-kiro**, que só a administração vê. Troque ou desligue em **Configurações → Registros → Kiro**. O histórico do bot guarda tudo de qualquer jeito, e **Kiro → Atividade** mostra os últimos.

## Quando a IA está fora do ar

Uma pergunta clara ("meus pedidos", "tem Valorant?") ainda roda a consulta e mostra o resultado, com o aviso de que a IA não respondeu. O resto espera, ou vai para um ticket.

## Cupons

A loja não diz quais cupons são públicos. Em **Kiro → Cupons que eu divulgo**, a equipe escolhe até 10. O Kiro mostra a quem perguntar só os que a loja confirma que valem naquela hora, com o desconto e as condições. Os outros ele não cita: só confere o código que a pessoa já tem.

## O que ele não faz

- **Excluir ou editar produtos da loja, cancelar pedidos na loja e pagar reembolsos.** A API da loja não permite isso pelo bot, e ele diz isso em vez de fingir. No Discord, ele esconde um produto, muda o status dos pedidos do site e conclui ou recusa uma solicitação; o dinheiro é a equipe que devolve.
- **Mostrar o produto entregue, chaves, tokens, senhas ou o e-mail inteiro de um cliente.** Não existe ferramenta para isso.

## Como é por dentro

Tudo em `src/kiro/`. As ferramentas ficam em cada módulo, em `src/<módulo>/ferramentas.ts`.

| Peça | Arquivo | O que faz |
|---|---|---|
| AI Orchestrator | `cerebro.ts` | Leva o pedido à IA, usa as ferramentas que ela escolhe e devolve a resposta |
| Tool Registry | `registro.ts` | Acha e confere as ferramentas declaradas pelos módulos |
| Permission Manager | `niveis.ts` | Descobre o nível, autoriza cada ferramenta e decide onde o resultado pode aparecer |
| Context Manager | `contexto.ts` | Monta as instruções, com só as ferramentas daquela pessoa |
| Memory Manager | `memoria.ts` | A memória de cada pessoa |
| Execution Engine | `executar.ts` | O único caminho até uma ferramenta: confere, valida, pede confirmação, executa com prazo e registra |
| Confirmation Manager | `confirmar.ts` | Os pedidos que esperam o botão ou a palavra |
| Audit Logger | `auditoria.ts` | Os registros, sem dados de clientes |

`conversa.ts`, `mencao.ts` e `comando.ts` cuidam do Discord; `painel.ts` e `canal.ts`, do painel e do canal de registros.

Para criar uma ferramenta nova, veja [Uma ferramenta para o Kiro](modulos.md#uma-ferramenta-para-o-kiro).

## Testes

`npm test -- kiro-acesso kiro-ferramentas kiro-conversa`: cada ferramenta com cada nível, as tentativas de burlar, as confirmações, as falhas, os registros, a memória e a conversa como acontece no Discord.
