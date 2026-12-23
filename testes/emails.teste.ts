/* E-mails e códigos: o código que aparece para o cliente, e a caixa com uma mensagem que não abre. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, canal, clicar, conferir, criarServidor, esperar, igual, membro, novoId, ok, textos } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { mudarEmails, salvarAutorizacao } = require(`${SRC}/emails/dados`);
const { PROVEDORES, _codigosNaMemoria, lerCaixa } = require(`${SRC}/emails/monitor`);
const { ErroDoEmail } = require(`${SRC}/emails/provedores/comum`);
const { esperaDoCodigo } = require(`${SRC}/emails/entrega`);
const { lerTickets, opcaoPadrao, painelPadrao, salvarTickets } = require(`${SRC}/tickets/dados`);
const { tempos } = require(`${SRC}/emails/monitor`);

const MINUTO = 60_000;
const CONTA = 'conta@exemplo.com';

conferir('e-mails', async () => {
	const g = criarServidor('740000000000000001', 'Loja de teste', DONO);
	const cliente = membro(g, OUTRO, []);
	const abrir = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	globalThis.fetch = (async (u: unknown) => {
		const rota = new URL(String(u)).pathname;
		const corpo = rota.endsWith('/orders/ord_1') ? { id: 'ord_1', payment_status: 'paid', updated_at: '2026-12-20T00:00:00Z', paid_at: '2026-12-20T00:00:00Z', amount_total: 1990, currency: 'BRL', items: [], customer: { discord_id: OUTRO } } : { items: [] };
		return new Response(JSON.stringify(corpo), { headers: { 'content-type': 'application/json' } });
	}) as typeof fetch;

	// ---------- Uma caixa de mentira, com o que o provedor tem ----------
	const caixa = { id: 'cx1', provedor: 'site', endereco: 'caixa@exemplo.com', nome: 'Caixa', ativa: true, contas: [{ id: 'ct1', servicoId: 'disney', endereco: CONTA }], autorizadaPor: DONO, autorizadaEm: Date.now() - 60 * MINUTO, conexao: { estado: 'ok', motivo: null, em: 0 } };
	mudarEmails(g.id, (d: any) => {
		d.caixas.push(caixa);
		d.vinculos.push({ id: 'v1', caixaId: 'cx1', contaId: 'ct1', clienteId: OUTRO, pedidoId: 'ord_1', confirmadoPelaEquipe: false, criadoPor: DONO, criadoEm: Date.now() - 60 * MINUTO, venceEm: null });
	});
	salvarAutorizacao('cx1', 'link-de-teste');
	const naCaixa: { id: string; codigo: string; em: number; abre: boolean }[] = [];
	const lidas: string[] = [];
	const chegou = (id: string, codigo: string, abre = true, em = Date.now()) => naCaixa.push({ id, codigo, em, abre });
	PROVEDORES.site.listar = async (_: string, desde: number) => naCaixa.filter((m) => m.em >= desde).map((m) => ({ id: m.id, de: 'nao-responda@disneyplus.com' }));
	PROVEDORES.site.ler = async (_: string, id: string) => {
		lidas.push(id);
		const m = naCaixa.find((x) => x.id === id)!;
		if (!m.abre) throw new ErroDoEmail('o site da caixa não abriu uma mensagem', 'rede');
		return { id, de: 'nao-responda@disneyplus.com', para: [CONTA], assunto: 'Seu código de acesso único do Disney+', recebidaEm: m.em, corpos: [`Seu código de acesso é ${m.codigo}. Ele expira em 15 minutos.`], autenticacao: null };
	};
	const guardados = () => _codigosNaMemoria().size;
	const conexao = () => require(`${SRC}/emails/dados`).verEmails(g.id).caixas[0].conexao.estado;

	// ---------- Uma mensagem que não abre ----------
	// Ela chegou há 8 minutos: fora da folga entre duas leituras, só volta porque a leitura não ficou completa
	chegou('ruim', '111111', false, Date.now() - 8 * MINUTO);
	chegou('boa', '222222');
	await lerCaixa(g.id, 'cx1');
	igual(guardados(), 1, 'uma mensagem que não abre não segura a que veio depois');
	igual(conexao(), 'ok', 'e a caixa não aparece com problema');
	lidas.length = 0;
	for (let k = 0; k < 4; k++) await lerCaixa(g.id, 'cx1');
	igual([lidas, conexao()], [['ruim', 'ruim', 'ruim', 'ruim'], 'ok'], 'ela volta em toda leitura (e só ela)');
	naCaixa[0].abre = true;
	await lerCaixa(g.id, 'cx1');
	igual(guardados(), 2, 'quando abre, o código dela aparece');

	// O provedor fora do ar: não fica tentando mensagem por mensagem
	for (let k = 0; k < 5; k++) chegou(`fora${k}`, `33333${k}`, false);
	lidas.length = 0;
	await lerCaixa(g.id, 'cx1');
	igual(lidas.length, 2, 'duas seguidas sem abrir: é o provedor que está fora, e a leitura para');
	naCaixa.splice(0);
	_codigosNaMemoria().clear();
	// O provedor voltou: uma leitura certa acaba com a espera depois da falha
	await lerCaixa(g.id, 'cx1');

	// ---------- O código na tela do cliente ----------
	const d = lerTickets(g.id);
	d.paineis = [{ ...painelPadrao('p1'), canalId: abrir.id, opcoes: [{ ...opcaoPadrao('Compra'), id: 'o1', perguntas: [], categoriaId: null }] }];
	d.config.espera = 0;
	salvarTickets(g.id, d);
	await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: abrir.id });
	const ticket = Object.keys(lerTickets(g.id).abertos)[0];
	ok(ticket, 'o ticket abriu');
	tempos.esperando = 0;
	Object.assign(esperaDoCodigo, { max: 100, passo: 10 });

	// O relógio que esconde o código, adiantado: 10 minutos viram 150 ms
	const original = globalThis.setTimeout;
	(globalThis as any).setTimeout = (f: any, ms: number, ...resto: any[]) => original(f, ms > 5 * MINUTO ? 150 : ms, ...resto);
	chegou('um', '444444');
	const primeiro = await clicar(g, 'botao', 'cod:pedir', cliente, { channelId: ticket });
	ok(/444444/.test(textos(primeiro.ultimo)), 'o cliente vê o código', textos(primeiro.ultimo));
	await esperar(80);
	chegou('dois', '555555');
	const segundo = await clicar(g, 'botao', 'cod:de:v1', cliente, { channelId: ticket, efemera: true, mensagemId: primeiro.respostaId });
	ok(/555555/.test(textos(segundo.ultimo)), 'pediu outro na mesma mensagem: vê o novo', textos(segundo.ultimo));
	await esperar(100);
	ok(/555555/.test(textos(segundo.edicoes.at(-1))) && !/escondido/.test(textos(primeiro.edicoes.at(-1))), 'o relógio do primeiro código não esconde o segundo');
	await esperar(100);
	ok(/escondido por segurança/.test(textos(segundo.edicoes.at(-1))), 'e o segundo se esconde na hora dele');

	// Um código na tela e a pessoa pede outro, que não chega: o relógio do primeiro não entra no meio da busca
	chegou('de-novo', '888888');
	const antes = await clicar(g, 'botao', 'cod:pedir', cliente, { channelId: ticket });
	await esperar(80);
	Object.assign(esperaDoCodigo, { max: 200, passo: 20 });
	await clicar(g, 'botao', 'cod:de:v1', cliente, { channelId: ticket, efemera: true, mensagemId: antes.respostaId });
	ok(!antes.edicoes.some((p: any) => /escondido/.test(textos(p))), 'enquanto procuro outro código, a tela não volta para "escondido"');
	Object.assign(esperaDoCodigo, { max: 100, passo: 10 });

	// Duas mensagens, cada uma com o seu relógio
	chegou('tres', '666666');
	const terceiro = await clicar(g, 'botao', 'cod:pedir', cliente, { channelId: ticket });
	chegou('quatro', '777777');
	const quarto = await clicar(g, 'botao', 'cod:pedir', cliente, { channelId: ticket });
	await esperar(250);
	ok([terceiro, quarto].every((x) => /escondido por segurança/.test(textos(x.edicoes.at(-1)))), 'em duas mensagens diferentes, as duas se escondem');
	globalThis.setTimeout = original;
});
