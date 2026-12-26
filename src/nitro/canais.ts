import { ChannelType, DiscordAPIError, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, type CategoryChannel, type Guild, type GuildBasedChannel, type TextChannel } from 'discord.js';
import { COR_DO_LOG } from '../logs/registrar';
import { nomeSimples, visivelParaTodos } from '../painel/canais-automaticos';
import { LIMITE_DA_CATEGORIA, slug } from '../tickets/dados';
import { nomesPara } from '../tickets/atendimento';
import { lerConversa, montarTranscript } from '../tickets/transcript';
import { DA_EQUIPE, DO_CLIENTE, darAcesso, permissoesPrivadas, renomearCanal, soLer, tirarAcesso } from '../util/canal-privado';
import { acharNoCanal, buscarCanal, codigoDe, esperaDaTentativa, falhaPassageira, mandar } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { escreverData } from '../util/tempo';
import { quantoTempo } from '../util/texto';
import { comTrava } from '../util/trava';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { problemaDoBanco } from './banco';
import { DIA, ehCanalDaFila, lerConfig, mudarConfig } from './dados';
import { cargosQueVeem } from './equipe';
import { ID_NTR } from './ids';
import { avisoAoCliente, avisoAosEntregadores, cartaoDoPedido, marcaDoCliente, semSegredos } from './mensagem';
import { SITUACOES, anotar, avisarSite, comCanal, conferirCargos, esquecerTeste, gravar, idCurto, linhasDosItens, naFila, pedidoDoCanal, perderCanal, perderMensagem, refazer, valorDe, verPedido, type PedidoNitro } from './pedidos';
import { registrar } from './registros';

/**
 * O canal de cada pedido. O banco diz como ele deve estar (o canal, quem vê, a mensagem, em que categoria), e `arrumar`
 * deixa o Discord assim. Repetir não faz nada de novo: depois de um reinício ou de uma falha, é só chamar outra vez.
 */

const P = PermissionFlagsBits;
/** Quantas vezes crio o canal de um pedido sem ninguém pedir. */
export const MAX_CRIACOES = 3;
const MOTIVO = 'Fila de Nitro';
const CATEGORIAS = { fila: '📂 FILA DE ESPERA', arquivo: '📁 PEDIDOS FINALIZADOS' } as const;
const MAX_CATEGORIAS = 10;
/** O relógio dos pendentes, como na referência, e o que ele vira no fim. */
const ESPERANDO = '🕕';
const EMOJI_DO_FIM = { entregue: '✅', cancelado: '❌' } as const;

/** O que falta ao bot para cuidar da fila neste servidor (vazio = nada). */
export function faltaParaOsCanais(guild: Guild): string[] {
	const tenho = guild.members.me?.permissions;
	const precisa: [bigint, string][] = [
		[P.ManageChannels, 'Gerenciar canais'],
		[P.ManageRoles, 'Gerenciar cargos (é com ela que o Discord deixa mudar quem vê cada canal)'],
		[P.ViewChannel, 'Ver canais'],
		[P.SendMessages, 'Enviar mensagens'],
		[P.ReadMessageHistory, 'Ler histórico de mensagens'],
	];
	return precisa.filter(([bit]) => !tenho?.has(bit)).map(([, nome]) => nome);
}

/** Por que não deu certo no Discord, para a equipe. */
export function porque(e: unknown): string {
	if (falhaPassageira(e)) return 'o Discord não respondeu';
	return e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached ? 'o servidor chegou ao limite de 500 canais do Discord: apague canais antigos' : explicarErro(e);
}

// ---------- As categorias ----------

const ehCategoria = (c: GuildBasedChannel | undefined): c is CategoryChannel => c?.type === ChannelType.GuildCategory;
const temVaga = (c: CategoryChannel) => c.children.cache.size < LIMITE_DA_CATEGORIA;

/** Uma mudança de categoria por vez no servidor: dois pedidos juntos não criam a mesma categoria nem disputam a última vaga. */
const nasCategorias = <T>(guild: Guild, fazer: () => Promise<T>) => comTrava(`nitro-categorias:${guild.id}`, fazer);

