import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { icone } from '../emojis';
import { registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { ehAdminDoBot, type Funcao } from '../permissoes';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { bom, caber, plural, ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, container, emCodigo, encurtar, linha, painel, painelConfirmar, separador, texto, trecho, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import { ID_VALIDO } from './api';
import { conferirCargo, conferirTodos, direitoDe, naFilaDoCargo, type Conferencia } from './cargo';
import { historicoDe, verCargo, verPessoa, type Acao, type Lance, type Situacao } from './cargo-dados';
import { estadoDoCargo } from './cargo-rodada';
import { ID_CGC } from './ids';

/** /cargo_cliente: a situação de um cliente, se ele tem direito ao cargo 👑 Cliente, conferir de novo e o histórico. Só administradores. */

const POR_PAGINA = 8;
const ACAO: Record<Acao, [Parameters<typeof icone>[0], string]> = { dado: ['sucesso', 'Cargo dado'], tirado: ['lixeira', 'Cargo tirado'], pendente: ['ampulheta', 'Esperando a pessoa'], falha: ['aviso', 'Não foi dado'] };
const SITUACAO: Record<Situacao, string> = { com_cargo: 'com o cargo', fora: 'esperando a pessoa', falta: 'para conferir', sem_direito: 'sem direito: compras devolvidas' };

const doLance = (l: Lance, comPessoa: boolean) => {
	const [i, nome] = ACAO[l.acao];
	const quem = comPessoa ? ` · ${l.pessoa ? `${l.nome ? `${trecho(l.nome, 40)} · ` : ''}<@${l.pessoa}> (\`${l.pessoa}\`)` : 'sem Discord'}` : '';
	const partes = [l.compra && `\`${l.compra}\``, l.pagoEm && `aprovada <t:${segundos(l.pagoEm)}:f>`, l.email, l.cargoId && `<@&${l.cargoId}>`, l.por && `pedido por <@${l.por}>`].filter(Boolean);
	return `${icone(i)} **${nome}**${quem} · <t:${segundos(l.em)}:f>${partes.length ? `\n-# ${partes.join(' · ')}` : ''}${l.motivo ? `\n-# ${trecho(l.motivo, 200)}` : ''}`;
};

function cargoDaqui(guild: Guild): string {
	const { cargoId } = lerVendas(guild.id);
	if (!cargoId) return `${icone('aviso')} **Cargo:** nenhum. Escolha em **/painel → Configurações → Cargos → Cargo de cliente**.`;
	const cargo = guild.roles.cache.get(cargoId);
	const problema = problemaDoCargoDeMembro(guild, cargo);
	return problema ? `${icone('aviso')} **Cargo:** ${explicarProblemaDoCargo(problema, cargo ? `${cargo}` : 'o cargo', 'a quem compra')}.` : `${icone('coroa')} **Cargo:** ${cargo}`;
}

function painelGeral(guild: Guild, pagina = 0, aviso?: string): Painel {
	const lances = historicoDe(guild.id);
	const paginas = Math.max(1, Math.ceil(lances.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const { pessoas, semDono } = verCargo(guild.id);
	const quantos = (s: Situacao) => Object.values(pessoas).filter((x) => x.situacao === s).length;
	const fila = naFilaDoCargo(guild.id);
	const { semRota, motivo } = estadoDoCargo();
	const semDonoAgora = Object.keys(semDono).length;
	return painel(
		container([
			texto([`## ${icone('coroa')} Cargo de cliente`, '-# Só você vê esta mensagem. Basta uma compra paga para ter o cargo; ele sai quando todas são canceladas ou reembolsadas.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					cargoDaqui(guild),
					`${icone('sucesso')} **Com o cargo pelo bot:** ${quantos('com_cargo')}`,
					`${icone('ampulheta')} **Com direito, fora do servidor:** ${quantos('fora')}`,
					`${icone('aviso')} **Para conferir de novo:** ${quantos('falta')}`,
					...(semDonoAgora ? [`${icone('sem_link')} **Compras sem Discord, perguntando ao site:** ${semDonoAgora}`] : []),
					...(fila ? [`${icone('repetir')} **Membros na fila da conferência:** ${fila}`] : []),
					...(semRota ? [`-# ${icone('info')} O site ainda não manda os avisos de compra: por enquanto elas vêm da loja.`] : motivo ? [`-# ${icone('aviso')} Avisos do site: ${trecho(motivo, 200)}`] : []),
				].join('\n'),
			),
			separador(),
			texto(lances.length ? ['### Histórico', ...caber(lances.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA).map((l) => doLance(l, true)), 2700)].join('\n') : '### Histórico\nNada ainda.'),
		]),
		linha(
			botao(`${ID_CGC.geral}:${p - 1}`, 'Mais novos', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_CGC.geral}:${p + 1}`, `Mais antigos (${p + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(`${ID_CGC.geral}:0:novo`, 'Atualizar', { emoji: icone('repetir') }),
			botao(ID_CGC.todos, 'Conferir todos os membros', { emoji: icone('usuarios'), desativado: !lerVendas(guild.id).cargoId }),
		),
	);
}

async function painelDaPessoa(guild: Guild, id: string, aviso?: string): Promise<Painel> {
	const d = await direitoDe(guild, id);
	const { cargoId } = lerVendas(guild.id);
	// undefined = o Discord não respondeu
	const membro = await buscarMembro(guild, id).catch(() => undefined);
	const u = membro?.user ?? (await buscarUsuario(guild.client, id).catch(() => null));
	const guardada = verPessoa(guild.id, id);
	const lances = historicoDe(guild.id, id);
	const direito = {
		paga: `${icone('sucesso')} **Tem direito ao cargo**`,
		devolvida: `${icone('fechar')} **Não tem direito:** ${d.motivo}`,
		nenhuma: `${icone('fechar')} **Não tem direito:** ${d.motivo}`,
		incerto: `${icone('aviso')} **Não consegui conferir agora:** ${trecho(d.motivo ?? '', 200)}`,
	}[d.resposta];
	return painel(
		container([
			texto([`## ${icone('coroa')} Cargo de cliente`, '-# Só você vê esta mensagem.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('usuario')} **Cliente:** ${u ? `${trecho(u.displayName, 60)} · ` : ''}<@${id}> (\`${id}\`)`,
					`${icone('email')} **E-mail no site:** ${d.email ? emCodigo(d.email, 254) : 'não informado'}`,
					`${icone('link')} **Discord ligado ao site:** ${d.vinculado === null ? 'não sei agora' : d.vinculado ? 'sim' : 'não'}`,
					direito,
					...(d.compra ? [`${icone('pedido')} **Compra:** \`${d.compra.id}\`${d.compra.pagoEm ? ` · aprovada <t:${segundos(d.compra.pagoEm)}:f>` : ''}`] : []),
					`${icone('cargo')} **Está com o cargo:** ${membro === undefined ? 'o Discord não respondeu' : !membro ? 'não está no servidor' : cargoId && membro.roles.cache.has(cargoId) ? 'sim' : 'não'}`,
					...(guardada ? [`-# Situação no bot: ${SITUACAO[guardada.situacao]}${guardada.motivo ? ` · ${trecho(guardada.motivo, 200)}` : ''}${guardada.proxima ? ` · confiro de novo <t:${segundos(guardada.proxima)}:R>` : ''}`] : []),
				].join('\n'),
			),
			separador(),
			texto(lances.length ? [`### Histórico (${lances.length})`, ...caber(lances.slice(0, POR_PAGINA).map((l) => doLance(l, false)), 2200)].join('\n') : '### Histórico\nNada ainda.'),
		]),
		linha(botao(`${ID_CGC.sincronizar}:${id}`, 'Sincronizar cargo', { emoji: icone('repetir'), desativado: !cargoId }), botao(`${ID_CGC.geral}:0`, 'Histórico geral', { emoji: icone('pedido') })),
	);
}

function resultado(r: Conferencia): string {
	if (r.mudou === 'dado') return bom('Dei o cargo.');
	if (r.mudou === 'tirado') return bom(`Tirei o cargo: ${r.motivo}.`);
	if (r.situacao === 'com_cargo' && !r.incerto) return bom('Está certo: a pessoa tem direito e já está com o cargo.');
	if (r.situacao === 'sem_direito' && !r.incerto) return bom('Está certo: a pessoa não tem direito e está sem o cargo.');
	return ruim(encurtar(r.motivo ?? 'não deu certo', 300));
}

// ---------- /cargo_cliente ----------

export const data = new SlashCommandBuilder()
	.setName('cargo_cliente')
	.setDescription('Mostra se um cliente tem direito ao cargo de cliente, sincroniza e mostra o histórico')
	.setContexts(InteractionContextType.Guild)
	.addUserOption((o) => o.setName('pessoa').setDescription('O cliente. Vazio mostra o histórico geral'))
	.addStringOption((o) => o.setName('id').setDescription('Ou o Discord ID, para quem não está no servidor').setMinLength(17).setMaxLength(20));

/** Quem pode usar é conferido aqui dentro: só administradores do bot (aparece o e-mail do cliente). */
export const funcao: Funcao | null = null;
const SO_ADMINS = () => painel(container([texto(ruim('isto é só para os administradores'))]));

async function abrirPessoa(guild: Guild, por: string, id: string, aviso?: string): Promise<Painel> {
	void registrarEvento(guild, 'clientes.consulta', { por, linhas: [['Cliente', `<@${id}> (\`${id}\`)`], ['Consulta', 'cargo de cliente']] });
	return painelDaPessoa(guild, id, aviso);
}

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	if (!ehAdminDoBot(i.member, i.memberPermissions)) return i.reply({ ...SO_ADMINS(), flags: FLAGS_PAINEL_NOVO });
	const id = i.options.getUser('pessoa')?.id ?? i.options.getString('id')?.trim();
	if (id && !ID_VALIDO.test(id)) return i.reply({ ...painel(container([texto(ruim('esse Discord ID não parece certo: são só números, de 17 a 20'))])), flags: FLAGS_PAINEL_NOVO });
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	return i.editReply({ ...(id ? await abrirPessoa(i.guild, i.user.id, id) : painelGeral(i.guild)), flags: FLAGS_PAINEL });
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('cgc:') || i.isModalSubmit()) return false;
	if (!ehAdminDoBot(i.member, i.memberPermissions)) {
		await i.reply({ ...SO_ADMINS(), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	const [prefixo, acao, extra = ''] = i.customId.split(':');
	await i.deferUpdate();
	const mostrar = async (p: Painel) => {
		await i.editReply(p);
		return true;
	};
	switch (`${prefixo}:${acao}`) {
		case ID_CGC.geral:
			return mostrar(painelGeral(i.guild, Number(extra) || 0));
		case ID_CGC.sincronizar:
			if (!ID_VALIDO.test(extra)) return false;
			return mostrar(await abrirPessoa(i.guild, i.user.id, extra, resultado(await conferirCargo(i.guild, extra, { por: i.user.id }))));
		case ID_CGC.todos:
			return mostrar(
				painelConfirmar({
					titulo: 'Conferir todos os membros?',
					emoji: icone('usuarios'),
					linhas: ['Pergunto ao site e à loja sobre cada membro que ainda não tem o cargo, aos poucos (cerca de 24 por minuto). Quem tiver uma compra paga ganha o cargo.', 'Ninguém perde o cargo por esta conferência.'],
					sim: { id: ID_CGC.todosSim, rotulo: 'Conferir', emoji: icone('usuarios') },
					nao: { id: `${ID_CGC.geral}:0` },
				}),
			);
		case ID_CGC.todosSim: {
			let aviso: string;
			try {
				aviso = bom(`Coloquei ${plural(await conferirTodos(i.guild), 'membro', 'membros')} na fila. Acompanhe em **Atualizar**.`);
			} catch (e) {
				aviso = ruim(`não consegui ler os membros: ${explicarErro(e)}`);
			}
			return mostrar(painelGeral(i.guild, 0, aviso));
		}
	}
	return false;
}
