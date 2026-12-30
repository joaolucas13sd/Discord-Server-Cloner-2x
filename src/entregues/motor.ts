import type { Client, Guild } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { repetir } from '../util/acompanhar';
import { acharNoCanal, apagarMensagem, buscarCanal, codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, recusado, servidorPronto, sumiu } from '../util/discord';
import { mandarDm } from '../util/dm';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { comTrava } from '../util/trava';
import { botao, emCodigo } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, copiarDoDia, fechar, problema } from './banco';
import { lerConfig, servidoresDaCentral } from './dados';
import { acordar, destinoDe, type Destino } from './destinos';
import { ID_ENT } from './ids';
import { bannerDoNitro, comoArquivo, imagemPadrao, registroDoPix, registroDosRobux, skinDoCliente, type Imagem } from './imagens';
import { clienteDe, comprovanteDe, contaDe, dinheiro, dmDaEntrega, marcaDaDm, mensagemDaEntrega, robuxEnviados, type ParaMostrar } from './mensagens';
import { PRODUTOS, type Categoria } from './produtos';
import { lerProva, limparProvas } from './provas';
import { anotarPasso, gravar, limparCartoes, paraAvisar, paraCompletar, paraPublicar, verEntrega, type Entrega, type NovaEntrega } from './registro';

/**
 * O motor das entregas: publica no tópico do produto, manda a DM e completa a imagem que faltou. Tudo está no banco, então
 * depois de uma queda continuo de onde parei. Uma entrega só conta como publicada quando a mensagem está lá.
 */

const MINUTO = 60_000;

// ---------- A imagem ----------

/** O nome de usuário de agora. Sem Discord conectado, ou com o Discord fora do ar, a entrega segue sem ele. */
export const nomeNoDiscord = async (client: Client, pessoa: string | null | undefined): Promise<string | null> => (pessoa ? ((await buscarUsuario(client, pessoa).catch(() => null))?.username ?? null) : null);

type Publicavel = ParaMostrar & { prova: string | null };
/** null = este produto precisa da imagem e ela não está mais aqui. `prazo`: quanto esperar pela skin. */
async function imagemDa(client: Client<true>, e: Publicavel, prazo?: number): Promise<Imagem | null> {
	switch (PRODUTOS[e.categoria].imagem) {
		case 'skin':
			return (await skinDoCliente(e.dados.roblox, prazo ? AbortSignal.timeout(prazo) : undefined)) ?? imagemPadrao();
		case 'comprovante': {
			const { pix } = e.dados;
			return registroDoPix({ valor: dinheiro(e) ?? 'Valor não informado', em: pix?.em ?? e.em, daTransacao: !!pix?.daEquipe, idDaTransacao: pix?.id ?? null, cliente: e.usuario });
		}
		case 'nitro': {
			// O avatar de agora, e não o de quando comprou. Sem Discord conectado, o banner sai sem ele
			const usuario = e.pessoa ? await buscarUsuario(client, e.pessoa).catch(() => null) : null;
			return bannerDoNitro({ nome: usuario?.username ?? e.usuario, avatar: usuario?.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }) ?? null });
		}
		case 'prova': {
			const bytes = lerProva(e.prova);
			return bytes && { nome: `comprovacao.${e.prova!.split('.').pop()}`, bytes, certa: true };
		}
		case 'nenhuma':
			return null;
	}
}

/** A imagem dos Robux enviados: o print de quem entregou ou, sem ele, o cartão da loja com a quantidade. */
async function envioDos(e: Publicavel): Promise<(Imagem & { legenda: string }) | null> {
	const robux = robuxEnviados(e);
	const print = PRODUTOS[e.categoria].print ? lerProva(e.prova) : null;
	if (print) return { nome: `print-do-envio.${e.prova!.split('.').pop()}`, bytes: print, certa: true, legenda: `Print do envio${robux ? ` de ${robux}` : ''}` };
	const cartao = robux && (await registroDosRobux({ robux, conta: contaDe(e.dados.roblox) }));
	return cartao ? { ...cartao, legenda: `${robux} enviados` } : null;
}

