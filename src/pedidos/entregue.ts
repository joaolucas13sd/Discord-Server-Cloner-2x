import { ButtonStyle, FileUploadBuilder, MessageFlags, ModalBuilder, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { problema } from '../entregues/banco';
import { lerConfig } from '../entregues/dados';
import { destinoDe } from '../entregues/destinos';
import { apagarPublicacao, linhasDo, linkDaMensagem, nomeNoDiscord, preparar, publicar, rascunho, registrada } from '../entregues/motor';
import { PRODUTOS } from '../entregues/produtos';
import { LIMITE_DA_PROVA, apagarProvas, confirmarProva, receberProva } from '../entregues/provas';
import { anotarPasso, entregaSalva, gravar, paraALoja, registrarEntrega, verEntrega, type Entrega } from '../entregues/registro';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { esperaDaTentativa } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { FUSO_BRASILIA, dataValida, escreverData, instanteLocal, lerHorario, partesNoFuso } from '../util/tempo';
import { bom, ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, botao, campo, container, linha, maiuscula, mostrar, painel, rotulo, segurar, texto, type Interacao, type Painel } from '../util/ui';
import { ErroDosPedidos, type ConexaoDaLoja } from './api';
import { NOME_DO_CANAL } from './canal';
import { faltaNoPedido, novaEntregaDe } from './central';
import { conexaoDosPedidos, premiosCuidam } from './dados';
import { ehConclusao, proximosStatus, type Categoria, type Pedido } from './evento';
import { ID_PLP } from './ids';
import { OCUPADO, SEM_O_CARGO, daLoja, mudarNaLoja, podeMexer, type Conclusao } from './status';
import { textoDoErro } from './ticket';

/**
 * O "Produto Entregue" de todos os pedidos do site: confere o pedido na loja, mostra como a mensagem vai ficar, pede a
 * confirmação com o comprovante, publica e só então marca como entregue. Se a publicação falha, a loja não é avisada.
 */

/** O status final deste pedido, se ele já pode ser entregue. */
export const conclusaoDe = (p: Pedido): string | null => proximosStatus(p).find(ehConclusao) ?? null;

/** Quando a pessoa pede "entregar", o que impede (null = nada). */
function impede(i: Interacao, p: Pedido): string | null {
	if (!podeMexer(i.member, p.categoria, i.channelId)) return SEM_O_CARGO;
	if (premiosCuidam(p.categoria)) return 'o módulo Prêmios está ligado e cuida deste prêmio: marque a entrega por lá';
	const ja = entregaSalva(i.guildId, p.categoria, p.numero);
	if (ja?.situacao === 'entregue') return `esta entrega já foi confirmada${ja.quem ? ` por <@${ja.quem}>` : ''} <t:${segundos(ja.em)}:R>${linkDaMensagem(ja) ? `: ${linkDaMensagem(ja)}` : ''}`;
	if (ehConclusao(p.status)) return 'este pedido já está entregue no site';
	return faltaNoPedido(p) ?? (conclusaoDe(p) ? null : `o pedido está em “${escrito(p.statusTexto, 80)}” e ainda não pode ser entregue`);
}

const voltarAoPedido = (numero: string) => botao(`${ID_PLP.ver}:${numero}`, 'Voltar ao pedido', { emoji: icone('voltar') });
const simples = (t: string, numero: string, ...botoes: ReturnType<typeof botao>[]) => painel(container([texto(t)]), linha(...botoes, voltarAoPedido(numero)));

/** Lê o pedido na loja, na hora, e confere tudo de novo. */
async function conferir(i: Interacao, c: ConexaoDaLoja, numero: string): Promise<Pedido | string> {
	try {
		const p = await daLoja(c, numero);
		return p ? (impede(i, p) ?? p) : 'a loja não encontrou esse pedido';
	} catch (e) {
		return textoDoErro(e);
	}
}

/** O clique em "Produto Entregue": a prévia, sem publicar nada. */
export async function pedirEntrega(i: Interacao, c: ConexaoDaLoja, numero: string): Promise<unknown> {
	await segurar(i);
	const p = await conferir(i, c, numero);
	if (typeof p === 'string') return mostrar(i, simples(ruim(p), numero));
	const { guild } = i;
	const { ativo } = lerConfig(guild.id);
	const semBanco = problema();
	const { canal, falta } = !ativo || semBanco ? { canal: null, falta: null } : await destinoDe(guild, p.categoria).catch(() => ({ canal: null, falta: 'o Discord responder: tente de novo em instantes' }));
	const nova = novaEntregaDe(guild.id, p, { quem: { id: i.user.id, nome: i.member.displayName } });
	const { completa } = await preparar(guild, rascunho({ ...nova, usuario: await nomeNoDiscord(guild.client, nova.pessoa) }), 6000);
	const onde = canal
		? `${icone('canal')} Ao confirmar, a mensagem abaixo sai em ${canal}, e o pedido fica entregue no site.`
		: falta
			? `${icone('aviso')} Não consigo publicar agora: falta ${falta}. Confirme depois de resolver, ou marque agora e eu publico assim que der.`
			: `${icone('info')} A Central de entregas está ${semBanco ? 'com problema' : 'desligada'}: o pedido fica entregue no site, sem publicação. Veja abaixo como seria a mensagem.`;
	const tela = painel(
		container([
			texto([`## ${icone('pacote')} Confirmar a entrega?`, `**${NOME_DO_CANAL[p.categoria]} · #${p.numero}**`, `${icone('aviso')} Só confirme depois de entregar de verdade: eu não envio Robux nem Pix.`, onde].join('\n')),
			linha(
				canal || !falta ? botao(`${ID_PLP.confirmar}:${numero}:${canal ? 'antes' : 'sem'}`, 'Confirmar entrega', { estilo: ButtonStyle.Success, emoji: icone('sucesso') }) : botao(`${ID_PLP.confirmar}:${numero}:depois`, 'Marcar e publicar depois', { estilo: ButtonStyle.Success, emoji: icone('sucesso') }),
				...(falta ? [botao(`${ID_PLP.entregar}:${numero}`, 'Conferir de novo', { emoji: icone('repetir') })] : []),
				voltarAoPedido(numero),
			),
		]),
		texto(`-# Prévia da mensagem.${PRODUTOS[p.categoria].print ? ' Se você anexar o print do envio ao confirmar, ele entra no lugar do cartão “Robux enviados”.' : ''}`),
		...(completa.components as Painel['components']),
	);
	return i.editReply({ ...tela, files: completa.files, attachments: [], flags: FLAGS_PAINEL });
}

// ---------- O formulário ----------

export const modalDaEntrega = (numero: string, modo: string, categoria: Categoria) => {
	const raspadinha = categoria === 'raspadinha';
	const print = !!PRODUTOS[categoria].print;
	const agora = partesNoFuso(Date.now(), FUSO_BRASILIA);
	const dois = (n: number) => String(n).padStart(2, '0');
	return new ModalBuilder()
		.setCustomId(`${ID_PLP.modal}:entregar:${numero}:${modo}`)
		.setTitle(raspadinha ? 'Confirmar o Pix enviado' : 'Confirmar a entrega')
		.addLabelComponents(
			...(print ? [rotulo('Print do envio', `Aparece na publicação: confira se não mostra dados seus. PNG, JPG ou WEBP, até ${LIMITE_DA_PROVA / 1024 / 1024} MB.`).setFileUploadComponent(new FileUploadBuilder().setCustomId('print').setRequired(false).setMaxValues(1))] : []),
			rotulo('Comprovante', print ? 'Link ou número, só para a equipe. Com o print anexado, pode ficar vazio.' : 'Link ou número. Fica no registro da equipe: não aparece na mensagem.').setTextInputComponent(campo('comprovante', { obrigatorio: !print, max: 300, dica: 'Ex: link do print, ID da transação' })),
			...(raspadinha
				? [
						rotulo('Data e hora do Pix', 'No horário de Brasília. É o que aparece no registro publicado.').setTextInputComponent(campo('quando', { obrigatorio: true, max: 20, valor: `${dois(agora.dia)}/${dois(agora.mes)}/${agora.ano} ${dois(agora.hora)}:${dois(agora.minuto)}` })),
						rotulo('ID da transação', 'Opcional, e só o do banco. Aparece na imagem publicada.').setTextInputComponent(campo('id', { max: 60, dica: 'Ex: E0000000020260101...' })),
					]
				: []),
			rotulo('Observação', 'Opcional. Fica no histórico do pedido.').setTextInputComponent(campo('nota', { max: 200 })),
		);
};

/** "28/12/2026 21:40", no horário de Brasília. */
function lerQuando(t: string): number | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[\s,]+(?:às\s+)?(.+)$/i.exec(t.trim());
	const dia = m && dataValida(Number(m[3]), Number(m[2]), Number(m[1]));
	const minutos = m && lerHorario(m[4]);
	return dia && minutos !== null ? instanteLocal(dia, minutos, FUSO_BRASILIA) : null;
}
/** O ID sai numa imagem que os clientes veem. Um CPF, telefone, e-mail ou chave aleatória não é ID de transação. */
const pareceChave = (id: string) => /@/.test(id) || /^\+?[\d.\-/() ]+$/.test(id) && [10, 11, 13, 14].includes(id.replace(/\D/g, '').length) || /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

