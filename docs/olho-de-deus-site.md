# Olho de Deus: o que o site manda para o bot

O módulo Olho de Deus do site vigia as páginas e as funções dele. O bot recebe o resultado e mostra na mesma central em que mostra os problemas do próprio bot (`src/olho/`). É a mesma conexão da [administração de streamings](streamings-site.md) e dos [presentes](presentes-site.md): mesmo endereço, mesma assinatura das rotas `/v1/bot/...` e mesmo `BOT_SEGREDO`. Não precisa de segredo novo nem de URL no bot.

O bot busca uma vez por minuto. O site só guarda os avisos numa fila até o bot confirmar.

## Rotas que o site precisa ter

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/bot/olho-de-deus/eventos/pegar` | `{ "limite": 10 }` | `{ "eventos": [ ... ] }`, até 10, do mais antigo ao mais novo |
| `POST /v1/bot/olho-de-deus/eventos/confirmar` | `{ "ids": ["odd_..."], "recusados": [{ "id": "odd_...", "motivo": "formato" }] }` | `{ "confirmados": 1, "recusados": 1 }` |
| `GET /v1/bot/olho-de-deus/saude` | | `{ "pendentes": 0, "recusados": 0 }` |

- Buscar não tira da fila: o aviso volta até ser confirmado ou recusado.
- O bot confirma depois de gravar no disco.
- `ids` e `recusados` vêm sempre, e um pode estar vazio.
- Enquanto o site não tiver as rotas (`404`), o bot diz isso no painel, mostra o site como "sem auditoria" e tenta de novo a cada 10 minutos.

## Um problema

Mande na hora em que o site percebe, e de novo cada vez que ele se repetir.

```json
{
  "id": "odd_42dae0f28bd3406b87675cce40c750c6",
  "versao": 1,
  "tipo": "PROBLEMA",
  "criado_em": "2026-12-25T02:10:05.000Z",
  "problema": {
    "id": "checkout-pagamento",
    "area": "Checkout",
    "descricao": "O botão de pagar não responde",
    "gravidade": "CRITICO",
    "detectado_em": "2026-12-25T02:10:00.000Z",
    "origem": "Auditoria da página /checkout",
    "causas": ["A função de pagamento respondeu erro 500 nas 3 tentativas"],
    "solucoes": ["Ver o log do Worker de pagamentos nesse horário"]
  }
}
```

| Campo | Regra |
|---|---|
| `id` | único por aviso, até 60 letras, números, `_` ou `-`. Um `id` repetido não conta duas vezes |
| `problema.id` | **sempre o mesmo para o mesmo problema** (mesmas regras de `id`). É por ele que o bot soma na ocorrência aberta em vez de criar outra |
| `area`, `descricao` | obrigatórias, até 100 e 500 caracteres |
| `gravidade` | `CRITICO`, `ALTO`, `MEDIO` ou `BAIXO` |
| `detectado_em` | obrigatória, em UTC (o bot mostra em horário de Brasília), dos últimos 30 dias |
| `origem` | pode ser `null`. Onde foi visto |
| `causas`, `solucoes` | até 5 frases de 200 caracteres cada. Só o que o site comprovou. Vazias, o bot escreve que o site não informou |

Não mande e-mail, telefone, CPF, tokens nem links com dados de cliente. O bot ainda apaga o que reconhecer, mas a proteção começa no site.

## Um problema resolvido

```json
{ "id": "odd_...", "versao": 1, "tipo": "RESOLVIDO", "criado_em": "...", "problema": { "id": "checkout-pagamento", "resolvido_em": "2026-12-25T02:40:00.000Z", "como": "O pagamento de teste interno voltou a responder" } }
```

O bot fecha a ocorrência, calcula o tempo parado (de `detectado_em` até `resolvido_em`) e avisa em `✅・sistemas-restaurados`. `como` pode ser `null`. Um `resolvido_em` mais velho que o último `PROBLEMA` do mesmo `problema.id` é ignorado: ele já voltou a acontecer.

## A auditoria de cada hora

```json
{ "id": "odd_...", "versao": 1, "tipo": "AUDITORIA", "criado_em": "...", "auditoria": { "em": "2026-12-25T03:00:00.000Z", "proxima_em": "2026-12-25T04:00:00.000Z", "paginas": 14, "funcionalidades": 32, "problemas": 0 } }
```

- Os números são os reais da auditoria. Um que o site não tem vai como `null`, e o relatório diz "o site não informou".
- O relatório geral só diz **TODOS OS SISTEMAS OPERACIONAIS** se a última auditoria do site tem menos de 2 horas e não há problema aberto de nenhum lado.
- Depois de receber a primeira, o bot avisa se ficar mais de 2 horas sem outra.

## Motivos de recusa

| Motivo | O que está errado |
|---|---|
| `tipo_invalido` | outro `tipo` |
| `formato` | falta o bloco `auditoria` |
| `problema_invalido` | falta `problema.id`, `area` ou `descricao`, ou o `id` tem outros caracteres |
| `gravidade_invalida` | não é uma das quatro |
| `data_invalida` | falta a data, ela não é uma data, está no futuro ou tem mais de 30 dias |
| `numero_invalido` | `paginas`, `funcionalidades` ou `problemas` não é um inteiro de 0 em diante nem `null` |

Depois de corrigir, mande de novo com outro `id`.
