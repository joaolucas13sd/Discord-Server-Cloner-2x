import { ButtonStyle, MessageFlags, ModalBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, type Guild, type GuildMember } from 'discord.js';
import { ID_VALIDO } from '../clientes/api';
import { icone } from '../emojis';
import { lerValor, valorDigitavel } from '../leilao/dados';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { faltaDoSite } from '../pedidos/site';
import { podeMudarCargos, podeUsar, recusaParaDar } from '../permissoes';
import type { QuemMuda } from '../registro/registro';
import { codigoDe } from '../util/discord';
import { mandarDm } from '../util/dm';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL, botao, campo, container, linha, lista, maiuscula, opcao, painel, responder, rotulo, segurar, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, problema } from './banco';
import { canalDosRegistros, prepararCanal } from './canal';
import { FORA, avisoDe, contar, historico, historicoDe, listar, marcarTodos, porNivel, quemE, reais, totalDoHistorico, verCliente, type Cliente, type Mudanca } from './clientes';
import { CORES_DOS_NIVEIS, MAX_NOME, alturaDo, lerConfig, mudarConfig, nivelPorId, type Nivel } from './dados';
import { ID_NIV } from './ids';
import { dmDoNivel, marcaDoNivel } from './mensagem';
import { erroDoSite, lerListaJa, rodadaDosNiveis } from './motor';
import { conferirCliente } from './numeros';
import { escritos, telaDoPerfil } from './perfil';
import { deOndeVem, faltaParaConsultar } from './site';

/** O painel dos Níveis de clientes (/painel → Configurações → Níveis de clientes). */

const SEM_BANCO = () => `o banco dos níveis não abriu (${problema()})`;

function problemasDaqui(guild: Guild): string[] {
	const c = lerConfig(guild.id);
	const falta = faltaParaConsultar(guild.id);
	const site = erroDoSite();
	const semCargo = problema() ? 0 : contar(guild.id).semCargo;
	return [
		...(problema() ? [SEM_BANCO()] : []),
		...(falta ? [`falta ${falta}`] : []),
		...(c.ativo && !falta && faltaDoSite(guild.id).length ? ['sem os **Pedidos do site**, só confiro quem compra daqui em diante: não leio a lista de clientes antigos'] : []),
		...(c.ativo && !canalDosRegistros(guild) ? ['falta o canal dos registros. Toque em **Criar o canal**'] : []),
		...(c.ativo && c.niveis.every((n) => !n.cargoId) ? ['nenhum nível tem um cargo do Discord. Escolha em **Cargos**'] : []),
		...(site ? [`o site não respondeu <t:${segundos(site.em)}:R>: ${trecho(site.motivo, 200)}`] : []),
		...(semCargo ? [`${plural(semCargo, 'cliente está', 'clientes estão')} sem o cargo do nível. Abra a pessoa em **Clientes** para ver o motivo`] : []),
	];
}

export function resumoDosNiveis(guild: Guild): string {
	if (problema()) return 'parados: o banco não abriu';
	if (!lerConfig(guild.id).ativo) return 'desligados';
	return `ligados${problemasDaqui(guild).length ? ', com um aviso' : ''}`;
}

