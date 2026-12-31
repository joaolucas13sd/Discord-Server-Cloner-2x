# Sorteios: requisitos e validação de ganhadores

Dois sistemas que trabalham juntos: os **requisitos** dizem o que a pessoa precisa fazer para participar, e a **validação** confere, com um print, se quem ganhou fez mesmo. Nenhum prêmio sai sem a aprovação do administrador principal.

## Requisitos de cada sorteio

Em **Sorteios → Realizar sorteio** (ou **Gerenciar sorteios**, para um que já está no canal), o botão **Requisitos** abre um formulário:

| Campo | O que é |
| --- | --- |
| Pedir os requisitos antes de participar | Liga ou desliga neste sorteio |
| Título | O alto da mensagem (padrão: `Antes de participar!`) |
| O que a pessoa precisa fazer | O texto. Vazio, sai o texto padrão. Também vai para o ganhador, no pedido do print |
| Link do botão | O convite, o perfil ou a página. Obrigatório com os requisitos ligados, e precisa começar com `https://` ou `http://` |
| Texto do botão | Padrão: `CUMPRIR REQUISITOS` |

O link é de cada sorteio: não existe um link geral. No **Sorteio diário**, o botão **Requisitos** vale para os próximos, e os textos aceitam `{premio}`, `{produto}`, `{campo}`, `{preco}` e `{link}`.

**Para quem participa:**

1. O primeiro toque em **Participar** mostra os requisitos e o botão com o link. A pessoa **ainda não participa**.
2. O segundo toque pergunta se ela já cumpriu e mostra **CONFIRMAR PARTICIPAÇÃO**.
3. Só a confirmação inscreve. O bot guarda a hora.

A confirmação é uma declaração de quem participa. O bot não confere sozinho se ela fez o que o requisito pede: isso é a validação do ganhador.

- Quem já participa continua participando quando os requisitos mudam. Quem só tinha visto os antigos vê os novos antes de confirmar.
- Mudar um sorteio que está no canal edita a mesma mensagem.
- Um sorteio sem requisitos funciona como sempre: um toque inscreve.

## Validação de ganhadores

Vale para todos os sorteios, inclusive os diários. O caminho:

1. O sorteio termina, e o bot anuncia quem ganhou.
2. O ganhador recebe na DM o pedido do print, com o que ele precisa mostrar. O prêmio não vai junto.
3. Ele manda a imagem na própria DM do bot. Uma mensagem sem imagem não vale.
4. A prova chega no canal privado `🔎・aprovação-sorteios`, com os botões.
5. O administrador principal decide.
6. Só depois de aprovar o bot entrega.

### Configurar

Em **Sorteios → Validação de ganhadores**:

- **Administrador principal:** a única pessoa que aprova, rejeita ou pede outra prova. É pelo ID do Discord dela: um cargo de administrador não basta. Sem escolha, é o dono do servidor. Só o próprio administrador principal, o dono do servidor e o dono do bot trocam.
- **Canal da aprovação:** o bot cria sozinho na primeira prova, visível só para a administração (e para o administrador principal). Um canal que outras pessoas veem é recusado.
- **Ajustes:** o prazo para mandar a prova (padrão de 72 horas; 0 = sem prazo), se o ganhador já pode reenviar depois de uma rejeição, e o **pedido padrão**, para os sorteios que não dizem o que o print precisa mostrar.
- **Pendentes e histórico:** as listas de pendentes, esperando aprovação, aprovadas, rejeitadas e encerradas. Abrir uma mostra tudo o que aconteceu, e **Ver as imagens** mostra as de cada tentativa.

Em cada sorteio, o botão **Prova** muda o que o print precisa mostrar, ou desliga o pedido do print. Sem o print, o prêmio **continua esperando a aprovação**.

O texto do pedido é, nesta ordem: o da **Prova** daquele sorteio, o dos **Requisitos** dele e o pedido padrão.

### Os botões do cartão

- 🟢 **APROVAR PROVA**: registra quem aprovou, avisa o ganhador e começa a entrega.
- 🔴 **REJEITAR PROVA**: pede o motivo, que vai na DM do ganhador.
- 📋 **SOLICITAR NOVA PROVA**: pede o que precisa ser corrigido, sem rejeitar. Também reabre uma prova rejeitada ou um prazo vencido.

Se chegar outra imagem depois que o cartão foi aberto, o botão antigo não vale: o cartão novo mostra a imagem nova.

### Como o prêmio é entregue

| Sorteio | Depois da aprovação |
| --- | --- |
| Com **Prêmio na DM** | O texto do prêmio vai na DM. Com um prêmio por vencedor, cada um recebe a sua linha |
| Diário, com a entrega do estoque ligada | Uma unidade sai do estoque da loja para a DM, pelo mesmo caminho do `/entregar` |
| Os outros | A equipe entrega e toca em **Marcar como entregue** |

A entrega do estoque segue as regras do `/entregar`: quem aprovou precisa poder usar o comando, o produto precisa ser de entrega automática e ter estoque. Se faltar alguma coisa, o prêmio fica com a equipe, e o cartão diz por quê. Dá para desligar em **Sorteio diário → Prova e entrega**.

Se a entrega falhar, a situação vira ⚠️ **Erro na entrega**, com o motivo e o botão **Tentar de novo**. O que saiu do estoque e não chegou volta para o estoque. Uma queda do Discord é tentada de novo sozinha; tirar do estoque, nunca.

### As situações

🟡 Aguardando prova · 🔵 Prova recebida · 🟠 Aguardando aprovação · 🔴 Prova rejeitada · 🟣 Nova prova solicitada · 🟢 Prova aprovada · ✅ Prêmio entregue · ⚠️ Erro na entrega · ⌛ Prazo encerrado · ⚫ Cancelada

### O que o bot garante

- Ninguém aprova a própria prova, nem o administrador principal. Se ele ganhar, escolha outro ou sorteie outro ganhador.
- Cada ganhador tem uma validação por sorteio, e um prêmio não sai duas vezes. Se o bot cair no meio de uma DM, ele procura a mensagem antes de mandar de novo.
- A imagem que chegou com o bot desligado é encontrada quando ele volta.
- O conteúdo do prêmio só aparece na DM do ganhador: nunca no cartão, no canal ou nos registros.
- Apagar um sorteio cancela as validações abertas dele. O histórico fica.
- Se o banco da validação não abrir, nenhum prêmio sai até ele voltar.

### DM fechada

O pedido não chega, os registros avisam (**Ganhador sem DM**), e a validação continua aberta. Quando a pessoa abrir a DM, toque em **Avisar de novo**, ou peça para ela mandar uma mensagem ao bot: ele responde com o que falta.

## Onde fica

As validações, as tentativas, as decisões e os erros ficam em `data/sorteios.db`, com uma cópia por dia em `data/backups-sorteios/`. As imagens ficam em `data/provas-sorteios/` e não são apagadas.
