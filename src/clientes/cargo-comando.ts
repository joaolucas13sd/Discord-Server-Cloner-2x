import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { icone } from '../emojis';
import { registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { formatarPreco } from '../loja/ereemby';
import { ehAdminDoBot, type Funcao } from '../permissoes';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { recebeAqui } from '../pedidos/dados';
import { dataDe, escrita } from '../pedidos/site';
import { bom, caber, plural, ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, container, emCodigo, encurtar, linha, painel, painelConfirmar, separador, texto, trecho, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import { ID_VALIDO } from './api';
import { conferirCargo, consultarSite, motivoDoSite, type Conferencia, type Consulta } from './cargo';
import { historicoDe, verCargo, verPessoa, type Acao, type Lance, type Situacao } from './cargo-dados';
import { naFilaDoCargo, rodadaDoCargo, situacaoDoSite, varrerLogo } from './cargo-rodada';
import { ID_CGC } from './ids';

/** /cargo_cliente: a situação de um cliente, se ele tem direito ao cargo 👑 Cliente, conferir de novo e o histórico. Só administradores. */

const POR_PAGINA = 8;
const ACAO: Record<Acao, [Parameters<typeof icone>[0], string]> = { dado: ['sucesso', 'Cargo dado'], tirado: ['lixeira', 'Cargo tirado'], pendente: ['ampulheta', 'Esperando a pessoa'], falha: ['aviso', 'Não foi dado'] };
const SITUACAO: Record<Situacao, string> = { com_cargo: 'com o cargo', fora: 'esperando a pessoa', falta: 'para conferir', sem_direito: 'sem direito' };

const doLance = (l: Lance, comPessoa: boolean) => {
	const [i, nome] = ACAO[l.acao];
	const quem = comPessoa ? ` · ${l.pessoa ? `${l.nome ? `${trecho(l.nome, 40)} · ` : ''}<@${l.pessoa}> (\`${l.pessoa}\`)` : 'sem Discord'}` : '';
	const partes = [l.compra && `\`${l.compra}\``, l.pagoEm && `aprovada <t:${segundos(l.pagoEm)}:f>`, l.cargoId && `<@&${l.cargoId}>`, l.por && `pedido por <@${l.por}>`].filter(Boolean);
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
	const { pessoas } = verCargo(guild.id);
	const quantos = (s: Situacao) => Object.values(pessoas).filter((x) => x.situacao === s && (s !== 'com_cargo' || x.cargoDado)).length;
	const fila = naFilaDoCargo(guild.id);
	const site = situacaoDoSite(guild.id);
	return painel(
		container([
			texto([`## ${icone('coroa')} Cargo de cliente`, '-# Só você vê esta mensagem. O site diz quem é cliente; eu só tiro o cargo de quem eu dei.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					cargoDaqui(guild),
					`${icone('sucesso')} **Com o cargo pelo bot:** ${quantos('com_cargo')}`,
					`${icone('ampulheta')} **Com direito, fora do servidor:** ${quantos('fora')}`,
					`${icone('aviso')} **Para conferir de novo:** ${quantos('falta')}`,
					...(fila ? [`${icone('repetir')} **Na fila da conferência:** ${fila}`] : []),
					`${icone(site.bom ? 'link' : 'aviso')} **Site:** ${trecho(site.texto, 300)}`,
				].join('\n'),
			),
			separador(),
			texto(lances.length ? ['### Histórico', ...caber(lances.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA).map((l) => doLance(l, true)), 2700)].join('\n') : '### Histórico\nNada ainda.'),
		]),
		linha(
			botao(`${ID_CGC.geral}:${p - 1}`, 'Mais novos', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_CGC.geral}:${p + 1}`, `Mais antigos (${p + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(`${ID_CGC.geral}:0:novo`, 'Atualizar', { emoji: icone('repetir') }),
			botao(ID_CGC.todos, 'Conferir todos', { emoji: icone('usuarios'), desativado: !lerVendas(guild.id).cargoId || !site.bom || verCargo(guild.id).automatico === false }),
		),
	);
}

async function painelDaPessoa(guild: Guild, id: string, aviso?: string): Promise<Painel> {
	let c: Consulta | null = null;
	let erro = '';
	const site = situacaoDoSite(guild.id);
	try {
		if (!recebeAqui(guild.id) || !site.bom) throw new Error(site.texto);
		c = await consultarSite(id);
	} catch (e) {
		erro = explicarErro(e);
	}
	const { cargoId } = lerVendas(guild.id);
	// undefined = o Discord não respondeu
	const membro = await buscarMembro(guild, id).catch(() => undefined);
	const u = membro?.user ?? (await buscarUsuario(guild.client, id).catch(() => null));
	const guardada = verPessoa(guild.id, id);
	const lances = historicoDe(guild.id, id);
	const emDia = c && !c.decisao.certa ? `\n-# ${icone('aviso')} A loja não respondeu ao site agora: esta é a última resposta conhecida.` : '';
	const direito = !c
		? `${icone('aviso')} **Não consegui perguntar ao site agora:** ${trecho(erro, 200)}`
		: `${c.decisao.elegivel ? `${icone('sucesso')} **Tem direito ao cargo**` : `${icone('fechar')} **Não tem direito:** ${trecho(motivoDoSite(c.elegibilidade.motivo) ?? c.decisao.motivo ?? 'não há compra aprovada', 200)}`}${emDia}`;
	const [aprovadas, desde, vinculadoEm, ultima] = [c?.elegibilidade.compras_aprovadas, dataDe(c?.elegibilidade.desde), dataDe(c?.cliente.vinculado_em), c?.ultimaCompra];
	const valor = ultima?.valor_centavos;
	return painel(
		container([
			texto([`## ${icone('coroa')} Cargo de cliente`, '-# Só você vê esta mensagem. O cadastro com o e-mail está em **/cliente**.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('usuario')} **Cliente:** ${u ? `${trecho(u.displayName, 60)} · ` : ''}<@${id}> (\`${id}\`)`,
					...(c ? [`${icone('link')} **Discord vinculado no site:** ${c.cliente.vinculado === true ? `sim${vinculadoEm ? `, desde <t:${segundos(vinculadoEm)}:f>` : ''}` : 'não'}`] : []),
					direito,
					...(typeof aprovadas === 'number' ? [`${icone('pedido')} **Compras aprovadas:** ${aprovadas}${desde ? ` · cliente desde <t:${segundos(desde)}:f>` : ''}`] : []),
					...(ultima
						? [`${icone('pacote')} **Última compra:** ${emCodigo(escrita(80, ultima.id) ?? 'sem ID', 80)} · ${trecho(motivoDoSite(ultima.pagamento) ?? 'sem situação', 60)}${typeof valor === 'number' ? ` · ${formatarPreco(valor)}` : ''}${dataDe(ultima.aprovada_em) ? ` · aprovada <t:${segundos(dataDe(ultima.aprovada_em)!)}:f>` : ''}`]
						: []),
					`${icone('cargo')} **Está com o cargo:** ${membro === undefined ? 'o Discord não respondeu' : !membro ? 'não está no servidor' : cargoId && membro.roles.cache.has(cargoId) ? 'sim' : 'não'}`,
					...(guardada ? [`-# Situação no bot: ${SITUACAO[guardada.situacao]}${guardada.cargoDado ? ', dado pelo bot' : ''}${guardada.motivo ? ` · ${trecho(guardada.motivo, 200)}` : ''}${guardada.proxima ? ` · confiro de novo <t:${segundos(guardada.proxima)}:R>` : ''}`] : []),
				].join('\n'),
			),
			separador(),
			texto(lances.length ? [`### Histórico (${lances.length})`, ...caber(lances.slice(0, POR_PAGINA).map((l) => doLance(l, false)), 2200)].join('\n') : '### Histórico\nNada ainda.'),
		]),
		linha(botao(`${ID_CGC.sincronizar}:${id}`, 'Sincronizar cargo', { emoji: icone('repetir'), desativado: !cargoId || !c }), botao(`${ID_CGC.geral}:0`, 'Histórico geral', { emoji: icone('pedido') })),
	);
}

function resultado(r: Conferencia): string {
	if (r.mudou === 'dado') return bom('Dei o cargo.');
	if (r.mudou === 'tirado') return bom(`Tirei o cargo: ${r.motivo ?? 'não é mais cliente'}.`);
	if (r.situacao === 'com_cargo' && !r.incerto) return bom('Está certo: a pessoa tem direito e já está com o cargo.');
	if (r.situacao === 'sem_direito' && !r.incerto) return bom(`Não mudei nada: ${encurtar(r.motivo ?? 'a pessoa não tem direito', 200)}.`);
	return ruim(encurtar(r.motivo ?? 'não deu certo', 300));
}

// ---------- /cargo_cliente ----------

export const data = new SlashCommandBuilder()
	.setName('cargo_cliente')
	.setDescription('Mostra se um cliente tem direito ao cargo de cliente, sincroniza e mostra o histórico')
	.setContexts(InteractionContextType.Guild)
	.addUserOption((o) => o.setName('pessoa').setDescription('O cliente. Vazio mostra o histórico geral'))
	.addStringOption((o) => o.setName('id').setDescription('Ou o Discord ID, para quem não está no servidor').setMinLength(17).setMaxLength(20));

/** Quem pode usar é conferido aqui dentro: só administradores do bot. */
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
			return mostrar(await abrirPessoa(i.guild, i.user.id, extra, resultado(await conferirCargo(i.guild, extra, i.user.id))));
		case ID_CGC.todos:
			return mostrar(
				painelConfirmar({
					titulo: 'Conferir todos os clientes?',
					emoji: icone('usuarios'),
					linhas: ['Leio no site a lista de quem é cliente e dou o cargo a quem está no servidor sem ele (cerca de 24 por minuto). Isto já acontece sozinho uma vez por dia.', 'Quem recebeu o cargo de mim e não é mais cliente perde o cargo. O que a equipe deu à mão fica.'],
					sim: { id: ID_CGC.todosSim, rotulo: 'Conferir', emoji: icone('usuarios') },
					nao: { id: `${ID_CGC.geral}:0` },
				}),
			);
		case ID_CGC.todosSim: {
			varrerLogo(i.guildId);
			await rodadaDoCargo(i.client);
			const site = situacaoDoSite(i.guildId);
			const fila = naFilaDoCargo(i.guildId);
			const aviso = !site.bom ? ruim(`não consegui ler a lista do site: ${encurtar(site.texto, 200)}`) : bom(fila ? `Li a lista. Falta conferir ${plural(fila, 'pessoa', 'pessoas')}: acompanhe em **Atualizar**.` : 'Li a lista: está tudo certo.');
			return mostrar(painelGeral(i.guild, 0, aviso));
		}
	}
	return false;
}