function lerPix(i: ModalSubmitInteraction<'cached'>, p: Pedido): { em: number; id: string | null; daEquipe: true } | string {
	const em = lerQuando(i.fields.getTextInputValue('quando'));
	if (em === null) return 'não entendi a data e a hora do Pix. Use este formato: 28/12/2026 21:40';
	if (em > Date.now() + 5 * 60_000) return 'a data do Pix está no futuro: confira o dia e a hora';
	const compra = p.pagoEm ?? p.criadoEm;
	if (compra && em < compra - 60 * 60_000) return `o Pix não pode ser de antes da compra (${escreverData(compra, 'dataEHora', FUSO_BRASILIA)})`;
	const id = i.fields.getTextInputValue('id').trim();
	if (!id) return { em, id: null, daEquipe: true };
	if (pareceChave(id)) return 'isso parece um dado pessoal ou uma chave Pix, e não o ID da transação. Ele aparece na imagem publicada: deixe em branco se não tiver';
	return /^[\w.-]{4,60}$/.test(id) ? { em, id, daEquipe: true } : 'o ID da transação só tem letras, números, ponto e traço';
}

// ---------- Entregar ----------

type Fim = { ok: true; aviso: string | null } | { ok: false; motivo: string };
/** Os pedidos sendo entregues agora: o segundo clique não repete, e o relógio não se mete. */
const andando = new Set<string>();
const conclusaoDa = (e: Entrega) => (e.categoria === 'roleta' || e.categoria === 'raspadinha' ? 'premio_entregue' : 'entregue');
/** A loja entendeu e disse não. Fora do ar, ou com a conexão errada, vale tentar de novo. */
const lojaRecusou = (e: unknown) => e instanceof ErroDosPedidos && [400, 404, 409, 422].includes(e.status ?? 0);

