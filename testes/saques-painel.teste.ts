/* O painel dos saques dos afiliados: quem abre, ligar, o canal, a lista, o histórico e o que falta configurar. */
import { PermissionFlagsBits as P } from 'discord.js';
import { ChannelType, andar, cl, cliente, pedirSaque, podeTudo, site } from './apoio/site';
import { BOT_ID, DONO, SRC, botaoDe, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, esperar, idsDe, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';
import { tela as guardarTela } from './apoio/entregas';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('afiliados/dados'), B = mod('afiliados/banco'), Q = mod('afiliados/saques'), M = mod('afiliados/saques-motor');
const { _filasVazias } = mod('logs/registrar');
const REAIS = 100;
const CHAVE = 'lorena.pix@exemplo.com';

conferir('saques: painel', async () => {
	const g = criarServidor('770000000000000082', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const permissoes = mod('permissoes');
	const cAdm = cargo(g, novoId(), 'CEO', 20, P.Administrator), cPaga = cargo(g, novoId(), 'Pagamentos', 9, 0n), cAfiliados = cargo(g, novoId(), 'Cuida dos afiliados', 8, 0n);
	permissoes.salvarCargosDaFuncao(g.id, 'saques', [cPaga.id]);
	permissoes.salvarCargosDaFuncao(g.id, 'afiliados', [cAfiliados.id]);
	const chefe = membro(g, novoId(), [cAdm]), paga = membro(g, novoId(), [cPaga]), soAfiliados = membro(g, novoId(), [cAfiliados]), comum = membro(g, novoId(), []);
	let icones = 990000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icones++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);
	const logs = podeTudo(canal(g, novoId(), 'registros', ChannelType.GuildText));
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	const toque = (id: string, quem: any = chefe, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const tela = (nome: string, r: any, op: any = {}): string => {
		checarPainel(nome, r.ultimo, op);
		guardarTela(nome, r.ultimo);
		igual(r.ultimo.allowedMentions, { parse: [] }, `${nome}: não menciona ninguém`);
		igual(idsDe(r.ultimo).filter((id) => !/^(?:saq:|afl:inicio$|cfg:inicio$|painel:inicio$)/.test(id)), [], `${nome}: todos os botões são daqui`);
		return textos(r.ultimo).replace(/\u00a0/g, ' ');
	};
	B.abrir();

	// ---------- Quem abre ----------
	let x = await toque('painel:ir:configuracoes', paga);
	ok(/Saques dos afiliados/.test(textos(x.ultimo)), 'quem só cuida dos saques cai direto neles', textos(x.ultimo));
	ok(!idsDe(x.ultimo).includes('afl:inicio'), 'e não volta para uma tela que não pode abrir', idsDe(x.ultimo));
	x = await toque('afl:inicio', paga);
	ok(/permissão/i.test(x.texto), 'os Afiliados continuam fechados para ele');
	x = await toque('afl:inicio', soAfiliados);
	ok(botaoDe(x.ultimo, 'saq:inicio')?.disabled === true, 'quem só cuida dos afiliados vê o botão dos saques travado');
	x = await toque('afl:inicio');
	ok(botaoDe(x.ultimo, 'saq:inicio') && !botaoDe(x.ultimo, 'saq:inicio').disabled && /Saques\*\* · desligados/.test(textos(x.ultimo)), 'a administração abre', textos(x.ultimo));
	checarPainel('Afiliados', x.ultimo);
	for (const quem of [comum, soAfiliados]) for (const id of ['inicio', 'ligar', 'criarcanal', 'lista:abertos:0', 'repetir', 'atualizar']) {
		const y = await toque(`saq:${id}`, quem);
		ok(/permissão/i.test(y.texto) && !/Saques dos afiliados/.test(y.texto), `sem a função, saq:${id} não abre`, y.texto.slice(0, 200));
	}
	x = await cl(g, 'canais', 'saq:canal', soAfiliados, { efemera: true, values: [logs.id] });
	ok(/permissão/i.test(x.texto) && !D.lerConfig(g.id).saquesCanal, 'nem escolhe o canal');

	// ---------- Desligado, e ligar sem o site ----------
	let t = tela('Saques desligado', await toque('saq:inicio'));
	ok(/Recebimento\*\* · desligado/.test(t) && /Canal\*\* · nenhum/.test(t) && /0 aguardando/.test(t), 'desligado: diz como está', t);
	x = await toque('saq:ligar');
	t = tela('Saques sem o site', x);
	ok(/Liguei\./.test(t) && /Site: /.test(t), 'ligado sem a conexão, diz o que falta', t);
	const c = g.channels.cache.get(D.lerConfig(g.id).saquesCanal)!;
	mod('pedidos/dados').receberNesteServidor(g.id);
	site.semFila = 'afiliados/saques';
	t = tela('Saques sem a rota', await toque('saq:atualizar'));
	ok(/ainda não manda os saques/.test(t), 'e se o site ainda não tem essa rota, também', t);
	site.semFila = '';
	t = tela('Saques ligado', await toque('saq:atualizar'));
	ok(/Recebimento\*\* · ligado/.test(t) && !/ainda não manda/.test(t) && !/⚠|aviso/.test(t), 'com tudo certo, sem aviso', t);
	igual(botaoDe(x.ultimo, 'saq:criarcanal'), undefined, 'com canal, não oferece criar');

	// ---------- O canal ----------
	x = await cl(g, 'canais', 'saq:canal', chefe, { efemera: true, values: [canal(g, novoId(), 'geral', ChannelType.GuildText).id] });
	t = tela('Saques canal aberto', x);
	ok(/não vou postar ali ainda: outras pessoas veem esse canal/.test(t), 'um canal que todos veem não serve', t);
	x = await cl(g, 'canais', 'saq:canal', chefe, { efemera: true, values: [c.id] });
	ok(/Cada saque ganha uma mensagem/.test(textos(x.ultimo)) && D.lerConfig(g.id).saquesCanal === c.id, 'e o certo serve');
	const naCentral = await toque('cfg:canais');
	ok(!naCentral.erro, 'Configurações → Canais abre');

	// ---------- A lista e o histórico ----------
	const lorena = cliente('lorena', g);
	site.afiliados.set('afi_lorena', { discord_id: lorena.id, nome: 'Lorena', vendas: [] });
	site.saldos.set('afi_lorena', { disponivel: 5000 * REAIS, reservado: 0 });
	const rodar = async () => (await M.rodadaDosSaques(client), andar(31_000), await M.rodadaDosSaques(client));
	const ids = Array.from({ length: 10 }, (_, n) => (andar(1000), pedirSaque('afi_lorena', (n + 1) * 10 * REAIS, { tipo: 'email', chave: CHAVE }).saque.id));
	await rodar();
	t = tela('Saques com pedidos', await toque('saq:inicio'));
	ok(/10 aguardando · 0 para pagar/.test(t), 'conta os que esperam', t);
	await cl(g, 'botao', `saq:aprovar:${ids[1]}`, paga, { channelId: c.id });
	await cl(g, 'modal', `saq:rejeitar:${ids[0]}`, paga, { channelId: c.id, campos: { motivo: 'Chave errada' } });
	await rodar();
	t = textos((await toque('afl:inicio')).ultimo).replace(/\u00a0/g, ' ');
	ok(/Saques\*\* · ligados · 8 aguardando aprovação · 1 para pagar \(R\$ 20,00\)/.test(t), 'a tela dos afiliados resume', t);
	x = await toque('saq:lista:abertos:0', paga);
	t = tela('Saques lista', x, { emojiDoUsuario: true });
	ok(/9 saques · página 1 de 2/.test(t) && !t.includes(ids[0]) && t.indexOf(ids[1]) < t.indexOf(ids[2]), 'os em aberto, do mais antigo para o mais novo', t);
	igual(menusDe(x.ultimo)[0].options.length, 8, 'com um menu para abrir cada um');
	t = tela('Saques lista 2', await toque('saq:lista:abertos:1', paga), { emojiDoUsuario: true });
	ok(t.includes(ids[9]) && !t.includes(ids[1]), 'a segunda página');
	t = tela('Saques todos', await toque('saq:lista:todos:99', paga), { emojiDoUsuario: true });
	ok(/10 saques · página 2 de 2/.test(t) && t.includes(ids[0]), 'todos, e uma página que não existe cai na última', t);
	x = await cl(g, 'lista', 'saq:ver', paga, { efemera: true, values: [ids[0]] });
	t = tela('Saques historico', x, { emojiDoUsuario: true });
	ok(/Saque solicitado/.test(t) && t.includes(`<@${paga.id}>`) && /Chave errada/.test(t) && /DM ao afiliado:\*\* enviada/.test(t) && !comoJson(x.ultimo).includes(CHAVE), 'o histórico tem quem fez, o motivo e a DM, sem a chave inteira', t);
	x = await cl(g, 'lista', 'saq:ver', paga, { efemera: true, values: ['SAQ-0'] });
	ok(/Não achei esse saque/.test(textos(x.ultimo)), 'um que não existe volta para o começo');
	// Um histórico comprido continua cabendo
	for (let n = 0; n < 40; n++) B.rodar("INSERT INTO saques_historico (guild, saque, tipo, texto, em) VALUES (?, ?, 'alerta', ?, ?)", g.id, ids[2], `aviso ${n} ${'x'.repeat(200)}`, Date.now());
	x = await cl(g, 'lista', 'saq:ver', paga, { efemera: true, values: [ids[2]] });
	t = tela('Saques historico longo', x, { emojiDoUsuario: true });
	ok(/mais antigos não couberam/.test(t) && t.includes('aviso 39') && !t.includes('aviso 0 '), 'ficam os mais novos', t);
	x = await toque('saq:repetir');
	ok(/Não há DM/.test(textos(x.ultimo)), 'sem DM perdida, diz isso');

	// ---------- Desligar ----------
	logs.mensagens.length = 0;
	x = await toque('saq:ligar');
	await esperar(20);
	await _filasVazias();
	ok(!D.lerConfig(g.id).saquesAtivo && /Desliguei/.test(textos(x.ultimo)) && logs.mensagens.some((m: any) => comoJson(m.p).includes('saques dos afiliados desligados')), 'desligar fica registrado');
	igual(Q.contarSaques(g.id).aguardando, 8, 'e nada se perde');
	x = await toque('saq:inicio', paga);
	igual(D.lerConfig(g.id).ativo, false, 'as notificações de vendas têm o próprio botão');

	// ---------- Sem o banco ----------
	B.fechar();
	for (const id of ['inicio', 'lista:abertos:0', 'repetir', 'atualizar', `aprovar:${ids[3]}`]) {
		const y = await toque(`saq:${id}`);
		ok(!y.erro && /banco/.test(y.texto), `sem o banco, saq:${id} diz o que houve`, y.texto.slice(0, 300));
	}
	x = await toque('saq:ligar');
	ok(/Liguei/.test(textos(x.ultimo)) && Q.contarSaques(g.id).aguardando === 8, 'ligar tenta abrir de novo, e está tudo lá');
});
