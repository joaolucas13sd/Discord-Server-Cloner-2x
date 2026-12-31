# Prêmios: Raspadinha Pix e Roleta Robux

Tudo fica em `/painel` → **Configurações** → **Prêmios**.

## Ligar pela primeira vez

1. **Escolher o servidor.** O dono do bot toca em **Usar neste servidor**. Os dados dos clientes ficam só nele.
2. **Dar as permissões.** Sem mexer em nada, só entram Administradores e os **Cargos de Administrador** do bot. Para liberar outros cargos, use **Configurações → Cargos** → quem usa cada função:
   - **a gestão de prêmios**: estoque, produtos, canais, falhas e pagamentos.
   - **os pagamentos e entregas de prêmios**: só os pagamentos e as entregas, com a chave Pix inteira.
3. **Escolher os canais** em **Canais de logs** (ou em **Configurações → Canais**): Logs de Roleta Robux, Logs de Raspadinha Pix, Logs de pagamentos de prêmios e Logs de alterações no estoque. Todos precisam ser só da equipe: o bot não posta onde @everyone ou os cargos de membro conseguem ver.
4. **Escolher os produtos** em **Raspadinha Pix → Produtos da loja** e em **Roleta Robux → Produtos da loja**.
5. **Reabastecer** as chaves dos dois, com os valores.
6. **Ligar.** Vale para as compras a partir desse momento. Uma antiga entra em **Buscar um pedido**, com o ID `ord_…`.

Para o bot já receber a chave Pix e o usuário do Roblox junto com a compra, crie um campo de checkout nesses produtos, na Ereemby: "Chave Pix" e "Usuário do Roblox". A chave da API precisa da permissão `customers:read` para ler as respostas. Sem o campo, a equipe informa o dado em **Informar chave Pix** ou ele chega pela página do site (abaixo).

## Reabastecer estoque

**Raspadinha Pix** (ou **Roleta Robux**) → **Reabastecer estoque**. Uma chave por linha, com o valor ao lado:

```
PX-XXXX-XXXX 10,00
PX-XXXX-XXXX 5
```

Sem o valor ao lado, vale o **Valor padrão**. Para muitas de uma vez, envie um arquivo `.txt` no mesmo formato. Antes de gravar, o bot mostra quantas são novas, a soma, as repetidas na lista, as já cadastradas e as linhas que não entendeu.

A chave é o código que a loja entrega ao cliente: cadastre aqui os mesmos códigos que estão no estoque do produto na loja.

| Status da chave | O que quer dizer |
|---|---|
| Disponível | Ainda não saiu. Dá para editar o valor, desativar e remover |
| Reservada | Saiu em uma compra, e o prêmio ainda não foi pago |
| Utilizada | O prêmio foi pago ou entregue |
| Desativada | A equipe tirou, ou o prêmio foi cancelado. Não volta sozinha |

Editar o valor nunca muda um prêmio já vendido.

Para esvaziar o estoque de uma vez: **Ver chaves** → **Remover todas**. O bot pergunta antes e tira só as que ainda não saíram; as que já estão num prêmio ficam, com o histórico. Isto não mexe no estoque da loja: tire os códigos de lá também.

## As chaves na página do site

Com os **Pedidos do site** conectados neste servidor, cada chave nova vai sozinha para o site na hora do cadastro, com o valor dela. Só depois disso o código funciona na página da Roleta ou da Raspadinha. Vale mesmo com o reconhecimento desligado.

- As que já estavam no bot também vão, inclusive as vendidas que ainda não foram usadas.
- Remover, desativar ou cancelar o prêmio tira a chave do site. Editar o valor tira e manda de novo com o valor novo.
- Com o site fora do ar, nada se perde: o bot tenta de novo sozinho.
- A tela de cada produto mostra quantas valem na página, quantas esperam o envio e quais foram recusadas, com o motivo. **Enviar ao site** tenta na hora.

| O site só aceita | Roleta Robux | Raspadinha Pix |
|---|---|---|
| Formato | `RN-XXXX-XXXX` | `PX-XXXX-XXXX` |
| Valores | 10, 50, 100, 500, 1.000, 5.000 ou 10.000 Robux | R$ 1, R$ 2, R$ 5, R$ 10 ou R$ 20 |

Se o site já tiver o código com outro prêmio, ele não troca sozinho: abra a chave e use **Usar … no site**. Se o cliente já tiver usado um código que a equipe removeu ou mudou, o bot avisa em **Logs de alterações no estoque**, com o prêmio que a página mostrou.

## Pagamentos e entregas

O aviso da compra tem o botão **Abrir pagamento**. Lá aparecem o cliente, a chave Pix escondida, o valor, o pedido, a chave premiada, a data e o status. **Ver chave Pix** mostra a chave inteira só para quem clicou.

