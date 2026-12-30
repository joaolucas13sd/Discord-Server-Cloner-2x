import { ButtonStyle, DiscordAPIError, MessageFlags, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, type Guild, type NewsChannel, type TextChannel } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { canalQueServe, criarCanal, visivelParaTodos } from '../painel/canais-automaticos';
import type { CanalAutomatico } from '../registro/registro';
import { darAcesso, tirarAcesso } from '../util/canal-privado';
import { acharNoCanal, apagarMensagem, codigoDe, esperaDaTentativa, mandar } from '../util/discord';
import { bom, caber, plural, ruim, segundos } from '../util/texto';
import { comTrava } from '../util/trava';
import { botao, botaoLink, canalDeTexto, container, emCodigo, linha, separador, texto, type Componente } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerConfig, mudarConfig } from './dados';
import { cargosQueVeem } from './equipe';
import type { Fila } from './fila';
import { anotar, gravar, linhasDosItens, naFila, paraOQuadro, valorDe, verPedido, versaoNoQuadro, type Pedido, type Situacao } from './pedidos';
import { registrar } from './registros';

/**
 * O canal privado da equipe, nas filas que têm um: uma mensagem para cada pedido, que muda junto com ele, e os botões para
 * entregar sem abrir o canal do cliente. São os mesmos pedidos da fila, e os botões são os dela (src/filas/cliques.ts).
 */

const P = PermissionFlagsBits;
/** Quem entrega lê e usa os botões. */
const DE_QUEM_ENTREGA = [P.ViewChannel, P.ReadMessageHistory, P.SendMessages];

// ---------- A mensagem ----------

const [ESPERA, ANDAMENTO] = [{ emoji: '🟡', nome: 'Aguardando entrega manual.', titulo: 'NOVO PEDIDO' }, { emoji: '🔵', nome: 'Em andamento.', titulo: 'ENTREGA EM ANDAMENTO' }];
const COMO_ESTA: Record<Situacao, { emoji: string; nome: string; titulo: string; cor?: number }> = {
	aguardando: ESPERA,
	em_atendimento: ANDAMENTO,
	em_entrega: ANDAMENTO,
	problema: { emoji: '🔴', nome: 'Problema na entrega.', titulo: 'PROBLEMA NA ENTREGA', cor: COR_DO_LOG.ruim },
	entregue: { emoji: '🟢', nome: 'Entregue.', titulo: 'PEDIDO ENTREGUE', cor: COR_DO_LOG.bom },
	cancelado: { emoji: '⚫', nome: 'Cancelado. Não entregue este pedido.', titulo: 'NÃO ENTREGAR', cor: COR_DO_LOG.ruim },
};
/** Os itens que cabem na mensagem. */
const MAX_ITENS = 5;

/** O convite, como o site mandou. É texto do cliente: o bot só mostra. */
export const conviteDe = (p: Pick<Pedido, 'servidor'>) => p.servidor ?? 'convite não informado';
export const quantosImpulsos = (p: Pick<Pedido, 'impulsos'>) => (p.impulsos ? plural(p.impulsos, 'impulso', 'impulsos') : 'confira na opção comprada');

/** O que aconteceu com a entrega até agora. */
function andamento(p: Pedido): string[] {
	const quando = (em: number | null) => (em ? ` · <t:${segundos(em)}:f>` : '');
	return [
		...(p.iniciador ? [`🛠️ **Iniciada por:** <@${p.iniciador}>${quando(p.iniciado)}`] : []),
		...(p.situacao === 'entregue' ? [`✅ **Concluída por:** ${p.entregador ? `<@${p.entregador}>` : 'a equipe, no painel do site'}${quando(p.encerrado)}`] : []),
		...(p.motivo && !['entregue', 'aguardando'].includes(p.situacao) ? [`📝 **Motivo:** ${escrito(p.motivo, 500)}`] : []),
		...(p.situacao === 'problema' && p.entregador ? [`👷 **Informado por:** <@${p.entregador}>${quando(p.mudou)}`] : []),
	];
}

