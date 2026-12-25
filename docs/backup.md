# Backup inteligente

Proteção → **Backup**, ou `/backup`. Só o dono do servidor e quem tem a permissão **Administrador**.

| Comando | O que faz |
|---|---|
| `/backup criar` | Faz um backup agora |
| `/backup restaurar [versao]` | Mostra o que falta e recria, depois de confirmar |
| `/backup historico` | Versões, restaurações, o que aconteceu no servidor e os registros guardados |
| `/backup verificar` | Confere as versões, os canais, os registros (logs), os tickets e os outros módulos |
| `/backup status` | Último backup, próximo, quantidades, integridade, problemas e mudanças |
| `/backup comparar [de] [com]` | A diferença entre uma versão e agora, ou entre duas versões |
| `/backup configurar` | Automático, recriação sozinha, pausa e servidor novo |

## Quando o backup é feito

- De hora em hora. Se nada mudou, o bot só anota que conferiu.
- Uns 10 segundos depois da última mudança em canais ou cargos (no máximo 1 minuto, se elas não pararem).
- Antes e depois de cada restauração.
- Quando alguém pede.

O nome que outro bot troca a toda hora (contador de membros) entra no backup da hora.

## O que acontece quando algo some

1. O bot pergunta ao Discord quais canais existem. Sem resposta, não faz nada: não ver um canal não quer dizer que ele sumiu.
2. Compara com a versão inteira mais nova e vê, no registro de auditoria, quem mexeu.
3. Recria só o que falta: categorias, canais, posição, permissões, registros, webhooks, tickets e painéis. Se alguém já recriou o canal à mão, usa esse.
4. Confere o resultado, guarda o relatório e avisa no canal de registros.
5. Só então faz o backup novo.

| Situação | O que o bot faz |
|---|---|
| Alguém apagou um canal ou uma categoria | Recria |
| Alguém apagou de novo o que ele recriou (em até 7 dias) | Entende que foi de propósito: avisa, com o botão **Recriar** |
| O próprio bot apagou, ou é o canal de um ticket fechado | Nada |
| Outro bot apagou um canal com menos de 1 dia (call temporária) | Nada |
| Recuperação desligada, pausada, ou o bot sem Administrador | Avisa, com o botão **Recriar** |
| Permissão, nome, categoria ou opção mudada | Avisa, com o botão **Desfazer** |
| Cargo apagado | Avisa, com o botão para recriar |
| Mais da metade sumiu com a recuperação desligada | Mantém o backup bom e avisa o dono na DM |

## O servidor reserva

A [migração de emergência](auth.md#migração-de-emergência) usa este mesmo sistema para deixar um segundo servidor pronto. **Completar o servidor** cria no reserva só o que falta do principal, aproveita o que já existe com o mesmo nome e publica os painéis de ticket e de verificação. Nesse modo, **nada é apagado**, nem os canais que o Discord cria sozinho num servidor novo.

Restaurar o principal inteiro dentro do reserva, quando ele vira o servidor de vocês, também funciona assim: continua do que já está lá, sem duplicar e sem apagar.

Os outros servidores não mudam: uma restauração comum faz o mesmo de sempre.

## Onde fica

Tudo em `data/`, no disco da hospedagem, fora do Discord:

- `backups/<servidor>/versoes/` e `partes/`: cada versão tem um selo, e cada parte tem o nome do próprio conteúdo (SHA-256). Uma versão só existe depois de gravada e conferida: um backup interrompido não deixa nada pela metade.
- `backups/<servidor>/identidades.json`: o identificador interno de cada canal e cargo. Um canal recriado ganha outro ID no Discord, mas aqui continua sendo o mesmo.
- `backups/<servidor>/restauracao.json`: o diário da restauração que está acontecendo. Se o bot cair, ele continua daí (até 3 tentativas).
- `backups/<servidor>/relatorios.json` e `ocorrencias.json`: as últimas 100 restaurações e 200 ocorrências.
- `historico/<servidor>/AAAA-MM.jsonl`: tudo o que os registros mostraram, com o ID original do canal e a data. Só se acrescenta. As conversas dos tickets fechados ficam ao lado, cifradas.

**Versões que ficam:** as 20 mais novas, uma por hora por 2 dias, uma por dia por 30 dias, uma por mês por 1 ano, as 10 últimas feitas à mão e as 5 últimas de antes de uma restauração. Uma versão estragada é separada (`.estragada`), nunca usada, e a anterior assume.

O backup dos pedidos, tickets, pontos, prêmios e contas do Auth continua nos arquivos de cada módulo. Uma restauração nunca volta esses dados no tempo: ela só troca os IDs dos canais recriados.

## O que o Discord não permite

- **Mensagens antigas não voltam** para um canal recriado. O que o bot tinha registrado é posto num arquivo no canal novo; a conversa das pessoas se perde.
- **O endereço dos webhooks muda.** O bot cria de novo e diz quais são: troque nos sites que usavam o antigo.
- **Um cargo recriado volta vazio:** quem tinha o cargo precisa ganhar de novo.
- O **tipo** de um canal que já existe não é trocado de volta.
- Convites do canal apagado deixam de funcionar.

## Cópia fora da hospedagem

O disco é o da hospedagem. Se a conta dela for perdida, os backups vão junto. Baixe a pasta `data/` de vez em quando e guarde em outro lugar (com `cofre.chave`, sem ela as partes cifradas não abrem).
