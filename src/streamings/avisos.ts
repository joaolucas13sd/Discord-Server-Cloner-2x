import { MessageFlags, type ButtonInteraction, type Client, type Guild, type MessageCreateOptions } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { corDoTema, icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { abrirComRespostas, escolherAssunto } from '../posvenda/ticket';
import { codigoDe, esperaDaTentativa, servidorPronto } from '../util/discord';
import { mandarDm } from '../util/dm';
import { buscarMembro } from '../util/membros';
import { FUSO_BRASILIA, partesNoFuso } from '../util/tempo';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL, botao, botaoLink, container, linha, painel, texto, type Painel } from '../util/ui';
import { pediuRenovacao } from './assinaturas';
import { DIAS_DE_AVISO, anotar, codigoDa, diasRestantes, emData, lerConfig, listar, mudarDados, nomeDa, situacaoDa, verAssinatura, type Assinatura } from './dados';
import { ID_STDM } from './ids';
import { estadoDoSite } from './site';

/** A DM de cada um dos últimos 7 dias, uma por dia, e o botão que abre o ticket de renovação. */

const MAX_HISTORICO = 60;
const POR_RODADA = 25;
const ESPERAR_O_SITE = 3 * 3_600_000;

/** Um texto que só este aviso tem: é por ele que acho a DM que já chegou. */
const marcaDo = (a: Pick<Assinatura, 'n'>, venc: number, dias: number) => `${codigoDa(a.n)} · ${emData(venc)} · aviso ${DIAS_DE_AVISO + 1 - dias} de ${DIAS_DE_AVISO}`;

export function dmDoAviso(guild: Guild, a: Pick<Assinatura, 'n' | 'produto' | 'venc'>, dias: number): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const base = { flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
	const corpo = [
		'## ⏳ SUA ASSINATURA ESTÁ PRÓXIMA DO VENCIMENTO!',
		`Olá! Sua assinatura de **${escrito(a.produto, 100)}** está próxima do vencimento.`,
		'',
		`📅 **Vencimento:** ${emData(a.venc)}`,
		`⏰ **Dias restantes:** ${dias}`,
		'',
		'Deseja continuar aproveitando seu acesso?',
	].join('\n');
	const fim = `-# ${escrito(guild.name, 60)} • ${marcaDo(a, a.venc, dias)}`;
	const id = `${ID_STDM}:${guild.id}:${a.n}`;
	return {
		completa: { ...base, components: [container([texto(corpo), linha(botao(id, 'SOLICITAR RENOVAÇÃO', { emoji: '🔄' })), texto(fim)], corDoTema())] },
		simples: () => ({ ...base, components: [container([texto(corpo), linha(botao(id, 'SOLICITAR RENOVAÇÃO')), texto(fim)])] }),
	};
}

/** Já tratei o aviso deste dia, deste vencimento? */
const feito = (a: Readonly<Assinatura>, dias: number) => a.avisos.some((x) => x.venc === a.venc && x.dias === dias);

function fechar(guild: Guild, n: number, venc: number, dias: number, motivo: string | null) {
	let primeira = false;
	mudarDados(guild.id, (d) => {
		const a = d.lista[n];
		if (!a) return;
		// A equipe vê a primeira falha de cada período no canal; todas ficam no histórico
		primeira = !!motivo && !a.avisos.some((x) => x.venc === venc && !x.ok);
		a.avisos.push({ em: Date.now(), venc, dias, ok: !motivo, motivo });
		a.avisos = a.avisos.slice(-MAX_HISTORICO);
		if (a.envio?.venc === venc && a.envio.dias === dias) a.envio = null;
		if (primeira) anotar(d, 'falha', a, { motivo: motivo! });
	});
	const a = verAssinatura(guild.id, n);
	void registrarEvento(guild, motivo ? 'streamings.falha' : 'streamings.aviso', {
		cor: motivo ? COR_DO_LOG.atencao : COR_DO_LOG.bom,
		linhas: [['Cliente', a?.pessoa ? `<@${a.pessoa}>` : null], ['Assinatura', codigoDa(n)], ['Produto', a ? escrito(nomeDa(a), 150) : null], ['Vencimento', emData(venc)], ['Dias restantes', dias], ...(motivo ? [['Motivo', motivo] as [string, string]] : [])],
	});
}

/** O fim do período: registra uma vez só. */
export function registrarVencidas(guild: Guild) {
	const agora = Date.now();
	const venceram = listar(guild.id).filter((a) => !a.cancelada && !a.venceu && a.venc <= agora).map((a) => a.n);
	if (!venceram.length) return;
	mudarDados(guild.id, (d) => {
		for (const n of venceram) {
			d.lista[n].venceu = true;
			d.lista[n].envio = null;
			anotar(d, 'vencida', d.lista[n]);
		}
	});
}