/** A mensagem como ela sai no canal, com a imagem. Também é a prévia de quem confirma. */
export async function preparar(guild: Guild, e: Publicavel, prazo?: number) {
	const [imagem, envio] = await Promise.all([imagemDa(guild.client, e, prazo), envioDos(e)]);
	// A menção de quem não está no servidor aparece quebrada: vai o nome de usuário
	const aqui = !e.pessoa || !!(await buscarMembro(guild, e.pessoa).catch(() => true));
	const m = mensagemDaEntrega(aqui ? e : { ...e, pessoa: null }, imagem && { url: `attachment://${imagem.nome}`, certa: imagem.certa, envio: envio && { url: `attachment://${envio.nome}`, legenda: envio.legenda } });
	return { imagem, completa: { ...m.completa, files: [imagem, envio].flatMap((x) => (x ? [comoArquivo(x)] : [])) }, simples: m.simples };
}
/** Uma entrega que ainda não foi registrada, para a prévia. */
export const rascunho = (n: NovaEntrega): Publicavel => ({
	guild: n.guild, categoria: n.categoria, pedido: n.pedido, compra: n.compra ?? null, produto: n.produto, quantidade: n.quantidade ?? null, valor: n.valor ?? null, moeda: n.moeda ?? null, dados: n.dados ?? {},
	pessoa: n.pessoa ?? null, usuario: n.usuario ?? null, presenteador: n.presenteador ?? null, quem: n.quem?.id ?? null, quemNome: n.quem?.nome ?? null, em: n.em ?? Date.now(), marca: 1, prova: n.prova ?? null,
});
/** A skin não carregou: ela pode aparecer daqui a pouco. As outras imagens não melhoram com o tempo. */
const faltaImagem = (e: Pick<Entrega, 'categoria' | 'dados'>, imagem: Imagem | null) => PRODUTOS[e.categoria].imagem === 'skin' && !imagem?.certa && !!(e.dados.roblox?.id || e.dados.roblox?.avatar);
const ESPERAS_DA_IMAGEM = [2, 10, 30, 60].map((m) => m * MINUTO);
const refazerDepois = (refeitas: number) => ({ refazer: ESPERAS_DA_IMAGEM[refeitas] ? Date.now() + ESPERAS_DA_IMAGEM[refeitas] : null, refeitas: refeitas + 1 });

// ---------- Publicar ----------

export const linkDaMensagem = (e: Pick<Entrega, 'guild' | 'canal' | 'mensagem'>) => (e.canal && e.mensagem ? `https://discord.com/channels/${e.guild}/${e.canal}/${e.mensagem}` : null);
type Publicou = { ok: true } | { ok: false; motivo: string; desisto: boolean };

async function mandarNoCanal(guild: Guild, canal: Destino, e: Entrega): Promise<{ id: string; imagem: Imagem | null }> {
	// Comecei antes e não sei se chegou: procuro a mensagem em vez de repetir
	if (e.comecou !== null) {
		for (const onde of new Set([e.canal ? ((await buscarCanal(guild, e.canal)) as Destino | null) : null, canal])) {
			const achada = onde && (await acharNoCanal(onde, `"id":${e.marca}`, Math.min(e.comecou, e.criado) - 60 * MINUTO));
			if (!achada) continue;
			gravar(e, { canal: onde.id });
			return { id: achada, imagem: null };
		}
	}
	const p = await preparar(guild, e);
	await acordar(canal);
	gravar(e, { comecou: Date.now(), canal: canal.id });
	let { imagem } = p;
	const m = await comVersaoSimples(
		p.completa,
		() => {
			imagem = null;
			return p.simples();
		},
		(x) => mandar(canal, x, { codigo: codigoDe('entrega', e.guild, e.marca, e.criado), vezes: 0 }),
	);
	return { id: m.id, imagem };
}

/** O registro guarda o nome de usuário; se faltou na hora, completo agora. */
async function comONome(guild: Guild, e: Entrega | null): Promise<Entrega | null> {
	if (!e?.pessoa || e.usuario) return e;
	const usuario = await nomeNoDiscord(guild.client, e.pessoa);
	if (usuario) gravar(e, { usuario });
	return { ...e, usuario };
}

