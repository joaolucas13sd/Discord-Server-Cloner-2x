import { ButtonStyle, MessageFlags, type Guild } from 'discord.js';
import { corDoTema, icone, type NomeIcone } from '../emojis';
import { POR_QUE_PUBLICO, canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, mandar } from '../util/discord';
import { botao, canalDeTexto, container, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { canalDe, estaLigado, eventoDoAviso, mudarPedidos, verPedidos, type Aviso } from './dados';
import { CANAIS, NOME_DO_STATUS, ehConclusao, naoLocalizado, proximosStatus, type CanalDePedido, type Categoria, type Evento, type Pedido } from './evento';
import { ID_PLP } from './ids';

/** Os avisos nos canais: o que cada um diz, para onde vai e as novas tentativas. */

export const segundos = (ms: number) => Math.floor(ms / 1000);
export const NOME_DO_CANAL: Record<CanalDePedido, string> = { robux: 'Robux', gamepass: 'Gamepass', roleta: 'Roleta Robux', raspadinha: 'Raspadinha Pix', entregas: 'Entregas' };
export const ICONE_DO_CANAL = { robux: 'moedas', gamepass: 'jogo', roleta: 'dado', raspadinha: 'ticket', entregas: 'pacote' } as const satisfies Record<CanalDePedido, NomeIcone>;

/** O que impede de avisar nesse canal agora (null = nada). Os avisos têm dados de clientes: canal aberto não serve. */
export function problemaDoCanalDePedido(guild: Guild, qual: CanalDePedido): string | null {
	const id = canalDe(guild.id, qual);
	const canal = canalDeTexto(guild, id);
	return problemaDoCanal(guild, id, { escolher: `escolher o canal ${NOME_DO_CANAL[qual]}` }) ?? (canal && canalPublico(guild, canal) ? POR_QUE_PUBLICO.replace('o nome e o WhatsApp do cliente', 'dados do cliente e do pedido') : null);
}

// ---------- As mensagens ----------

const COR = { amarelo: 0xfbd920, verde: 0x2fbf71, vermelho: 0xf05252 };
const NOVO: Record<Categoria, string> = { robux: 'NOVO PEDIDO: ROBUX', gamepass: 'NOVO PEDIDO: GAMEPASS ROBLOX', roleta: 'NOVA PARTICIPAÇÃO: ROLETA ROBUX', raspadinha: 'NOVA COMPRA: RASPADINHA PIX' };
const TIPO_DA_PIX: Record<string, string> = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'celular', email: 'e-mail', aleatoria: 'chave aleatória' };
const NADA = 'Não informado';
const robux = (n: number) => `${n.toLocaleString('pt-BR')} Robux`;

function titulo(e: Evento): [NomeIcone, string] {
	const c = e.pedido.categoria;
	if (e.tipo === 'GAMEPASS_TICKET_OPENED') return ['ticket', 'TICKET ABERTO: GAMEPASS'];
	if (e.tipo.endsWith('_RESULT_GENERATED')) return ['trofeu', `RESULTADO: ${c === 'raspadinha' ? 'RASPADINHA PIX' : 'ROLETA ROBUX'}`];
	if (e.tipo.endsWith('_UPDATED')) return ['pacote', 'ATUALIZAÇÃO DE ENTREGA'];
	return [ICONE_DO_CANAL[c], NOVO[c]];
}

export function corDoPedido(p: Pedido, resultado = false): number | null {
	if (p.status === 'cancelado' || p.status === 'reembolsado' || naoLocalizado(p)) return COR.vermelho;
	if (p.status.endsWith('entregue')) return COR.verde;
	return resultado ? COR.amarelo : corDoTema();
}

/** Só link do próprio Roblox vira link: qualquer outro pode ser golpe. */
function linkDaGamepass(link: string | null): string | null {
	if (!link) return null;
	return /^https:\/\/(www\.)?roblox\.com\/[^\s<>()]+$/i.test(link) ? `<${link}>` : `${escrito(link.replace(/^https?:\/\//i, ''), 150)} (link fora do Roblox: não abra)`;
}

