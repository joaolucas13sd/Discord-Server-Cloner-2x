/* O mundo das conferências da migração: o servidor reserva, os convites do Discord (com as regras deles), as DMs e as quedas. */
import { ChannelType, Collection, PermissionFlagsBits as P, Status } from 'discord.js';
import { BOT_ID, botoesDe, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, criarServidor, erroDoDiscord, membro, mensagemDoBot, textos, usuarios } from './discord';
import { DIA, DONA, acoes, andar, cargos, cliente, contas, g, mod, montar } from './auth-mundo';

export const m = {
	dados: mod('auth/migracao/dados'),
	motor: mod('auth/migracao/motor'),
	estrutura: mod('auth/migracao/estrutura'),
	vigia: mod('auth/migracao/vigia'),
	banidos: mod('auth/migracao/banidos'),
	pagina: mod('auth/migracao/pagina'),
	acesso: mod('auth/migracao/acesso'),
	relatorio: mod('auth/migracao/relatorio'),
	mensagens: mod('auth/migracao/mensagens'),
};
export const { ID_MIG } = mod('auth/migracao/ids');

// ---------- O servidor reserva ----------
export const r = criarServidor('900000000000000003', 'Reserva da Loja', DONA, { permissoesReais: true });
export const canaisDoReserva = {
	regras: canal(r, '830000000000000001', 'regras', ChannelType.GuildText),
	geral: canal(r, '830000000000000002', 'geral', ChannelType.GuildText),
};
r.rulesChannelId = canaisDoReserva.regras.id;

// ---------- Os convites ----------
type Falha = ((o?: any) => Error | undefined | void) | undefined;
/** O que o Discord responde (as conferências mudam). */
export const discord = {
	falharConvite: undefined as Falha,
	falharApagarConvite: undefined as Falha,
	/** O Discord não aceita convites que só uma conta usa. */
	semConviteRestrito: false,
	/** Como está a lista de quem pode usar o convite, a cada pergunta (2 = pronta). */
	listaDoConvite: [] as number[],
	/** Antes de a DM sair. */
	falharDm: undefined as ((pessoa: string, p: any) => Error | undefined | void) | undefined,
	dmFechada: new Set<string>(),
	/** O Discord inteiro com problema: nenhuma pergunta sobre um servidor é respondida. */
	mudo: false,
	/** Antes de o Discord devolver uma página da lista de banidos (`depois`: a partir de qual ID). */
	falharBanidos: undefined as ((depois: string) => Error | undefined | void) | undefined,
	/** Quantas páginas da lista de banidos o bot pediu. */
	paginasDeBanidos: 0,
};
export interface ConviteFalso {
	codigo: string;
	servidor: string;
	canal: string;
	o: any;
	usos: number;
	ate: number;
	apagado: boolean;
}
export const convites: ConviteFalso[] = [];
export const conviteDe = (codigo: string) => convites.find((c) => c.codigo === codigo);
export function ligarConvites(s: any) {
	s.invites = {
		cache: new Collection(),
		fetch: async () => new Collection(),
		create: async (onde: string, o: any) => {
			const erro = discord.falharConvite?.(o);
			if (erro) throw erro;
			if (!s.channels.cache.has(onde)) throw erroDoDiscord(10003, 404);
			if (o.targetUsersFile && discord.semConviteRestrito) throw erroDoDiscord(50035, 400);
			const c = { codigo: `Conv${String(convites.length + 1).padStart(4, '0')}`, servidor: s.id, canal: onde, o, usos: 0, ate: Date.now() + o.maxAge * 1000, apagado: false };
			convites.push(c);
			return { code: c.codigo };
		},
		delete: async (codigo: string) => {
			const erro = discord.falharApagarConvite?.();
			if (erro) throw erro;
			const c = conviteDe(codigo);
			if (!c || c.apagado || c.usos >= c.o.maxUses || c.ate < Date.now()) throw erroDoDiscord(10006, 404);
			c.apagado = true;
		},
		fetchTargetUsersJobStatus: async () => ({ status: discord.listaDoConvite.shift() ?? 2 }),
	};
}
ligarConvites(r);
/** A pessoa toca no convite e confirma no Discord. Devolve se entrou. */
export async function usarConvite(pessoa: any, codigo: string | undefined): Promise<boolean> {
	const c = codigo ? conviteDe(codigo) : undefined;
	if (!c || c.apagado || c.usos >= c.o.maxUses || c.ate < Date.now() || (c.o.targetUsersFile && !c.o.targetUsersFile.includes(pessoa.id))) return false;
	c.usos++;
	await entrarEm(client.guilds.cache.get(c.servidor), pessoa);
	return true;
}
/** A pessoa entra num servidor, e o bot recebe o aviso do Discord. */
export async function entrarEm(s: any, pessoa: any, { aviso = true } = {}) {
	const novo = s.members.cache.get(pessoa.id) ?? membro(s, pessoa.id, []);
	if (aviso) await acoes.aoEntrarNoAuth(novo);
	return novo;
}
export const sairDe = (s: any, pessoa: any) => void s.members.cache.delete(pessoa.id);