/** Publica uma entrega agora. Duas pessoas ao mesmo tempo publicam uma vez só. */
export const publicar = (guild: Guild, chave: number): Promise<Publicou> =>
	comTrava(`entrega:${chave}`, async () => {
		const e = await comONome(guild, verEntrega(chave));
		if (!e || e.situacao === 'desfeita') return { ok: false, motivo: 'essa entrega não está mais registrada', desisto: true };
		if (e.publicacao === 'publicada') return { ok: true };
		try {
			if (PRODUTOS[e.categoria].imagem === 'prova' && !lerProva(e.prova)) return naoSaiu(guild, e, 'falta a captura de tela da entrega', true);
			const { canal, falta } = await destinoDe(guild, e.categoria);
			if (!canal) return naoSaiu(guild, e, `falta ${falta}`, false);
			const { id, imagem } = await mandarNoCanal(guild, canal, e);
			gravar(e, { publicacao: 'publicada', mensagem: id, erro: null, vezes: 0, proxima: 0, imagem: !!imagem?.certa, ...(imagem && faltaImagem(e, imagem) ? refazerDepois(0) : {}) });
			anotarPasso(e.guild, e.pedido, 'entrega publicada', { por: e.quem });
			if (e.erro) void registrarEvento(guild, 'entregues.falha', { titulo: 'A entrega que faltava foi publicada', cor: COR_DO_LOG.bom, linhas: linhasDo(verEntrega(chave)!) });
			return { ok: true };
		} catch (x) {
			const motivo = falhaPassageira(x) ? `o Discord não respondeu (${explicarErro(x)})` : explicarErro(x);
			return naoSaiu(guild, e, motivo, recusado(x));
		}
	});

/** Quem confirma pelo botão decide na hora: o que ficou para o relógio tenta de novo, cada vez com mais espera. */
function naoSaiu(guild: Guild, e: Entrega, motivo: string, desisto: boolean): Publicou {
	const vezes = e.vezes + 1;
	// O Discord recusou: nada chegou ao canal, e a próxima tentativa não precisa procurar
	if (desisto) gravar(e, { comecou: null });
	if (e.situacao === 'entregue') gravar(e, { erro: motivo, vezes, publicacao: desisto ? 'falhou' : 'falta', proxima: desisto ? 0 : Date.now() + esperaDaTentativa(vezes) });
	else gravar(e, { erro: motivo });
	console.warn(`📦 Central de entregas: não publiquei uma entrega de ${PRODUTOS[e.categoria].nome}: ${motivo}`);
	// A equipe fica sabendo uma vez por motivo
	if (e.erro !== motivo) void registrarEvento(guild, 'entregues.falha', { titulo: 'Uma entrega não foi publicada', cor: COR_DO_LOG.ruim, linhas: [...linhasDo(e), ['Motivo', motivo]], botoes: [botao(`${ID_ENT.entrega}:${e.chave}`, 'Ver a entrega', { emoji: icone('olho') })] });
	return { ok: false, motivo, desisto };
}

/** A entrega entrou no registro: fica no histórico, a equipe sabe quem confirmou, e a publicação e a DM saem sem esperar o relógio. */
export function registrada(guild: Guild, e: Entrega): void {
	anotarPasso(e.guild, e.pedido, 'entrega confirmada', { por: e.quem });
	// Num pedido manual, a fila dele já registrou quem entregou
	if (e.origem !== 'manual') void registrarEvento(guild, 'entregues.confirmada', { por: e.quem, linhas: [...linhasDo(e).filter(([nome]) => nome !== 'Entregador'), ['Comprovante', comprovanteDe(e)]], botoes: [botao(`${ID_ENT.entrega}:${e.chave}`, 'Ver a entrega', { emoji: icone('olho') })] });
	cuidarJa(guild.client as Client<true>);
}

/** Os dados de uma entrega, para os registros da equipe. */
export const linhasDo = (e: Entrega): [string, string | null][] => [
	['Produto', `${PRODUTOS[e.categoria].nome} · ${e.produto}`.slice(0, 200)],
	['Pedido', emCodigo(`#${e.pedido}`, 80)],
	['Cliente', clienteDe(e)],
	['Presenteador', e.presenteador && `<@${e.presenteador}>`],
	['Entregador', e.quem ? `<@${e.quem}>` : e.quemNome],
	['Publicação', linkDaMensagem(e)],
];