export function cartaoDoQuadro(p: Pedido) {
	const { equipe, quadro } = p.fila;
	const s = COMO_ESTA[p.situacao];
	const pessoa = p.pessoa ? `<@${p.pessoa}> · \`${p.pessoa}\`` : 'não conectou no site';
	const itens = linhasDosItens(p);
	const produto = caber(itens.slice(0, MAX_ITENS).map((x) => emCodigo(x, 200)), 900);
	const presente = p.presente ? [`🎁 **Presente de:** ${p.presenteador ? `<@${p.presenteador}>` : escrito(p.presenteadorNome ?? 'não informado', 60)}`] : [];
	const dados = [
		`👤 **Cliente:** ${escrito(p.cliente ?? 'não informado', 80)}`,
		`💬 **Discord:** ${pessoa}`,
		...presente,
		`🆔 **Pedido:** ${emCodigo(`#${p.id}`, 80)}`,
		`📦 **Produto:** ${produto.join(', ')}${itens.length > produto.length ? ` e mais ${itens.length - produto.length}` : ''}`,
		`🚀 **Quantidade:** ${quantosImpulsos(p)}`,
		`💰 **Valor pago:** ${valorDe(p) ?? 'o site não informou'}`,
		`🔗 **Servidor para impulsionar:** ${conviteDe(p)}`,
		...(p.servidorNaCompra && p.servidorNaCompra !== p.servidor ? [`-# O convite na compra era ${p.servidorNaCompra}`] : []),
		`📅 **Data:** <t:${segundos(p.aprovado)}:f>`,
	];
	const pendente = naFila(p.situacao);
	return {
		components: [
			container(
				[
					texto(`### 🚀 ${p.teste ? 'TESTE · ' : ''}${s.titulo} — ${quadro!.titulo}`),
					separador(),
					texto(dados.join('\n')),
					separador(),
					texto([`${s.emoji} **Status:** ${s.nome}`, ...andamento(p), ...(p.teste ? [`-# ${icone('teste')} Pedido de teste: não veio do site, e nada disso vai para lá.`] : [])].join('\n')),
				],
				s.cor,
			),
			...(pendente
				? [
						linha(
							botao(`${equipe.iniciar}:${p.id}`, p.situacao === 'problema' ? 'RETOMAR ENTREGA' : 'INICIAR ENTREGA', { estilo: ButtonStyle.Primary, emoji: '🚀', desativado: p.situacao === 'em_entrega' }),
							botao(`${equipe.entregue}:${p.id}`, 'PEDIDO ENTREGUE', { estilo: ButtonStyle.Success, emoji: '✅' }),
							botao(`${equipe.problema}:${p.id}`, 'INFORMAR PROBLEMA', { estilo: ButtonStyle.Danger, emoji: '⚠️', desativado: p.situacao === 'problema' }),
						),
					]
				: []),
			linha(botao(`${equipe.status}:${p.id}`, 'Abrir pedido', { emoji: icone('pedido') }), ...(p.canal ? [botaoLink('Canal do cliente', `https://discord.com/channels/${p.guild}/${p.canal}`)] : [])),
		],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

// ---------- O canal ----------

/** Por que não posso usar este canal (null = posso). */
function impede(guild: Guild, canal: TextChannel | NewsChannel): string | null {
	if (visivelParaTodos(guild, canal)) return 'todo o servidor vê esse canal, e as mensagens têm o nome do cliente e o convite dele: deixe o canal só para a equipe';
	const eu = canal.permissionsFor(guild.members.me!);
	return eu?.has(P.ViewChannel) && eu.has(P.SendMessages) && eu.has(P.ReadMessageHistory) ? null : 'preciso de Ver canal, Enviar mensagens e Ler histórico nele';
}

/** O que há de errado com o canal da equipe (null = nada, ou esta fila não tem um). */
export function problemaDoQuadro(f: Fila, guild: Guild): string | null {
	if (!f.quadro) return null;
	const id = lerConfig(f, guild.id).quadroId ?? null;
	const canal = canalDeTexto(guild, id);
	if (!canal) return id ? 'o canal da equipe foi apagado: escolha outro' : 'nenhum canal da equipe escolhido: os pedidos só aparecem nos canais deles';
	const motivo = impede(guild, canal);
	return motivo && `não uso <#${canal.id}>: ${motivo}`;
}

/** Escolhe o canal (null = nenhum), por aqui ou por Configurações → Canais. Os pedidos que esperam aparecem nele na próxima volta do relógio. */
export function definirQuadro(f: Fila, guild: Guild, id: string | null): string {
	const canal = canalDeTexto(guild, id);
	const motivo = canal && impede(guild, canal);
	if (id && !canal) return ruim('não mudei: esse canal não existe mais ou não é de texto');
	if (lerConfig(f, guild.id).quadroId !== id) mudarConfig(f, guild.id, (c) => Object.assign(c, { quadroId: id, quadroCargos: [] }));
	if (motivo) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: ${motivo}`);
	return bom(canal ? `Cada pedido ganha uma mensagem em <#${canal.id}>, com os botões da entrega.` : 'Sem canal da equipe: os pedidos só aparecem nos canais deles.');
}

export const quadroAutomatico = ({ quadro }: Fila): CanalAutomatico | undefined => quadro && { nome: quadro.nome, emoji: quadro.emoji, quemVe: 'administradores' };

/** Ao ligar a fila: usa o canal que já tem esse nome, se só a equipe o vê, ou cria. Devolve o que contar a quem ligou (null = já tinha um). */
export async function prepararQuadro(f: Fila, i: Componente): Promise<string | null> {
	const { guild } = i;
	const automatico = quadroAutomatico(f);
	if (!automatico || canalDeTexto(guild, lerConfig(f, guild.id).quadroId ?? null)) return null;
	try {
		const jaTem = canalQueServe(guild, automatico);
		const canal = jaTem && !visivelParaTodos(guild, jaTem) ? jaTem : await criarCanal(automatico, i.member, i.memberPermissions);
		return definirQuadro(f, guild, canal.id);
	} catch (e) {
		return ruim(`não criei o canal da equipe: ${explicarErro(e)}. Escolha um no menu`);
	}
}

/** Quem entrega precisa ver o canal para usar os botões. Só tiro o acesso que eu mesmo dei. */
async function acertarQuemVe(f: Fila, guild: Guild, canal: TextChannel | NewsChannel) {
	const quer = cargosQueVeem(f, guild);
	const meus = lerConfig(f, guild.id).quadroCargos ?? [];
	const novos = quer.filter((id) => !canal.permissionsFor(id)?.has(P.ViewChannel));
	const sairam = meus.filter((id) => !quer.includes(id));
	if (!novos.length && !sairam.length) return;
	for (const id of novos) await darAcesso(canal, id, OverwriteType.Role, DE_QUEM_ENTREGA, f.nome);
	for (const id of sairam) await tirarAcesso(canal, id, f.nome);
	mudarConfig(f, guild.id, (c) => void (c.quadroCargos = [...new Set([...meus.filter((id) => !sairam.includes(id)), ...novos])]));
}

// ---------- Mandar e editar ----------

/** Deixa a mensagem do pedido igual a ele. Repetir não faz nada de novo, e cada pedido tem uma só. */
export const mostrarNoQuadro = (f: Fila, guild: Guild, id: string): Promise<void> =>
	comTrava(`${f.id}-quadro:${guild.id}:${id}`, async () => {
		const canal = f.quadro && canalDeTexto(guild, lerConfig(f, guild.id).quadroId ?? null);
		let p = canal ? verPedido(f, guild.id, id) : null;
		if (!canal || !p || impede(guild, canal)) return;
		const pendente = naFila(p.situacao);
		try {
			if (p.quadro && p.quadroCanal !== canal.id) {
				// O canal da equipe agora é outro: quem ainda espera muda para ele
				if (!pendente) return;
				await apagarMensagem(guild.client, p.quadroCanal!, p.quadro);
				p = gravar(p, { quadro: null, quadroCartao: null });
			}
			if (!p.quadro && !pendente) return;
			const cartao = cartaoDoQuadro(p);
			const resumo = codigoDe(JSON.stringify(cartao.components.map((c) => c.toJSON())));
			const feito = { quadroCanal: canal.id, quadroCartao: resumo, quadroFeito: versaoNoQuadro(p), quadroVezes: 0, quadroProxima: 0 };
			// A que mandei, mas não deu tempo de guardar qual era
			const mensagem = p.quadro ?? (await acharNoCanal(canal, `${f.equipe.status}:${p.id}"`, p.criado));
			if (mensagem) {
				try {
					if (p.quadroCartao !== resumo) await canal.messages.edit(mensagem, { ...cartao, allowedMentions: { parse: [] } });
					return void gravar(p, { quadro: mensagem, ...feito });
				} catch (e) {
					if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) throw e;
					if (!pendente) return void gravar(p, { quadro: null, ...feito });
				}
			}
			const nova = await mandar(canal, { ...cartao, allowedMentions: { parse: [] } }, { codigo: codigoDe(`${f.id}-quadro`, guild.id, id, canal.id, mensagem) });
			gravar(p, { quadro: nova.id, ...feito });
		} catch (e) {
			const motivo = `não consegui atualizar a mensagem no canal da equipe: ${explicarErro(e)}`;
			gravar(p, { quadroVezes: p.quadroVezes + 1, quadroProxima: Date.now() + esperaDaTentativa(p.quadroVezes + 1) });
			if (p.quadroVezes) return;
			anotar(p, 'falha', motivo);
			void registrar(guild, 'falha', p, { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo], ['Tento de novo', 'sozinho, daqui a pouco']] });
		}
	});

/** O relógio: quem vê o canal, os pedidos que faltam nele e os que mudaram. */
export async function rodadaDoQuadro(f: Fila, guild: Guild): Promise<void> {
	const canal = f.quadro && canalDeTexto(guild, lerConfig(f, guild.id).quadroId ?? null);
	if (!canal || impede(guild, canal)) return;
	for (const p of paraOQuadro(f, guild.id, canal.id)) await mostrarNoQuadro(f, guild, p.id);
	await acertarQuemVe(f, guild, canal);
}

/** Um pedido de teste também não deixa nada aqui. */
export const tirarDoQuadro = async (guild: Guild, p: Pedido): Promise<void> => {
	if (p.quadro && p.quadroCanal) await apagarMensagem(guild.client, p.quadroCanal, p.quadro);
};
