import { DiscordAPIError, HTTPError, type Client, type Guild, type MessageCreateOptions, type NewsChannel, type TextChannel } from 'discord.js';
import { icone } from '../emojis';
import { canalPublico } from '../encomendas/canal';
import { linkDe } from '../entregues/dados';
import { entregaSalva } from '../entregues/registro';
import { buscarMetodoDoPedido, lojaConfigurada } from '../loja/ereemby';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { recebeAqui } from '../pedidos/dados';
import { categoriaDoNumero, numeroValido } from '../pedidos/evento';
import type { CanalAutomatico } from '../registro/registro';
import { repetir } from '../util/acompanhar';
import { ENVIAR, problemaDoCanal, type PermissaoNoCanal } from '../util/canais';
import { acharNoCanal, codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, recusado, servidorPronto, sumiu } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { botao, canalDeTexto, emCodigo } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, copiarDoDia, fechar, problema, recuperado } from './banco';
import { contasDa, gravarCompra, gravarConta, procurarAntes, verCompra, verConta, type Compra, type Conta, type Imagem } from './compras';
import { limpar, paraAvisar, paraRefazer, totalDe } from './consultas';
import { MINUTO, lerConfig, mudarConfig, servidoresComRobux } from './dados';
import { ID_RBX } from './ids';
import { conferirPedidos } from './loja';
import { mensagemDaCompra, nomeDoRoblox, pedidoDa, type DadosDaMensagem } from './mensagem';
import { perfilDoId, perfilDoUsuario } from './roblox';
import { comoAnexo, skinDa, type Skin } from './skin';

/**
 * As compras no canal: uma mensagem por conta do Roblox, na ordem e sem repetir. Tudo está no banco, então depois de uma queda
 * eu continuo de onde parei. A mensagem que saiu sem a skin é completada depois.
 */

export const CANAL: CanalAutomatico = { nome: 'compras-de-robux', emoji: '💎', quemVe: 'administradores', funcao: 'robux' };

type Canal = TextChannel | NewsChannel;
/** O histórico é para achar uma mensagem que já saiu, em vez de repetir. */
const PRECISA: readonly PermissaoNoCanal[] = [...ENVIAR, 'ReadMessageHistory'];
/** O que impede de escrever no canal agora (null = nada). */
export const problemaDoCanalDoRobux = (guild: Guild): string | null => problemaDoCanal(guild, lerConfig(guild.id).canalId, { escolher: 'escolher o canal das compras', precisa: PRECISA });

// ---------- Preparar ----------

/** Quanto uma mensagem espera pelo Roblox. */
const LIMITE = 15_000;

/** O jeito de pagar está na loja, quando o site não disse. */
const temNaLoja = (c: Compra) => !c.metodo && lojaConfigurada() && c.id.startsWith('ord_');
const metodoNaLoja = (c: Compra) => (temNaLoja(c) ? buscarMetodoDoPedido(c.id).catch(() => null) : null);

type Achado = Partial<Pick<Conta, 'usuario' | 'userId' | 'exibicao' | 'oficial' | 'conferida'>>;
/** De quem é a conta, na API do Roblox. Vazio = já conferi, ou ele não respondeu. */
async function conferirConta(c: Conta, limite: AbortSignal): Promise<Achado> {
	if (c.conferida !== 'falta') return {};
	const p = c.userId ? await perfilDoId(c.userId, limite) : c.usuario ? await perfilDoUsuario(c.usuario, limite) : false;
	if (p === null) return {};
	if (!p) return { conferida: 'nao_existe' };
	const outro = !!c.usuario && c.usuario.toLowerCase() !== p.usuario.toLowerCase();
	return { conferida: 'certa', userId: p.userId, exibicao: p.exibicao ?? c.exibicao, ...(outro ? { oficial: p.usuario } : { usuario: p.usuario }) };
}

interface Montada {
	completa: MessageCreateOptions;
	simples: () => MessageCreateOptions;
}
/** Dá para confirmar a entrega daqui: o pedido chega pelos Pedidos do site deste servidor, está pago e ninguém entregou ainda. */
const paraEntregar = (guild: Guild, c: DadosDaMensagem['conta']) => recebeAqui(guild.id) && categoriaDoNumero(c.numero) === 'robux' && numeroValido(c.numero) && c.pagamento === 'aprovado' && entregaSalva(guild.id, 'robux', c.numero)?.situacao !== 'entregue';
function montar(guild: Guild, canal: Canal, skin: Skin | null, d: Omit<DadosDaMensagem, 'publico' | 'imagem' | 'formato' | 'link' | 'entregar'>): Montada {
	const { url, files } = comoAnexo(guild, canal, skin);
	const { completa, simples } = mensagemDaCompra({ ...d, link: linkDe(guild.id, 'robux'), entregar: paraEntregar(guild, d.conta), publico: canalPublico(guild, canal), imagem: url, formato: lerConfig(guild.id).skin });
	return { completa: files.length ? { ...completa, files } : completa, simples };
}