/** A categoria escolhida; sem ela, a que já existe com esse nome; sem nenhuma, crio. Cheia (50 canais), vem a próxima: "… 2". */
async function categoria(guild: Guild, qual: keyof typeof CATEGORIAS): Promise<CategoryChannel> {
	const campo = qual === 'fila' ? 'categoriaId' : 'arquivoId';
	const escolhida = guild.channels.cache.get(lerConfig(guild.id)[campo] ?? '');
	if (ehCategoria(escolhida) && temVaga(escolhida)) return escolhida;
	const nome = ehCategoria(escolhida) ? escolhida.name : CATEGORIAS[qual];
	for (let n = 1; n <= MAX_CATEGORIAS; n++) {
		const procurada = n === 1 ? nome : `${nome} ${n}`;
		const iguais = [...guild.channels.cache.values()].filter((c): c is CategoryChannel => ehCategoria(c) && nomeSimples(c.name) === nomeSimples(procurada));
		const existente = iguais.find(temVaga);
		if (!existente && iguais.length) continue;
		const c = existente ?? (await guild.channels.create({ name: procurada, type: ChannelType.GuildCategory, permissionOverwrites: permissoesPrivadas(guild, { cargos: cargosQueVeem(guild) }), reason: MOTIVO }));
		// Guardo a primeira: assim ela pode mudar de nome
		if (!ehCategoria(escolhida) && n === 1) mudarConfig(guild.id, (x) => void (x[campo] = c.id));
		return c;
	}
	throw new ErroDeUsuario(`as categorias “${nome}” estão cheias (${LIMITE_DA_CATEGORIA} canais em cada): apague canais antigos ou escolha outra categoria`);
}

// ---------- Criar e achar ----------

/** O começo do assunto do canal: é por ele que acho o canal se o bot desligar logo depois de criar. */
const marcaDoTopico = (id: string) => `Pedido #${id} ·`;
const acharPeloTopico = (guild: Guild, id: string) =>
	guild.channels.cache.find((c): c is TextChannel => c.type === ChannelType.GuildText && !!c.topic?.startsWith(marcaDoTopico(id)) && !visivelParaTodos(guild, c));

/** "🕕・lorena・AM-b25b4a1b". O Discord passa os nomes de canal para minúsculas. */
export function nomeDoCanal(p: PedidoNitro, usuario: string | null): string {
	const pessoa = (usuario ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '') || (nomeSimples(p.cliente ?? '') ? slug(p.cliente!, 32) : 'cliente');
	return `${ESPERANDO}・${pessoa.slice(0, 32)}・${idCurto(p.id)}`;
}
/** Troca só o emoji do começo: o resto do nome alguém da equipe pode ter mudado. */
const comEmoji = (nome: string, emoji: string) => `${emoji}・${nome.replace(/^[^・]*・/, '')}`.slice(0, 100);

interface Achado {
	canal: TextChannel;
	p: PedidoNitro;
}
/** Este passa a ser o canal do pedido: vai para o histórico, para os registros e para o site. */
function ficarCom(guild: Guild, canal: TextChannel, p: PedidoNitro, campos: Partial<Pick<PedidoNitro, 'mensagem' | 'cargos' | 'sair' | 'acesso'>>, comoFoi: string): Achado {
	const pronto = gravar(p, { canal: canal.id, arquivado: false, criacoes: p.criacoes + 1, ...campos });
	anotar(pronto, 'canal', comoFoi);
	avisarSite(pronto, pronto.situacao);
	void registrar(guild, p.criacoes ? 'canal' : 'novo', pronto, p.criacoes ? { titulo: 'O pedido tem outro canal' } : { cor: COR_DO_LOG.bom });
	return { canal, p: pronto };
}