Os status são **Aguardando pagamento**, **Em processamento**, **Pago**, **Cancelado** e **Em análise**. **O bot não transfere dinheiro.** Para marcar como pago, alguém da equipe paga no banco e digita o valor no bot: se não for o do prêmio, ele recusa. Fica gravado quem mudou e quando. Um prêmio pago não muda mais.

Vai para **Em análise**, com o motivo:

- o código não está no estoque, está desativado ou já saiu em outra compra;
- o valor que o site mostrou é diferente do cadastrado (vale o cadastrado);
- a loja não entregou o código em 30 minutos;
- a compra foi reembolsada ou o comprador está banido na loja;
- a chave Pix não é válida, ou chegaram duas diferentes;
- o código foi usado na página antes de alguém comprá-lo, ou sem nenhuma compra.

## Ligar a página do site

As compras são reconhecidas pela API da loja, sem o site mandar nada. O que a página acrescenta é a chave Pix ou o usuário do Roblox do cliente, na hora em que ele raspa ou gira.

1. Publique o Worker seguindo [`tools/worker-pedidos/README.md`](../tools/worker-pedidos/README.md) e conecte em **Configurações → Encomendas → Conexão com o site**. É a mesma conexão das encomendas.
2. Na página do tema, depois que o prêmio aparece, peça a chave Pix (ou o usuário do Roblox) e envie:

```js
fetch('https://SEU-WORKER.workers.dev/resgate', {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({
		produto: 'pix',      // ou 'robux'
		codigo: codigoAtual, // o código que o cliente digitou
		contato: chavePix,   // ou o usuário do Roblox
		valor: 10,           // o prêmio que a página mostrou: em reais, ou em Robux
		nome: '',            // opcional
		site: '',            // campo escondido: se vier preenchido, é robô
	}),
}).then((r) => r.json()).then((r) => (r.ok ? 'Recebido!' : r.erro));
```

A resposta nunca diz se o código vale. Um resgate também nunca confirma uma compra sozinho: o bot só o junta a um pedido pago com o mesmo código.

> Sem o site conectado, os códigos precisam ser longos (16 letras e números sorteados, ou mais), para ninguém descobrir por tentativa.

## Compra enviada pelo servidor do site

Opcional, para um servidor seu (nunca o navegador: o segredo ficaria à vista). Grave no Worker um Secret `SEGREDO_SITE` com 32 caracteres ou mais, diferente do `SEGREDO_BOT`.

`POST /v1/site/premio`

```json
{
	"evento": "id-unico-do-evento",
	"produto": "raspadinha_pix",
	"pedido": "ord_123",
	"cliente": "Nome do cliente",
	"contato": "chave Pix ou usuário do Roblox",
	"codigo": "PX-XXXX-XXXX-XXXX-XXXX",
	"valor_premio": 10.0,
	"valor_pago": 5.0,
	"data": "2026-12-23T12:00:00Z"
}
```

`produto` é `raspadinha_pix` ou `roleta_robux`. `valor_premio` é em reais na raspadinha e em Robux na roleta. `cliente`, `contato`, `valor_pago` e `data` são opcionais.

Cabeçalhos:

- `X-Kiro-Timestamp`: o horário Unix em segundos (vale por 5 minutos).
- `X-Kiro-Assinatura`: `sha256=` e o HMAC-SHA256, em hexadecimal, com o `SEGREDO_SITE`, deste texto (quatro linhas):

```
<timestamp>
POST
/v1/site/premio
<corpo, igual ao enviado>
```

Respostas: `200 {"ok":true,"repetido":false}`; `400` com os campos inválidos; `401` se a assinatura ou o horário não confere; `503` se falta configurar. Mandar o mesmo `evento` de novo não duplica nada, então pode repetir em caso de erro.

## Se algo der errado

- **Falhas**: o que chegou do site e não deu para tratar, com o motivo. Resolva (por exemplo, cadastre a chave) e toque em **Reprocessar**, ou **Dispensar**.
- **Loja ou Discord fora do ar**: o bot tenta de novo sozinho, com espera crescente, e continua de onde parou, sem repetir prêmio nem aviso.
- **Arquivo estragado**: o bot volta para a última cópia boa e desliga o reconhecimento. Confira os últimos prêmios antes de ligar de novo. Sem nenhuma cópia boa, ele para, em vez de tratar chaves usadas como novas.

## Dados

- `data/premios.json`: as chaves (`chaves`), as que ainda têm de sair do site (`saindo`), os prêmios com o histórico (`premios`), os movimentos do estoque (`movimentos`), as falhas (`falhas`) e a configuração (`config`). Os códigos, os nomes, as chaves Pix e os usuários do Roblox ficam cifrados com a chave do cofre.
- `data/premios.json.bak` e `data/backups-premios/`: a versão anterior e uma cópia por dia (14).
- Cabem até 10 mil chaves, contando as já usadas.
- Fica fora do backup do servidor: restaurar um backup nunca devolve ao estoque uma chave já usada.