// ---------- As DMs ----------
const caixas = new Map<string, any[]>();
/** As mensagens que a pessoa recebeu do bot na DM. */
export const caixa = (pessoa: any): any[] => {
	const id = pessoa.id ?? pessoa;
	if (!caixas.has(id)) caixas.set(id, []);
	return caixas.get(id)!;
};
/** Como o Discord: sem servidor em comum não há DM, e a DM fechada dá erro. */
export function ligarDm(id: string) {
	const u = usuarios.get(id);
	const dm = { id: `4${id.slice(1)}`, guild: { id: '@me', members: { cache: new Map() } }, mensagens: caixa(id) };
	u.createDM = async () => ({ id: dm.id, messages: { fetch: async ({ limit = 50 } = {}) => new Collection([...dm.mensagens].reverse().slice(0, limit).map((x: any) => [x.id, x])) } });
	u.send = async (p: any) => {
		const erro = discord.falharDm?.(id, p);
		if (erro) throw erro;
		if (![...client.guilds.cache.values()].some((s: any) => s.available !== false && s.members.cache.has(id))) throw erroDoDiscord(50278, 403);
		if (discord.dmFechada.has(id)) throw erroDoDiscord(50007, 403);
		const x = mensagemDoBot(dm, p);
		dm.mensagens.push(x);
		return x;
	};
	return u;
}
/** Os convites que a pessoa recebeu na DM, do primeiro ao último. */
export const convitesDe = (pessoa: any): string[] =>
	caixa(pessoa).flatMap((x) =>
		botoesDe(x.p)
			.map((b) => /^https:\/\/discord\.gg\/(\w+)$/.exec(b.url ?? '')?.[1])
			.filter((x): x is string => !!x),
	);
export const ultimaDm = (pessoa: any): string => textos(caixa(pessoa).at(-1)?.p);

// ---------- Os banimentos ----------
const banidos = new Map<string, Set<string>>();
/** Quem está banido do servidor. */
export const banidosDe = (s: any): Set<string> => {
	if (!banidos.has(s.id)) banidos.set(s.id, new Set());
	return banidos.get(s.id)!;
};
/** Bane, como o Discord: a pessoa sai do servidor. `aviso`: o bot estava ligado para ver. */
export async function banir(s: any, pessoa: any, { aviso = true } = {}) {
	const id = pessoa.id ?? pessoa;
	banidosDe(s).add(id);
	s.members.cache.delete(id);
	if (aviso) await m.banidos.aoBanir(client, s.id, id);
}
export async function desbanir(s: any, pessoa: any, { aviso = true } = {}) {
	const id = pessoa.id ?? pessoa;
	banidosDe(s).delete(id);
	if (aviso) await m.banidos.aoDesbanir(s.id, id);
}
/** A resposta do Discord: em ordem de ID, até `limit` por página, depois de `after`. */
function paginaDeBanidos(s: any, query: URLSearchParams) {
	const [limite, depois] = [Number(query.get('limit') ?? 1000), BigInt(query.get('after') ?? 0)];
	discord.paginasDeBanidos++;
	const erro = discord.falharBanidos?.(String(depois));
	if (erro) throw erro;
	if (limite < 1 || limite > 1000) throw erroDoDiscord(50035, 400);
	const ids = [...banidosDe(s)].map(BigInt).filter((id) => id > depois);
	return ids
		.sort((a, b) => (a < b ? -1 : 1))
		.slice(0, limite)
		.map((id) => ({ reason: 'motivo que o bot não guarda', user: { id: String(id), username: 'nome que o bot não guarda' } }));
}

// ---------- As quedas ----------
/** 'fora' = o Discord marca o servidor como indisponível; 'removido' = ele não existe mais para o bot. */
export function derrubar(s: any, como: 'fora' | 'removido') {
	if (como === 'removido') client.guilds.cache.delete(s.id);
	else s.available = false;
}
export function levantar(s: any) {
	s.available = true;
	client.guilds.cache.set(s.id, s);
}