async function criarCanal(guild: Guild, p: PedidoNitro): Promise<Achado> {
	const falta = faltaParaOsCanais(guild);
	if (falta.length) throw new ErroDeUsuario(`falta a permissão ${falta[0]}`);
	if (p.criacoes >= MAX_CRIACOES) throw new ErroDeUsuario(`o canal foi apagado ${MAX_CRIACOES} vezes: use **Criar o canal de novo** no pedido`);
	const membro = p.pessoa ? await buscarMembro(guild, p.pessoa) : null;
	const cargos = cargosQueVeem(guild);
	const canal = await guild.channels.create({
		name: nomeDoCanal(p, membro?.user.username ?? null),
		type: ChannelType.GuildText,
		parent: (await categoria(guild, 'fila')).id,
		topic: `${marcaDoTopico(p.id)} ${linhasDosItens(p).join(', ')}`.slice(0, 1000),
		permissionOverwrites: permissoesPrivadas(guild, { pessoas: membro ? [membro.id] : [], cargos }),
		reason: `${MOTIVO}: pedido ${p.id}`,
	});
	return ficarCom(guild, canal, p, { cargos, sair: null, acesso: membro ? 'tem' : p.pessoa ? 'fora' : 'falta' }, `Canal ${canal.name} criado${membro ? '' : ', ainda sem o cliente'}`);
}

/** A mensagem principal que já está no canal: a que mandei, mas não deu tempo de guardar qual era. */
const acharMensagem = (canal: TextChannel, p: PedidoNitro) => acharNoCanal(canal, `${ID_NTR.status}:${p.id}"`);

/** O canal do pedido: o que está guardado, o que criei antes de um reinício, ou um novo (só para quem ainda espera). */
async function canalDo(guild: Guild, p: PedidoNitro): Promise<Achado | null> {
	const atual = p.canal ? await buscarCanal(guild, p.canal) : null;
	if (atual?.type === ChannelType.GuildText) return { canal: atual, p: p.mensagem ? p : gravar(p, { mensagem: await acharMensagem(atual, p) }) };
	const sem = p.canal ? perdi(guild, p) : p;
	if (!naFila(sem.situacao)) return null;
	const achado = acharPeloTopico(guild, sem.id);
	return achado ? ficarCom(guild, achado, sem, { mensagem: await acharMensagem(achado, sem), acesso: 'falta' }, `Achei o canal ${achado.name}, que eu já tinha criado`) : criarCanal(guild, sem);
}

/** O canal foi apagado. O pedido fica como está; quem ainda espera a entrega ganha outro canal. */
function perdi(guild: Guild, p: PedidoNitro): PedidoNitro {
	const sem = perderCanal(p);
	anotar(p, 'canal', 'O canal foi apagado');
	void registrar(guild, 'canal', p, { titulo: 'Canal apagado', cor: COR_DO_LOG.atencao, linhas: [['Agora', naFila(p.situacao) ? 'crio outro, com os mesmos dados' : 'o pedido já tinha terminado: não crio outro']] });
	return sem;
}

// ---------- Acertar ----------

async function acertarCargos(guild: Guild, canal: TextChannel, p: PedidoNitro): Promise<PedidoNitro> {
	const quer = cargosQueVeem(guild);
	for (const id of quer.filter((x) => !p.cargos.includes(x))) await darAcesso(canal, id, OverwriteType.Role, DA_EQUIPE, MOTIVO);
	for (const id of p.cargos.filter((x) => !quer.includes(x))) await tirarAcesso(canal, id, MOTIVO);
	return gravar(p, { cargos: quer });
}

const mudarDeCategoria = (guild: Guild, canal: TextChannel, qual: keyof typeof CATEGORIAS) =>
	nasCategorias(guild, async () => {
		const pai = await categoria(guild, qual);
		if (canal.parentId !== pai.id) await canal.setParent(pai.id, { lockPermissions: false, reason: MOTIVO });
		return pai;
	});

/** Apagaram a categoria: o Discord deixa os canais dela soltos no servidor. */
const ficouSolto = (canal: GuildBasedChannel, p: PedidoNitro) => !canal.parentId && (p.arquivado || naFila(p.situacao));

