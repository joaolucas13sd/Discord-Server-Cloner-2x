import { AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, type ButtonInteraction, type Guild } from 'discord.js';
import { servidorPronto } from '../util/discord';
import { ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, botaoLink, container, linha, painel, texto, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { PAGINA_DO_AFILIADO, lerConfig, metasDe, nivelPorId } from './dados';
import { imagemDoPerfil, type NumerosDaImagem } from './imagem';
import { progressoDe } from './metas';
import { guardarNumeros } from './numeros';
import { consultarPerfil } from './site';
import { dinheiro, perfilDaPessoa, type Perfil } from './vendas';

/** O botão VER PERFIL: pergunta ao site os números de quem clicou, na hora, e manda a imagem na DM. */

const ESPERA = 10_000;
/** Quem clicou há pouco: a imagem ainda está saindo, ou acabou de sair. */
const cliques = new Map<string, number>();
export const _esquecerCliques = () => cliques.clear();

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
	if (!bytes) return { ...painel(container([texto(`## 👤 Seu perfil de afiliado\n${escritos(guild.id, p)}`), ...fim, texto('-# A imagem não saiu agora. Toque em VER PERFIL de novo daqui a pouco.'), conferir()])), files: [] };
	const galeria = new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${ARQUIVO}`).setDescription('Seu perfil de afiliado, com os indicadores e as recompensas'));
	return { ...painel(container([galeria, ...fim, conferir()])), files: [new AttachmentBuilder(bytes, { name: ARQUIVO })] };
}

export async function tratarDmDeAfiliado(i: ButtonInteraction): Promise<void> {
	const agora = Date.now();
	for (const [quem, em] of cliques) if (agora - em > ESPERA) cliques.delete(quem);
	if (cliques.has(i.user.id)) return void (await i.reply({ content: 'Seu perfil acabou de ser pedido. Espere alguns segundos e toque de novo.', flags: MessageFlags.Ephemeral }));
	cliques.set(i.user.id, agora);
	await i.deferReply();
	const responder = (p: Painel & { files?: AttachmentBuilder[] }) => i.editReply({ ...p, flags: FLAGS_PAINEL });
	const guild = servidorPronto(i.client, i.customId.split(':')[2]);
	if (!guild || !lerConfig(guild.id).ativo || problema()) return void (await responder(so(ruim('o perfil de afiliado não está disponível agora. Tente de novo mais tarde'), true)));

	let p: Perfil | null = null;
	let nota: string | undefined;
	try {
		// Sempre o ID de quem clicou, nunca algo que estava na mensagem: cada um só vê o próprio perfil
		const r = await consultarPerfil({ pessoa: i.user.id });
		if (!r.perfil) return void (await responder(so(ruim('não achei um afiliado ativo com esta conta do Discord. Confira no site se ela é a que está conectada e se o seu cadastro está aprovado'), true)));
		p = await guardarNumeros(guild, { ...r, perfil: r.perfil });
	} catch (e) {
		console.warn(`🤝 Afiliados: não consultei o perfil: ${explicarErro(e)}`);
		p = perfilDaPessoa(guild.id, i.user.id);
		if (!p) return void (await responder(so(ruim('o site não respondeu agora. Tente de novo daqui a pouco'), true)));
		nota = `O site não respondeu agora: estes números são de <t:${segundos(p.lido!)}:f>.`;
	}
	await responder(await telaDoPerfil(guild, p, i.user, nota));
}
