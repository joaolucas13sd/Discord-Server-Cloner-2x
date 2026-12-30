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
3. Recria só o que falta: categorias, canais, posição, permissões, registros, webhooks, tickets e as [mensagens permanentes](#as-mensagens-permanentes) que se perderam com o canal. Se alguém já recriou o canal à mão, usa esse.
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

## As mensagens permanentes

Os painéis, os anúncios e os posts que o bot mantém nos canais ficam num registro central (`src/permanentes/`), com uma cópia de cada um: texto, embeds, imagens e arquivos, botões, menus, o canal, a categoria, o sistema responsável e a data. Numa restauração, eles voltam para os canais **funcionando**.

**O que entra sozinho**

| Mensagem | Como volta |
|---|---|
| Painéis de ticket, de verificação, de pedir estoque, Loja de Pontos, vitrine e posts das Vendas, leilões, sorteios e a lista de agendamentos | O próprio módulo publica de novo, com os dados de agora |
| Anúncios (`/anuncio` e o anúncio pedido ao Kiro), a divulgação da loja, os posts de produtos e as atualizações do site | Da cópia, com o mesmo texto, imagens e botões |
| Os anúncios enviados antes deste registro existir | O histórico dos registros guardou o link de cada um: entram na primeira volta |
| Uma mensagem antiga do bot que não está na lista (um regulamento, por exemplo) | **Mensagens → Guardar uma mensagem**, com o link dela |

**O que nunca entra:** respostas comuns, avisos temporários, DMs, conversas de ticket e tudo o que é registro de um acontecimento (logs, pedidos, compras, entregas, saques, prêmios, avaliações). Republicar um registro criaria um pedido ou um pagamento em dobro. O bot recusa os canais de registros, de atendimento e os que só a equipe vê. Esses dados continuam nos bancos de cada módulo. Os painéis que só aparecem para quem clicou (`/painel`, `/backup`, configurações) não ficam em canal nenhum: não há o que restaurar.

**A ordem de uma restauração:** categorias, canais, permissões, cargos e configurações, anúncios, painéis, números novos no banco e nas outras mensagens, e a conferência. Se o canal de uma mensagem não está no backup, ele é criado a partir do registro, antes de publicar.

**Sem repetir**

- Antes de publicar, o bot pergunta ao Discord se a mensagem ainda está lá. Se está, não mexe.
- Cada uma que volta é anotada na hora com o número novo. Se o bot cair entre mandar e anotar, ele procura a que saiu e usa essa.
- Uma restauração por vez em cada servidor.

**Apagada à mão**

| Quando | Painel | Anúncio |
|---|---|---|
| O canal sumiu e o bot recriou sozinho | Volta | Volta |
| O canal continua lá e alguém apagou só a mensagem | Volta quando alguém restaura | Fica apagado, a não ser que você escolha **Restaurar com os apagados** ou **Publicar de novo** |
| A equipe excluiu o painel pelo bot | Não volta | Não volta |

**Depois de publicar**, o módulo passa a usar o número da mensagem nova, e os links e menções das outras mensagens que apontavam para o canal ou para a mensagem de antes são trocados. Os botões não dependem do número da mensagem. No fim, o bot lê cada uma no canal e confere se todo botão e menu tem quem responda. O relatório mostra quantos respondem e, para cada falha, o canal, a mensagem e o motivo.

As cópias são feitas segundos depois de a mensagem ser enviada ou editada, e conferidas uma vez por dia. Uma mensagem apagada antes da primeira cópia não tem como voltar, e não aparece na lista. Limites: 300 anúncios por servidor (passou disso, o mais antigo sai do registro, não do canal), 25 MB por arquivo e 150 MB no total.

Um sistema novo entra com poucas linhas: veja `permanentes` em [`docs/modulos.md`](modulos.md#mensagens-permanentes).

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
- `permanentes.db` (com uma cópia por dia em `backups-permanentes/`) e `permanentes/`: o registro das mensagens permanentes, a história de cada volta e as imagens e arquivos delas.
- `historico/<servidor>/AAAA-MM.jsonl`: tudo o que os registros mostraram, com o ID original do canal e a data. Só se acrescenta. As conversas dos tickets fechados ficam ao lado, cifradas.

**Versões que ficam:** as 20 mais novas, uma por hora por 2 dias, uma por dia por 30 dias, uma por mês por 1 ano, as 10 últimas feitas à mão e as 5 últimas de antes de uma restauração. Uma versão estragada é separada (`.estragada`), nunca usada, e a anterior assume.

O backup dos pedidos, tickets, pontos, prêmios e contas do Auth continua nos arquivos de cada módulo. Uma restauração nunca volta esses dados no tempo: ela só troca os IDs dos canais recriados.

## O que o Discord não permite

- **A conversa das pessoas não volta** para um canal recriado. As mensagens permanentes do bot voltam, como mensagens novas (com a data de agora). O que o bot tinha registrado é posto num arquivo no canal novo.
- **O endereço dos webhooks muda.** O bot cria de novo e diz quais são: troque nos sites que usavam o antigo.
- **Um cargo recriado volta vazio:** quem tinha o cargo precisa ganhar de novo.
- O **tipo** de um canal que já existe não é trocado de volta.
- Convites do canal apagado deixam de funcionar.

## Cópia fora da hospedagem

O disco é o da hospedagem. Se a conta dela for perdida, os backups vão junto. Baixe a pasta `data/` de vez em quando e guarde em outro lugar (com `cofre.chave`, sem ela as partes cifradas não abrem).
