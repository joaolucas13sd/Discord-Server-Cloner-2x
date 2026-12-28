# Integração com a Rei dos Nitros (clientes pelo Discord)

Quem liga o Discord à conta do site é reconhecido ao abrir o ticket: o bot pergunta ao site, pelo **Discord ID**, quem é o cliente e o que ele comprou. O cliente escolhe a compra e não informa e-mail nem código.

Faz parte do [Sistema de Compras](identificacao-de-compras.md): o cartão, o nome do canal, o resumo da IA e os reembolsos são os mesmos.

## O que falta para ligar em produção

A documentação oficial da API do site ainda não foi entregue. O bot foi feito com os endpoints planejados e o formato descrito abaixo. O projeto do site precisa entregar:

1. a **URL da API** (`https://…`, sem `/api` no fim);
2. a **credencial** de integração do bot;
3. a **página oficial** em que o cliente entra na conta e conecta o Discord;
4. as respostas no formato abaixo, ou a documentação real, para ajustar `src/clientes/api.ts`.

O login OAuth2 e o Client Secret ficam **só no site**. O bot nunca recebe nem pede o Client Secret.

## Ligar

1. Na hospedagem, em variáveis de ambiente:

   ```
   RDN_API_URL=https://seusite.com.br
   RDN_API_KEY=a-credencial
   ```

   Também dá para colar em **/painel → Configurações → Rei dos Nitros → Conexão** (só o dono do bot; a credencial fica cifrada). O `.env` vale mais que o painel.
2. Em **Conexão**, preencha a página **Conectar Discord**.
3. **Testar** faz uma consulta de verdade com o seu Discord ID.
4. **Ligar**. A integração vale para um servidor só: os outros não consultam os clientes.
5. Deixe ligados o **Sistema de Compras** e, em **Tickets → painel → opção**, a **Identificação da compra**.

O próprio painel lista o que ainda falta.

## Contrato que o bot espera do site

Só `GET`, por https, com:

```
Authorization: Bearer <RDN_API_KEY>
Accept: application/json
```

### `GET /api/integrations/discord/customers/{discord_id}`

```json
{
  "customer": {
    "discord_id": "123456789012345678",
    "name": "Nome do cliente",
    "email": "cliente@exemplo.com",
    "connected_at": "2026-01-10T12:00:00Z"
  }
}
```

`discord_id` é obrigatório e tem de ser o mesmo que foi pedido: se vier outro, o bot ignora a resposta.

**Discord sem conta ligada:** `404` com corpo **JSON** (ex.: `{"error":"not_found"}`), ou `200` com `{"linked": false}`. Um `404` em HTML é tratado como endereço errado. Um `404` cujo código de erro fala em rota (`rota`, `route`, `endpoint`…) também: use outro código para o cliente sem conta.

### `GET /api/integrations/discord/customers/{discord_id}/orders`

```json
{
  "orders": [
    {
      "id": "ord_abc123",
      "number": "1001",
      "created_at": "2026-01-12T15:30:00Z",
      "payment_status": "paid",
      "delivery_status": "delivered",
      "delivered_at": "2026-01-12T15:31:00Z",
      "total_cents": 1799,
      "items": [
        {
          "id": "li_1",
          "product_id": "prod_1",
          "name": "NitroX 3 Meses",
          "quantity": 1,
          "unit_price_cents": 1799,
          "total_cents": 1799,
          "delivery_status": "delivered",
          "delivered_at": "2026-01-12T15:31:00Z"
        }
      ]
    }
  ],
  "next_cursor": null
}
```

| Campo | Regra |
|---|---|
| `id`, `created_at`, `payment_status`, `total_cents` | Obrigatórios. Sem um deles, o pedido não aparece e o bot registra uma **Falha de sincronização** |
| `id` | Letras, números e `_ - . : #`, até 80. **Se for o ID da Ereemby (`ord_…`)**, o bot também confere na loja e a equipe pode ver o produto entregue |
| `number` | O número que o cliente vê. Opcional |
| `payment_status` | `pending`, `paid`, `canceled`, `refunded`, `expired` |
| `delivery_status` | `pending`, `partially_delivered`, `delivered`. Qualquer outro valor conta como **não entregue** |
| Valores | Em centavos, números inteiros |
| Datas | ISO 8601 |
| `next_cursor` | Se houver mais pedidos, o bot repete a chamada com `?cursor=…` (até 20 páginas) |

Os pedidos precisam ser só daquele cliente. Se cada um trouxer `discord_id`, o bot confere.

### Erros

| Resposta | O que o bot faz |
|---|---|
| `401`, `403` | Registra **Erro de autenticação** e não insiste |
| `429` | Espera o tempo do `Retry-After` (sem ele, 30 segundos) |
| `5xx`, sem resposta, resposta cortada | Tenta de novo até o número de tentativas do painel, com esperas crescentes. Se não adiantar, dá uma pausa de 20 segundos |
| `3xx` | Não segue: a credencial iria junto |

## No ticket

| Situação | O que aparece |
|---|---|
| Conta ligada, com compras | As compras (número, produto, data, valor, entrega) e o menu para escolher |
| Conta ligada, sem compras | Pede o e-mail da compra, se der para confirmar por e-mail; senão, segue com a equipe |
| Conta não ligada | O e-mail já confirmado antes, se houver. Senão, **CONECTE SUA CONTA RDN**, com **Conectar Discord** e **Já conectei** |
| API fora do ar | O ticket abre de qualquer jeito. Conforme o painel: usa a última consulta (até 12 horas) ou o e-mail da compra, ou segue direto com a equipe |

Ao escolher, o bot confere a compra **naquela hora**. Se ninguém responder, ele avisa em vez de afirmar um status antigo. O bot nunca tenta reconhecer alguém pelo nome de usuário.

## Equipe

- **Consultar (equipe)**, no cartão do ticket: nome, Discord, e-mail, totais, produtos, histórico e a compra do ticket, só para quem clicou. O menu **Usar uma compra neste ticket** escolhe pelo cliente.
- **/cliente** `pessoa` ou `id`: a mesma consulta em qualquer canal. Só para quem configura o Sistema de Compras e para os cargos escolhidos em **Sistema de Compras → Cargos**.
- Quem só atende tickets consulta apenas o dono do ticket em que está.
- O e-mail inteiro aparece só para administradores; para os outros, `cl•••@e•••.com`.

## Registros

Em **Registros → Integração com a Rei dos Nitros**, cada um com seu canal: cliente identificado, sem vinculação, consultado pela equipe, falha na API, erro de autenticação, falha de sincronização, conexão e ajustes, e comunicação com a API (desligado de fábrica). A **compra selecionada** fica nos registros do Sistema de Compras.

A mesma falha entra uma vez a cada 10 minutos. A credencial e o e-mail nunca aparecem.

## Dados

As respostas do site ficam só na memória, pelo tempo do cache (de 1 a 60 minutos), e somem ao reiniciar. No ticket, ficam guardados o nome, o valor, a data, o número e a entrega das compras, como já era. O cadastro e o e-mail do cliente não vão para o disco.
