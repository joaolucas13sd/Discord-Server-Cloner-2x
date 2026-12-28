import { AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { servidorPronto } from '../util/discord';
import { criarEspera } from '../util/espera';
import { progressoDe } from '../util/progresso';
import { ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, botaoLink, container, linha, painel, texto, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { PAGINA_DO_AFILIADO, lerConfig, metasDe, nivelPorId } from './dados';
import { imagemDoPerfil, type NumerosDaImagem } from './imagem';
import { guardarNumeros } from './numeros';
import { consultarPerfil } from './site';
import { dinheiro, perfilDaPessoa, type Perfil } from './vendas';

/** O perfil do afiliado: pergunta ao site os números de quem pediu, na hora, e manda a imagem. */

const espera = criarEspera(10_000);

const conferir = () => linha(botaoLink('CONFERIR', PAGINA_DO_AFILIADO, '📊'));
const so = (t: string, comLink = false): Painel => painel(container([texto(t), ...(comLink ? [conferir()] : [])]));
const posicao = (n: number | null) => (n === null ? 'sem posição ainda' : `#${n.toLocaleString('pt-BR')}`);

/** Os números escritos, para quando a imagem não sai. */
function escritos(guildId: string, p: NumerosDaImagem): string {
	const metas = metasDe(guildId);
	const a = progressoDe(p.total, metas);
	return [
		`**Cargo:** ${nivelPorId(guildId, p.nivel)?.nome ?? 'Afiliado'}`,
		`**Total:** ${dinheiro(p.total, p.moeda)}`,
		`**Vendas:** ${p.vendas.toLocaleString('pt-BR')}`,
		`**Maior transação:** ${p.maior === null ? 'nenhuma ainda' : dinheiro(p.maior, p.moeda)}`,
		`**Rank:** ${posicao(p.rank)}`,
		`**Rank mensal:** ${posicao(p.rankMes)}`,
		`**Total mensal:** ${dinheiro(p.totalMes, p.moeda)}`,
		a.proxima === null ? '**Recompensas:** todas desbloqueadas' : `**Recompensas:** ${a.feitas} de ${metas.length} · ${a.porcento}% para a próxima`,
	].join('\n');
}

const ARQUIVO = 'perfil-de-afiliado.png';
/** A imagem com o botão CONFERIR embaixo. `nota` = uma linha a mais, quando os números não são de agora. */
export async function telaDoPerfil(guild: Guild, p: NumerosDaImagem, usuario: ButtonInteraction['user'], nota?: string): Promise<Painel & { files: AttachmentBuilder[] }> {
	const bytes = await imagemDoPerfil(guild, p, usuario);
	const fim = nota ? [texto(`-# ${nota}`)] : [];
	if (!bytes) return { ...painel(container([texto(`## 👤 Seu perfil de afiliado\n${escritos(guild.id, p)}`), ...fim, texto('-# A imagem não saiu agora. Tente de novo daqui a pouco.'), conferir()])), files: [] };
	const galeria = new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${ARQUIVO}`).setDescription('Seu perfil de afiliado, com os indicadores e as recompensas'));
	return { ...painel(container([galeria, ...fim, conferir()])), files: [new AttachmentBuilder(bytes, { name: ARQUIVO })] };
}

type Pedido = { recusa: Painel } | { perfil: Perfil; nota?: string };
async function perfilDe(guild: Guild | null, pessoa: string): Promise<Pedido> {
	const nao = (t: string): Pedido => ({ recusa: so(ruim(t), true) });
	if (!guild || !lerConfig(guild.id).ativo || problema()) return nao('o perfil de afiliado não está disponível agora. Tente de novo mais tarde');
	try {
		const r = await consultarPerfil({ pessoa });
		if (!r.perfil) return nao('não achei um afiliado ativo com esta conta do Discord. Confira no site se ela é a que está conectada e se o seu cadastro está aprovado');
		return { perfil: await guardarNumeros(guild, { ...r, perfil: r.perfil }) };
	} catch (e) {
		console.warn(`🤝 Afiliados: não consultei o perfil: ${explicarErro(e)}`);
		const perfil = perfilDaPessoa(guild.id, pessoa);
		return perfil ? { perfil, nota: `O site não respondeu agora: estes números são de <t:${segundos(perfil.lido!)}:f>.` } : nao('o site não respondeu agora. Tente de novo daqui a pouco');
	}
}

/** O botão VER PERFIL (na DM) e o /perfil_afiliado. Sempre o ID de quem pediu, nunca algo que veio na mensagem: cada um só vê o próprio perfil. */
export async function responderPerfil(i: ButtonInteraction | ChatInputCommandInteraction, guild: Guild | null, paraTodos: boolean): Promise<void> {
	if (espera.falta(i.user.id)) return void (await i.reply({ content: 'Seu perfil acabou de ser pedido. Espere alguns segundos e tente de novo.', flags: MessageFlags.Ephemeral }));
	await i.deferReply(paraTodos ? {} : { flags: MessageFlags.Ephemeral });
	const r = await perfilDe(guild, i.user.id);
	await i.editReply({ ...('recusa' in r ? r.recusa : await telaDoPerfil(guild!, r.perfil, i.user, r.nota)), flags: FLAGS_PAINEL });
}
export const tratarDmDeAfiliado = (i: ButtonInteraction): Promise<void> => responderPerfil(i, servidorPronto(i.client, i.customId.split(':')[2]) ?? null, true);
