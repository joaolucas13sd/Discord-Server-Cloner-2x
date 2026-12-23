# Auditoria do bot — Rei dos Nitros (dezembro de 2026)

Todas as pastas de `src/`, os dois Workers de `tools/` e os scripts foram lidos. A Loja de Pontos também foi lida, mas ficou para o futuro, por decisão do dono.

## 1. Problemas encontrados

Os mais graves:

- Se a conexão com o Discord caísse de vez, o bot ficava ligado, mas mudo.
- Uma queda do Discord fazia sorteios, leilões, prêmios, tickets e vendas acharem que canais tinham sido apagados. Resultados deixavam de sair.
- O anti-invite podia punir quem mandou o convite do próprio servidor, quando o Discord não respondia.
- Dois cliques em "Fechar agora" no Lock-Unlock podiam deixar o canal fechado para sempre.
- Fechar um ticket com o Discord fora do ar apagava a conversa sem guardá-la.
- Uma permissão dada em **um canal** valia para o servidor inteiro.
- As chaves coladas no painel ficavam legíveis no arquivo de dados.
- Uma mensagem recusada travava a fila de pedidos, prêmios e encomendas.
- Links digitados pela equipe podiam alcançar a rede interna da hospedagem, e um arquivo grande demais podia derrubar o bot.

## 2. Bugs corrigidos

- **Conexão e dados:** o bot recomeça quando perde o Discord e salva tudo ao desligar. O índice de backups estragado é refeito. Arquivos grandes são gravados até o fim.
- **Tickets:** conversa preservada ao fechar; painel, avaliação e fechamento não se repetem com dois cliques; o formulário com erro volta preenchido; um ticket com problema não trava os outros.
- **IA:** tenta de novo quando não consegue ler; a base do site não some quando a loja não responde.
- **Sorteios e leilões:** resultado esperado depois de uma queda, sem mensagens duplicadas; fim do laço que gastava processamento num servidor de onde o bot saiu.
- **Proteção e Lock-Unlock:** convite colocado ao editar a mensagem também conta; tentativas mais espaçadas.
- **Pedidos, prêmios e encomendas:** uma mensagem recusada sai em versão simples e a fila segue; compras antigas não tomam a vez das novas; os dados do cliente saem do aviso mesmo depois de uma falha.
- **E-mails e feedbacks:** uma mensagem que não abre não segura as outras; uma avaliação que não saiu volta só no servidor em que falhou.
- **Pedir estoque:** a mensagem antiga é apagada ao enviar outra; uma falha passageira não vira "conta apagada".
- **Datas:** um lugar só para o fuso horário.

## 3. Melhorias implementadas

- **Integração com a Rei dos Nitros:** reconhece o cliente pelo Discord ([detalhes](integracao-clientes.md)).
- Configurações por assunto, com fuso horário e com quem usa o `/entregar`.
- O menu de registros mostra todos os módulos (parava no 25º).
- Falhas passageiras da loja só viram aviso depois de três seguidas.

## 4. Funcionalidades aprimoradas

Tickets, Sistema de Compras, reembolsos e garantias, avaliações do site, códigos por e-mail, prêmios, encomendas, sorteios, leilões, Lock-Unlock, proteção, backup e Pedir estoque. Nenhum comando ou módulo foi removido.

## 5. Alterações na arquitetura

- `src/clientes/`: a API do site. O fluxo do ticket continua em `src/identificacao/`, sem um segundo sistema.
- `src/util/texto.ts`, `tempo.ts`, `baixar.ts` e `segredos.ts` no lugar de cópias repetidas em cerca de 50 arquivos.
- Código sem uso removido, TypeScript mais rígido, sem importações circulares, bibliotecas atualizadas.
- Testes dentro do repositório (`npm test`).

## 6. Melhorias de segurança

- As sete chaves coladas no painel ficam cifradas; as antigas foram convertidas ao ligar.
- Botões que o bot não reconhece são recusados. Vale a permissão do servidor, e não só a do canal.
- Downloads com limite de tamanho e sem acesso à rede interna.
- Na integração do site: a credencial nunca segue um redirecionamento nem vai para outro endereço; a resposta precisa ser do mesmo Discord ID; o e-mail fica escondido para a equipe e nunca vai para o disco nem para os registros.

## 7. Testes executados e resultados

- `npm test`: 30 suítes, todas certas. A da integração tem 277 conferências e cobre os 12 cenários pedidos.
- Suítes antigas, fora do repositório: 18 na rodada principal e 5 extras, todas certas.
- Integração: 27 erros colocados de propósito no código, todos acusados pelos testes.
- Tipos, importações circulares e segredos conferidos antes do envio.

**O que não foi testado:** todos esses testes usam um Discord, uma loja e uma API de mentira. A API do site nunca foi chamada (falta endereço, credencial e documentação), e nenhum ticket foi aberto no servidor real. Em produção, só foi conferido que o bot voltou, registrou os comandos e manteve os arquivos de dados.

## 8. Problemas que ainda precisam de atenção

- **API do site:** faltam a URL, a credencial, a página "Conectar Discord" e a documentação. Se o formato for diferente do [contrato](integracao-clientes.md), `src/clientes/api.ts` precisa de ajuste.
- **Imagens dos transcripts:** são links do Discord e somem quando o canal é apagado.
- **`data/cofre.chave`:** precisa ficar junto da pasta `data/`. Sem ela, as chaves cifradas têm de ser conectadas de novo.
- **Para a equipe conferir:** `BOT_SEGREDO` na Discloud; cargos e canal privado dos reembolsos e garantias; os termos da loja; quem enxerga o canal da Raspadinha (a chave Pix aparece inteira nele).
- Quem só tinha permissão em um canal precisa de um cargo em **Configurações → Cargos**.

## 9. Sugestões de próximas atualizações

1. Aviso do site para o bot quando alguém conecta o Discord ou recebe um pedido, para o cartão mudar sozinho.
2. Guardar as imagens dos tickets junto do transcript.
3. Cargo de cliente automático para quem conectou a conta.
4. Retomar a Loja de Pontos.