/** Manda os avisos de hoje que ainda não saíram, a partir da hora escolhida. Depois de um tempo desligado, sai só o de hoje. */
export async function mandarAvisos(client: Client<true>, guild: Guild): Promise<void> {
	const cedo = () => partesNoFuso(Date.now(), FUSO_BRASILIA).hora < lerConfig(guild.id).hora;
	// Sem ler o site, uma renovação de agora passaria despercebida: espero um pouco antes de avisar mesmo assim
	const { falha } = estadoDoSite();
	if (cedo() || problemaAoSalvar() || (falha && Date.now() - falha.em < ESPERAR_O_SITE)) return;
	const hoje = listar(guild.id)
		.filter((a) => {
			const dias = diasRestantes(a.venc);
			return !a.cancelada && a.venc > Date.now() && dias >= 1 && dias <= DIAS_DE_AVISO && !feito(a, dias) && (a.envio?.proxima ?? 0) <= Date.now();
		})
		.slice(0, POR_RODADA)
		.map((a) => a.n);
	for (const n of hoje) {
		// Entre uma DM e outra a pessoa pode ter renovado, e o dia pode ter virado
		const a = verAssinatura(guild.id, n);
		const dias = a ? diasRestantes(a.venc) : 0;
		if (!a || a.cancelada || dias < 1 || dias > DIAS_DE_AVISO || feito(a, dias) || !lerConfig(guild.id).ativo || cedo()) continue;
		const { venc, pessoa } = a;
		if (a.envio && (a.envio.dias !== dias || a.envio.venc !== venc)) fechar(guild, n, a.envio.venc, a.envio.dias, 'o Discord não respondeu naquele dia');
		if (!pessoa) {
			fechar(guild, n, venc, dias, 'o cliente não vinculou o Discord no site');
			continue;
		}
		const antes = verAssinatura(guild.id, n)!.envio;
		mudarDados(guild.id, (d) => void (d.lista[n].envio = antes ? { ...antes, vezes: antes.vezes + 1, proxima: Date.now() + esperaDaTentativa(antes.vezes + 1) } : { venc, dias, desde: Date.now(), vezes: 1, proxima: Date.now() + esperaDaTentativa(1) }));
		// Sem gravar que vou mandar, um reinício mandaria de novo
		if (problemaAoSalvar()) return;
		const r = await mandarDm(client, guild, pessoa, dmDoAviso(guild, a, dias), { codigo: codigoDe('streaming', guild.id, n, venc, dias), marca: marcaDo(a, venc, dias), desde: antes?.desde });
		if (r.ok) fechar(guild, n, venc, dias, null);
		else if (r.tipo !== 'passageira') fechar(guild, n, venc, dias, r.motivo);
	}
}

// ---------- O botão da DM ----------

const so = (t: string): Painel => painel(container([texto(t)], corDoTema()));
const RENOVAR = /renova|assinatura|streaming/i;
export const assuntoDaRenovacao = (guild: Guild) => escolherAssunto(guild, lerConfig(guild.id).ticket, RENOVAR);

export async function tratarDmDeStreaming(i: ButtonInteraction): Promise<void> {
	const [, , guildId, codigo] = i.customId.split(':');
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const responder = (p: Painel) => i.editReply({ ...p, flags: FLAGS_PAINEL });
	const a = verAssinatura(guildId, Number(codigo));
	// A mensagem pode ter sido encaminhada: quem manda é o registro, e não quem tem o botão
	if (!a || a.pessoa !== i.user.id) return void (await responder(so(ruim('esse botão é só de quem fez a assinatura'))));
	const s = situacaoDa(a);
	if (s === 'ativa' || s === 'renovada') return void (await responder(so(`${icone('sucesso')} Sua assinatura de **${escrito(a.produto, 100)}** já foi renovada e vale até **${emData(a.venc)}**.`)));
	const guild = servidorPronto(i.client, guildId);
	if (!guild) return void (await responder(so(ruim('o atendimento não está disponível agora. Tente de novo daqui a pouco'))));
	const membro = await buscarMembro(guild, i.user.id);
	if (!membro) return void (await responder(so(ruim('você precisa estar no nosso servidor para pedir a renovação'))));
	const r = await abrirComRespostas(membro, assuntoDaRenovacao(guild), [
		{ pergunta: 'Assunto', resposta: `Renovação de ${nomeDa(a)}` },
		{ pergunta: 'Assinatura', resposta: `${codigoDa(a.n)} · ${s === 'cancelada' ? 'cancelada' : `vencimento em ${emData(a.venc)}`}` },
	]);
	const erro = 'erro' in r ? r.erro : null;
	if (s !== 'cancelada') pediuRenovacao(guildId, a.n, 'link' in r ? r.link : null, erro ? `não abri outro ticket: ${erro}` : null);
	if ('erro' in r) return void (await responder(so(ruim(r.erro))));
	await responder(painel(container([texto(`## 🎫 Pedido de renovação aberto\nNossa equipe já sabe que você quer renovar **${escrito(a.produto, 100)}**.`), linha(botaoLink('Ir para o atendimento', r.link))], corDoTema())));
}