interface Pronta extends Montada {
	compra: Compra;
	conta: Conta;
	skin: Skin | null;
	/** Achei agora alguma coisa que faltava. */
	achei: boolean;
}
/** Procura o que falta e monta a mensagem. null = a conta mudou enquanto eu procurava: fica para a próxima volta. */
async function preparar(guild: Guild, canal: Canal, antes: Conta): Promise<Pronta | null> {
	const limite = AbortSignal.timeout(LIMITE);
	const daCompra = verCompra(guild.id, antes.compra)!;
	const [metodo, noServidor, { achado, skin }] = await Promise.all([
		metodoNaLoja(daCompra),
		daCompra.pessoa ? buscarMembro(guild, daCompra.pessoa).then(Boolean, () => false) : false,
		conferirConta(antes, limite).then(async (achado) => ({ achado, skin: await skinDa({ ...antes, ...achado }, lerConfig(guild.id).skin, limite) })),
	]);
	if (JSON.stringify(verConta(antes.chave)) !== JSON.stringify(antes)) return null;
	if (metodo) gravarCompra(daCompra, { metodo });
	const conferi = Object.keys(achado).length > 0;
	const conta = conferi ? gravarConta(antes, achado) : antes;
	const compra = verCompra(guild.id, conta.compra)!;
	return { compra, conta, skin, achei: conferi || !!metodo, ...montar(guild, canal, skin, { compra, conta, total: totalDe(compra, contasDa(compra)), noServidor }) };
}

// ---------- Completar o que já saiu ----------

const NIVEL = { avatar: 2, rosto: 1 } as const;
const nivel = (x: Imagem | null | undefined) => (x ? NIVEL[x] : 0);
/** Falta alguma coisa que o Roblox ou a loja ainda podem responder? */
const incompleta = (compra: Compra, c: Conta, imagem: Imagem | null) => c.conferida === 'falta' || (c.conferida === 'certa' && imagem !== 'avatar') || temNaLoja(compra);

const ESPERAS = [2, 10, 30, 60].map((m) => m * MINUTO);
const refazerDepois = (refeitas: number) => ({ refazer: ESPERAS[refeitas] ? Date.now() + ESPERAS[refeitas] : null, refeitas: refeitas + 1 });

/** Volta numa mensagem que saiu incompleta, ou que mudou depois. A imagem que está lá sai por outra igual ou melhor. */
async function completarMensagem(guild: Guild, antes: Conta): Promise<void> {
	const canal = canalDeTexto(guild, antes.canal);
	if (!canal || !antes.mensagem) return void gravarConta(antes, { refazer: null });
	const p = await preparar(guild, canal, antes);
	if (!p) return;
	const { compra, conta, skin } = p;
	const tipo = skin?.tipo ?? null;
	const muda = conta.mudou || p.achei;
	const piorou = nivel(tipo) < nivel(conta.imagem);
	// Na última tentativa, um dado novo (um reembolso, outra conta) vale mais que a imagem
	const editar = piorou ? muda && conta.refeitas >= ESPERAS.length : muda || nivel(tipo) > nivel(conta.imagem);
	// O que mudar daqui em diante marca a conta de novo
	gravarConta(conta, { mudou: muda && !editar });
	if (editar) {
		try {
			await canal.messages.edit(conta.mensagem!, { components: p.completa.components, files: p.completa.files, attachments: [], allowedMentions: { parse: [] } });
		} catch (e) {
			if (!sumiu(e) && !recusado(e)) throw e;
			// Alguém apagou a mensagem, ou o Discord não aceita a mudança: ela fica como está
			return void gravarConta(conta, { refazer: null });
		}
	}
	const imagem = editar ? tipo : conta.imagem;
	const mudouAgora = editar && verConta(conta.chave)?.mudou;
	gravarConta(conta, { imagem, ...(mudouAgora ? {} : piorou || incompleta(compra, conta, imagem) ? refazerDepois(conta.refeitas) : { refazer: null }) });
}