// ---------- Completar a imagem ----------

async function completar(guild: Guild, e: Entrega): Promise<void> {
	const canal = e.canal ? ((await buscarCanal(guild, e.canal)) as Destino | null) : null;
	if (!canal || !e.mensagem) return gravar(e, { refazer: null });
	const p = await preparar(guild, e);
	if (faltaImagem(e, p.imagem)) return gravar(e, refazerDepois(e.refeitas));
	try {
		await acordar(canal);
		await canal.messages.edit(e.mensagem, { components: p.completa.components, files: p.completa.files, attachments: [], allowedMentions: { parse: [] } });
	} catch (x) {
		if (!sumiu(x) && !recusado(x)) throw x;
		return gravar(e, { refazer: null });
	}
	gravar(e, { imagem: true, refazer: null });
}

// ---------- A DM ----------

const MAX_DMS = 5;
async function avisarCliente(guild: Guild, e: Entrega): Promise<void> {
	if (!e.pessoa) return gravar(e, { dm: 'nao' });
	const desde = e.dmComecou ?? undefined;
	gravar(e, { dmComecou: e.dmComecou ?? Date.now() });
	const r = await mandarDm(guild.client, guild, e.pessoa, dmDaEntrega(e), { codigo: codigoDe('entrega-dm', e.guild, e.marca, e.criado), marca: `"id":${marcaDaDm(e)}`, desde });
	if (r.ok) {
		gravar(e, { dm: 'enviada', dmErro: null });
		return anotarPasso(e.guild, e.pedido, 'cliente avisado por DM');
	}
	const vezes = e.dmVezes + 1;
	if (r.tipo === 'passageira' && vezes < MAX_DMS) return gravar(e, { dmErro: r.motivo, dmVezes: vezes, dmProxima: Date.now() + esperaDaTentativa(vezes) });
	// A DM que não chegou não desfaz a entrega: só fica registrada
	gravar(e, { dm: 'falhou', dmErro: r.motivo, dmVezes: vezes });
	anotarPasso(e.guild, e.pedido, `a DM não chegou ao cliente: ${r.motivo}`);
	void registrarEvento(guild, 'entregues.dm', { cor: COR_DO_LOG.atencao, linhas: [...linhasDo(e), ['Motivo', r.motivo]], botoes: [botao(`${ID_ENT.entrega}:${e.chave}`, 'Ver a entrega', { emoji: icone('olho') })] });
}

// ---------- Desfazer ----------

/** Tira a publicação do canal. O registro fica, com quem tirou. */
export const apagarPublicacao = (guild: Guild, chave: number, por: string | null, motivo: string, situacao: Entrega['situacao'] = 'desfeita'): Promise<void> =>
	comTrava(`entrega:${chave}`, async () => {
		const e = verEntrega(chave);
		if (!e) return;
		if (e.canal && e.mensagem) {
			const canal = await buscarCanal(guild, e.canal).catch(() => null);
			if (canal?.isThread()) await acordar(canal).catch(() => undefined);
			await apagarMensagem(guild.client, e.canal, e.mensagem);
		}
		gravar(e, { situacao, publicacao: e.mensagem ? 'apagada' : 'nao', mensagem: null, comecou: null, refazer: null, ...(situacao === 'desfeita' ? { dm: e.dm === 'falta' ? 'nao' : e.dm, site: e.site === 'falta' ? 'nao' : e.site } : {}) });
		anotarPasso(e.guild, e.pedido, `${situacao === 'desfeita' ? 'registro da entrega desfeito' : 'publicação apagada'}${motivo ? `: ${motivo}` : ''}`, { por });
	});

// ---------- O teste do painel ----------