// ---------- O bot ----------
/** Liga tudo. `reserva`: já com o servidor reserva escolhido, conferido e pedindo a autorização. */
export async function montarMigracao({ reserva = true } = {}) {
	await montar();
	const doPortal = client.rest.get;
	client.rest.get = async (rota: string, { query } = {} as any) => {
		const [, id, banimentos] = /^\/guilds\/(\d+)(\/bans)?$/.exec(rota) ?? [];
		if (!id) return doPortal(rota);
		if (discord.mudo) throw erroDoDiscord(0, 503);
		const s = client.guilds.cache.get(id);
		if (!s) throw erroDoDiscord(10004, 404);
		if (!s.available) throw erroDoDiscord(0, 503);
		return banimentos ? paginaDeBanidos(s, query) : { id };
	};
	client.isReady = () => true;
	client.ws = { ping: 42, shards: new Collection([[0, { status: Status.Ready }]]) };
	m.estrutura._ritmoDoTeste.espera = 1;
	for (const id of usuarios.keys()) if (id !== BOT_ID) ligarDm(id);
	if (reserva)
		m.dados.mudarReserva(g.id, (c: any) => {
			Object.assign(c, { servidorId: r.id, pedir: true, visto: { nome: g.name, donoId: DONA, desde: 0, antes: null }, conferido: { em: Date.now(), graves: 0, avisos: 0, restrito: true } });
		});
}
/** Alguém com a conta já verificada no servidor principal. */
export function verificada(nome: string, servidor: any = g) {
	const p = cliente(nome, servidor, servidor === g ? [cargos.verificado] : []);
	ligarDm(p.id);
	contas.registrarConta(servidor.id, { id: p.id, nome: p.user.username, apelido: nome }, null);
	return p;
}
/** A pessoa responde o pedido de autorização pelo botão do painel de verificação. */
export async function responder(p: any, sim = true, servidor: any = p.guild) {
	const t = await clicar(servidor, 'botao', sim ? 'verif:reservasim' : 'verif:reservanao', p, { efemera: true });
	checarPainel('a autorização', t.ultimo);
	return textos(t.ultimo);
}
/** Alguém que verificou a conta e autorizou. */
export async function autorizada(nome: string, servidor: any = g) {
	const p = verificada(nome, servidor);
	await responder(p, true, servidor);
	caixa(p).length = 0;
	return p;
}
/** Uma volta do motor. */
export const volta = () => m.motor.rodadaDasMigracoes(client);
/** O tempo passa, de segundo em segundo, com o motor andando. */
export async function passar(segundos: number, passo = 1) {
	for (let t = 0; t < segundos; t += passo) {
		andar(passo * 1000);
		await volta();
	}
}
/** Um minuto da vigia e da conferência, como em produção. */
export async function minuto(vezes = 1) {
	for (let k = 0; k < vezes; k++) {
		andar(60_000);
		await m.vigia.rodadaDaVigia(client);
		await m.motor.rodadaDaConferencia(client);
	}
}
export const situacaoDe = (id: number, p: any): string | undefined => m.dados.pessoaDa(id, p.id ?? p)?.situacao;

/** Um clique no painel da migração, com a tela conferida. `em`: de qual servidor (null = na DM). */
export async function clique(quem: any, acao: string, op: any = {}, tipo: any = 'botao') {
	const { em = g, principal = g.id, resto = [], ...mais } = op;
	const x = await clicar(em ?? g, tipo, [acao, principal, ...resto].join(':'), quem, { efemera: true, ...(em ? {} : { dm: true }), ...mais });
	if (x.ultimo) checarPainel(`${acao}${resto.length ? `:${resto.join(':').replace(/\d{6,}/g, 'id')}` : ''}`, x.ultimo);
	if (x.modal) checarModal(acao, x.modal);
	return { ...x, t: textos(x.ultimo) };
}
/** Um clique num botão que chegou na DM. */
export async function cliqueNaDm(quem: any, id: string, op: any = {}) {
	const x = await clicar(g, 'botao', id, quem, { dm: true, ...op });
	if (x.ultimo) checarPainel(`na DM: ${id.split(':').slice(0, 2).join(':')}`, x.ultimo);
	return { ...x, t: textos(x.ultimo) };
}
export { DIA, P, cargo, comoJson };