async function completarMensagens(guild: Guild): Promise<void> {
	if (!lerConfig(guild.id).ativo) return;
	for (const c of paraRefazer(guild.id)) {
		try {
			await completarMensagem(guild, c);
		} catch (e) {
			console.warn(`💎 Compras de Robux: não completei uma mensagem: ${explicarErro(e)}`);
			gravarConta(c, { mudou: true, ...refazerDepois(c.refeitas) });
		}
	}
}

// ---------- Mandar ----------

/** Depois de tantos erros só de uma conta, a equipe decide pelo painel. */
const MAX_ERROS = 5;

/** O canal não funciona: as próximas compras esperam, cada vez mais tempo entre as tentativas. */
const paradas = new Map<string, { vezes: number; proxima: number }>();
export const mandarJa = (guildId: string) => void paradas.delete(guildId);

/** A equipe fica sabendo uma vez por motivo, e quando volta. */
function anotar(guild: Guild, motivo: string | null) {
	const vezes = (paradas.get(guild.id)?.vezes ?? 0) + 1;
	if (motivo) paradas.set(guild.id, { vezes, proxima: Date.now() + esperaDaTentativa(vezes) });
	else mandarJa(guild.id);
	if ((lerConfig(guild.id).erroDoCanal?.motivo ?? null) === motivo) return;
	mudarConfig(guild.id, (c) => void (c.erroDoCanal = motivo ? { em: Date.now(), motivo } : null));
	if (motivo) console.warn(`💎 Compras de Robux: não consigo escrever no canal: ${motivo}`);
	void registrarEvento(guild, 'robux.falha', motivo ? { titulo: 'As compras não estão indo para o canal', cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] } : { titulo: 'O canal das compras voltou a funcionar', cor: COR_DO_LOG.bom });
}

/** Deu errado só com esta conta: tento mais algumas vezes, e as outras seguem. */
function naoFoi(guild: Guild, chave: number, e: unknown) {
	const c = verConta(chave);
	if (!c) return;
	const erro = explicarErro(e);
	const vezes = c.vezes + 1;
	const desisto = recusado(e) || vezes >= MAX_ERROS;
	gravarConta(c, desisto ? { aviso: 'falhou', vezes, erro } : { vezes, erro, proxima: Date.now() + esperaDaTentativa(vezes) });
	console.warn(`💎 Compras de Robux: não mandei uma compra: ${erro}`);
	if (!desisto) return;
	const compra = verCompra(guild.id, c.compra)!;
	void registrarEvento(guild, 'robux.falha', {
		titulo: 'Uma compra não foi para o canal',
		cor: COR_DO_LOG.ruim,
		linhas: [['Pedido', emCodigo(pedidoDa(compra), 80)], ['Conta', emCodigo(nomeDoRoblox(c), 45)], ['Motivo', erro]],
		botoes: [botao(`${ID_RBX.ver}:${compra.id}`, 'Ver a compra', { emoji: icone('olho') })],
	});
}

const enviada = (canalId: string, mensagem: string, imagem: Imagem | null) => ({ aviso: 'enviado' as const, canal: canalId, mensagem, enviado: Date.now(), imagem, erro: null, vezes: 0, proxima: 0 });

/** Manda a mensagem de uma conta. Se comecei e não sei se chegou, procuro no canal antes. */
async function avisar(guild: Guild, canal: Canal, antes: Conta): Promise<void> {
	const { marca } = antes;
	if (antes.comecou !== null) {
		// Ela só pode ter saído depois do pagamento (com uma folga, se o relógio do site não estiver certo)
		const desde = verCompra(guild.id, antes.compra)!.aprovado - 60 * MINUTO;
		for (const onde of new Set([canalDeTexto(guild, antes.canal), canal])) {
			const achada = onde && (await acharNoCanal(onde, `"id":${marca}`, desde));
			if (achada) return void gravarConta(antes, { ...enviada(onde.id, achada, antes.imagem ?? 'avatar'), refazer: antes.mudou ? Date.now() : null });
		}
	}
	const p = await preparar(guild, canal, antes);
	if (!p || !lerConfig(guild.id).ativo) return;
	const { compra, conta } = p;
	// Anoto antes de mandar: se eu cair agora, a próxima vez procura no canal antes de repetir
	gravarConta(conta, { comecou: Date.now(), canal: canal.id, mudou: false, refazer: null, refeitas: 0 });
	let imagem = p.skin?.tipo ?? null;
	const m = await comVersaoSimples(
		p.completa,
		() => {
			imagem = null;
			return p.simples();
		},
		(x) => mandar(canal, x, { codigo: codigoDe('robux', guild.id, marca), vezes: 0 }),
	);
	const mudouAgora = verConta(conta.chave)?.mudou;
	gravarConta(conta, { ...enviada(canal.id, m.id, imagem), ...(!mudouAgora && incompleta(compra, conta, imagem) ? refazerDepois(0) : {}) });
}

