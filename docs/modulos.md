# Como criar um módulo

Cada função do bot é uma pasta em `src/`. Para os cargos, os canais e os registros de uma função nova aparecerem em **Configurações**, basta um arquivo `dependencias.ts` na pasta dela. O bot acha o arquivo sozinho ao ligar (`src/registro/registro.ts`): não é preciso mexer em nenhuma tela.

Pode mudar um módulo de pasta sem deixar rastro: `npm run build` tira de `lib/` o que saiu de `src/` e escreve `lib/arquivos.json`, com os arquivos da versão. A hospedagem pode guardar a pasta antiga, e o bot só lê o que está nessa lista (`src/util/pastas.ts`).

## O arquivo

```ts
// src/cashback/dependencias.ts
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { definirCanal, lerCashback } from './dados';

declararModulo({
	id: 'cashback', // único
	nome: 'Cashback',
	emoji: 'dinheiro', // um ícone de src/emojis.ts
	ordem: 75, // posição nas telas
	funcao: 'produtos', // quem usa essa função muda as escolhas (src/permissoes.ts)
	abrir: 'cash:inicio', // o botão que abre o painel do módulo
	canais: (guild) => {
		const c = lerCashback(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal do cashback',
				descricao: 'Onde eu conto quem ganhou.',
				emoji: 'canal',
				obrigatorio: c.ativo, // vazio com o módulo ligado = problema no Diagnóstico
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null), // guarda e devolve o aviso
			},
		];
	},
	logs: [{ id: 'pago', nome: 'Cashback pago', descricao: 'Quem recebeu e quanto.', emoji: 'dinheiro' }],
	alteracoes: [{ dados: 'cashback', campos: { ativo: 'Cashback', canalId: 'Canal do cashback' } }],
	problemas: (guild) => erroGuardado(lerCashback(guild.id).ultimoErro),
});
```

Com isso o módulo já aparece em **Cargos**, **Canais**, **Registros**, no **Diagnóstico** e no registro de alterações.

## Regras

- **Uma escolha, um lugar.** `ids` lê e `salvar` grava nos dados do próprio módulo. O painel do módulo usa a mesma função `definir…`: nunca guarde o mesmo canal duas vezes.
- **Cargo que o bot dá** leva `dar: 'a quem compra'`. As telas então exigem Gerenciar cargos, recusam cargos de integração e acima da pessoa, e o Diagnóstico confere se o bot consegue dar.
- **Nas listas**, cada escolha é uma linha com o nome curto: o `nome` sem o "Canal de", ou o `curto`. Só as mais usadas levam `principal` (a posição na primeira página, até 25); as outras ficam nas páginas seguintes.
- **Criação automática**: um canal com `automatico: { nome, emoji, aceita, quemVe }` pode ser achado pelo nome ou criado pelo bot. `quemVe` diz quem vê o canal criado: `administradores`, `equipe` (com o suporte) ou `todos` (só leitura). Para o canal de logs do módulo, use `logsNaLista`.
- **Coisas criadas pela equipe** (painéis, opções, horários) viram uma dependência cada, com o id delas: `canal.<id>`. O id inteiro vai no customId do menu, que tem até 100 caracteres.
- **Só certas pessoas mudam**: `trancado` devolve o motivo, e o menu aparece desativado para as outras.
- **`alteracoes` é uma lista do que pode aparecer.** Nunca ponha chaves, tokens, senhas nem dados de clientes. Contadores e IDs de mensagens também ficam fora.

## Mensagens permanentes

Se o módulo mantém uma mensagem num canal (um painel, uma vitrine), declare em `permanentes`. Com isso ela é copiada, aparece em **Backup → Mensagens** e volta numa restauração, sem escrever nada no backup:

```ts
	permanentes: {
		// As que estão publicadas agora. `chave` é fixa: é a mesma depois de publicar de novo
		listar: (guild) => lerCashback(guild.id).paineis.map((p) => ({ chave: p.id, nome: `Cashback: ${p.nome}`, tipo: 'painel', canalId: p.canalId, mensagemId: p.mensagemId })),
		// Publica de novo com os dados de agora, guarda o número novo e devolve onde ficou.
		// { erro } = não deu; null = o módulo não tem mais essa mensagem
		refazer: async (guild, chave, canalId) => publicarPainel(guild, chave, canalId),
	},
```