/** Um pedido que voltou para a fila sai da categoria dos finalizados. */
async function tirarDoArquivo(guild: Guild, canal: TextChannel, p: PedidoNitro): Promise<PedidoNitro> {
	await mudarDeCategoria(guild, canal, 'fila');
	await renomearCanal(canal, comEmoji(canal.name, ESPERANDO), MOTIVO);
	return gravar(p, { arquivado: false });
}

async function acertarCliente(guild: Guild, canal: TextChannel, p: PedidoNitro): Promise<PedidoNitro> {
	if (p.sair) {
		if (p.sair !== p.pessoa) await tirarAcesso(canal, p.sair, `${MOTIVO}: o cliente trocou de conta`);
		p = gravar(p, { sair: null });
	}
	if (!p.pessoa || p.acesso !== 'falta' || !naFila(p.situacao)) return p;
	const membro = await buscarMembro(guild, p.pessoa);
	if (!membro) return gravar(p, { acesso: 'fora' });
	await darAcesso(canal, p.pessoa, OverwriteType.Member, DO_CLIENTE, MOTIVO);
	// O canal foi criado sem saber quem era: ganha o nome de usuário. Um nome que a equipe trocou fica
	const nome = nomeDoCanal(p, membro.user.username);
	const [emoji, , codigo] = canal.name.split('・');
	if (emoji === ESPERANDO && codigo?.toLowerCase() === idCurto(p.id).toLowerCase() && canal.name.toLowerCase() !== nome.toLowerCase()) await renomearCanal(canal, nome, MOTIVO);
	anotar(p, 'cliente', `<@${p.pessoa}> já vê o canal`);
	return gravar(p, { acesso: 'tem', dizer: p.mensagem ? 'chegou' : null });
}

/** Manda ou edita a mensagem principal. Se ela foi apagada, vai de novo. */
async function acertarMensagem(guild: Guild, canal: TextChannel, p: PedidoNitro): Promise<PedidoNitro> {
	const cartao = cartaoDoPedido(guild.id, p);
	const resumo = codigoDe(JSON.stringify(cartao.components.map((c) => c.toJSON())));
	if (p.mensagem) {
		if (p.cartao === resumo) return p;
		try {
			await canal.messages.edit(p.mensagem, { ...cartao, allowedMentions: { parse: [] } });
			return gravar(p, { cartao: resumo });
		} catch (e) {
			if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) throw e;
		}
	}
	const primeira = !p.mensagem;
	const nova = await mandar(canal, { ...cartao, allowedMentions: primeira ? marcaDoCliente(p) : { parse: [] } }, { codigo: codigoDe('nitro', guild.id, p.id, canal.id, p.mensagem) });
	p = gravar(p, { mensagem: nova.id, cartao: resumo });
	const aviso = primeira && naFila(p.situacao) ? avisoAosEntregadores(guild) : null;
	if (aviso) await mandar(canal, aviso, { codigo: codigoDe('nitro-equipe', guild.id, p.id, canal.id) });
	return p;
}

const travaDo = (guildId: string, id: string) => `nitro:${guildId}:${id}`;

/** Deixa o canal do pedido como o banco diz. O que falhar é repetido, cada vez com mais espera. */
export const arrumar = (guild: Guild, id: string): Promise<void> => comTrava(travaDo(guild.id, id), () => arrumarJa(guild, id));
async function arrumarJa(guild: Guild, id: string): Promise<void> {
	const inicio = verPedido(guild.id, id);
	if (!inicio || inicio.versao === inicio.feito) return;
	try {
		const achado = await nasCategorias(guild, () => canalDo(guild, inicio));
		let p = achado?.p ?? inicio;
		if (achado) {
			const { canal } = achado;
			p = await acertarCargos(guild, canal, p);
			if (p.arquivado && naFila(p.situacao)) p = await tirarDoArquivo(guild, canal, p);
			else if (ficouSolto(canal, p)) await mudarDeCategoria(guild, canal, p.arquivado ? 'arquivo' : 'fila');
			p = await acertarCliente(guild, canal, p);
			p = await acertarMensagem(guild, canal, p);
			if (p.dizer) {
				await mandar(canal, avisoAoCliente(guild.id, p), { codigo: codigoDe('nitro-dizer', guild.id, id, p.dizer, p.versao) });
				p = gravar(p, { dizer: null });
			}
		}
		gravar(p, { feito: p.versao, vezes: 0, proxima: 0, erro: null });
	} catch (e) {
		falhou(guild, id, e);
	}
}

