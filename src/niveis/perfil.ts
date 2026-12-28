import { AttachmentBuilder, MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type Guild, type User } from 'discord.js';
import { lerIntegracao } from '../clientes/dados';
import { posicao } from '../util/arte-de-perfil';
import { servidorPronto } from '../util/discord';
import { criarEspera } from '../util/espera';
import { progressoDe } from '../util/progresso';
import { ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, botaoLink, container, linha, painel, texto, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { posicoesDe, reais, verCliente, type Cliente } from './clientes';
import { lerConfig, nivelDe } from './dados';
import { doMes, imagemDoPerfil, type NumerosDaImagem } from './imagem';
import { conferirCliente } from './numeros';
import { faltaParaConsultar } from './site';

/** /perfil, /cliente perfil e o botão VER MEU PERFIL da DM: os números oficiais de quem pediu, na hora, em imagem. */

const espera = criarEspera(10_000);

type Resposta = Painel | { content: string; files: AttachmentBuilder[] };
const so = (t: string, link?: string | null): Painel => painel(container([texto(t), ...(link ? [linha(botaoLink('CONECTAR O DISCORD', link))] : [])]));

/** Os números escritos, para quando a imagem não sai. */
export function escritos(guildId: string, cliente: NumerosDaImagem): string {
	const c = doMes(cliente);
	const { niveis } = lerConfig(guildId);
	const p = progressoDe(c.total, niveis.map((n) => n.minimo));
	const { rank, rankMes } = posicoesDe(c);
	return [
		`**Cargo:** ${nivelDe(niveis, c.total)?.nome ?? 'nenhum ainda'}`,
		`**Total:** ${reais(c.total, c.moeda)}`,
		`**Compras:** ${c.compras.toLocaleString('pt-BR')}`,
		`**Maior transação:** ${c.maior === null ? 'nenhuma ainda' : reais(c.maior, c.moeda)}`,
		`**Rank:** ${posicao(rank)}`,
		`**Rank mensal:** ${posicao(rankMes)}`,
		`**Total mensal:** ${reais(c.totalMes, c.moeda)}`,
		p.proxima === null ? '**Cargos:** todos desbloqueados' : `**Próximo cargo:** ${niveis[p.feitas].nome} · ${p.porcento}%`,
	].join('\n');
}

/** A imagem sozinha na mensagem. `nota` = uma linha em cima, quando os números não são de agora. */
export async function telaDoPerfil(guild: Guild, c: NumerosDaImagem, usuario: User, nota?: string): Promise<Resposta> {
	const bytes = await imagemDoPerfil(guild, c, usuario);
	if (!bytes) return painel(container([texto(`## 👤 Perfil de cliente\n${escritos(guild.id, c)}`), texto(`-# ${nota ? `${nota} ` : ''}A imagem não saiu agora. Tente de novo daqui a pouco.`)]));
	return { content: nota ? `-# ${nota}` : '', files: [new AttachmentBuilder(bytes, { name: 'perfil-de-cliente.png', description: 'Perfil de cliente, com os indicadores e os cargos' })] };
}

/** O perfil desta pessoa: os números de agora ou, com o site fora, os últimos que ele mandou. */
export async function perfilDe(guild: Guild, usuario: User): Promise<Resposta> {
	const falta = problema() ? 'o perfil de cliente não está disponível agora. Tente de novo mais tarde' : faltaParaConsultar(guild.id) ? 'o perfil de cliente ainda não está ligado neste servidor' : null;
	if (falta) return so(ruim(falta));
	let cliente: Cliente | null;
	try {
		({ cliente } = await conferirCliente(guild, usuario.id));
	} catch (e) {
		console.warn(`💎 Níveis de clientes: não consultei um perfil: ${explicarErro(e)}`);
		cliente = verCliente(guild.id, usuario.id);
		if (!cliente?.lido || !cliente.vinculado) return so(ruim('o site não respondeu agora. Tente de novo daqui a pouco'));
		return telaDoPerfil(guild, cliente, usuario, `O site não respondeu agora: estes números são de <t:${segundos(cliente.lido)}:f>.`);
	}
	if (!cliente) return so(`${ruim('este Discord não está conectado a nenhuma conta da loja')}\nEntre na sua conta no site e conecte o Discord. Depois disso, as suas compras aprovadas aparecem aqui.`, lerIntegracao().paginaDeConexao);
	return telaDoPerfil(guild, cliente, usuario);
}

/** Sempre os dados de quem pediu, nunca de um ID que veio na mensagem. */
export async function responderPerfil(i: ChatInputCommandInteraction | ButtonInteraction, guild: Guild | null, paraTodos: boolean): Promise<void> {
	if (espera.falta(i.user.id)) return void (await i.reply({ content: 'Seu perfil acabou de ser pedido. Espere alguns segundos e tente de novo.', flags: MessageFlags.Ephemeral }));
	await i.deferReply(paraTodos ? {} : { flags: MessageFlags.Ephemeral });
	const r = guild ? await perfilDe(guild, i.user) : so(ruim('o perfil de cliente não está disponível agora. Tente de novo mais tarde'));
	await i.editReply({ allowedMentions: { parse: [] }, ...('files' in r ? r : { ...r, flags: FLAGS_PAINEL }) });
}

/** O botão da DM. Na DM só a pessoa vê, e a imagem fica guardada na conversa. */
export const tratarDmDoNivel = (i: ButtonInteraction): Promise<void> => responderPerfil(i, servidorPronto(i.client, i.customId.split(':')[2]) ?? null, true);