/** A entrega não valeu: o print dela não fica guardado. */
function largarPrint(e: Entrega) {
	if (!e.prova) return;
	gravar(e, { prova: null });
	apagarProvas(e.guild, e.categoria, e.pedido);
}

async function desfazer(guild: Guild, e: Entrega, motivo: string): Promise<Fim> {
	await apagarPublicacao(guild, e.chave, null, motivo);
	largarPrint(e);
	void registrarEvento(guild, 'entregues.falha', { titulo: 'Uma entrega não foi concluída', cor: COR_DO_LOG.ruim, linhas: [...linhasDo(e), ['Motivo', motivo]] });
	return { ok: false, motivo };
}

/** Marca na loja. Ela fora do ar não desfaz a entrega: o relógio marca depois, em nome de quem confirmou. */
async function marcarNaLoja(guild: Guild, c: ConexaoDaLoja, e: Entrega): Promise<Fim> {
	const depois = (motivo: string, espera: number): Fim => {
		const nova = e.situacao === 'confirmando';
		gravar(e, { situacao: 'entregue', siteErro: motivo, siteVezes: e.siteVezes + 1, siteProxima: Date.now() + espera });
		if (nova) registrada(guild, verEntrega(e.chave)!);
		if (e.siteErro !== motivo) void registrarEvento(guild, 'entregues.falha', { titulo: 'O site ainda não sabe desta entrega', cor: COR_DO_LOG.atencao, linhas: [...linhasDo(e), ['Motivo', motivo], ['Agora', 'tento de novo sozinho']] });
		return { ok: true, aviso: `o site não respondeu (${motivo}). A entrega está registrada, e eu marco o pedido por lá assim que ele voltar` };
	};
	const o: Conclusao = { comprovante: e.comprovante ?? (e.prova ? 'Print do envio guardado no Discord' : undefined), nota: e.nota ?? undefined };
	try {
		const r = await mudarNaLoja(guild, c, e.pedido, conclusaoDa(e), { id: e.quem!, nome: e.quemNome ?? 'Equipe' }, o, () => null);
		if ('motivo' in r) return r.motivo === OCUPADO ? depois(r.motivo, 15_000) : await desfazer(guild, e, r.motivo);
		if (!r.mudou && !ehConclusao(r.pedido.status)) return await desfazer(guild, e, `o pedido está em “${escrito(r.pedido.statusTexto, 80)}” no site`);
	} catch (x) {
		return lojaRecusou(x) ? desfazer(guild, e, textoDoErro(x)) : depois(textoDoErro(x), esperaDaTentativa(e.siteVezes + 1));
	}
	const nova = e.situacao === 'confirmando';
	gravar(e, { situacao: 'entregue', site: 'feito', siteErro: null });
	anotarPasso(e.guild, e.pedido, 'marcado como entregue no site', { por: e.quem });
	if (nova) registrada(guild, verEntrega(e.chave)!);
	return { ok: true, aviso: null };
}

