# Saques dos afiliados: o que o site manda para o bot

Pedido para o chat do site. O bot já segue este documento (`src/afiliados/saques*.ts`): cada saque que um afiliado pede no site vira uma mensagem num canal privado do Discord, e a equipe aprova, registra o pagamento ou rejeita por lá.

É a mesma conexão dos [afiliados](afiliados-site.md): mesmo endereço, mesmo `BOT_SEGREDO`, mesma assinatura, e o bot é quem busca, a cada 30 segundos. Nada de URL do bot nem de segredo novo. Enquanto estas rotas não existirem, o painel do bot avisa e confere de novo a cada 10 minutos.

**O saldo é do site.** O bot não guarda saldo, não calcula nada e não faz Pix. Ele conta o que a equipe decidiu, e só diz que valeu quando o site confirma.

## O que fazer no site

1. Quando um afiliado pedir um saque, **reservar o valor** do saldo dele e pôr um aviso `affiliate.withdrawal.requested` na fila, na mesma transação.
2. Criar as quatro rotas abaixo e **assinar as respostas** delas, como na [fila de Nitro](fila-de-nitro-site.md#as-respostas-também-são-assinadas).
3. Mexer no saldo junto com a situação, na mesma transação (ver [as situações](#as-situações)).
4. Se a equipe também decidir pelo painel do site, ou se o afiliado puder cancelar, pôr um aviso `affiliate.withdrawal.updated`. Uma mudança feita pelo bot não precisa de aviso.
5. Mandar o `discord_id` da conta que o afiliado **conectou** no site, nunca um que ele digitou.
6. Não aceitar a mesma decisão duas vezes: ver [a decisão da equipe](#a-decisão-da-equipe).

## Rotas

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/afiliados/saques/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/afiliados/saques/eventos/confirmar` | `{ "ids": ["asv_1"], "recusados": [{ "id": "asv_2", "motivo": "valor_invalido" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/afiliados/saques/saude` | | `{ "pendentes": 0, "recusados": 0 }` |
| `POST /v1/bot/afiliados/saques/status` | [a decisão da equipe](#a-decisão-da-equipe) | o saque, como ficou |

As regras de pegar, confirmar e recusar são as dos [afiliados](afiliados-site.md#rotas). É uma fila separada: um saque não aparece em `afiliados/eventos/pegar`.

## O pedido de saque

```json
{
  "id": "asv_01HXYZ",
  "tipo": "affiliate.withdrawal.requested",
  "criado_em": "2026-12-30T12:00:01.000Z",
  "afiliado": { "id": "afi_123", "discord_id": "123456789012345678", "nome": "Lorena" },
  "saque": {
    "id": "SAQ10250",
    "valor_centavos": 15000,
    "moeda": "BRL",
    "pix": { "tipo": "email", "chave": "lorena@exemplo.com" },
    "solicitado_em": "2026-12-30T12:00:00.000Z"
  }
}
```

| Campo | Obrigatório | O que é |
|---|---|---|
| `id` | sim | o ID do aviso |
| `tipo` | sim | `affiliate.withdrawal.requested` ou `affiliate.withdrawal.updated` |
| `afiliado.id` | sim | o ID dele no site, o mesmo das vendas |
| `afiliado.discord_id` | não | a conta conectada. Sem ela, o saque aparece para a equipe, mas a DM não sai |
| `afiliado.nome` | não | o nome dele |
| `saque.id` | sim | o ID do saque, sem o `#`: letras, números, `_` e `-`, até 60. É ele que evita mensagem repetida |
| `saque.valor_centavos` | sim | quanto a equipe deve transferir. Inteiro, maior que zero |
| `saque.moeda` | não | `BRL`, se não vier |
| `saque.pix.tipo` | no pedido | `cpf`, `cnpj`, `email`, `telefone` ou `aleatoria` |
| `saque.pix.chave` | no pedido | a chave, como o afiliado cadastrou |
| `saque.solicitado_em` | sim | quando ele pediu |

O valor, o afiliado e a chave de um saque **não mudam** depois do pedido. Se vierem diferentes, o bot não troca nada e avisa a equipe. Para mudar, cancele o saque e crie outro.

Motivos de recusa: `tipo_invalido`, `afiliado_invalido`, `discord_invalido`, `saque_invalido`, `valor_invalido`, `chave_invalida`, `data_invalida` e `situacao_invalida`.

## Uma mudança feita no site

O mesmo aviso, com o que aconteceu. A chave Pix não precisa vir de novo.

```json
{
  "id": "asv_01HXZ0",
  "tipo": "affiliate.withdrawal.updated",
  "criado_em": "2026-12-30T13:00:01.000Z",
  "afiliado": { "id": "afi_123", "discord_id": "123456789012345678", "nome": "Lorena" },
  "saque": {
    "id": "SAQ10250",
    "valor_centavos": 15000,
    "moeda": "BRL",
    "solicitado_em": "2026-12-30T12:00:00.000Z",
    "situacao": "rejeitado",
    "atualizado_em": "2026-12-30T13:00:00.000Z",
    "motivo": "A chave Pix não é do titular da conta",
    "saldo_devolvido_centavos": 15000,
    "responsavel": { "discord_id": null, "nome": "Equipe do site" }
  }
}
```

`situacao` e `atualizado_em` são obrigatórios. `motivo` vai na DM do afiliado quando a situação é `rejeitado`. `responsavel` é opcional.

## As situações

| Situação | O que é | De onde vem | O saldo |
|---|---|---|---|
| `aguardando` | o pedido chegou | | o valor fica reservado |
| `aprovado` | a equipe aceitou. **Ainda não foi pago** | `aguardando` | continua reservado |
| `pago` | a equipe confirmou que fez o Pix | `aprovado` (no painel do site, também `aguardando`) | o reservado é gasto |
| `rejeitado` | a equipe recusou, com o motivo | `aguardando` ou `aprovado` | o reservado volta para o disponível, uma vez só |
| `cancelado` | só o site usa: o afiliado desistiu, por exemplo | `aguardando` ou `aprovado` | o reservado volta para o disponível, uma vez só |

`pago`, `rejeitado` e `cancelado` não mudam mais.

## A decisão da equipe

```json
{
  "id": "asq_5f0c7f7e-3a53-4d0c-9d43-0a4a4a0a5a11",
  "saque_id": "SAQ10250",
  "situacao": "rejeitado",
  "anterior": "aguardando",
  "valor_centavos": 15000,
  "moeda": "BRL",
  "motivo": "A chave Pix não é do titular da conta",
  "em": "2026-12-30T13:00:00.000Z",
  "responsavel": { "discord_id": "223456789012345678", "nome": "Breno" }
}
```

O site confere o ID, o valor e a situação atual, muda a situação e o saldo, e responde `200` com o saque como ficou:

```json
{ "saque": { "id": "SAQ10250", "situacao": "rejeitado", "valor_centavos": 15000, "saldo_devolvido_centavos": 15000 } }
```

- **`id` é o ID da decisão.** Se a resposta se perder, o bot manda de novo com o mesmo `id`: responda a mesma coisa, sem mexer no saldo outra vez.
- **`saldo_devolvido_centavos`** é quanto voltou para o disponível. Precisa vir em `rejeitado`; sem ele, o bot avisa a equipe que a devolução não foi confirmada.
- `situacao` é `aprovado`, `pago` ou `rejeitado`. `motivo` só vem na rejeição.
- O bot só aceita a resposta se o `id`, a `situacao` e o `valor_centavos` forem os que ele mandou.
- **Recusar:** `404` com `saque_nao_encontrado`; `409` com `situacao_invalida` (o saque já mudou) ou `valor_diferente`. O bot mostra a `mensagem` para a equipe e não insiste. Sempre com `erro` e `mensagem`.
- Qualquer outro erro, ou nenhuma resposta: o bot insiste até o site responder. Enquanto isso, o saque não muda no Discord.

## A chave Pix

- No Discord, a chave aparece inteira só na mensagem do canal privado, e só enquanto o saque está em aberto.
- O bot a guarda cifrada e a apaga quando o saque termina. Ela não vai para registro, DM nem mensagem de erro, e não volta para o site.
- Não ponha a chave em `motivo`, `nome` nem `mensagem`.
- Não mande CPF, e-mail ou telefone do afiliado fora de `pix.chave`.

## Para conferir

1. Um saque de teste no site: o valor sai do disponível, e a mensagem aparece no canal em menos de 1 minuto.
2. O mesmo aviso de novo: não aparece outra mensagem.
3. **APROVAR SAQUE:** o site mostra `aprovado`, o saldo continua reservado, e o afiliado recebe a DM.
4. **PAGAMENTO REALIZADO:** o site mostra `pago`, e o reservado é gasto.
5. Outro saque, com **REJEITAR SAQUE:** o valor volta para o disponível, uma vez só, e a DM leva o motivo.
6. A mesma decisão duas vezes, com o mesmo `id`: o saldo não muda de novo.
7. Uma resposta sem assinatura, ou com a assinatura errada: nada muda no Discord.
