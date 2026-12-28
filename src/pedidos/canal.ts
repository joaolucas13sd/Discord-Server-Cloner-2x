import { ButtonStyle, MessageFlags, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { POR_QUE_PUBLICO, canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { nomeDoMetodo } from '../loja/ereemby';
import { emRobux, linkDoPerfil, semAConta, userIdDe } from '../robux/campos';
import { comoAnexo, fotoDa } from '../robux/skin';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, comVersaoSimples, mandar } from '../util/discord';
import { segundos } from '../util/texto';
import { botao, canalDeTexto, comMiniatura, container, emCodigo, linha, maiuscula, separador, texto, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { canalDe, estaLigado, eventoDoAviso, lerGuardado, mudarPedidos, verPedidos, type Aviso } from './dados';
import { NOME_DO_STATUS, ehConclusao, naoLocalizado, proximosStatus, type CanalDePedido, type Categoria, type Evento, type Pedido } from './evento';
import { ID_PLP } from './ids';
import { aberturaDaFesta, dadosDaFesta, festaDaEntrega, festaDo, type Festa } from './festas';

/** Os avisos nos canais: o que cada um diz, para onde vai e as novas tentativas. */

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

/** A Loja de Robux mandou o mesmo pedido de novo: a equipe trocou ou completou a conta, ou pediu o aviso outra vez. */
const ehDeNovo = (e: Evento) => e.tipo === 'ROBUX_PAYMENT_APPROVED' && e.substitui === e.pedido.numero;

function titulo(e: Evento): [NomeIcone, string] {
	const c = e.pedido.categoria;
	if (ehDeNovo(e)) return ['repetir', `PEDIDO ATUALIZADO: ${NOME_DO_CANAL[c].toUpperCase()}`];
	if (e.tipo === 'GAMEPASS_TICKET_OPENED') return ['ticket', 'TICKET ABERTO: GAMEPASS'];
	if (e.tipo.endsWith('_RESULT_GENERATED')) return ['trofeu', `RESULTADO: ${c === 'raspadinha' ? 'RASPADINHA PIX' : 'ROLETA ROBUX'}`];
	if (e.tipo.endsWith('_UPDATED')) return ['pacote', 'ATUALIZAÇÃO DE ENTREGA'];
	return [ICONE_DO_CANAL[c], NOVO[c]];
}

export function corDoPedido(p: Pedido, resultado = false): number | null {
	if (p.status === 'cancelado' || p.status === 'reembolsado' || naoLocalizado(p)) return COR.vermelho;
	if (p.status.endsWith('entregue')) return COR.verde;
	return resultado ? COR.amarelo : null;
}

/** Só link do próprio Roblox vira link: qualquer outro pode ser golpe. */
function linkDaGamepass(link: string | null): string | null {
	if (!link) return null;
	return /^https:\/\/(www\.)?roblox\.com\/[^\s<>()]+$/i.test(link) ? `<${link}>` : `${escrito(link.replace(/^https?:\/\//i, ''), 150)} (link fora do Roblox: não abra)`;
}

/** De quem são os Robux. Na Loja de Robux, a compra pode ter sido paga sem a conta. */
function contaDoRoblox({ categoria, roblox }: Pedido): string {
	if (!roblox.usuario) return categoria === 'robux' ? `${icone('aviso')} Falta a conta: a equipe completa no painel do site` : NADA;
	const exibicao = roblox.exibicao && roblox.exibicao !== roblox.usuario ? ` · ${escrito(roblox.exibicao, 40)}` : '';
	return `${emCodigo(roblox.usuario, 40)}${exibicao} (${roblox.id ? `[perfil](${linkDoPerfil(roblox.id)})` : 'não conferido'})`;
}
/** O produto da Loja de Robux: quantos são, se o nome não diz. A conta tem a linha dela. */
function produtoDeRobux({ produto, robux }: Pedido): string {
	const quantos = robux?.quantidade ? emRobux(robux.quantidade) : null;
	if (!quantos) return produto.nome ? `${escrito(produto.nome, 200)}${produto.quantidade > 1 ? ` (${produto.quantidade} unidades)` : ''}` : NADA;
	const nome = semAConta(produto.nome ?? '');
	return [nome && escrito(nome, 200), !nome.includes(quantos) && quantos].filter(Boolean).join(' · ');
}
/** "Saldo + Pix". Vem uma vez só, no aviso do pagamento: depois, vale o que ficou guardado. */
export function formaDePagamento(p: Pedido): string | null {
	const metodo = p.compra?.metodo ?? lerGuardado(p.numero)?.pagoCom;
	return metodo ? maiuscula(nomeDoMetodo(metodo)) : null;
}

/** Os dados do pedido (rótulo e valor). A chave Pix só sai inteira se vier em `chavePix`, e nada do que o cliente escreveu vira formatação. */
function dadosDoPedido(p: Pedido, quando?: number, chavePix: string | null = null): [string, string][] {
	const { cliente, roblox, gamepass: g, premio, pix } = p;
	const usuario = roblox.usuario && emCodigo(roblox.usuario, 40);
	const forma = formaDePagamento(p);
	const campos: [string, string | null][] = [
		['CLIENTE', [cliente.discordId && `<@${cliente.discordId}>`, cliente.nome && escrito(cliente.nome, 80), cliente.email && escrito(cliente.email, 80)].filter(Boolean).join(' · ') || NADA],
		p.categoria === 'raspadinha'
			? ['CHAVE PIX', chavePix ? `${emCodigo(chavePix, 100)} (${TIPO_DA_PIX[pix?.tipo ?? ''] ?? 'Pix'})` : pix?.mascarada ? `${escrito(pix.mascarada, 90)} (${TIPO_DA_PIX[pix.tipo ?? ''] ?? 'Pix'})` : 'Não informada: peça ao cliente no ticket']
			: ['USUÁRIO ROBLOX', contaDoRoblox(p)],
		['CONTA', p.robux && p.robux.contas > 1 ? `${p.robux.conta} de ${p.robux.contas}${p.robux.total ? ` · ${emRobux(p.robux.total)} na compra toda` : ''}` : null],
		...(g
			? ([
					['JOGO', g.jogo ? escrito(g.jogo, 200) : NADA],
					['GAMEPASS', g.nome ? escrito(g.nome, 200) : NADA],
					['LINK', linkDaGamepass(g.link)],
					['OBSERVAÇÕES', g.observacoes && escrito(g.observacoes, 500)],
				] as [string, string | null][])
			: []),
		['PRODUTO', p.categoria === 'robux' ? produtoDeRobux(p) : null],
		['PARTICIPAÇÃO', p.categoria === 'roleta' ? `#${p.numero}${premio?.codigoFinal ? ` (código final ${escrito(premio.codigoFinal, 8)})` : ''}` : null],
		['CÓDIGO', p.categoria === 'raspadinha' ? (premio?.codigoId ? `final ${escrito(premio.codigoFinal ?? '?', 8)} · id ${escrito(premio.codigoId, 40)}` : 'Ainda não entregue') : null],
		['VALOR PAGO', naoLocalizado(p) ? `${icone('aviso')} Pedido não localizado: confira o código antes de entregar` : p.valor ? `${escrito(p.valor, 30)}${forma ? ` · ${escrito(forma, 40)}` : ''}` : NADA],
		['PRÊMIO', p.categoria === 'roleta' ? (premio?.valor == null ? 'Aguardando o giro' : `${emRobux(premio.valor)}${usuario ? ` para ${usuario}` : ''}`) : p.categoria === 'raspadinha' ? (premio?.texto ? `${escrito(premio.texto, 30)} no Pix` : 'Aguardando raspar') : null],
		['PEDIDO', `#${p.numero}${p.idLoja ? ` · \`${p.idLoja.replace(/`/g, '')}\`` : ''}`],
		['DATA', quando ? `<t:${segundos(quando)}:f>` : NADA],
		['ATENDENTE', p.atendimento.atendenteId && `<@${p.atendimento.atendenteId}>`],
		['COMPROVANTE', p.atendimento.comprovante && escrito(p.atendimento.comprovante, 300)],
		['STATUS', escrito(p.statusTexto, 120)],
	];
	return campos.filter((c): c is [string, string] => !!c[1]);
}
const emTexto = (dados: [string, string][]) => dados.map(([rotulo, valor]) => `**${rotulo}**\n${valor}`).join('\n');
/** Para o painel e o ticket: a chave Pix sai escondida. */
export const camposDoPedido = (p: Pedido, quando?: number) => emTexto(dadosDoPedido(p, quando));

/** Os avisos do canal das entregas. */
const ehEntrega = (e: Evento) => e.tipo.endsWith('_UPDATED') || e.tipo === 'GAMEPASS_TICKET_OPENED';

/** Qual mensagem festiva usar. null = o formato simples, com o alerta: o pedido não foi localizado, ou foi pago e já está cancelado. */
export function festaDoEvento(e: Evento): Festa | null {
	const p = e.pedido;
	if (naoLocalizado(p)) return null;
	if (ehEntrega(e)) return festaDaEntrega(p);
	if (!/_(PAYMENT_APPROVED|RESULT_GENERATED)$/.test(e.tipo) || corDoPedido(p) === COR.vermelho) return null;
	if (ehDeNovo(e)) return 'atualizado';
	return festaDo(p, e.tipo.endsWith('_RESULT_GENERATED'));
}

/** O teste da loja não traz chave: mostro uma de mentira, para dar para ver como fica. */
const CHAVE_DE_TESTE = '000.000.000-00';

/** `vez`: qual das frases festivas usar. `rosto`: o endereço da imagem do cliente no Roblox. */
export function mensagemDoEvento(e: Evento, vez = 0, rosto: string | null = null) {
	const [nome, t] = titulo(e);
	const p = e.pedido;
	const entrega = ehEntrega(e);
	const quando = entrega ? e.em : (p.pagoEm ?? p.criadoEm ?? e.em);
	// Inteira só no canal da Raspadinha, onde a equipe paga; no das entregas sai escondida
	const chave = !entrega && p.categoria === 'raspadinha' ? (e.chavePix ?? (e.teste ? CHAVE_DE_TESTE : null)) : null;
	const dados = dadosDoPedido(p, quando, chave);
	const festa = festaDoEvento(e);
	const rotulo = `${icone(e.teste ? 'teste' : nome)} ${e.teste ? 'TESTE · ' : ''}${t}`;
	const foto = rosto ? { url: rosto, descricao: `@${p.roblox.usuario ?? p.roblox.id} no Roblox` } : null;
	const itens: ItemDoContainer[] = [
		...(festa ? [...aberturaDaFesta(p, festa, vez, rotulo, foto), texto(dadosDaFesta(p, dados))] : [comMiniatura(`## ${rotulo}`, foto), separador(), texto(emTexto(dados))]),
		...(e.substitui && !ehDeNovo(e) ? [texto(`-# ${icone('info')} Substitui o pedido provisório #${e.substitui}.`)] : []),
		...(e.teste ? [texto(`-# ${icone('info')} Mensagem de teste: nenhum cliente comprou nada.`)] : [linha(botao(`${ID_PLP.abrir}:${p.numero}`, 'Abrir pedido', { estilo: ButtonStyle.Primary, emoji: icone('olho') }))]),
	];
	return { components: [container(itens, corDoPedido(p, e.tipo.endsWith('_RESULT_GENERATED')))], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** O Discord recusou a mensagem completa: o pedido aparece mesmo assim, e os dados ficam a um clique. */
const versaoSimples = (e: Evento): ReturnType<typeof mensagemDoEvento> => ({
	components: [
		container(
			[
				texto(`## ${e.teste ? 'TESTE · ' : ''}${titulo(e)[1]}\n**PEDIDO**\n#${e.pedido.numero}\n-# O Discord não aceitou a mensagem completa.${e.teste ? '' : ' Abra o pedido para ver os dados.'}`),
				...(e.teste ? [] : [linha(botao(`${ID_PLP.abrir}:${e.pedido.numero}`, 'Abrir pedido', { estilo: ButtonStyle.Primary }))]),
			],
			corDoPedido(e.pedido, e.tipo.endsWith('_RESULT_GENERATED')),
		),
	],
	flags: MessageFlags.IsComponentsV2,
	allowedMentions: { parse: [] },
});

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
	const festa = festaDoEvento(e);
	const vez = (festa && verPedidos().falas?.[festa]) || 0;
	const { categoria, roblox } = e.pedido;
	try {
		const { url, files } = comoAnexo(guild, canal, categoria === 'robux' ? await fotoDa({ userId: userIdDe(roblox.id), avatar: roblox.avatar, rosto: roblox.rosto }) : null);
		// O código é o mesmo para o mesmo evento: se eu cair entre mandar e gravar, o Discord não repete
		await comVersaoSimples<MessageCreateOptions, unknown>({ ...mensagemDoEvento(e, vez, url), files }, () => versaoSimples(e), (m) => mandar(canal, m, { codigo: codigoDe('pedido-da-loja', a.id, canal.id) }));
		if (festa) mudarPedidos((d) => void (d.falas[festa] = vez + 1));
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