/** Publica e marca na loja, nesta ordem. `antes`: sem a publicação, a loja não fica sabendo. */
async function levar(guild: Guild, c: ConexaoDaLoja, chave: number, antes: boolean): Promise<Fim> {
	if (antes) {
		let r = await publicar(guild, chave);
		// Ficou sem resposta no meio: a segunda tentativa procura a mensagem antes de mandar outra
		if (!r.ok && !r.desisto && verEntrega(chave)?.comecou) r = await publicar(guild, chave);
		if (!r.ok) {
			const e = verEntrega(chave)!;
			gravar(e, { situacao: 'desfeita', site: 'nao', publicacao: 'nao' });
			largarPrint(e);
			anotarPasso(guild.id, e.pedido, `a publicação falhou, e a entrega não foi confirmada: ${r.motivo}`);
			return { ok: false, motivo: `não consegui publicar: ${r.motivo}. O pedido continua como estava` };
		}
	}
	return marcarNaLoja(guild, c, verEntrega(chave)!);
}

/** O formulário chegou: confere tudo de novo e entrega. */
export async function confirmarEntrega(i: ModalSubmitInteraction<'cached'>, c: ConexaoDaLoja, numero: string, modo: string): Promise<unknown> {
	const { guild } = i;
	const comprovante = i.fields.getTextInputValue('comprovante').trim();
	const print = i.fields.fields.has('print') ? i.fields.getUploadedFiles('print')?.first() : undefined;
	await segurar(i);
	const deNovo = botao(`${ID_PLP.entregar}:${numero}`, 'Tentar de novo', { emoji: icone('repetir') });
	const nao = (motivo: string) => mostrarLimpo(i, simples(ruim(motivo), numero, deNovo));
	if (!comprovante && !print) return nao(`sem o comprovante não dá para concluir${i.fields.fields.has('print') ? ': anexe o print do envio ou escreva o link ou o número' : ''}`);
	const chave = `${guild.id}:${numero}`;
	if (andando.has(chave)) return mostrarLimpo(i, simples(`${icone('ampulheta')} Esta entrega já está sendo confirmada agora mesmo.`, numero));
	andando.add(chave);
	try {
		const p = await conferir(i, c, numero);
		if (typeof p === 'string') return await nao(p);
		const pix = p.categoria === 'raspadinha' ? lerPix(i, p) : null;
		if (typeof pix === 'string') return await nao(pix);
		if (problema()) return await nao(`o registro das entregas não abriu (${problema()}): tente de novo em instantes`);
		let prova: string | null = null;
		if (print && PRODUTOS[p.categoria].print) {
			try {
				prova = (await receberProva(guild.id, p.categoria, numero, print, i.user.id)).arquivo;
			} catch (e) {
				return await nao(`${explicarErro(e)}. Nada foi publicado`);
			}
		}
		const quem = { id: i.user.id, nome: i.member.displayName };
		const nova = novaEntregaDe(guild.id, p, { quem, comprovante: comprovante || null, nota: i.fields.getTextInputValue('nota').trim() || null, pix });
		const antes = modo === 'antes';
		// Sem dizer nada, vale o que a Central faz com este produto: ligada, publica; desligada, só registra
		const { entrega } = registrarEntrega({ ...nova, prova, usuario: await nomeNoDiscord(guild.client, nova.pessoa) }, { confirmando: true, ...(antes ? { publicar: true } : {}) });
		if (prova) {
			// Uma confirmação anterior ficou no meio, ainda sem publicar: vale o print de agora
			if (entrega.prova !== prova && entrega.publicacao !== 'publicada') gravar(entrega, { prova });
			confirmarProva(guild.id, p.categoria, numero, prova);
		}
		const r = await levar(guild, c, entrega.chave, antes);
		if (!r.ok) return await nao(r.motivo);
		const e = verEntrega(entrega.chave)!;
		const link = linkDaMensagem(e);
		return await mostrarLimpo(
			i,
			simples(
				[
					bom('Entrega confirmada!'),
					`**${NOME_DO_CANAL[p.categoria]} · #${numero}** · ${escrito(e.produto, 80)}`,
					link ? `${icone('canal')} Publicada: ${link}` : e.publicacao === 'falta' ? `${icone('ampulheta')} A publicação sai assim que der.` : `${icone('info')} Sem publicação: ela pode sair depois, em **/entregas**.`,
					...(r.aviso ? [`${icone('aviso')} ${maiuscula(r.aviso)}.`] : []),
				].join('\n'),
				numero,
			),
		);
	} finally {
		andando.delete(chave);
	}
}
/** A prévia deixou uma imagem na mensagem: ela sai junto. */
const mostrarLimpo = (i: Interacao, p: Painel) => i.editReply({ ...p, attachments: [], flags: MessageFlags.IsComponentsV2 });

/** O relógio: o que ficou no meio quando o bot caiu, e as entregas que o site ainda não sabe. */
export async function cuidarDasEntregas(guild: Guild): Promise<void> {
	const c = conexaoDosPedidos();
	if (!c || problema()) return;
	for (const e of paraALoja(guild.id)) {
		const chave = `${guild.id}:${e.pedido}`;
		if (andando.has(chave)) continue;
		andando.add(chave);
		try {
			const antes = e.situacao === 'confirmando' && e.publicacao === 'falta' && !!(await destinoDe(guild, e.categoria)).canal;
			await levar(guild, c, e.chave, antes);
		} catch (x) {
			gravar(e, { siteVezes: e.siteVezes + 1, siteProxima: Date.now() + esperaDaTentativa(e.siteVezes + 1) });
			console.error(`📦 Central de entregas: a entrega de um pedido do site fica para depois: ${x instanceof Error ? x.message : String(x)}`);
		} finally {
			andando.delete(chave);
		}
	}
}