/** Guarda o motivo e quando tento de novo. A equipe fica sabendo uma vez por motivo. */
function falhou(guild: Guild, id: string, e: unknown) {
	const p = verPedido(guild.id, id);
	if (!p) return;
	if (p.canal && e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownChannel) {
		// Apagado, e o aviso do Discord ainda não chegou
		guild.channels.cache.delete(p.canal);
		perdi(guild, p);
		return;
	}
	const motivo = porque(e);
	gravar(p, { erro: motivo, vezes: p.vezes + 1, proxima: Date.now() + esperaDaTentativa(p.vezes + 1) });
	if (p.erro === motivo) return;
	anotar(p, 'falha', motivo);
	console.warn(`🚚 Fila de Nitro: não consegui acertar o canal de um pedido em "${guild.name}": ${motivo}`);
	void registrar(guild, 'falha', p, { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo], ['Tento de novo', 'sozinho, daqui a pouco']] });
}

// ---------- Depois do fim ----------

/** Arquiva ou apaga o canal de um pedido que terminou, se já está na hora. */
export const guardar = (guild: Guild, id: string): Promise<void> => comTrava(travaDo(guild.id, id), async () => {
	const p = verPedido(guild.id, id);
	const agora = Date.now();
	const deu = (em: number | null) => em !== null && em <= agora;
	if (!p?.canal || naFila(p.situacao) || !(deu(p.guardar) || deu(p.apagar))) return;
	try {
		const canal = await buscarCanal(guild, p.canal);
		if (canal?.type !== ChannelType.GuildText) perdi(guild, p);
		else if (deu(p.apagar) || lerConfig(guild.id).depois === 'apagar') await apagarCanal(guild, canal, p);
		else await arquivar(guild, canal, p);
	} catch (e) {
		falhou(guild, id, e);
	}
});

async function arquivar(guild: Guild, canal: TextChannel, p: PedidoNitro) {
	const cfg = lerConfig(guild.id);
	if (cfg.depois === 'manter') return void gravar(p, { guardar: null });
	let { acesso } = p;
	if (p.pessoa && acesso === 'tem') {
		// Quem saiu do servidor depois da entrega também perde o acesso
		const continua = cfg.depois !== 'esconder' && !!(await buscarMembro(guild, p.pessoa));
		await (continua ? soLer : tirarAcesso)(canal, p.pessoa, `${MOTIVO}: pedido finalizado`);
		if (!continua) acesso = 'falta';
	}
	const pai = await mudarDeCategoria(guild, canal, 'arquivo');
	await renomearCanal(canal, comEmoji(canal.name, EMOJI_DO_FIM[p.situacao as keyof typeof EMOJI_DO_FIM]), MOTIVO);
	const pronto = gravar(p, { acesso, arquivado: true, guardar: null, apagar: cfg.apagarDepois ? Date.now() + cfg.apagarDepois * DIA : null, vezes: 0, proxima: 0, erro: null });
	anotar(p, 'canal', `Canal arquivado em ${pai.name}`);
	void registrar(guild, 'canal', pronto, { titulo: 'Canal arquivado', linhas: [['Categoria', pai.name]] });
}

/** Os canais que eu mesmo estou apagando agora. */
const apagando = new Set<string>();
/** Até que mensagem a conversa de cada canal já foi para os registros: se apagar falhar, não mando o mesmo arquivo de novo. */
const guardadas = new Map<string, string>();