- **Sem `refazer`**, a mensagem volta da cópia, e `trocar(guild, antiga, nova)` recebe o número novo para o módulo guardar.
- `refazer` pode receber uma mensagem que o módulo já esqueceu (o canal sumiu): por isso o `canalId` vem junto.
- **`livre: true`** é para o que vale por si depois de publicado (um post, um anúncio): continua no registro mesmo que o módulo pare de listar.
- Uma mensagem que nenhum módulo mantém entra com `registrarPermanente(guild, { canalId, mensagemId, nome })`, logo depois de enviar.
- Os botões não podem depender do número da mensagem: ponha no `customId` o que o clique precisa saber.
- **Não declare** registros, pedidos, entregas nem nada com dados de clientes: publicar de novo criaria um registro em dobro.

## Registrar um evento

```ts
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';

void registrarEvento(guild, 'cashback.pago', {
	cor: COR_DO_LOG.bom,
	por: i.user.id, // quem fez; null = o próprio bot; sem isto, não aparece
	pessoa: cliente, // quem foi afetado, com a foto
	linhas: [['Valor', '`R$ 5,00`'], ['Motivo', escrito(motivo)]],
});
```

- `registrarEvento` não lança erro nem segura quem chamou: não precisa de `await` nem de `try`.
- O que uma pessoa escreveu passa por `escrito`, para não virar link nem formatação.
- Um evento que não foi declarado não sai, e o console avisa.
- Eventos que acontecem demais levam `desligado: true`.
- `sempreGuarda: true` guarda o evento no histórico mesmo com ele desligado nas telas. Use no que é auditoria.
- O Auth registra por `anotar`, de `src/auth/eventos.ts`: a mesma chamada guarda no banco dele e manda para os registros. Quando o servidor pode ter caído, use `anotarEm`: o histórico é sempre o dele, e o registro sai no servidor que ainda estiver de pé.

## Serviços

O que roda sozinho (timers, filas) entra na lista de `src/servicos.ts`, com uma função para ligar e outra para desligar. Um serviço que falha ao ligar não derruba os outros e aparece no `/painel`.

Um timer usa `repetir(nome, fazer, ms)`, de `src/util/acompanhar.ts`, em vez de `setInterval`, e `setTimeout(tarefa(nome, fazer), ms)` em vez de `setTimeout(fazer, ms)`. Assim o Olho de Deus sabe se ele parou, se ficou preso e de qual serviço é.

## Uma ferramenta para o Kiro

Para o [Kiro](kiro.md) usar algo do módulo, declare em `src/<pasta>/ferramentas.ts`. O arquivo também é achado sozinho: a ferramenta aparece no painel do Kiro e no cardápio de quem tem o nível dela.

```ts
// src/cashback/ferramentas.ts
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta } from '../kiro/tipos';
import { creditar, saldoDe } from './dados';

declararFerramentas(
	'Cashback',
	{
		id: 'meu_cashback',
		nome: 'Meu cashback',
		paraQue: 'mostra o cashback da própria pessoa', // para a IA: curto, vai em todo pedido
		emoji: 'dinheiro',
		categoria: 'consulta',
		nivel: 4, // 4 = clientes, equipe, administradores e dono
		pessoal: true, // só aparece para a pessoa
		executar: ({ guild, member }) => {
			const saldo = saldoDe(guild.id, member.id);
			return { resposta: `Você tem **${saldo}** de cashback.`, registro: 'mostrei o saldo' };
		},
	},
	{
		id: 'dar_cashback',
		nome: 'Dar cashback',
		paraQue: 'credita cashback a um cliente',
		emoji: 'dinheiro',
		categoria: 'alteracao',
		nivel: 2,
		funcao: 'produtos', // além do nível, a pessoa precisa poder usar esta função
		parametros: [
			{ nome: 'pessoa', oQue: 'o cliente', obrigatorio: true, tipo: 'pessoa', pergunta: 'Para qual cliente?' },
			{ nome: 'valor', oQue: 'quanto, em reais', obrigatorio: true, tipo: 'numero', pergunta: 'Quanto?' },
		],
		mudanca: ({ guild }, { pessoa, valor }) => ({
			titulo: 'Dar cashback',
			linhas: [`**Cliente:** <@${pessoa}>`, `**Antes:** ${saldoDe(guild.id, pessoa)}`, `**Depois:** mais ${valor}`],
			botao: 'Dar cashback',
		}),
		executar: ({ guild }, { pessoa, valor }) => {
			if (!creditar(guild.id, pessoa, Number(valor))) throw new ErroDaFerramenta('o cashback está desligado');
			return { resposta: `Pronto: creditei para <@${pessoa}>.` };
		},
	},
);
```