/** Os dados do pedido. A chave Pix sai sempre escondida, e nada do que o cliente escreveu vira formatação. */
export function camposDoPedido(p: Pedido, quando?: number): string {
	const { cliente, roblox, gamepass: g, premio, pix } = p;
	const usuario = roblox.usuario && `@${escrito(roblox.usuario, 40)}`;
	const campos: [string, string | null][] = [
		['CLIENTE', [cliente.discordId && `<@${cliente.discordId}>`, cliente.nome && escrito(cliente.nome, 80), cliente.email && escrito(cliente.email, 80)].filter(Boolean).join(' · ') || NADA],
		p.categoria === 'raspadinha'
			? ['CHAVE PIX', pix?.mascarada ? `${escrito(pix.mascarada, 90)} (${TIPO_DA_PIX[pix.tipo ?? ''] ?? 'Pix'})` : 'Não informada: peça ao cliente no ticket']
			: ['USUÁRIO ROBLOX', usuario ? `${usuario} (${roblox.id ? `[perfil](https://www.roblox.com/users/${roblox.id}/profile)` : 'não conferido'})` : NADA],
		...(g
			? ([
					['JOGO', g.jogo ? escrito(g.jogo, 200) : NADA],
					['GAMEPASS', [g.nome && escrito(g.nome, 200), linkDaGamepass(g.link)].filter(Boolean).join('\n') || NADA],
					['OBSERVAÇÕES', g.observacoes && escrito(g.observacoes, 500)],
				] as [string, string | null][])
			: []),
		['PRODUTO', p.categoria === 'robux' ? `${p.produto.nome ? escrito(p.produto.nome, 200) : NADA}${p.produto.quantidade > 1 ? ` (${p.produto.quantidade} unidades)` : ''}` : null],
		['PARTICIPAÇÃO', p.categoria === 'roleta' ? `#${p.numero}${premio?.codigoFinal ? ` (código final ${escrito(premio.codigoFinal, 8)})` : ''}` : null],
		['CÓDIGO', p.categoria === 'raspadinha' ? (premio?.codigoId ? `final ${escrito(premio.codigoFinal ?? '?', 8)} · id ${escrito(premio.codigoId, 40)}` : 'Ainda não entregue') : null],
		['VALOR PAGO', naoLocalizado(p) ? `${icone('aviso')} Pedido não localizado: confira o código antes de entregar` : p.valor ? escrito(p.valor, 30) : NADA],
		['PRÊMIO', p.categoria === 'roleta' ? (premio?.valor == null ? 'Aguardando o giro' : `${robux(premio.valor)}${usuario ? ` para ${usuario}` : ''}`) : p.categoria === 'raspadinha' ? (premio?.texto ? `${escrito(premio.texto, 30)} no Pix` : 'Aguardando raspar') : null],
		['PEDIDO', `#${p.numero}${p.idLoja ? ` · \`${p.idLoja.replace(/`/g, '')}\`` : ''}`],
		['DATA', quando ? `<t:${segundos(quando)}:f>` : NADA],
		['ATENDENTE', p.atendimento.atendenteId && `<@${p.atendimento.atendenteId}>`],
		['COMPROVANTE', p.atendimento.comprovante && escrito(p.atendimento.comprovante, 300)],
		['STATUS', escrito(p.statusTexto, 120)],
	];
	return campos.flatMap(([rotulo, valor]) => (valor ? [`**${rotulo}**\n${valor}`] : [])).join('\n');
}

export function mensagemDoEvento(e: Evento) {
	const [nome, t] = titulo(e);
	const p = e.pedido;
	const entrega = e.tipo.endsWith('_UPDATED') || e.tipo === 'GAMEPASS_TICKET_OPENED';
	const itens: ItemDoContainer[] = [
		texto(`## ${icone(e.teste ? 'teste' : nome)} ${e.teste ? 'TESTE · ' : ''}${t}`),
		separador(),
		texto(camposDoPedido(p, entrega ? e.em : (p.pagoEm ?? p.criadoEm ?? e.em))),
		...(e.substitui ? [texto(`-# ${icone('info')} Substitui o pedido provisório #${e.substitui}.`)] : []),
		...(e.teste ? [texto(`-# ${icone('info')} Mensagem de teste: nenhum cliente comprou nada.`)] : [linha(botao(`${ID_PLP.abrir}:${p.numero}`, 'Abrir pedido', { estilo: ButtonStyle.Primary, emoji: icone('olho') }))]),
	];
	return { components: [container(itens, corDoPedido(p, e.tipo.endsWith('_RESULT_GENERATED')))], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** Os próximos status. `onde`: p = painel só da pessoa, t = o cartão dentro do ticket. */
export const botoesDeStatus = (p: Pedido, onde: 'p' | 't') =>
	proximosStatus(p).map((s) =>
		botao(`${ID_PLP.mudar}:${p.numero}:${s}:${onde}`, s === 'em_atendimento' ? 'Assumir' : NOME_DO_STATUS[s], {
			estilo: ehConclusao(s) ? ButtonStyle.Success : ButtonStyle.Primary,
			emoji: icone(ehConclusao(s) ? 'sucesso' : s === 'em_atendimento' ? 'suporte' : s === 'em_entrega' ? 'entrega' : 'ampulheta'),
		}),
	);

// ---------- Postar ----------

const espera = { vezes: 0, proxima: 0 };
/** A espera depois da primeira falha (os testes encurtam). */
export const esperaDosAvisos = { base: 15_000, maior: 10 * 60_000 };
let postando: Promise<void> | null = null;
let erroDosAvisos: { em: number; motivo: string } | null = null;
export const ultimoErroDosAvisos = () => erroDosAvisos;
export const porAvisar = () => verPedidos().avisos.length;
/** Quando o último teste saiu em cada canal. */
export const testesPostados = new Map<CanalDePedido, number>();

/** Posta o que ainda não saiu, na ordem. Um canal com problema espera e não segura os outros. */
export function postarAvisos(guild: Guild): Promise<void> {
	postando ??= (async () => {
		if (Date.now() < espera.proxima) return;
		const falhas = new Map<CanalDePedido, string>();
		for (const a of verPedidos().avisos) {
			if (falhas.has(a.canal)) continue;
			const motivo = await postarUm(guild, a);
			if (motivo) falhas.set(a.canal, motivo);
			else mudarPedidos((d) => void (d.avisos = d.avisos.filter((x) => x.id !== a.id)));
		}
		const motivo = [...falhas].map(([c, m]) => `${NOME_DO_CANAL[c]}: ${m}`).join('; ') || null;
		espera.vezes = motivo ? espera.vezes + 1 : 0;
		espera.proxima = motivo ? Date.now() + Math.min(esperaDosAvisos.maior, esperaDosAvisos.base * 2 ** Math.min(espera.vezes - 1, 6)) : 0;
		if (motivo && motivo !== erroDosAvisos?.motivo) void registrarEvento(guild, 'pedidos.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'o aviso no canal'], ['Motivo', escrito(motivo, 400)], ['Esperando', String(porAvisar())]] });
		erroDosAvisos = motivo ? { em: Date.now(), motivo } : null;
	})().finally(() => void (postando = null));
	return postando;
}

/** null = saiu (ou não precisa mais sair). */
async function postarUm(guild: Guild, a: Readonly<Aviso>): Promise<string | null> {
	const e = eventoDoAviso(a);
	if (!e || !estaLigado(guild.id, a.canal)) return null;
	const problema = problemaDoCanalDePedido(guild, a.canal);
	if (problema) return problema;
	const canal = canalDeTexto(guild, canalDe(guild.id, a.canal))!;
	try {
		// O código é o mesmo para o mesmo evento: se eu cair entre mandar e gravar, o Discord não repete
		await mandar(canal, mensagemDoEvento(e), { codigo: codigoDe('pedido-da-loja', a.id, canal.id) });
		if (e.teste) testesPostados.set(a.canal, Date.now());
		return null;
	} catch (erro) {
		return explicarErro(erro);
	}
}

/** Mudou um canal: tenta já, sem esperar a pausa da falha anterior. */
export function avisarJa(guild: Guild): Promise<void> {
	espera.vezes = 0;
	espera.proxima = 0;
	return postarAvisos(guild);
}
export function _zerarAvisos() {
	espera.vezes = 0;
	espera.proxima = 0;
	erroDosAvisos = null;
	testesPostados.clear();
}
export const canaisComProblema = (guild: Guild) => CANAIS.filter((c) => estaLigado(guild.id, c)).flatMap((c) => problemaDoCanalDePedido(guild, c) ?? []);
