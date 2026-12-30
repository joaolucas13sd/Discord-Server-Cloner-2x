# Afiliados: o que o site manda para o bot

Pedido para o chat do site, que em 28/12/2026 respondeu que segue este documento sem mudanças. O bot já segue este documento (`src/afiliados/`): cada venda aprovada de um afiliado vira uma DM para ele, com a comissão, e o botão **VER PERFIL** desenha a imagem com os números de agora.

Enquanto o site não tiver estas rotas, o painel do bot avisa e tenta de novo a cada 10 minutos. Nada é inventado no lugar.

É a mesma conexão das outras filas: mesmo endereço, mesmo `BOT_SEGREDO` e a mesma assinatura das rotas `/v1/bot/...`. Nada de URL do bot nem de segredo novo: é o bot que busca, a cada 30 segundos.

Os saques têm o próprio documento: [saques-site.md](saques-site.md).

## O que fazer no site

1. Quando uma venda feita pelo link de um afiliado for **aprovada**, pôr um aviso `affiliate.sale.approved` na fila. Um aviso por venda, só depois do pagamento confirmado.
2. Quando essa venda for cancelada, reembolsada ou contestada, pôr um aviso `affiliate.sale.reversed`.
3. Criar as quatro rotas abaixo e **assinar as respostas** delas, como na [fila de Nitro](fila-de-nitro-site.md#as-respostas-também-são-assinadas).
4. Calcular os totais e as posições no site. O bot só mostra o que recebe: não soma as vendas nem monta o ranking.
5. Mandar o `discord_id` da conta que o afiliado **conectou** no site, nunca um que ele digitou.

## Rotas

| Rota | Corpo ou busca | Resposta |
|---|---|---|
| `POST /v1/bot/afiliados/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/afiliados/eventos/confirmar` | `{ "ids": ["afe_1"], "recusados": [{ "id": "afe_2", "motivo": "valor_invalido" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/afiliados/saude` | | `{ "pendentes": 0, "recusados": 0 }` |
| `GET /v1/bot/afiliados/perfil` | `?discord_id=...` ou `?afiliado_id=...` | [os números de um afiliado](#os-números-de-um-afiliado) |

- Pegar não tira da fila: o aviso volta até ser confirmado ou recusado.
- O bot confirma só depois de gravar no disco. Um `id` desconhecido ou já confirmado não é erro.
- Recusado não volta a ser mandado: guarde com o motivo. Depois de corrigir, mande de novo com outro `id`.
- Erros como nas outras rotas: `{ "erro": "...", "mensagem": "..." }`.

## Os avisos

```json
{
  "id": "afe_01HXYZ",
  "tipo": "affiliate.sale.approved",
  "criado_em": "2026-12-28T17:05:00.000Z",
  "afiliado": { "id": "afi_123", "discord_id": "123456789012345678", "nome": "Lorena" },
  "venda": {
    "id": "ord_abc123",
    "valor_centavos": 10000,
    "comissao_centavos": 1500,
    "moeda": "BRL",
    "produto": "Discord Nitro 1 mês",
    "aprovada_em": "2026-12-28T17:04:58.000Z"
  }
}
```

| Campo | Obrigatório | O que é |
|---|---|---|
| `id` | sim | o ID do aviso |
| `tipo` | sim | `affiliate.sale.approved` ou `affiliate.sale.reversed` |
| `afiliado.id` | sim | o ID dele no site, sempre o mesmo: letras, números, `_` e `-`, até 60 |
| `afiliado.discord_id` | não | a conta conectada. Sem ela, a venda é registrada, mas a DM não sai |
| `afiliado.nome` | não | o nome que aparece na DM e na imagem. Sem ele, uso o do Discord |
| `venda.id` | sim | o ID da venda. É ele que evita DM repetida: **o mesmo na aprovação e no estorno** |
| `venda.valor_centavos` | não | quanto a venda somou ao faturamento dele |
| `venda.comissao_centavos` | sim | a comissão desta venda |
| `venda.moeda` | não | `BRL`, se não vier |
| `venda.produto` | não | só aparece nos registros da equipe |
| `venda.aprovada_em` | na aprovação | a data da aprovação |
| `venda.estornada_em` | no estorno | a data do estorno |

O estorno repete os outros campos, com os valores originais (positivos). Não mande nada de quem comprou: nome, e-mail, telefone ou CPF.

Motivos de recusa: `tipo_invalido`, `afiliado_invalido`, `discord_invalido`, `venda_invalida`, `valor_invalido` e `data_invalida`.

Uma venda aprovada há mais de 3 dias é guardada sem DM, para um acúmulo antigo não encher a DM de ninguém.

## Os números de um afiliado

O bot pergunta logo depois de cada venda ou estorno, e a cada toque em **VER PERFIL**. Por isso, os números precisam já incluir a venda **antes** de o aviso entrar na fila.

```json
{
  "perfil": {
    "afiliado_id": "afi_123",
    "discord_id": "123456789012345678",
    "nome": "Lorena",
    "moeda": "BRL",
    "faturamento_total_centavos": 1625000,
    "vendas_total": 187,
    "maior_comissao_centavos": 48000,
    "posicao_geral": 12,
    "posicao_mensal": 3,
    "faturamento_mes_centavos": 312050,
    "nivel_id": "ouro"
  },
  "niveis": [
    { "id": "bronze", "nome": "Afiliado Bronze", "minimo_centavos": 0 },
    { "id": "ouro", "nome": "Afiliado Ouro", "minimo_centavos": 1000000 }
  ]
}
```

| Campo | Na imagem | O que é |
|---|---|---|
| `faturamento_total_centavos` | TOTAL | a soma das vendas aprovadas dele, sem as estornadas |
| `vendas_total` | VENDAS | quantas vendas aprovadas |
| `maior_comissao_centavos` | MAIOR TRANSAÇÃO | a maior comissão de uma venda só; `null` se não há nenhuma |
| `posicao_geral` | RANK | a posição por faturamento total; `null` se ele não está no ranking |
| `posicao_mensal` | RANK MENSAL | a posição por faturamento do mês; `null` se não vendeu no mês |
| `faturamento_mes_centavos` | TOTAL MENSAL | o faturamento do mês atual, pelo horário de Brasília |
| `nivel_id` | cargo | opcional: o cargo dele. Sem ele, vale o do faturamento total |

- **`niveis` é opcional.** Se vier, precisa vir inteira (até 12): os nomes e os valores passam a mudar só no site, e no bot a equipe escolhe apenas o cargo do Discord de cada um. Sem ela, vale a lista do painel do bot.
- **`perfil.recompensas` é opcional:** `[{ "meta_centavos": 250000, "desbloqueada": true }]`, a lista inteira (até 24), sem metas repetidas. Se vier, as metas passam a mudar só no site: as placas da imagem, a linha de progresso e a DM de recompensa seguem ela. Aberta é a meta que o faturamento total alcançou. Sem ela, valem as oito de fábrica (R$ 2.500 a R$ 10.000.000).
- Quem não é afiliado, está suspenso, ainda não foi aprovado ou desconectou o Discord: `{ "perfil": null }`, com `200`.
- Responda **sempre de um afiliado só**, o que foi pedido. O bot confere se o ID da resposta é o do pedido e, se não for, não usa nada.
- Nunca mande os dados dos outros afiliados para explicar o ranking.

## Para conferir

1. Uma venda aprovada de teste, com o seu próprio Discord conectado como afiliado: a DM chega em menos de 1 minuto (ou até 90 segundos depois, se o site esperar a comissão exata da loja).
2. O mesmo aviso de novo, e outro `id` com a mesma `venda.id`: não chega outra DM.
3. **VER PERFIL**: a imagem mostra os mesmos números de `/account/affiliate`.
4. O estorno da venda: os números voltam, sem DM.
5. Uma resposta sem assinatura, ou com a assinatura errada: o painel do bot mostra o problema, e nada é usado.