/** Publica um exemplo no destino do produto, sem registrar nada. Devolve se a imagem do cliente carregou. */
export async function publicarTeste(guild: Guild, c: Categoria, pessoa: { id: string; username: string }): Promise<{ canal: string; imagem: boolean }> {
	const { canal, falta } = await destinoDe(guild, c);
	if (!canal) throw new Error(`falta ${falta}`);
	const agora = Date.now();
	const doRoblox = PRODUTOS[c].imagem === 'skin';
	const exemplo: Publicavel = {
		guild: guild.id, categoria: c, pedido: 'EXEMPLO', compra: null, produto: c === 'gamepass' ? 'Gamepass de exemplo' : PRODUTOS[c].nome, quantidade: c === 'robux' || c === 'roleta' ? 1000 : c === 'impulsos' ? 14 : null, valor: 1000, moeda: 'BRL',
		dados: {
			teste: true,
			compradoEm: agora,
			via: doRoblox ? 'Via Plus' : null,
			metodo: c === 'robux' ? 'pix' : null,
			roblox: doRoblox ? { usuario: 'Roblox', id: '1', exibicao: 'Roblox', avatar: null, rosto: null } : null,
			gamepass: c === 'gamepass' ? { jogo: 'Jogo de exemplo', nome: 'Gamepass de exemplo' } : null,
			participacao: c === 'roleta' ? 'EXEMPLO' : null,
			pix: null,
		},
		pessoa: pessoa.id, usuario: pessoa.username, presenteador: null, quem: pessoa.id, quemNome: null, em: agora, marca: 99_000_000, prova: null,
	};
	const p = await preparar(guild, exemplo);
	await acordar(canal);
	await comVersaoSimples(p.completa, p.simples, (x) => canal.send(x));
	return { canal: canal.id, imagem: p.imagem?.certa ?? ['prova', 'nenhuma'].includes(PRODUTOS[c].imagem) };
}

// ---------- O relógio ----------

const A_CADA = 15_000;
let relogios: NodeJS.Timeout[] = [];
let andando: Promise<void> | null = null;

async function umaPorUma(lista: Entrega[], oQue: string, fazer: (e: Entrega) => Promise<unknown>, falhou: (e: Entrega) => void) {
	for (const e of lista) {
		try {
			await fazer(e);
		} catch (x) {
			console.error(`📦 Central de entregas: ${oQue}: ${explicarErro(x)}`);
			falhou(e);
		}
	}
}

/** Publica, avisa e completa o que falta. Duas rodadas nunca andam juntas. */
export const rodadaDasEntregas = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresDaCentral()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const { ativo } = lerConfig(id);
			// Desligada, nada sai sozinho: o que estava na fila espera ela voltar
			if (!ativo) continue;
			const depois = (e: Entrega) => Date.now() + esperaDaTentativa(e.vezes + 1);
			await umaPorUma(paraPublicar(id), 'não publiquei', (e) => publicar(guild, e.chave), (e) => gravar(e, { proxima: depois(e), vezes: e.vezes + 1 }));
			await umaPorUma(paraAvisar(id), 'não mandei a DM', (e) => comTrava(`entrega-dm:${e.chave}`, async () => (verEntrega(e.chave)?.dm === 'falta' ? avisarCliente(guild, verEntrega(e.chave)!) : undefined)), (e) => gravar(e, { dmProxima: Date.now() + 5 * MINUTO }));
			await umaPorUma(paraCompletar(id), 'não completei a imagem', (e) => completar(guild, e), (e) => gravar(e, refazerDepois(e.refeitas)));
		}
	})().finally(() => void (andando = null)));

/** Uma entrega acabou de ser registrada: cuido dela agora, sem segurar quem clicou. */
export function cuidarJa(client: Client<true>): void {
	setImmediate(() => void rodadaDasEntregas(client).catch((e: unknown) => console.error(`📦 Central de entregas: ${explicarErro(e)}`)));
}

export function iniciarEntregues(client: Client<true>) {
	pararEntregues();
	if (!abrir()) console.error(`❌ Central de entregas: não consegui abrir o banco (${problema()}). As entregas não são registradas nem publicadas; o resto do bot funciona.`);
	relogios = [
		repetir('Central de entregas', () => rodadaDasEntregas(client), A_CADA),
		repetir(
			'Central de entregas: banco',
			() => {
				if (problema() && !abrir()) return;
				copiarDoDia();
				limparCartoes();
				limparProvas();
			},
			60 * MINUTO,
		),
	];
	void rodadaDasEntregas(client);
}
export function pararEntregues() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	fechar();
}
