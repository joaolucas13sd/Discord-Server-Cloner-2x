/* Pedidos da loja: um aviso que o Discord recusa, o cartão do ticket e o status que muda com o Discord falhando. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, botoesDe, canal, clicar, comoJson, conferir, criarServidor, foraDoAr, igual, membro, novoId, ok, privado, recusarSeTiver, textos } from './apoio/discord';

process.env.BOT_SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const { api } = require(`${SRC}/pedidos/api`);
const { conexaoDosPedidos, guardarEventos, lerGuardado, ligarTicket, receberNesteServidor, salvarCanal } = require(`${SRC}/pedidos/dados`);
const { _zerarAvisos, porAvisar, postarAvisos } = require(`${SRC}/pedidos/canal`);
const { atualizarCartao, cuidarDosTickets } = require(`${SRC}/pedidos/ticket`);
const { lerEvento, lerPedido } = require(`${SRC}/pedidos/evento`);
const { lerTickets, opcaoPadrao, painelPadrao, salvarTickets } = require(`${SRC}/tickets/dados`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const PAGO = '2026-12-20T12:00:00Z';
const pedido = (numero: string, categoria: string, mais: any = {}) => ({
	categoria,
	pedido: { numero, id_loja: `ord_${numero}`, sequencia: 1, status: 'aguardando_entrega', status_texto: 'Aguardando entrega', pagamento: 'aprovado', criado_em: PAGO, pago_em: PAGO, ...mais },
	cliente: { nome: `Cliente ${numero}`, email_mascarado: 'c***@exemplo.com', discord_id: OUTRO },
	roblox: { usuario: 'jogador_teste', id: '123' },
	produto: { nome: '1.000 Robux', quantidade: 1 },
	valor: { texto: 'R$ 10,00' },
	gamepass: { jogo: 'Jogo Teste', nome: 'Gamepass Teste', link: 'https://www.roblox.com/game-pass/1', observacoes: null },
});

conferir('pedidos da loja', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('760000000000000001', 'Loja de teste', DONO);
	const cliente = membro(g, OUTRO, []);
	const dono = g.members.cache.get(DONO);
	const cRobux = privado(canal(g, novoId(), 'pedidos-robux', ChannelType.GuildText));
	receberNesteServidor(g.id);
	salvarCanal(g.id, 'robux', cRobux.id);
	ok(conexaoDosPedidos()?.origem === 'env', 'a conexão vem das variáveis de ambiente');
	const chegou = (...numeros: string[]) => guardarEventos(numeros.map((n) => lerEvento({ ...pedido(n, 'robux'), id: `evento-${n}`, tipo: 'ROBUX_PAYMENT_APPROVED', criado_em: PAGO })), () => 'robux');

	// ---------- Um aviso que o Discord recusa ----------
	chegou('ROBLOX-0001', 'ROBLOX-0002', 'ROBLOX-0003');
	cRobux.falharEnvio = recusarSeTiver('Cliente ROBLOX-0002');
	await postarAvisos(g);
	igual([cRobux.mensagens.length, porAvisar()], [3, 0], 'um aviso recusado não segura os seguintes');
	const simples = cRobux.mensagens[1].p;
	ok(textos(simples).includes('#ROBLOX-0002') && /não aceitou a mensagem completa/.test(textos(simples)) && !comoJson(simples).includes('Cliente ROBLOX-0002'), 'ele sai na versão simples', textos(simples));
	igual(botoesDe(simples).map((b: any) => b.custom_id), ['plp:abrir:ROBLOX-0002'], 'com o botão que abre os dados');
	ok(comoJson(cRobux.mensagens[2].p).includes('Cliente ROBLOX-0003'), 'os outros saem completos');

	// Uma queda do Discord não vira versão simples: o aviso espera
	chegou('ROBLOX-0004');
	cRobux.falharEnvio = (p: any) => (comoJson(p).includes('Cliente ROBLOX-0004') ? foraDoAr() : undefined);
	await postarAvisos(g);
	igual([cRobux.mensagens.length, porAvisar()], [3, 1], 'Discord fora do ar: o aviso espera');
	cRobux.falharEnvio = undefined;
	_zerarAvisos();
	await postarAvisos(g);
	ok(cRobux.mensagens.length === 4 && comoJson(cRobux.mensagens[3].p).includes('Cliente ROBLOX-0004'), 'e sai completo depois');

	// ---------- O cartão no ticket ----------
	const abrir = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const d = lerTickets(g.id);
	d.paineis = [{ ...painelPadrao('p1'), canalId: abrir.id, opcoes: [{ ...opcaoPadrao('Gamepass'), id: 'o1', perguntas: [], categoriaId: null }] }];
	d.config.espera = 0;
	salvarTickets(g.id, d);
	await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: abrir.id });
	const ticketId = Object.keys(lerTickets(g.id).abertos)[0];
	const ticket = g.channels.cache.get(ticketId);
	const N = 'GAMEPASS-0001';
	let naLoja: any = pedido(N, 'gamepass', { status: 'ticket_aberto', status_texto: 'Ticket aberto' });
	api.pedido = async () => [lerPedido(naLoja)];
	api.ticket = async () => lerPedido(naLoja);
	const mudancas: string[] = [];
	api.status = async (_c: any, _n: string, status: string) => {
		mudancas.push(status);
		naLoja = pedido(N, 'gamepass', { status, status_texto: status.replace(/_/g, ' '), sequencia: naLoja.pedido.sequencia + 1 });
		return lerPedido(naLoja);
	};
	ligarTicket(lerPedido(naLoja), ticketId, OUTRO);
	const cartoes = () => ticket.mensagens.filter((m: any) => textos(m.p).includes(`Pedido de Gamepass #${N}`));

	ticket.demorarEnvio = 20;
	await Promise.all([atualizarCartao(g, lerPedido(naLoja)), atualizarCartao(g, lerPedido(naLoja)), cuidarDosTickets(g)]);
	ticket.demorarEnvio = 0;
	igual(cartoes().length, 1, 'o clique e o relógio juntos: um cartão só');
	igual(lerGuardado(N).ticket.mensagemId, cartoes()[0].id, 'e é ele que fica guardado');

	// A loja aceitou, e o Discord falhou ao atualizar o cartão
	ticket.falharEdicao = foraDoAr;
	const r = await clicar(g, 'botao', `plp:mudar:${N}:em_atendimento:t`, dono, { channelId: ticketId });
	const dito = JSON.stringify(r.followUps);
	ok(/em atendimento/i.test(dito) && !/não terminei/.test(dito), 'o status mudou na loja: é isso que a pessoa lê', dito);
	igual([mudancas, lerGuardado(N).ticket.velho], [['em_atendimento'], true], 'e o cartão fica para a próxima volta');
	ticket.falharEdicao = undefined;
	await cuidarDosTickets(g);
	ok(/em atendimento/i.test(textos(cartoes()[0].p)) && !lerGuardado(N).ticket.velho, 'que põe o cartão em dia', textos(cartoes()[0].p));
	igual(lerTickets(g.id).abertos[ticketId].assumidoPor, DONO, 'quem assumiu o pedido assume o ticket');
});
