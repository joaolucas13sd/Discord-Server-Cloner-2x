import { ButtonStyle, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { lerHistorico } from '../historico/arquivo';
import { verIa } from '../ia/dados';
import { ID_LOG } from '../logs/ids';
import { buscarCupom, lojaConfigurada } from '../loja/ereemby';
import { ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { porQueAIaEstaParada } from '../tickets/atendimento';
import { ID_IAC } from '../tickets/ids';
import { bom, emPartes, plural, ruim, voltarPara } from '../util/texto';
import { botao, campo, canalDeTexto, container, emCodigo, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, secao, separador, texto, trecho, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { linhaDaAtividade } from './auditoria';
import { canalDosRegistros, prepararCanal } from './canal';
import { kiroLigado, mudarKiro, nomeDoKiro, verKiro } from './dados';
import { ID_KIA } from './ids';
import { quantasPessoas } from './memoria';
import { cargosPorNivel } from './niveis';
import { estaDesligada, falhasDasFerramentas, ferramentasDeclaradas } from './registro';
import { NOME_DO_NIVEL, type Categoria, type Nivel } from './tipos';

/** Kiro (/painel → Kiro): o que a IA pode fazer, quem alcança o quê e o que já foi pedido a ela. */

/** Por que ele não atende agora, ou o que atrapalha (vazio = tudo certo). */
export function porQueParou(guildId: string): string[] {
	if (!verKiro(guildId).ativo) return ['desligado no painel dele'];
	return [...(verIa(guildId).ligada ? [] : ['a IA de atendimento está desligada (ligue em **Tickets → IA de atendimento**)']), ...porQueAIaEstaParada(guildId)];
}

const ligadas = (guildId: string) => ferramentasDeclaradas().filter((f) => !estaDesligada(guildId, f.id));

export function resumoDoKiro(guildId: string): string {
	if (!verKiro(guildId).ativo) return 'desligado';
	const [motivo] = porQueParou(guildId);
	return kiroLigado(guildId) ? `ligado, com ${plural(ligadas(guildId).length, 'ferramenta', 'ferramentas')}` : `parado: ${motivo}`;
}

const emLista = (codigos: readonly string[]) => codigos.map((x) => emCodigo(x, 40)).join(' ');

export function painelKiro(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = verKiro(guild.id);
	const atende = kiroLigado(guild.id);
	const falta = c.ativo ? porQueParou(guild.id) : [];
	const usaveis = ligadas(guild.id);
	const paradas = usaveis.filter((f) => f.parada?.(guild)).length;
	const canal = canalDeTexto(guild, canalDosRegistros(guild.id));
	const pessoas = quantasPessoas(guild.id);
	const falhas = falhasDasFerramentas();
	return painel(
		container([
			texto(
				[
					`## ${icone('cerebro')} ${trecho(nomeDoKiro(guild.id), 60)}`,
					'-# A inteligência artificial da loja: conversa, consulta e age com as ferramentas do bot. Cada pessoa só alcança o que o nível dela permite, e eu confiro isso de novo a cada uso.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone(atende ? 'ligar' : 'pausar')} **Situação** · ${atende ? 'ligado' : c.ativo ? 'parado' : 'desligado: a IA de atendimento só conversa, sem usar ferramentas'}`,
					...falta.map((x) => `-# ${icone('aviso')} ${maiuscula(x)}.`),
					`${icone('chat')} **Onde atende** · \`/kiro\`, os tickets com IA e os canais de dúvidas${c.marcado ? ', e quem me marca em qualquer canal' : ''}`,
					`${icone('automacao')} **Ferramentas** · ${usaveis.length} de ${ferramentasDeclaradas().length} ligadas${paradas ? ` (${paradas} esperando um módulo ser configurado)` : ''}`,
					...falhas.map((f) => `-# ${icone('aviso')} As de "${f.pasta}" não carregaram: ${trecho(f.motivo, 120)}`),
					`${icone('logs')} **Registros** · ${canal ?? 'sem um canal só para eles: ficam no histórico'}`,
					`${icone('usuarios')} **Memória** · ${pessoas ? `converso com ${plural(pessoas, 'pessoa', 'pessoas')}, cada uma com a sua` : 'vazia'}`,
				].join('\n'),
			),
			secao(
				`${icone('desconto')} **Cupons que eu divulgo** · ${emLista(c.cupons) || 'nenhum'}\n-# Mostro a quem perguntar, com o desconto e as condições. Os outros, só confiro para quem já tem o código.`,
				botao(ID_KIA.cupons, 'Escolher', { emoji: icone('editar') }),
			),
			separador(),
			linha(
				botao(`${ID_KIA.ferramentas}:0`, 'Ferramentas', { emoji: icone('automacao') }),
				botao(ID_KIA.niveis, 'Níveis de acesso', { emoji: icone('cargo') }),
				botao(`${ID_KIA.atividade}:0`, 'Atividade', { emoji: icone('historico') }),
				canal ? botao(`${ID_LOG.ver}:kiro`, 'Registros', { emoji: icone('logs') }) : botao(ID_KIA.criarCanal, 'Criar canal de registros', { emoji: icone('canal'), estilo: ButtonStyle.Success }),
				botao(ID_KIA.marcado, c.marcado ? 'Ignorar quem me marca' : 'Atender quem me marca', { emoji: icone('chat') }),
			),
		]),
		linha(
			botao(ID_KIA.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			...(podeUsar(member, 'tickets') ? [botao(ID_IAC.inicio, 'IA de atendimento', { emoji: icone('robo') })] : []),
			voltarPara(ID_PAINEL.inicio),
		),
	);
}

// ---------- Ferramentas ----------

const POR_PAGINA = 20;
const DA_CATEGORIA: Record<Categoria, string> = { consulta: 'consulta', alteracao: 'muda algo, com confirmação', critica: 'ação crítica, com confirmação digitada' };

function paginaDe(pagina: number) {
	const paginas = emPartes(ferramentasDeclaradas(), POR_PAGINA);
	const p = Math.min(Math.max(pagina, 0), Math.max(paginas.length - 1, 0));
	return { p, total: paginas.length, desta: paginas[p] ?? [] };
}

function painelFerramentas(guild: Guild, pagina: number, aviso?: string): Painel {
	const { p, total, desta } = paginaDe(pagina);
	const linhas: string[] = [];
	let nivel = 0;
	for (const f of desta) {
		if (f.nivel !== nivel) linhas.push(`**${NOME_DO_NIVEL[f.nivel]}${f.nivel > 1 ? ' e acima' : ''}**`);
		nivel = f.nivel;
		linhas.push(`${icone(estaDesligada(guild.id, f.id) ? 'cor_vermelho' : f.parada?.(guild) ? 'cor_cinza' : 'cor_verde')} ${f.nome} · ${DA_CATEGORIA[f.categoria]}`);
	}
	const menu = lista(`${ID_KIA.trocar}:${p}`, ...desta.map((f) => opcao(f.id, f.nome, { descricao: `${f.modulo} · ${NOME_DO_NIVEL[f.nivel]}`, padrao: !estaDesligada(guild.id, f.id) })))
		.setPlaceholder('Nenhuma ligada nesta página')
		.setMinValues(0)
		.setMaxValues(desta.length);
	return painel(
		container([
			texto(
				[
					`## ${icone('automacao')} Ferramentas do Kiro`,
					`-# As marcadas no menu ficam ligadas. Desligada, ninguém usa, nem o dono. Cinza: o módulo dela ainda não foi configurado. · Página ${p + 1} de ${total}`,
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(linhas.join('\n')),
			linha(menu),
		]),
		linha(
			voltarPara(ID_KIA.inicio),
			...(p > 0 ? [botao(`${ID_KIA.ferramentas}:${p - 1}`, 'Anterior', { emoji: icone('voltar') })] : []),
			...(p < total - 1 ? [botao(`${ID_KIA.ferramentas}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita') })] : []),
		),
	);
}

/** As escolhidas no menu ficam ligadas, e as outras da mesma página, desligadas. */
function trocarFerramentas(guild: Guild, pagina: number, escolhidas: readonly string[]): string {
	const { desta } = paginaDe(pagina);
	const antes = new Set(verKiro(guild.id).desligadas);
	mudarKiro(guild.id, (c) => {
		const daPagina = new Set(desta.map((f) => f.id));
		c.desligadas = [...c.desligadas.filter((id) => !daPagina.has(id)), ...desta.filter((f) => !escolhidas.includes(f.id)).map((f) => f.id)];
	});
	const depois = new Set(verKiro(guild.id).desligadas);
	const [ligou, desligou] = [desta.filter((f) => antes.has(f.id) && !depois.has(f.id)), desta.filter((f) => !antes.has(f.id) && depois.has(f.id))];
	if (!ligou.length && !desligou.length) return bom('Nada mudou.');
	return bom([ligou.length && `Liguei: ${ligou.map((f) => f.nome).join(', ')}.`, desligou.length && `Desliguei: ${desligou.map((f) => f.nome).join(', ')}.`].filter(Boolean).join(' '));
}

// ---------- Níveis ----------

export const MAX_CARGOS_DO_DONO = 5;
export const porQueSoODono = (member: GuildMember): string | null => (member.id === member.guild.ownerId ? null : 'só o dono do servidor escolhe quem tem o acesso dele');

/** Os cargos que valem como o do dono, escolhidos aqui ou em Configurações → Cargos. */
export function definirCargosDoDono(quem: GuildMember, ids: readonly string[]): string {
	const { guild } = quem;
	const nao = porQueSoODono(quem);
	if (nao) return ruim(nao);
	if (ids.includes(guild.id)) return ruim('não dou esse acesso a @everyone: todo mundo do servidor mandaria no bot');
	const deBot = ids.find((id) => guild.roles.cache.get(id)?.managed);
	if (deBot) return ruim(`<@&${deBot}> é de um bot ou de uma integração, e não de uma pessoa`);
	mudarKiro(guild.id, (c) => void (c.cargosDoDono = ids.filter((id) => guild.roles.cache.has(id)).slice(0, MAX_CARGOS_DO_DONO)));
	return bom(ids.length ? `${ids.map((id) => `<@&${id}>`).join(' ')} ${ids.length > 1 ? 'têm' : 'tem'} no Kiro o mesmo acesso que você.` : 'Só você tem o acesso de proprietário.');
}

const QUEM: Record<Nivel, string> = {
	1: 'o dono do servidor e o do bot',
	2: 'quem tem a permissão Administrador ou um Cargo de Administrador do bot',
	3: 'os Cargos de Suporte, os cargos dos tickets e quem cuida de pedidos, encomendas e solicitações',
	4: 'quem tem uma compra que a loja confirma ou o cargo de cliente',
	5: 'todas as outras pessoas do servidor',
};

function painelNiveis(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cargos = cargosPorNivel(guild);
	const usaveis = ligadas(guild.id);
	const nao = porQueSoODono(member);
	const menu = new RoleSelectMenuBuilder().setCustomId(ID_KIA.cargosDoDono).setPlaceholder('Nenhum cargo: só o dono do servidor').setMinValues(0).setMaxValues(MAX_CARGOS_DO_DONO).setDisabled(!!nao);
	const doDono = verKiro(guild.id).cargosDoDono.filter((id) => guild.roles.cache.has(id));
	if (doDono.length) menu.setDefaultRoles(...doDono);
	return painel(
		container([
			texto(
				[
					`## ${icone('cargo')} Níveis de acesso`,
					'-# O nível sai dos cargos e das permissões que a pessoa tem no Discord na hora do pedido. Nada do que ela escreve muda isso.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			...([1, 2, 3, 4, 5] as const).map((n) => {
				const dele = cargos.get(n) ?? [];
				return texto(
					[
						`**${n} · ${NOME_DO_NIVEL[n]}** · ${plural(usaveis.filter((f) => f.nivel >= n).length, 'ferramenta', 'ferramentas')}`,
						`-# ${maiuscula(QUEM[n])}.`,
						...(dele.length ? [`-# Cargos agora: ${dele.slice(0, 12).join(' ')}${dele.length > 12 ? ` e mais ${dele.length - 12}` : ''}`] : []),
					].join('\n'),
				);
			}),
			separador(),
			texto(`**Cargos com o acesso do proprietário**\n-# ${nao ? `${icone('cadeado')} ${maiuscula(nao)}.` : 'Para um sócio ou gerente. Cada ferramenta ainda confere a permissão dela.'}`),
			linha(menu),
		]),
		linha(voltarPara(ID_KIA.inicio)),
	);
}

// ---------- Atividade ----------

const ATIVIDADES = 8;
function painelAtividade(guild: Guild, pagina: number): Painel {
	const p = Math.max(pagina, 0);
	const lidas = lerHistorico([guild.id], { evento: 'kiro.', limite: ATIVIDADES + 1, pular: p * ATIVIDADES });
	const desta = lidas.slice(0, ATIVIDADES);
	return painel(
		container([
			texto([`## ${icone('historico')} Atividade do Kiro`, `-# ${desta.length ? `Do mais novo para o mais antigo. Página ${p + 1}. O registro completo de cada uso fica no canal e no histórico.` : 'Ninguém usou uma ferramenta ainda.'}`].join('\n')),
			...(desta.length ? [separador(), texto(desta.map(linhaDaAtividade).join('\n'))] : []),
		]),
		linha(
			voltarPara(ID_KIA.inicio),
			...(p > 0 ? [botao(`${ID_KIA.atividade}:${p - 1}`, 'Mais novas', { emoji: icone('voltar') })] : []),
			...(lidas.length > ATIVIDADES ? [botao(`${ID_KIA.atividade}:${p + 1}`, 'Mais antigas', { emoji: icone('seta_direita') })] : []),
		),
	);
}

// ---------- Cupons ----------

const MAX_CUPONS = 10;

const modalCupons = (guildId: string) =>
	new ModalBuilder()
		.setCustomId(ID_KIA.salvarCupons)
		.setTitle('Cupons que o Kiro divulga')
		.addLabelComponents(rotulo('Códigos', `Um por linha, até ${MAX_CUPONS}. Deixe vazio para não divulgar nenhum.`).setTextInputComponent(campo('cupons', { longo: true, max: 450, valor: verKiro(guildId).cupons.join('\n') || undefined })));

/** Só ficam os que a loja conhece, escritos como lá. */
async function definirCupons(guild: Guild, escrito: string): Promise<string> {
	const codigos = [...new Set(escrito.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
	if (codigos.length > MAX_CUPONS) return ruim(`são no máximo ${MAX_CUPONS} cupons, e vieram ${codigos.length}. Nada mudou`);
	if (codigos.length && !lojaConfigurada()) return ruim('a loja não está conectada ao bot, e sem ela não dá para conferir os cupons. Nada mudou');
	try {
		const lidos = await Promise.all(codigos.map(buscarCupom));
		const { cupons } = mudarKiro(guild.id, (c) => void (c.cupons = lidos.flatMap((x) => (x ? [x.codigo] : []))));
		const faltam = codigos.filter((_, k) => !lidos[k]);
		const semEles = faltam.length ? `${faltam.length > 1 ? 'Estes não existem na loja e ficaram' : 'Este não existe na loja e ficou'} de fora: ${emLista(faltam)}.` : '';
		if (!cupons.length) return faltam.length ? ruim(`não divulgo nenhum cupom. ${semEles}`) : bom('Não divulgo nenhum cupom. Continuo conferindo o código que a pessoa disser.');
		return `${bom(`Divulgo ${emLista(cupons)} a quem perguntar, enquanto valerem na loja.`)}${semEles ? ` ${semEles}` : ''}`;
	} catch (e) {
		return ruim(`não consegui conferir os cupons na loja (${explicarErro(e)}). Nada mudou`);
	}
}

// ---------- Ações ----------

/** Cria o canal dos registros, se ainda não há um, e conta como foi. */
async function comCanal(i: Interacao): Promise<{ id: string } | { erro: string }> {
	const canal = canalDeTexto(i.guild, canalDosRegistros(i.guild.id));
	if (canal) return { id: canal.id };
	return prepararCanal(i.guild, i.member).then(
		(id) => ({ id }),
		(e: unknown) => ({ erro: explicarErro(e) }),
	);
}

async function ligar(i: Interacao): Promise<string> {
	const { ativo } = mudarKiro(i.guild.id, (c) => void (c.ativo = !c.ativo));
	const nome = trecho(nomeDoKiro(i.guild.id), 60);
	if (!ativo) return bom(`Desliguei ${nome}. A IA de atendimento continua como antes, sem ferramentas.`);
	if (!kiroLigado(i.guild.id)) return ruim(`liguei, mas ele ainda não atende: ${porQueParou(i.guild.id)[0]}`);
	const canal = await comCanal(i);
	return bom(`Liguei ${nome}. ${'id' in canal ? `Tudo o que ele fizer fica registrado em <#${canal.id}>.` : `Não consegui criar o canal de registros (${canal.erro}): por enquanto, fica no histórico.`}`);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('kia:')) return false;
	if (i.isModalSubmit()) {
		if (i.customId !== ID_KIA.salvarCupons || !i.isFromMessage()) return false;
		await i.deferUpdate();
		await mostrar(i, painelKiro(i.member, await definirCupons(i.guild, valorDoCampo(i, 'cupons'))));
		return true;
	}
	const [, acao, a = ''] = i.customId.split(':');
	const pagina = Number(a) || 0;
	switch (`kia:${acao}`) {
		case ID_KIA.inicio:
			await mostrar(i, painelKiro(i.member));
			break;
		case ID_KIA.ligar:
			await i.deferUpdate();
			await mostrar(i, painelKiro(i.member, await ligar(i)));
			break;
		case ID_KIA.marcado: {
			const { marcado } = mudarKiro(i.guild.id, (c) => void (c.marcado = !c.marcado));
			await mostrar(i, painelKiro(i.member, bom(marcado ? 'Atendo quem me marca em qualquer canal que eu veja.' : 'Fora dos tickets e das dúvidas, só atendo em `/kiro`.')));
			break;
		}
		case ID_KIA.criarCanal: {
			await i.deferUpdate();
			const canal = await comCanal(i);
			await mostrar(i, painelKiro(i.member, 'id' in canal ? bom(`Os registros do Kiro vão para <#${canal.id}>.`) : ruim(`não consegui criar o canal: ${canal.erro}`)));
			break;
		}
		case ID_KIA.cupons:
			if (i.isButton()) await i.showModal(modalCupons(i.guild.id));
			break;
		case ID_KIA.ferramentas:
			await mostrar(i, painelFerramentas(i.guild, pagina));
			break;
		case ID_KIA.trocar:
			if (i.isStringSelectMenu()) await mostrar(i, painelFerramentas(i.guild, pagina, trocarFerramentas(i.guild, pagina, i.values)));
			break;
		case ID_KIA.niveis:
			await mostrar(i, painelNiveis(i.member));
			break;
		case ID_KIA.cargosDoDono:
			if (i.isRoleSelectMenu()) await mostrar(i, painelNiveis(i.member, definirCargosDoDono(i.member, i.values)));
			break;
		case ID_KIA.atividade:
			await mostrar(i, painelAtividade(i.guild, pagina));
			break;
		default:
			return false;
	}
	return true;
}
