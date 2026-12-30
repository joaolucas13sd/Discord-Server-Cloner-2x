# Saques dos afiliados: o que o site manda para o bot

O contrato do site, seguido pelo bot em `src/afiliados/saques*.ts`. O afiliado pede o saque no perfil dele; o site confere o saldo, reserva o valor e deixa um aviso para o bot. A equipe aprova, paga e registra pelo Discord ou pelo painel do site. O Pix é feito à mão, no banco: nem o site nem o bot movem dinheiro, e o saldo é sempre do site.

É a mesma conexão dos [afiliados](afiliados-site.md): mesmo endereço, mesmo `BOT_SEGREDO`, e a assinatura conferida nos dois sentidos. É **uma fila separada** de `afiliados/eventos`. O bot busca a cada 30 segundos.

## Rotas

| Rota | Corpo ou busca | Resposta |
|---|---|---|
| `POST /v1/bot/afiliados/saques/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }` |
| `POST /v1/bot/afiliados/saques/confirmar` | `{ "ids": ["afw_1"], "recusados": [{ "id": "afw_2", "motivo": "valor_invalido" }] }` | |
| `POST /v1/bot/afiliados/saques/status` | [a decisão da equipe](#a-decisão-da-equipe) | `{ "ok": true, "mudou": true, "saque": { ... } }` |
| `GET /v1/bot/afiliados/saques/ver` | `?id=SAQ-7K3M9QXT` | `{ "afiliado": { ... }, "saque": { ... } }` |

O bot confirma um aviso **só depois de a mensagem estar no canal**. Sem canal, ou com o canal aberto a outras pessoas, os avisos ficam no site, e a equipe é avisada nos registros. O mesmo aviso de novo não muda nada: cada `saque.id` tem uma mensagem só.

## O aviso

```json
{
  "id": "afw_SAQ-7K3M9QXT",
  "tipo": "affiliate.withdrawal.requested",
  "criado_em": "2026-12-30T03:04:28.000Z",
  "afiliado": { "id": "aff_Exemplo0001", "discord_id": "623456789012345678", "nome": "Afiliado Exemplo" },
  "saque": {
    "id": "SAQ-7K3M9QXT",
    "valor_centavos": 5000,
    "moeda": "BRL",
    "situacao": "aguardando_aprovacao",
    "solicitado_em": "2026-12-30T03:04:28.000Z",
    "aprovado_em": null,
    "pago_em": null,
    "rejeitado_em": null,
    "motivo": null,
    "pix": { "tipo": "email", "chave": "exemplo@exemplo.com", "escondida": "ex***@exemplo.com" }
  }
}
```

| Tipo | Quando | Chave Pix inteira |
|---|---|---|
| `affiliate.withdrawal.requested` | uma vez, quando o pedido é criado | sim, enquanto o saque está aberto |
| `affiliate.withdrawal.updated` | quando a equipe muda a situação pelo painel do site | não (`chave` vem `null`) |

- `pix.tipo`: `cpf`, `cnpj`, `email`, `telefone` ou `aleatoria`.
- `saque.situacao` é a de **agora**. Um pedido que esperou pode chegar já pago ou rejeitado: a mensagem sai assim, sem botões.
- O valor, o afiliado e a chave de um saque não mudam depois do pedido. Se vierem diferentes, o bot não troca nada e avisa a equipe.
- Motivos de recusa: `tipo_invalido`, `afiliado_invalido`, `discord_invalido`, `saque_invalido`, `valor_invalido`, `data_invalida` e `situacao_invalida`.

## As situações

| Situação | O que é | Botões no Discord |
|---|---|---|
| `aguardando_aprovacao` | o pedido chegou | **APROVAR SAQUE** e **REJEITAR SAQUE** |
| `aprovado` | a equipe aceitou. Ainda não foi pago | **PAGAMENTO REALIZADO** e **REJEITAR SAQUE** |
| `pago` | a equipe confirmou que fez o Pix | nenhum |
| `rejeitado` | a equipe recusou, com o motivo | nenhum |

`pago` e `rejeitado` não mudam mais.

## A decisão da equipe

```json
{
  "saque_id": "SAQ-7K3M9QXT",
  "situacao": "rejeitado",
  "motivo": "A chave Pix não é do titular da conta",
  "atendente": { "id": "223456789012345678", "nome": "Equipe" }
}
```

`motivo` tem até 300 letras, vai vazio fora da rejeição, e o afiliado o lê no site. O saque só muda no Discord depois do `ok` do site, e só se o `id`, a `situacao` e o `valor_centavos` da resposta forem os deste saque.

| Resposta | O que o bot faz |
|---|---|
| `mudou: false` na primeira vez | alguém fez o mesmo no painel do site antes. Se era o pagamento, avisa para conferir se o Pix não foi feito duas vezes |
| 404 `saque_nao_encontrado` | avisa quem clicou |
| 400 | mostra o motivo e não repete |
| 409 `situacao` | consulta o saque e atualiza a mensagem |
| 409 `saldo` | mostra a mensagem do site e lembra que dá para rejeitar |
| 409 `ocupado`, 429, 5xx, sem resposta ou com a assinatura errada | tenta de novo sozinho, cada vez com mais espera |

## A chave Pix

- Aparece inteira só na mensagem do canal privado, e só enquanto o saque está em aberto. Depois, fica a `escondida`.
- **Nunca é gravada**: nem no banco, nem cifrada. Fica na memória, e depois de um reinício o bot consulta `ver`.
- Não vai para registro, histórico, DM nem mensagem de erro, e não volta para o site.

## Para conferir

1. Um saque de teste no site: a mensagem aparece no canal em menos de 1 minuto.
2. **APROVAR SAQUE:** o painel do site mostra `aprovado`, e o afiliado recebe a DM.
3. **PAGAMENTO REALIZADO:** o painel mostra `pago`, e a chave some da mensagem.
4. Outro saque, com **REJEITAR SAQUE:** o valor volta para o saldo do afiliado, e ele lê o motivo no site e na DM.
5. Uma mudança feita no painel do site: a mensagem do Discord muda junto.