/** O Discord não me deixa usar o canal, ou não respondeu: não é culpa desta compra. */
const doCanal = (e: unknown) => falhaPassageira(e) || ((e instanceof DiscordAPIError || e instanceof HTTPError) && [401, 403, 404].includes(e.status));

async function mandarAvisos(guild: Guild): Promise<void> {
	if (Date.now() < (paradas.get(guild.id)?.proxima ?? 0)) return;
	const contas = paraAvisar(guild.id);
	for (const c of contas) {
		// O canal pode mudar, e a equipe pode desligar, no meio da fila
		if (!lerConfig(guild.id).ativo) return;
		const problema = problemaDoCanalDoRobux(guild);
		if (problema) return anotar(guild, `falta ${problema}`);
		try {
			await avisar(guild, canalDeTexto(guild, lerConfig(guild.id).canalId)!, c);
		} catch (e) {
			if (!doCanal(e)) {
				naoFoi(guild, c.chave, e);
				continue;
			}
			const motivo = falhaPassageira(e) ? `o Discord não respondeu (${explicarErro(e)})` : explicarErro(e);
			gravarConta(c, { erro: motivo });
			return anotar(guild, motivo);
		}
	}
	if (contas.length) anotar(guild, null);
}

// ---------- O teste do painel ----------

/** Manda uma compra de exemplo com a conta oficial do Roblox, sem guardar nada. Devolve se a skin carregou. */
export async function mandarTeste(guild: Guild, pessoa: string): Promise<boolean> {
	const canal = canalDeTexto(guild, lerConfig(guild.id).canalId)!;
	const conta = { n: 1, marca: 2_000_000_000, numero: 'EXEMPLO', usuario: 'Roblox', oficial: null, userId: '1', exibicao: 'Roblox', conferida: 'certa', robux: 1000, valor: 4150, produto: null, pagamento: 'aprovado' } as const;
	const compra = { id: 'EXEMPLO', numero: 'EXEMPLO', cliente: null, pessoa, moeda: 'BRL', metodo: 'pix', via: 'Via Plus', aprovado: Date.now(), quantas: 1 } as const;
	const skin = await skinDa({ ...conta, avatar: null, rosto: null }, lerConfig(guild.id).skin, AbortSignal.timeout(LIMITE));
	const m = montar(guild, canal, skin, { compra, conta, total: conta.valor, noServidor: true, teste: true });
	await comVersaoSimples(m.completa, m.simples, (x) => canal.send(x));
	return !!skin;
}

// ---------- O relógio ----------

/** Se o banco voltou de uma cópia, o que falta mandar pode já ter ido. */
export function abrirBanco(): boolean {
	if (!abrir()) return false;
	if (recuperado()) procurarAntes();
	return true;
}

const A_CADA = 15_000;
let relogios: NodeJS.Timeout[] = [];
let andando: Promise<void> | null = null;

/** Duas rodadas nunca andam juntas, e uma parte com erro não para as outras. */
export const rodadaDoRobux = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresComRobux()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			for (const parte of [() => conferirPedidos(id), () => mandarAvisos(guild), () => completarMensagens(guild)]) {
				try {
					await parte();
				} catch (e) {
					console.error(`💎 Compras de Robux: ${explicarErro(e)}`);
				}
			}
		}
	})().finally(() => void (andando = null)));

export function iniciarRobux(client: Client<true>) {
	pararRobux();
	if (!abrirBanco()) console.error(`❌ Compras de Robux: não consegui abrir o banco (${problema()}). As compras esperam no site; o resto do bot funciona.`);
	relogios = [
		repetir('Compras de Robux', () => rodadaDoRobux(client), A_CADA),
		repetir(
			'Compras de Robux: banco',
			() => {
				if (problema() && !abrirBanco()) return;
				copiarDoDia();
				limpar();
			},
			60 * MINUTO,
		),
	];
	void rodadaDoRobux(client);
}

export function pararRobux() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	fechar();
}