- **O nível não basta.** Se o módulo tem uma regra própria (o ticket é de outra pessoa, o cargo está acima), confira em `recusa` ou lance `SemPermissao`: entra nos registros como pedido negado. `ErroDaFerramenta` é para o que a pessoa pode entender e resolver, e `FaltaSaber`, para perguntar de novo.
- **`alteracao` e `critica` precisam de `mudanca`**, com o antes e o depois. A `critica` leva também a `palavra` que a pessoa digita. Entre o pedido e a confirmação, `mudanca` roda de novo: se saiu diferente, o Kiro mostra outra vez.
- **Use as funções do próprio módulo.** Os logs, os avisos e as travas dele continuam valendo, e quem aparece como responsável é quem pediu.
- **`dados` vai para a IA**: sem e-mail, telefone, chave Pix, nome completo nem segredo. O que mostra dados de um cliente leva `reservada: true`, e aí só aparece para quem pediu.
- `noTicket` oferece a ferramenta ao cliente dentro do ticket; `parada` diz por que ela não funciona agora; `pistas` permite usar quando a IA está fora do ar.
- Some a ferramenta à tabela de `testes/kiro-acesso.teste.ts`, com o nível e a categoria.

## Olho de Deus

Um módulo novo entra no monitoramento sem fazer nada: a configuração vem do que ele declarou, os comandos e botões de `src/comandos.ts` e os serviços de `src/servicos.ts`. Um erro que a equipe precisa saber vai para `console.error` (vira ocorrência na hora) ou `console.warn` (na terceira vez em uma hora). Uma API nova entra em `src/olho/integracoes.ts`, com o nome e quem depende dela.

## Avisos do site

Uma fila de avisos do site (compras de streaming, presentes, pedidos das filas de entrega) usa `criarLeitorDeAvisos`, de `src/pedidos/avisos-do-site.ts`. Ele assina, busca, confirma, recusa com motivo, espera quando dá erro e registra as falhas. O módulo diz só a rota, como ler um aviso e o que guardar, e declara o evento `integracao` nos registros. Com `respostaAssinada`, o bot também confere a assinatura da resposta: use quando um aviso falso causaria estrago. Duas filas na mesma rota, como as de entrega, usam `criarLeitoresDeAvisos`: uma busca só para as que estão ligadas, com o campo `filas`, e cada uma com a própria situação e a própria espera quando dá erro.

## Banco próprio e canais privados

- Muitos registros que mudam o tempo todo (as contas do Auth, os pedidos das filas de entrega) ficam num banco SQLite só do módulo: `criarBanco`, de `src/util/banco.ts`, com as versões do esquema, a cópia diária e a volta sozinha para a última cópia boa.
- Um canal privado para uma pessoa e a equipe (tickets, filas de entrega) usa `src/util/canal-privado.ts`: as mesmas permissões em todo o bot. Para mudar o canal de categoria, use `moverCanal`, e não o `setParent` do discord.js: ele fica preso, até 10 minutos, quando o Discord está segurando uma troca de nome do mesmo canal.

## Outra fila de entrega

`src/filas/` é um motor só para todas as filas (Discord Nitro, Decorações de Perfil e Impulsos Discord): cada função recebe a fila, e o banco, as travas, o relógio e os registros saem do `id` dela. As rotas do site são as mesmas para todas (`nitro/...`), e o campo `fila` diz de qual é: a primeira de `todas.ts` é a de sempre, que vai sem ele. Uma fila nova é:

1. Uma definição como `src/filas/decoracoes.ts` (nomes, categorias, textos, começos dos botões, as perguntas ao cliente no canal, que a equipe muda no painel, os dias de garantia, o canal da equipe com uma mensagem por pedido, se tiver, e o contrato com o site), posta no fim de `src/filas/todas.ts`.
2. A função dela em `src/permissoes.ts`, com o ícone em `src/painel/dependencias.ts`.
3. O destino em `src/painel/painel.ts` e `src/painel/comando.ts`, e os botões e o comando nas listas de `src/comandos.ts`.
4. O nome do módulo nas listas de `src/historico/importar.ts` e `src/olho/`.
5. O documento para o site, como `docs/fila-de-decoracoes-site.md`.

O `assunto` e os começos dos botões precisam ser diferentes dos das outras: é por eles que cada fila acha os próprios canais e cliques.
