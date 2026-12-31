/* Recuperação por módulo: o Discord falha no meio, o bot reinicia no meio, e as confirmações. */
import { AuditLogEvent, ChannelType, Collection, DiscordAPIError, PermissionFlagsBits } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, canal, cargo, checagens, checarPainel, clicar, client, criarServidor, dms, esperar, falhas, idsDe, igual, membro, mensagem, menusDe, novoId, ok, textos, usuario } from './apoio/discord';

const { HTTPError } = require('discord.js');
const { _mudarEsperas } = require(`${SRC}/util/discord`);
const sorteador = require(`${SRC}/sorteios/sorteador`);
const leiloeiro = require(`${SRC}/leilao/leiloeiro`);
const leiloes = require(`${SRC}/leilao/dados`);
const agendador = require(`${SRC}/agendamentos/agendador`);
const convites = require(`${SRC}/automacoes/convites`);
const antiraid = require(`${SRC}/protecao/antiraid`);
const atendimento = require(`${SRC}/tickets/atendimento`);
const dadosDosTickets = require(`${SRC}/tickets/dados`);
const backup = { dados: require(`${SRC}/backup/dados`), fazer: require(`${SRC}/backup/fazer`) };

const toque = clicar;
const fora = () => new HTTPError(503, 'Service Unavailable', 'GET', 'https://discord.com/api/v10/x', {});
const api = (code: number, status = 404) => new DiscordAPIError({ code, message: `erro ${code}` }, code, status, 'GET', 'https://discord.com/api/v10/x', {});
const ate = async (cond: () => unknown, msg: string, ms = 3000) => {
	const fim = Date.now() + ms;
	while (!cond() && Date.now() < fim) await esperar(10);
	ok(cond(), msg);
};