async function guardarConversa(guild: Guild, canal: TextChannel, p: PedidoNitro) {
	const mensagens = await lerConversa(canal);
	const ultima = mensagens.at(-1)?.id ?? '';
	if (guardadas.get(canal.id) === ultima) return;
	const conteudo = montarTranscript(
		mensagens,
		{
			servidor: guild.name,
			icone: guild.iconURL({ size: 128, extension: 'png' }),
			titulo: `Entrega do pedido ${idCurto(p.id)}`,
			linhas: [
				['Pedido', p.id],
				['Cliente', p.pessoa ?? p.cliente ?? '—'],
				['Produto', linhasDosItens(p).join(', ')],
				['Total', valorDe(p) ?? '—'],
				['Situação', SITUACOES[p.situacao].nome],
				['Entregador', (p.entregador && guild.members.cache.get(p.entregador)?.displayName) ?? p.entregador ?? '—'],
				['Pagamento aprovado em', escreverData(p.aprovado, 'dataEHora')],
				['Encerrado em', escreverData(p.encerrado ?? p.mudou, 'dataEHora')],
			],
			esconder: semSegredos,
		},
		nomesPara(guild, mensagens),
	);
	await registrar(guild, 'canal', p, { titulo: 'Conversa guardada antes de apagar o canal', linhas: [['Durou', quantoTempo(Date.now() - p.criado)], ['Mensagens', mensagens.length]], arquivo: { nome: `nitro-${idCurto(p.id)}.html`, conteudo } });
	guardadas.set(canal.id, ultima);
}

/** Guarda a conversa nos registros e só depois apaga o canal. */
async function apagarCanal(guild: Guild, canal: TextChannel, p: PedidoNitro) {
	await guardarConversa(guild, canal, p);
	apagando.add(canal.id);
	try {
		await canal.delete(`${MOTIVO}: pedido ${p.id} finalizado`);
		guardadas.delete(canal.id);
		perderCanal(p);
		anotar(p, 'canal', 'Canal apagado, com a conversa guardada nos registros');
	} finally {
		apagando.delete(canal.id);
	}
}

/** Um pedido de teste some inteiro: o canal e o que ficou guardado. */
export const apagarTeste = (guild: Guild, id: string): Promise<void> => comTrava(travaDo(guild.id, id), async () => {
	const p = verPedido(guild.id, id);
	if (!p?.teste) return;
	const canal = p.canal ? await buscarCanal(guild, p.canal) : null;
	if (canal) apagando.add(canal.id);
	try {
		await canal?.delete(`${MOTIVO}: pedido de teste`);
		esquecerTeste(p);
	} finally {
		if (canal) apagando.delete(canal.id);
	}
});

/** Alguém apagou o canal de um pedido? Quem ainda espera a entrega ganha outro. */
export async function aoApagarCanal(guild: Guild, canalId: string): Promise<void> {
	if (!ehCanalDaFila(guild.id, canalId) || apagando.has(canalId) || problemaDoBanco()) return;
	const p = pedidoDoCanal(guild.id, canalId);
	if (!p) return;
	perdi(guild, p);
	await arrumar(guild, p.id);
}

/** Alguém apagou a mensagem principal: mando de novo. */
export async function aoApagarMensagens(guild: Guild, canalId: string, mensagens: readonly string[]): Promise<void> {
	if (!ehCanalDaFila(guild.id, canalId) || apagando.has(canalId) || problemaDoBanco()) return;
	const p = pedidoDoCanal(guild.id, canalId);
	if (!p?.mensagem || !mensagens.includes(p.mensagem)) return;
	perderMensagem(p);
	await arrumar(guild, p.id);
}

/** Os canais que sumiram enquanto eu estava desligado (o Discord não avisa depois), os que ficaram fora da categoria e os cargos de quem vê. */
export async function conferirCanais(guild: Guild): Promise<void> {
	for (const p of comCanal(guild.id)) {
		if (apagando.has(p.canal!)) continue;
		const canal = await buscarCanal(guild, p.canal!);
		if (!canal) perdi(guild, p);
		else if (ficouSolto(canal, p) && p.versao === p.feito) refazer(p);
	}
	conferirCargos(guild.id, cargosQueVeem(guild));
}