export function painelNiveisDeClientes(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const problemas = problemasDaqui(guild);
	const semBanco = !!problema();
	const canal = canalDosRegistros(guild);
	const comCargo = c.niveis.filter((n) => n.cargoId).length;
	const n = semBanco ? null : contar(guild.id);
	const andamento = n && [n.conferindo && plural(n.conferindo, 'para conferir', 'para conferir'), n.esperando && plural(n.esperando, 'DM na fila', 'DMs na fila'), n.falhas && plural(n.falhas, 'DM não chegou', 'DMs não chegaram')].filter(Boolean).join(' · ');
	return painel(
		container([
			texto([`## ${icone('diamante')} Níveis de clientes`, '-# O cargo sobe sozinho com o total de compras aprovadas no site. Cada cliente vê o dele com /perfil.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problemas.length ? 'aviso' : 'ligar')} **Cargos automáticos** · ${c.ativo ? 'ligados' : 'desligados'}`,
					...(faltaParaConsultar(guild.id) ? [] : [`${icone('link')} **Números** · ${deOndeVem(guild.id)}`]),
					`${icone('coroa')} **Cargos** · ${comCargo} de ${c.niveis.length} escolhidos`,
					...(n ? [`${icone('usuarios')} **Clientes** · ${plural(n.clientes, 'lido', 'lidos')}, ${n.comNivel.toLocaleString('pt-BR')} com nível${andamento ? ` · ${andamento}` : ''}`] : []),
					`${icone('canal')} **Registros** · ${canal ?? 'nenhum canal'}`,
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
		]),
		linha(
			botao(ID_NIV.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_NIV.niveis, 'Cargos', { estilo: ButtonStyle.Primary, emoji: icone('coroa') }),
			botao(`${ID_NIV.clientes}:0`, 'Clientes', { emoji: icone('usuarios'), desativado: semBanco }),
			botao(`${ID_NIV.historico}:0`, 'Histórico', { emoji: icone('historico'), desativado: semBanco }),
			botao(ID_NIV.todos, 'Conferir todos', { emoji: icone('escudo'), desativado: semBanco || !c.ativo }),
		),
		linha(
			botao(ID_NIV.testar, 'Testar a DM', { emoji: icone('teste') }),
			botao(ID_NIV.previa, 'Ver a imagem', { emoji: icone('imagem') }),
			canal ? botao(`${ID_LOG.ver}:niveis`, 'Canal de registros', { emoji: icone('logs') }) : botao(ID_NIV.criarCanal, 'Criar o canal', { emoji: icone('canal') }),
			botao(ID_NIV.atualizar, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Os cargos ----------

const cargoDo = (guild: Guild, n: Nivel) => (n.cargoId ? (guild.roles.cache.has(n.cargoId) ? `<@&${n.cargoId}>` : `${icone('aviso')} o cargo foi apagado`) : 'sem cargo do Discord');
/** Por que o bot não consegue dar o cargo deste nível (null = consegue). */
function faltaNoCargo(guild: Guild, n: Nivel): string | null {
	if (!n.cargoId) return null;
	const cargo = guild.roles.cache.get(n.cargoId);
	const falta = problemaDoCargoDeMembro(guild, cargo);
	return falta && maiuscula(explicarProblemaDoCargo(falta, `${cargo ?? 'o cargo'}`, 'a clientes'));
}

function painelCargos(guild: Guild, aviso?: string): Painel {
	const { niveis } = lerConfig(guild.id);
	const quantos = problema() ? new Map<string, number>() : porNivel(guild.id);
	const faltam = niveis.some((n) => !guild.roles.cache.has(n.cargoId ?? ''));
	return painel(
		container([
			texto([`## ${icone('coroa')} Cargos dos níveis`, '-# Cada cliente fica só com o cargo do nível em que está. Os outros cargos dele não mudam.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				niveis
					.map((n) => {
						const falta = faltaNoCargo(guild, n);
						return `**${escrito(n.nome, MAX_NOME)}** · a partir de ${reais(n.minimo)}\n-# ${cargoDo(guild, n)} · ${plural(quantos.get(n.id) ?? 0, 'cliente', 'clientes')}${falta ? `\n-# ${icone('aviso')} ${falta}.` : ''}`;
					})
					.join('\n'),
			),
			linha(lista(ID_NIV.nivel, ...niveis.map((n) => opcao(n.id, trecho(n.nome, 100), { descricao: `A partir de ${reais(n.minimo)}` }))).setPlaceholder('Escolha um nível para mudar')),
			texto(`-# ${icone('info')} Use cargos feitos só para isto. O cargo do bot precisa ficar acima deles em Configurações do servidor → Cargos.`),
		]),
		linha(...(faltam ? [botao(ID_NIV.criarCargos, 'Criar os que faltam', { estilo: ButtonStyle.Success, emoji: icone('mais') })] : []), botao(ID_NIV.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function painelNivel(guild: Guild, n: Nivel, aviso?: string): Painel {
	const cargo = guild.roles.cache.get(n.cargoId ?? '');
	const falta = faltaNoCargo(guild, n);
	const menu = new RoleSelectMenuBuilder().setCustomId(`${ID_NIV.cargo}:${n.id}`).setMinValues(0).setMaxValues(1).setPlaceholder('Cargo do Discord deste nível');
	if (cargo) menu.setDefaultRoles(cargo.id);
	return painel(
		container([
			texto([`## ${icone('coroa')} ${escrito(n.nome, MAX_NOME)}`, `**A partir de** ${reais(n.minimo)} em compras aprovadas`, `**Cargo do Discord:** ${cargoDo(guild, n)}`, ...(falta ? [`-# ${icone('aviso')} ${falta}.`] : []), ...(aviso ? [aviso] : [])].join('\n')),
			linha(menu),
		]),
		linha(botao(`${ID_NIV.editar}:${n.id}`, 'Mudar nome e valor', { emoji: icone('editar') }), botao(ID_NIV.niveis, 'Voltar', { emoji: icone('voltar') })),
	);
}

const modalDoNivel = (n: Nivel) =>
	new ModalBuilder()
		.setCustomId(`${ID_NIV.editar}:${n.id}`)
		.setTitle('Mudar o nível')
		.addLabelComponents(
			rotulo('Nome', 'Aparece na imagem do perfil, na DM e nos registros.').setTextInputComponent(campo('nome', { obrigatorio: true, max: MAX_NOME, valor: n.nome, dica: 'Ex.: Cliente Ouro' })),
			rotulo('Total gasto para chegar nele', 'Em reais.').setTextInputComponent(campo('minimo', { obrigatorio: true, max: 20, valor: valorDigitavel(n.minimo), dica: 'Ex.: 500' })),
		);

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'niveis.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

function mudarNivel(guild: Guild, por: string, id: string, mudar: (n: Nivel) => void, oQue: string): void {
	mudarConfig(guild.id, (c) => mudar(c.niveis.find((n) => n.id === id)!));
	registrarAjuste(guild, por, oQue);
	// O nível ou o cargo de cada cliente pode ser outro agora
	if (!problema()) marcarTodos(guild.id);
}

function salvarNivel(i: Interacao, n: Nivel): Painel {
	if (!i.isModalSubmit()) return painelNivel(i.guild, n);
	const { niveis } = lerConfig(i.guildId);
	const nome = valorDoCampo(i, 'nome').replace(/\s+/g, ' ').trim();
	const minimo = lerValor(valorDoCampo(i, 'minimo'));
	const aqui = alturaDo(niveis, n.id);
	const [antes, depois] = [niveis[aqui - 1], niveis[aqui + 1]];
	const erro = !nome
		? 'escreva o nome do nível'
		: niveis.some((x) => x.id !== n.id && x.nome.toLowerCase() === nome.toLowerCase())
			? 'já existe um nível com esse nome'
			: !minimo
				? 'não entendi o valor. Escreva só o número, como 500'
				: antes && minimo <= antes.minimo
					? `o valor precisa ser maior que o de ${escrito(antes.nome, MAX_NOME)}, ${reais(antes.minimo)}`
					: depois && minimo >= depois.minimo
						? `o valor precisa ser menor que o de ${escrito(depois.nome, MAX_NOME)}, ${reais(depois.minimo)}`
						: null;
	if (erro || !minimo) return painelNivel(i.guild, n, ruim(erro!));
	if (nome === n.nome && minimo === n.minimo) return painelNivel(i.guild, n, `${icone('info')} Nada mudou.`);
	mudarNivel(i.guild, i.user.id, n.id, (x) => Object.assign(x, { nome, minimo }), `${escrito(nome, MAX_NOME)}: a partir de ${reais(minimo)}`);
	return painelNivel(i.guild, nivelPorId(i.guildId, n.id)!, bom('Salvei. O cargo de cada cliente é conferido aos poucos.'));
}

/** Troca o cargo do Discord de um nível, por aqui ou por Configurações → Cargos. */
export function definirCargoDoNivel(guild: Guild, idDoNivel: string, id: string | null, { member, permissoes }: QuemMuda): string {
	const { niveis } = lerConfig(guild.id);
	const n = niveis.find((x) => x.id === idDoNivel);
	if (!n) return ruim('esse nível não existe');
	if (id === n.cargoId) return `${icone('info')} Nada mudou.`;
	if (id) {
		const cargo = guild.roles.cache.get(id);
		if (!cargo) return ruim('não achei esse cargo. Tente de novo');
		const recusa = recusaParaDar(member, cargo, permissoes);
		if (recusa) return ruim(recusa);
		const falta = problemaDoCargoDeMembro(guild, cargo);
		if (falta) return ruim(explicarProblemaDoCargo(falta, `${cargo}`, 'a clientes'));
		if (niveis.some((x) => x.id !== n.id && x.cargoId === id)) return ruim(`${cargo} já é o cargo de outro nível`);
	}
	mudarNivel(guild, member.id, n.id, (x) => void (x.cargoId = id), `${escrito(n.nome, MAX_NOME)}: ${id ? `cargo <@&${id}>` : 'sem cargo do Discord'}`);
	return bom(id ? `Quem está neste nível recebe <@&${id}> aos poucos.` : 'Este nível não dá mais um cargo do Discord.');
}

/** Cria no Discord os cargos que faltam, sem nenhuma permissão. Um que já tem o nome do nível é aproveitado. */
async function criarCargos(i: Componente): Promise<string> {
	const { guild, member } = i;
	const quem = { member, permissoes: i.memberPermissions };
	if (!podeMudarCargos(member, i.memberPermissions)) return ruim('só quem tem a permissão **Gerenciar cargos** cria os cargos');
	const feitos: string[] = [];
	const falhas: string[] = [];
	for (const [k, n] of lerConfig(guild.id).niveis.entries()) {
		if (guild.roles.cache.has(n.cargoId ?? '')) continue;
		const [r, g, b] = CORES_DOS_NIVEIS[k];
		try {
			const cargo = guild.roles.cache.find((c) => c.name.toLowerCase() === n.nome.toLowerCase()) ?? (await guild.roles.create({ name: n.nome, permissions: [], colors: { primaryColor: (r << 16) | (g << 8) | b }, reason: `Níveis de clientes: pedido por ${i.user.username}` }));
			const aviso = definirCargoDoNivel(guild, n.id, cargo.id, quem);
			if (nivelPorId(guild.id, n.id)?.cargoId === cargo.id) feitos.push(`${cargo}`);
			else falhas.push(`${escrito(n.nome, MAX_NOME)}: ${aviso}`);
		} catch (e) {
			falhas.push(ruim(`não criei ${escrito(n.nome, MAX_NOME)}: ${explicarErro(e)}`));
			// Sem permissão, ou no limite de cargos: os outros dariam no mesmo
			break;
		}
	}
	return [...(feitos.length ? [bom(`Prontos: ${feitos.join(', ')}.`)] : []), ...falhas].join('\n') || `${icone('info')} Não falta nenhum cargo.`;
}

// ---------- Os clientes ----------

const NA_PAGINA = 10;
const paginar = (total: number, pagina: number) => {
	const paginas = Math.max(1, Math.ceil(total / NA_PAGINA));
	return { paginas, p: Math.min(Math.max(0, pagina), paginas - 1) };
};
const setas = (id: string, p: number, paginas: number) =>
	paginas > 1 ? [botao(`${id}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }), botao(`${id}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 })] : [];
const nomeDoNivel = (guildId: string, id: string | null) => escrito(nivelPorId(guildId, id)?.nome ?? 'nenhum', MAX_NOME);

function painelClientes(guild: Guild, pagina: number, aviso?: string): Painel {
	const { clientes } = contar(guild.id);
	const { p, paginas } = paginar(clientes, pagina);
	const linhas = listar(guild.id, p, NA_PAGINA).map((c, k) => `${p * NA_PAGINA + k + 1}. ${quemE(c)}\n-# ${nomeDoNivel(guild.id, c.nivel)} · ${reais(c.total, c.moeda)}${c.problema ? ` · ${icone('aviso')} ${trecho(c.problema, 80)}` : ''}`);
	return painel(
		container([
			texto([`## ${icone('usuarios')} Clientes`, `-# ${clientes ? `${plural(clientes, 'cliente lido', 'clientes lidos')} do site, de quem gastou mais a quem gastou menos · página ${p + 1} de ${paginas}` : 'Os clientes aparecem aqui assim que eu ler os números deles no site.'}`, ...(aviso ? [aviso] : [])].join('\n')),
			...(linhas.length ? [separador(), texto(linhas.join('\n'))] : []),
			linha(new UserSelectMenuBuilder().setCustomId(ID_NIV.escolher).setPlaceholder('Escolha uma pessoa para ver o nível')),
		]),
		linha(...setas(ID_NIV.clientes, p, paginas), botao(ID_NIV.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

const MOTIVO: Record<Mudanca['motivo'], string> = { primeira: 'primeira leitura', subiu: 'subiu', desceu: 'desceu', desvinculou: 'desligou o Discord do site' };
const doHistorico = (guildId: string, m: Mudanca, comPessoa: boolean) =>
	`${comPessoa ? `<@${m.pessoa}> · ` : ''}${nomeDoNivel(guildId, m.de)} → **${nomeDoNivel(guildId, m.para)}**\n-# <t:${segundos(m.em)}:f> · ${reais(m.total)} · ${MOTIVO[m.motivo]}`;

async function situacaoDoCargo(guild: Guild, c: Cliente): Promise<string> {
	if (!lerConfig(guild.id).ativo) return 'os cargos automáticos estão desligados';
	const membro = await buscarMembro(guild, c.pessoa).catch(() => undefined);
	if (membro === undefined) return `${icone('aviso')} o Discord não respondeu agora`;
	if (!membro) return FORA;
	const certo = nivelPorId(guild.id, c.nivel)?.cargoId ?? null;
	const tem = lerConfig(guild.id).niveis.flatMap((n) => (n.cargoId && membro.roles.cache.has(n.cargoId) ? [n.cargoId] : []));
	const temDizer = tem.length ? tem.map((id) => `<@&${id}>`).join(', ') : 'nenhum cargo de nível';
	if (tem.length === (certo ? 1 : 0) && (!certo || tem[0] === certo)) return `${temDizer} ${icone('sucesso')}`;
	return `${icone('aviso')} tem ${temDizer}, e o certo é ${certo ? `<@&${certo}>` : 'nenhum'}${c.problema ? `. ${trecho(c.problema, 250)}` : '. Toque em Reprocessar'}`;
}
function situacaoDaDm(c: Cliente): string | null {
	const a = c.nivel && avisoDe(c.guild, c.pessoa, c.nivel);
	if (!a) return null;
	if (a.estado === 'enviado') return `enviada <t:${segundos(a.enviado!)}:R>`;
	return `${a.estado === 'falhou' ? 'não chegou' : a.estado === 'esperando' ? 'na fila' : 'não enviada'}${a.erro ? `: ${trecho(a.erro, 150)}` : ''}`;
}

/** O nível de um cliente, como a administração vê. */
export async function painelDoCliente(guild: Guild, pessoa: string, aviso?: string): Promise<Painel> {
	const c = verCliente(guild.id, pessoa);
	const botoes = [
		botao(`${ID_NIV.reprocessar}:${pessoa}`, 'Reprocessar', { estilo: ButtonStyle.Primary, emoji: icone('repetir') }),
		botao(`${ID_NIV.imagem}:${pessoa}`, 'Ver a imagem', { emoji: icone('imagem'), desativado: !c?.lido || !c.vinculado }),
		botao(`${ID_NIV.clientes}:0`, 'Clientes', { emoji: icone('usuarios') }),
	];
	const topo = [`## ${icone('usuario')} Nível do cliente`, `<@${pessoa}> (\`${pessoa}\`)${c?.nome ? ` · ${escrito(c.nome, 80)}` : ''}`, ...(aviso ? [aviso] : [])];
	if (!c?.lido || !c.vinculado) {
		const ultimas = c ? historicoDe(guild.id, pessoa, 5) : [];
		return painel(
			container([
				texto([...topo, c && !c.lido ? `${icone('ampulheta')} Ainda não li os números desta pessoa no site.` : `${icone('sem_link')} Este Discord não está ligado a nenhuma conta do site. Quando a pessoa ligar, o nível dela é conferido.`].join('\n')),
				...(ultimas.length ? [separador(), texto(['### Progressão', ...ultimas.map((m) => doHistorico(guild.id, m, false))].join('\n'))] : []),
			]),
			linha(...botoes),
		);
	}
	const dm = situacaoDaDm(c);
	const ultimas = historicoDe(guild.id, pessoa, 8);
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto([escritos(guild.id, c), `**Cargo no Discord:** ${await situacaoDoCargo(guild, c)}`, ...(dm ? [`**DM deste nível:** ${dm}`] : []), `-# Números lidos no site <t:${segundos(c.lido)}:R>.`].join('\n')),
			separador(),
			texto(['### Progressão', ...(ultimas.length ? ultimas.map((m) => doHistorico(guild.id, m, false)) : ['Nenhuma mudança de nível ainda.'])].join('\n')),
		]),
		linha(...botoes),
	);
}

/** Pergunta ao site e acerta o cargo agora. O aviso diz como ficou. */
async function conferirAgora(guild: Guild, pessoa: string): Promise<string> {
	try {
		const { cliente, cargo } = await conferirCliente(guild, pessoa);
		if (!cliente) return bom('Conferi: não há conta do site ligada a este Discord.');
		if (cargo && !cargo.ok) return ruim(cargo.fora ? 'os números estão em dia, mas a pessoa não está no servidor' : `os números estão em dia, mas o cargo não saiu: ${cargo.motivo}`);
		return bom(cargo?.ok && (cargo.dado || cargo.tirados.length) ? 'Conferi com o site e acertei o cargo.' : 'Conferi com o site. Está tudo certo.');
	} catch (e) {
		return ruim(`não consegui conferir: ${explicarErro(e)}`);
	}
}

function painelHistorico(guildId: string, pagina: number): Painel {
	const total = totalDoHistorico(guildId);
	const { p, paginas } = paginar(total, pagina);
	const linhas = historico(guildId, p, NA_PAGINA).map((m) => doHistorico(guildId, m, true));
	return painel(
		container([texto(`## ${icone('historico')} Histórico de progressão\n-# ${total ? `${plural(total, 'mudança', 'mudanças')} · página ${p + 1} de ${paginas}` : 'As mudanças de nível aparecem aqui.'}`), ...(linhas.length ? [separador(), texto(linhas.join('\n'))] : [])]),
		linha(...setas(ID_NIV.historico, p, paginas), botao(ID_NIV.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Os botões do começo ----------

const arrumarCanal = async (i: Interacao) => bom(`Os registros dos clientes aparecem em <#${await prepararCanal(i.guild, i.member, i.memberPermissions)}>.`);

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrarAjuste(guild, i.user.id, 'cargos automáticos dos níveis desligados', COR_DO_LOG.atencao);
		return bom('Desliguei. Ninguém perde o cargo que já tem, e /perfil continua funcionando.');
	}
	if (problema() && !abrir()) return ruim(`não liguei: ${SEM_BANCO()}`);
	const falta = faltaParaConsultar(guild.id);
	if (falta) return ruim(`não liguei: falta ${falta}`);
	let doCanal = '';
	if (!canalDosRegistros(guild)) doCanal = ` ${await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal dos registros (${explicarErro(e)})`))}`;
	mudarConfig(guild.id, (c) => void (c.ativo = true));
	registrarAjuste(guild, i.user.id, 'cargos automáticos dos níveis ligados', COR_DO_LOG.bom);
	marcarTodos(guild.id);
	lerListaJa(guild.id);
	void rodadaDosNiveis(i.client);
	return `${bom('Liguei. Os clientes de antes recebem o cargo aos poucos, sem DM. Os próximos níveis avisam por DM.')}${doCanal}`;
}

async function testar(i: Componente): Promise<string> {
	const [n] = lerConfig(i.guildId).niveis;
	const m = dmDoNivel(i.guildId, { nivel: n.nome, altura: 0, total: 0, moeda: 'BRL', marca: marcaDoNivel(0), teste: true });
	const r = await mandarDm(i.client, i.guild, i.user.id, m, { codigo: codigoDe('nivel-teste', i.id), marca: marcaDoNivel(0) });
	return r.ok ? bom('Mandei um teste na sua DM, com R$ 0,00 gastos. Nenhum nível mudou.') : ruim(`o teste não chegou: ${r.motivo}`);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('niv:')) return false;
	await tratar(i);
	return true;
}

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = ''] = i.customId.split(':');
	const id = `niv:${nome}`;
	const inicio = (aviso?: string) => responder(i, painelNiveisDeClientes(member, aviso));

	if (id === ID_NIV.nivel || id === ID_NIV.editar || id === ID_NIV.cargo) {
		const nivel = nivelPorId(guild.id, id === ID_NIV.nivel && i.isStringSelectMenu() ? i.values[0] : x);
		if (!nivel) return responder(i, painelCargos(guild, ruim('esse nível não existe')));
		if (id === ID_NIV.editar) return i.isModalSubmit() ? responder(i, salvarNivel(i, nivel)) : i.showModal(modalDoNivel(nivel));
		if (id === ID_NIV.nivel || !i.isRoleSelectMenu()) return responder(i, painelNivel(guild, nivel));
		const aviso = definirCargoDoNivel(guild, nivel.id, i.values[0] ?? null, { member, permissoes: i.memberPermissions });
		return responder(i, painelNivel(guild, nivelPorId(guild.id, nivel.id)!, aviso));
	}
	if (i.isModalSubmit()) return inicio();
	switch (id) {
		case ID_NIV.niveis:
			return responder(i, painelCargos(guild));
		case ID_NIV.criarCargos:
			await segurar(i);
			return responder(i, painelCargos(guild, await criarCargos(i)));
		case ID_NIV.ligar:
			await segurar(i);
			return inicio(await ligar(i));
		case ID_NIV.criarCanal:
			await segurar(i);
			return inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
		case ID_NIV.testar:
			await segurar(i);
			return inicio(await testar(i));
		case ID_NIV.previa: {
			// Numa mensagem à parte: o painel continua onde está. Tudo em zero, sem nenhum número inventado
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			const zerado = { guild: guild.id, pessoa: `previa-${i.user.id}`, nome: null, moeda: 'BRL', total: 0, compras: 0, maior: null, rank: null, rankMes: null, totalMes: 0, mes: null, origem: 'site' as const };
			return mandarImagem(i, await telaDoPerfil(guild, zerado, i.user, 'Prévia com tudo em zero. Cada cliente vê os próprios números.'));
		}
		case ID_NIV.atualizar:
			await segurar(i);
			await rodadaDosNiveis(i.client);
			return inicio();
	}
	// Daqui em diante, tudo sai do banco
	if (problema()) return inicio(ruim(SEM_BANCO()));
	switch (id) {
		case ID_NIV.todos: {
			if (!lerConfig(guild.id).ativo) return inicio(ruim('ligue os cargos automáticos primeiro'));
			marcarTodos(guild.id);
			lerListaJa(guild.id);
			void registrarEvento(guild, 'niveis.reprocesso', { por: i.user.id, linhas: [['Clientes', 'todos']] });
			void rodadaDosNiveis(i.client);
			return inicio(bom('Vou conferir todos os clientes com o site, cerca de 24 por minuto. Os cargos errados são acertados no caminho.'));
		}
		case ID_NIV.clientes:
			return responder(i, painelClientes(guild, Number(x) || 0));
		case ID_NIV.historico:
			return responder(i, painelHistorico(guild.id, Number(x) || 0));
	}
	const pessoa = id === ID_NIV.escolher && i.isUserSelectMenu() ? i.values[0] : x;
	if (!ID_VALIDO.test(pessoa)) return inicio();
	switch (id) {
		case ID_NIV.escolher:
		case ID_NIV.cliente:
			await segurar(i);
			// Quem eu ainda não li: pergunto agora
			return responder(i, await painelDoCliente(guild, pessoa, verCliente(guild.id, pessoa)?.lido ? undefined : await conferirAgora(guild, pessoa)));
		case ID_NIV.reprocessar: {
			await segurar(i);
			const aviso = await conferirAgora(guild, pessoa);
			void registrarEvento(guild, 'niveis.reprocesso', { por: i.user.id, linhas: [['Cliente', `<@${pessoa}>`], ['Resultado', aviso]] });
			return responder(i, await painelDoCliente(guild, pessoa, aviso));
		}
		case ID_NIV.imagem: {
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			const [c, usuario] = [verCliente(guild.id, pessoa), await buscarUsuario(i.client, pessoa)];
			if (!c?.lido || !c.vinculado || !usuario) return i.editReply({ content: ruim('não achei os números ou a conta do Discord desta pessoa') });
			return mandarImagem(i, await telaDoPerfil(guild, c, usuario));
		}
		default:
			return inicio();
	}
}
const mandarImagem = (i: Componente, r: Awaited<ReturnType<typeof telaDoPerfil>>) => i.editReply('files' in r ? r : { ...r, flags: FLAGS_PAINEL });