(async () => {
	_mudarEsperas([1, 1, 1]);
	// Os ícones do bot (sem eles os painéis usam emojis comuns)
	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 880000000000000000n;
	await emojis.sincronizarIcones(
		{
			get: async () => ({ items: remotos.map((e) => ({ ...e })) }),
			post: async (_r: string, { body }: any) => {
				const e = { id: String(idEmoji++), name: body.name, animated: false };
				remotos.push(e);
				return e;
			},
			delete: async () => {},
		},
		BOT_ID,
	);
	emojis.marcarTemaEscolhido();
	const avisos: string[] = [];
	console.warn = (...a: any[]) => void avisos.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(' '));
	const G = '700000000000000100';
	const g = criarServidor(G, 'Rei dos Testes', DONO);
	const dono = g.members.cache.get(DONO);
	const geral = canal(g, novoId(), 'geral', ChannelType.GuildText);
	const logs = canal(g, novoId(), 'logs', ChannelType.GuildText);
	const A = '710000000000000001';
	const B = '710000000000000002';
	const C = '710000000000000003';
	for (const [id, n] of [[A, 'Ana'], [B, 'Beto'], [C, 'Caio']]) usuario(id, n);
	const ana = membro(g, A, []);
	const beto = membro(g, B, []);
	membro(g, C, []);
	// O Discord cai para as buscas de membro (como numa instabilidade de verdade)
	let caiu = false;
	const buscarDeVerdade = g.members.fetch;
	g.members.fetch = async (x: any) => {
		if (caiu) throw fora();
		const m = await buscarDeVerdade(x);
		if (typeof x === 'string' && !m) throw api(10007);
		return m;
	};
	const dmsDe = (id: string) => dms.filter((d) => d.para === id).length;
	const enviosDe = (u: any) => {
		const original = u.send;
		return {
			falhar(e: any) {
				u.send = async () => {
					throw e;
				};
			},
			voltar() {
				u.send = original;
			},
		};
	};

	// ---------- Sorteio ----------
	console.log('Sorteio');
	require(`${SRC}/sorteios/banco`).abrir();
	const validacao = require(`${SRC}/sorteios/validacao`);
	const { rodadaDaValidacao } = require(`${SRC}/sorteios/validacao-motor`);
	const avisoDe = (id: string) => validacao.ultimoAviso(validacao.doSorteio(G, id)[0].id);
	const base = (id: string, extra: any = {}) => ({
		id, guildId: G, titulo: `Sorteio ${id}`, descricao: 'd', vencedores: 1, duracao: '1h', canalId: geral.id, cargosPermitidos: [], cargosDuplos: [], premio: { texto: 'KEY-1', porLinha: false, usadas: 0 },
		status: 'ativo', participantes: { [A]: 1 }, mensagemId: null, terminaEm: Date.now() - 1000, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: Date.now(), enviadoEm: Date.now(), encerradoEm: null, ...extra,
	});
	const noAr = async (s: any) => {
		const m = await geral.send({ content: 'sorteio' });
		s.mensagemId = m.id;
		banco.criarSorteio(s);
		return s;
	};
	caiu = true;
	await noAr(base('s-queda'));
	sorteador.iniciarSorteador(client);
	await ate(() => banco.obterSorteio('s-queda')?.adiado, 'o Discord caiu na hora de escolher: o sorteio fica para daqui a pouco');
	let s = banco.obterSorteio('s-queda');
	ok(s.status === 'ativo' && !s.ganhadores.length && s.adiado.vezes === 1, 'ninguém foi eliminado', s);
	ok(s.adiado.ate > Date.now() + 30_000 && s.adiado.ate < Date.now() + 90_000, 'a próxima tentativa é em 1 minuto');
	let r = await toque(g, 'botao', 'srt:encerrar-sim:s-queda', dono);
	ok(/Discord não respondeu/.test(r.texto) && banco.obterSorteio('s-queda').adiado.vezes === 2, 'Encerrar com o Discord fora: explica e continua tentando', textos(r.ultimo).slice(0, 300));
	caiu = false;
	const antesDaAna = dmsDe(A);
	const postadas = geral.mensagens.length;
	banco.atualizarSorteio('s-queda', (x: any) => (x.adiado.ate = Date.now() - 1));
	sorteador.reprogramarSorteios();
	await ate(() => banco.obterSorteio('s-queda')?.status === 'encerrado' && !banco.obterSorteio('s-queda').aConcluir, 'o Discord voltou: o sorteio termina sozinho');
	s = banco.obterSorteio('s-queda');
	ok(s.ganhadores[0] === A && !s.adiado && geral.mensagens.length === postadas + 1 && dmsDe(A) === antesDaAna + 1 && !s.entregas[A], 'ganhador, resultado e pedido da prova: uma vez só, e o prêmio não sai');

	// O anúncio falha; o pedido da prova chega; na tentativa seguinte só o anúncio sai
	geral.falharEnvio = fora();
	const mAnuncio = geral.mensagens.length;
	await noAr.call(null, base('s-anuncio', {})).catch(() => null);
	geral.falharEnvio = null;
	await noAr(base('s-anuncio2'));
	geral.falharEnvio = fora();
	const n2 = geral.mensagens.length;
	const dmAntes = dmsDe(A);
	await sorteador.encerrarSorteio('s-anuncio2');
	s = banco.obterSorteio('s-anuncio2');
	ok(s.status === 'encerrado' && s.aConcluir?.anunciar?.[0] === A && s.aConcluir.vezes === 1 && dmsDe(A) === dmAntes + 1, 'o anúncio não saiu: fica anotado, e o pedido da prova já foi', s.aConcluir);
	geral.falharEnvio = null;
	// Reinício no meio
	sorteador.pararSorteador();
	banco.atualizarSorteio('s-anuncio2', (x: any) => (x.aConcluir.ate = Date.now() - 1));
	sorteador.iniciarSorteador(client);
	await ate(() => !banco.obterSorteio('s-anuncio2').aConcluir, 'depois de reiniciar: conta o resultado que faltava');
	ok(geral.mensagens.length === n2 + 1 && dmsDe(A) === dmAntes + 1, 'o anúncio sai uma vez e o pedido não se repete', [geral.mensagens.length - n2, dmsDe(A) - dmAntes, mAnuncio]);
	const codigo = geral.mensagens.at(-1).p.nonce;
	ok(typeof codigo === 'string' && codigo.length <= 25 && geral.mensagens.at(-1).p.enforceNonce === true, 'o anúncio leva o código que não deixa repetir', codigo);

	// A DM falha por instabilidade: tento de novo; DM fechada: fica para o painel
	const envioAna = enviosDe(ana.user);
	envioAna.falhar(fora());
	await noAr(base('s-dm'));
	await sorteador.encerrarSorteio('s-dm');
	ok(!banco.obterSorteio('s-dm').aConcluir && avisoDe('s-dm').estado === 'esperando' && avisoDe('s-dm').vezes === 1, 'a DM falhou agora: o pedido fica para a próxima tentativa', avisoDe('s-dm'));
	envioAna.voltar();
	const antesDoPremio = dmsDe(A);
	const canalAntes = geral.mensagens.length;
	require(`${SRC}/sorteios/banco`).rodar('UPDATE avisos SET proxima = 0, comecou = NULL');
	await rodadaDaValidacao(client);
	ok(avisoDe('s-dm').estado === 'enviado' && dmsDe(A) === antesDoPremio + 1 && geral.mensagens.length === canalAntes, 'a DM voltou: só o pedido que faltava (sem anunciar de novo)');
	envioAna.falhar(api(50007, 403));
	await noAr(base('s-fechada'));
	await sorteador.encerrarSorteio('s-fechada');
	s = banco.obterSorteio('s-fechada');
	ok(!s.aConcluir && avisoDe('s-fechada').estado === 'falhou', 'DM fechada: não fica tentando (o painel tem "Avisar de novo")', avisoDe('s-fechada'));
	envioAna.voltar();
	// Quem saiu do servidor de verdade é pulado
	await noAr(base('s-saiu', { participantes: { '719999999999999999': 2, [B]: 1 } }));
	await sorteador.encerrarSorteio('s-saiu');
	igual(banco.obterSorteio('s-saiu').ganhadores, [B], 'quem saiu do servidor é pulado e outra pessoa ganha');
	// Apagar pede confirmação
	r = await toque(g, 'botao', 'srt:apagar:s-saiu', dono);
	checarPainel('sorteio: confirmar apagar', r.ultimo);
	ok(!!banco.obterSorteio('s-saiu') && idsDe(r.ultimo).includes('srt:apagar-sim:s-saiu'), 'apagar o sorteio: primeiro pergunta');
	r = await toque(g, 'botao', 'srt:apagar-sim:s-saiu', dono);
	ok(!banco.obterSorteio('s-saiu') && textos(r.ultimo).includes('apagado'), 'apagar o sorteio: "sim" apaga');
	sorteador.pararSorteador();

	// ---------- Leilão ----------
	console.log('Leilão');
	leiloeiro.iniciarLeiloes(client);
	const novoLeilao = async (titulo: string, lances: [string, number][]) => {
		const rasc = leiloeiro.criarRascunho(g, DONO, { titulo, descricao: '', inicial: 100, incremento: 100, duracao: 3_600_000 });
		leiloeiro.mudarLeilao(G, rasc.l.id, (x: any) => (x.canalId = geral.id));
		const e = await leiloeiro.enviarLeilao(g, rasc.l.id);
		ok('ok' in e, `leilão "${titulo}" enviado`, e);
		leiloeiro.mudarLeilao(G, rasc.l.id, (x: any) => {
			x.lances = lances.map(([userId, valor]) => ({ userId, valor, em: Date.now() }));
			x.totalDeLances = lances.length;
		});
		return rasc.l.id as string;
	};
	const leilao = (id: string) => leiloes.lerLeiloes(G).leiloes[id];
	const l1 = await novoLeilao('Queda', [[A, 100], [B, 200]]);
	caiu = true;
	let e1 = await leiloeiro.encerrarLeilao(G, l1);
	ok('erro' in e1 && /Discord não respondeu/.test(e1.erro) && leilao(l1).status === 'ativo' && leilao(l1).adiado?.vezes === 1 && !leilao(l1).vencedor, 'o Discord caiu: ninguém perde a vez e os lances ficam fechados', e1);
	ok(leilao(l1).terminaEm <= Date.now() && !!leiloeiro.problemaParaDarLance(leilao(l1), ana), 'com o fim pendente, não aceita mais lances');
	caiu = false;
	leiloeiro.mudarLeilao(G, l1, (x: any) => (x.adiado.ate = Date.now() - 1));
	leiloeiro.reprogramarLeiloes();
	await ate(() => leilao(l1).status === 'encerrado' && !leilao(l1).aConcluir, 'o Discord voltou: o leilão termina sozinho');
	igual(leilao(l1).vencedor, { userId: B, valor: 200 }, 'quem estava na frente ganha (não o segundo)');
	// Falha no canal e na DM do vencedor; reinício; cada passo sai uma vez
	const l2 = await novoLeilao('Passos', [[A, 300]]);
	envioAna.falhar(fora());
	geral.falharEnvio = fora();
	const vendedorAntes = dmsDe(DONO);
	await leiloeiro.encerrarLeilao(G, l2);
	igual(leilao(l2).aConcluir?.falta, ['canal', 'vencedor'], 'o que falhou fica anotado');
	igual(dmsDe(DONO), vendedorAntes + 1, 'quem vendeu já foi avisado');
	envioAna.voltar();
	geral.falharEnvio = null;
	leiloeiro.pararLeiloes();
	const [canal2, ana2] = [geral.mensagens.length, dmsDe(A)];
	leiloeiro.mudarLeilao(G, l2, (x: any) => (x.aConcluir.ate = Date.now() - 1));
	leiloeiro.iniciarLeiloes(client);
	await ate(() => leilao(l2).status === 'encerrado' && !leilao(l2).aConcluir, 'depois de reiniciar: termina de contar');
	igual([geral.mensagens.length - canal2, dmsDe(A) - ana2, dmsDe(DONO) - vendedorAntes], [1, 1, 1], 'canal e vencedor uma vez, e o vendedor não recebe de novo');
	const l3 = await novoLeilao('Saiu', [[B, 100], ['719999999999999998', 500]]);
	await leiloeiro.encerrarLeilao(G, l3);
	igual(leilao(l3).vencedor, { userId: B, valor: 100 }, 'quem saiu de verdade perde a vez');
	leiloeiro.pararLeiloes();

	// ---------- Mensagens automáticas ----------
	console.log('Mensagem automática');
	const mensagemPronta = { formato: 'texto', titulo: '', descricao: 'Bom dia', cor: null, imagem: null, video: null, rodape: '', mostrarData: false, botoes: [], canalId: geral.id, mencao: 'ninguem', cargoId: null, publicar: false, atualizadoEm: Date.now() };
	const idAg = 'ag-teste-1';
	ok(
		banco.criarAgendamento({ id: idAg, guildId: G, autorId: DONO, mensagem: { ...mensagemPronta }, repetir: 'diario', horario: 600, data: null, dias: [], fuso: 'America/Sao_Paulo', proximoEnvio: Date.now() - 1000, ativo: true, apagarAnterior: false, ultimoEnvio: null, ultimoErro: null, criadoEm: Date.now(), atualizadoEm: Date.now() }),
		'mensagem automática criada',
	);
	const oAg = () => banco.obterAgendamento(idAg);
	geral.falharEnvio = fora();
	const antesAg = geral.mensagens.length;
	const deste = oAg().proximoEnvio;
	agendador.iniciarAgendador(client);
	await ate(() => oAg().novaTentativa, 'o Discord falhou na hora: fica uma nova tentativa');
	ok(oAg().novaTentativa.de === deste && oAg().novaTentativa.vezes === 1 && oAg().proximoEnvio > Date.now() && oAg().ativo, 'o próximo horário já está marcado', oAg().novaTentativa);
	geral.falharEnvio = null;
	// Reinício entre a falha e a tentativa
	agendador.pararAgendador();
	banco.atualizarAgendamento(idAg, (a: any) => (a.novaTentativa.em = Date.now() - 1));
	agendador.iniciarAgendador(client);
	await ate(() => !oAg().novaTentativa, 'a tentativa sai (mesmo depois de reiniciar)');
	ok(geral.mensagens.length === antesAg + 1 && !oAg().ultimoErro, 'a mensagem saiu uma vez');
	const nonce1 = geral.mensagens.at(-1).p.nonce;
	banco.atualizarAgendamento(idAg, (a: any) => (a.proximoEnvio = Date.now() - 500));
	agendador.reprogramar();
	await ate(() => geral.mensagens.length === antesAg + 2, 'o horário seguinte sai');
	const nonce2 = geral.mensagens.at(-1).p.nonce;
	ok(nonce1 && nonce2 && nonce1 !== nonce2 && nonce1.length <= 25, 'cada horário tem o seu código (senão o Discord ignoraria o segundo)', [nonce1, nonce2]);
	// Velha demais: não sai fora de hora
	banco.atualizarAgendamento(idAg, (a: any) => (a.novaTentativa = { em: Date.now() - 1, vezes: 1, de: Date.now() - 21 * 60_000 }));
	agendador.reprogramar();
	await ate(() => !oAg().novaTentativa, 'tentativa de mais de 20 minutos: descartada');
	ok(geral.mensagens.length === antesAg + 2, 'e nada sai fora de hora');
	agendador.pararAgendador();
	// Editar com outro rascunho aberto
	banco.salvarRascunho(G, DONO, { ...mensagemPronta, descricao: 'Meu anúncio pela metade' });
	r = await toque(g, 'botao', `ag:editar:${idAg}`, dono);
	checarPainel('mensagem automática: trocar o rascunho', r.ultimo);
	ok(banco.obterRascunho(G, DONO).descricao === 'Meu anúncio pela metade' && idsDe(r.ultimo).includes(`ag:editar-sim:${idAg}`), 'editar com um rascunho aberto: primeiro pergunta');
	await toque(g, 'botao', `ag:editar-sim:${idAg}`, dono);
	ok(banco.obterRascunho(G, DONO).agendamentoId === idAg, '"sim" abre a mensagem no editor');

	// ---------- Anúncio: o que apaga o rascunho pergunta antes ----------
	console.log('Anúncio');
	const comRascunho = () => banco.salvarRascunho(G, DONO, { ...mensagemPronta, descricao: 'Rascunho importante' });
	const rascunho = () => banco.obterRascunho(G, DONO);
	comRascunho();
	r = await toque(g, 'botao', 'anu:novo', dono);
	checarPainel('anúncio: começar outro', r.ultimo);
	ok(rascunho()?.descricao === 'Rascunho importante' && idsDe(r.ultimo).includes('anu:novo-sim'), 'Novo anúncio com rascunho: pergunta');
	await toque(g, 'botao', 'anu:novo-sim', dono);
	ok(!rascunho()?.descricao, 'Novo anúncio: "sim" começa do zero');
	comRascunho();
	r = await toque(g, 'botao', 'anu:descartar', dono);
	ok(rascunho()?.descricao === 'Rascunho importante' && idsDe(r.ultimo).includes('anu:descartar-sim'), 'Descartar: pergunta');
	await toque(g, 'botao', 'anu:descartar-sim', dono);
	ok(!rascunho()?.descricao, 'Descartar: "sim" apaga');
	banco.salvarModelo(G, { nome: 'Promo', anuncio: { ...mensagemPronta, descricao: 'Modelo da promo' }, autorId: DONO, atualizadoEm: Date.now() });
	comRascunho();
	r = await toque(g, 'lista', 'anu:usar-modelo', dono, { values: ['Promo'] });
	ok(rascunho()?.descricao === 'Rascunho importante' && idsDe(r.ultimo).includes('anu:usar-modelo-sim:Promo'), 'Usar modelo com rascunho: pergunta', idsDe(r.ultimo));
	await toque(g, 'botao', 'anu:usar-modelo-sim:Promo', dono);
	ok(rascunho()?.descricao === 'Modelo da promo', 'Usar modelo: "sim" troca');
	// @everyone e @here pedem confirmação
	banco.salvarRascunho(G, DONO, { ...mensagemPronta, descricao: 'Atenção', mencao: 'everyone' });
	const qtdGeral = geral.mensagens.length;
	r = await toque(g, 'botao', 'anu:enviar', dono);
	checarPainel('anúncio: confirmar @everyone', r.ultimo);
	ok(geral.mensagens.length === qtdGeral && idsDe(r.ultimo).includes('anu:enviar-sim'), '@everyone: pergunta antes de avisar todo mundo', idsDe(r.ultimo));
	await toque(g, 'botao', 'anu:enviar-sim', dono);
	ok(geral.mensagens.length === qtdGeral + 1, '@everyone: "sim" envia');
	comRascunho();
	r = await toque(g, 'botao', 'anu:reaproveitar', dono);
	ok(rascunho()?.descricao === 'Rascunho importante' && idsDe(r.ultimo).includes('anu:reaproveitar-sim'), 'Reaproveitar com rascunho: pergunta');
	await toque(g, 'botao', 'anu:reaproveitar-sim', dono);
	ok(rascunho()?.descricao === 'Atenção', 'Reaproveitar: "sim" carrega o último enviado', rascunho()?.descricao);

	// ---------- Tickets ----------
	console.log('Tickets');
	const velho = canal(g, novoId(), 'ticket-0007', ChannelType.GuildText);
	const callVelha = canal(g, novoId(), 'call-0007', ChannelType.GuildVoice);
	const jaFoi = novoId();
	dadosDosTickets.mudarTickets(G, (d: any) => d.apagar.push({ numero: 7, canais: [velho.id, callVelha.id], em: Date.now() - 1000 }, { numero: 8, canais: [jaFoi], em: Date.now() - 1000 }));
	const apagarDeVerdade = velho.delete;
	velho.delete = async () => {
		throw fora();
	};
	await atendimento.apagarCanaisFechados(g);
	igual(dadosDosTickets.lerTickets(G).apagar.map((x: any) => [x.numero, x.canais]), [[7, [velho.id]]], 'o canal que não deu para apagar continua na lista; os outros saem');
	velho.delete = apagarDeVerdade;
	await atendimento.apagarCanaisFechados(g);
	ok(!g.channels.cache.has(velho.id) && !dadosDosTickets.lerTickets(G).apagar.length, 'na próxima volta do relógio ele é apagado');

	// ---------- Convites ----------
	console.log('Convites');
	const lista = new Map([['abc', { code: 'abc', uses: 0, maxUses: 0, inviterId: A }]]);
	g.invites = { fetch: async () => new Collection([...lista].map(([k, v]) => [k, { ...v }])) };
	banco.salvarModulo(G, 'convites', { ativo: true, canalId: logs.id, mensagem: '{convidou} {convites}', mensagemDesconhecido: 'x', mensagemVanity: 'x', recompensas: [] });
	await convites.carregarConvites(g);
	const novato = membro(g, '720000000000000001', []);
	lista.get('abc')!.uses = 1;
	await convites.registrarEntradaConvite(novato);
	const placar = () => banco.verModulo(G, 'convites_dados').contagem[A];
	igual([placar().entradas, placar().saidas], [1, 0], 'entrou pelo convite da Ana');
	await convites.registrarSaidaConvite(novato);
	await convites.registrarSaidaConvite(novato);
	igual([placar().entradas, placar().saidas], [1, 1], 'a mesma saída não desconta duas vezes');
	lista.get('abc')!.uses = 2;
	await convites.registrarEntradaConvite(novato);
	igual([placar().entradas, placar().saidas], [1, 0], 'voltou pelo mesmo convite: a saída é desfeita');
	await convites.registrarSaidaConvite(novato);
	igual([placar().entradas, placar().saidas], [1, 1], 'saiu de novo: conta outra vez');

	// ---------- Anti-Raid ----------
	console.log('Anti-Raid');
	const ruim = membro(g, '730000000000000001', [cargo(g, novoId(), 'Mod', 5, PermissionFlagsBits.ManageChannels)]);
	ruim.bannable = true;
	let banidos = 0;
	ruim.ban = async () => void banidos++;
	const limite = { ativo: true, porMinuto: 1, porHora: 10 };
	banco.salvarModulo(G, 'antiraid', {
		ativo: true, punicao: 'banir', canalLogs: logs.id, cargosImunes: [], cargosBots: [], protegerUrl: false,
		protecoes: { cargos: limite, canais: limite, banimentos: limite, expulsoes: limite, cargosSensiveis: { ...limite }, bots: { ...limite } },
	});
	const apagou = () => antiraid.aoRegistroDeAuditoria({ executorId: ruim.id, action: AuditLogEvent.ChannelDelete, targetId: '1', changes: [] } as any, g);
	await apagou();
	caiu = true;
	const nLogs = logs.mensagens.length;
	await apagou();
	ok(banidos === 0 && logs.mensagens.length === nLogs + 1 && /Discord não respondeu/.test(textos(logs.mensagens.at(-1).p)), 'o Discord não respondeu: registra que não puniu', textos(logs.mensagens.at(-1)?.p));
	caiu = false;
	await apagou();
	igual(banidos, 1, 'a próxima ação dela é punida (não ficou como "já punida")');

	// ---------- Backup ----------
	console.log('Backup');
	for (let k = 0; k < 12; k++) canal(g, novoId(), `canal-${k}`, ChannelType.GuildText);
	await toque(g, 'botao', 'bkp:fazer', dono);
	await ate(() => backup.dados.lerBackup(G), 'primeiro backup feito');
	const completo = backup.dados.lerBackup(G);
	const guardados = [...g.channels.cache.entries()];
	for (const [id, c] of guardados) if (/^canal-/.test(c.name)) g.channels.cache.delete(id);
	r = await toque(g, 'botao', 'bkp:fazer', dono);
	checarPainel('backup: o servidor encolheu', r.ultimo);
	ok(backup.dados.lerBackup(G).feitoEm === completo.feitoEm && idsDe(r.ultimo).includes('bkp:fazer-sim') && idsDe(r.ultimo).includes('bkp:restaurar'), 'servidor bem menor: pergunta antes e oferece restaurar', idsDe(r.ultimo));
	const automatico = await backup.fazer.fazerBackup(g, DONO, { automatico: true }).then(() => null, (e: any) => e);
	ok(automatico && /Mantive o backup anterior/.test(automatico.message) && backup.dados.lerBackup(G).feitoEm === completo.feitoEm, 'o backup automático não troca o completo por um vazio', String(automatico));
	r = await toque(g, 'botao', 'bkp:fazer-sim', dono);
	await ate(() => backup.dados.lerBackup(G).feitoEm !== completo.feitoEm, '"mesmo assim": faz o novo');
	igual(backup.dados.lerBackup(G, 'anterior')?.feitoEm, completo.feitoEm, 'o completo continua guardado como anterior');
	r = await toque(g, 'botao', 'bkp:restaurar', dono);
	const opcoes = menusDe(r.ultimo).flatMap((m) => (m.options ?? []).map((o: any) => o.value));
	ok(opcoes.includes(G) && opcoes.includes(`${G}:anterior`), 'Restaurar oferece os dois', opcoes);
	r = await toque(g, 'lista', 'bkp:escolher', dono, { values: [`${G}:anterior`] });
	checarPainel('backup: restaurar o anterior', r.ultimo);
	ok(idsDe(r.ultimo).includes(`bkp:confirmar:${G}:anterior`), 'o anterior pode ser restaurado', idsDe(r.ultimo));

	console.log(`  (${checagens} conferências)`);
	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	banco.salvarPendencias();
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('ERRO', e);
	process.exit(1);
});
