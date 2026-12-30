# Alertas de estoque esgotado

Fica em `/painel` → **Configurações** → **Estoque esgotado**. O estoque continua sendo o da Ereemby: o bot não guarda outro, só a última quantidade que viu de cada item.

## Ligar

1. O **dono do bot** toca em **Ligar**. O bot cria o canal privado `📦・logs-estoque` (ou usa o que você escolher) e lê o estoque de tudo.
2. O que já estava em zero **não** gera alerta: aparece em **Esgotados agora**.
3. Escolha quem é marcado: @everyone (vem ligado, e no canal privado só chega a quem vê o canal), um cargo, os dois ou ninguém.

## Permissões da chave da loja

A chave é criada no painel da Ereemby e trocada em `/painel` → **Produtos** → **Chave da loja**.

| Permissão | Para quê | Sem ela |
| --- | --- | --- |
| `products:read` | ler os produtos e o estoque | não funciona |
| `orders:read` | olhar o item logo depois de uma venda | o alerta depende dos avisos da loja |
| `webhooks:read` e `stock:read` | ler os avisos de esgotado da própria loja | o bot usa as vendas e a conferência geral |
| `products:write` | mudar a quantidade em itens de entrega manual | o botão avisa que falta |
| `stock:write` | adicionar unidades em itens de entrega automática | o botão avisa que falta |

## Como um esgotamento é achado

Três fontes dizem ao bot qual item olhar, e nenhuma vira alerta sozinha: o bot lê aquele item na loja, e é essa leitura que vale.

- **Os avisos da loja** (`stock_level.depleted`), a cada minuto. A loja guarda 30 dias, então o que acabou com o bot desligado sai quando ele volta.
- **As vendas pagas**, assim que aparecem, e de novo 3 minutos depois.
- **A conferência geral**, a cada 10 minutos. A lista completa das variações é relida de hora em hora: um estoque zerado **à mão** no painel da loja pode levar até cerca de uma hora para aparecer.

O alerta sai na passagem de "tem" para "zero". Se o item foi reposto e acabou de novo entre duas leituras, o alerta novo sai com **Estoque anterior: Não informado pela loja**. Itens sem limite de estoque ou desativados não são vigiados.

## Editar estoque

O que o botão pede depende da entrega do item na loja:

- **Entrega manual** (ou texto igual para todos, com limite): a nova quantidade total, de 0 a 1.000.000.
- **Entrega automática**: cada unidade é o conteúdo que o comprador recebe, então a loja não aceita só um número. O bot pede o conteúdo, uma unidade por linha ou num `.txt`, até 500 de uma vez, e elas entram no fim da fila de entrega. Linhas repetidas ficam de fora, a não ser que você peça. Para tirar unidades, use o painel da Ereemby.

O conteúdo fica só na memória até a confirmação (15 minutos no máximo). Ele não aparece em tela, registro, canal nem arquivo do bot.

Se a loja não responder na hora de gravar, **Tentar de novo** não duplica as unidades.
