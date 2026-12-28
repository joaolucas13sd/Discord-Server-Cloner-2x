# Níveis de clientes: o que o site manda para o bot

O contrato entre o site e o bot (`src/niveis/`). O site respondeu em 28/12/2026 que segue este documento; o que ele acrescentou está em "O que o site acrescentou". Se a rota não existir, o bot soma as compras aprovadas pela API de clientes (`docs/integracao-clientes.md`), e a posição no ranking é contada só entre os clientes com o Discord vinculado.

## O que não muda

- As rotas `clientes/eventos/pegar`, `clientes/eventos/confirmar`, `clientes/consultar`, `clientes/elegiveis` e `clientes/saude` seguem iguais. São elas que avisam o bot de compra aprovada, estorno, cancelamento e vínculo.
- O mesmo serviço, o mesmo segredo e a mesma assinatura. Não crie outro.

## A rota nova

`GET /v1/bot/clientes/perfil?discord_id=...`

O pedido vem assinado como os outros. **A resposta também precisa sair assinada**, igual às de `afiliados/perfil`: `webhook-id` do pedido, `webhook-timestamp` e `webhook-signature` sobre `id.momento.corpo`. Sem a assinatura certa, o bot não usa os números.

```json
{
  "perfil": {
    "discord_id": "123456789012345678",
    "nome": "Lorena",
    "moeda": "BRL",
    "total_gasto_centavos": 68450,
    "compras_total": 14,
    "maior_compra_centavos": 18990,
    "posicao_geral": 12,
    "posicao_mensal": 4,
    "total_mes_centavos": 21980,
    "mes": "2026-12"
  }
}
```

| Campo | O que é |
|---|---|
| `discord_id` | O mesmo do pedido. Se vier outro, o bot recusa a resposta |
| `nome` | O nome no cadastro, ou `null`. Só a equipe vê |
| `total_gasto_centavos` | A soma das compras válidas, em centavos inteiros. É ela que decide o nível |
| `compras_total` | Quantas compras válidas |
| `maior_compra_centavos` | A maior delas, ou `null` |
| `posicao_geral`, `posicao_mensal` | A posição entre todos os clientes do site, começando em 1, ou `null` sem compra no período |
| `total_mes_centavos` | O gasto no mês atual, pelo horário de Brasília |

Quando o Discord não está ligado a nenhuma conta, responda `200` com `{ "perfil": null }`. O `404` quer dizer que a rota ainda não existe, menos o de erro `carga` (veja abaixo).

## O que conta como compra válida

- Conta: pagamento aprovado, com valor maior que zero. Num reembolso parcial, só o que ficou pago.
- Não conta: pendente, cancelada, reembolsada, estornada (chargeback) ou de graça.
- Os números precisam já incluir a compra quando o aviso dela sair em `clientes/eventos/pegar`.

## Privacidade

- Não mande e-mail, telefone, CPF, chave Pix nem o que foi comprado.
- Não mande dados de outros clientes para explicar o ranking.

## O que o site acrescentou

- **`404` com o erro `carga`:** o site ainda está lendo as compras antigas, nos primeiros minutos depois da instalação. O bot não usa outra conta no lugar: espera e pergunta de novo.
- **Aviso `CLIENTE_CARGO_ALTERADO`** em `clientes/eventos/pegar`, confirmado como os outros. Traz `cargo.anterior`, `cargo.novo`, `cargo.sentido` e `cargo.motivo` (`compra_aprovada`, `compra_estornada`, `compras_vinculadas`, `compras_desvinculadas`, `corrigido_pela_equipe` ou `primeira_carga`). Para o bot ele só diz "confira esta pessoa": o nível sai do total do perfil e dos valores do painel.
- **`primeira_carga`:** um aviso para cada conta vinculada que já tem nível. Essas pessoas recebem o cargo sem DM, e as compras novas passam na frente delas.
- **Reembolso parcial:** a loja não informa o valor devolvido. A compra conta inteira até a equipe corrigir no painel do site.
- **Campos extras do perfil** (`conta_id`, `usuario`, `avatar`, `cargo_atual`, `proximo_cargo`, `progresso_percentual`, `cargos_desbloqueados` e `atualizado_em`): o bot não usa.
- **Ícones dos sete níveis** em `/api/vip/icones/1/`: o bot não baixa nada de lá, porque o `/perfil` já leva a mesma arte em `assets/clientes/`.
