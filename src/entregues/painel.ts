import { ButtonStyle, ChannelSelectMenuBuilder, MessageFlags, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { registrarNegado } from '../logs/negado';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { nomeSimples } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { FUNCOES, painelSemPermissao, podeUsar } from '../permissoes';
import { buscarCanal, mensagemExiste } from '../util/discord';
import { bom, plural, ruim, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, campo, container, emCodigo, linha, lista, maiuscula, opcao, painel, responder, rotulo, segurar, separador, texto, trecho, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, problema } from './banco';
import { dmLigada, lerConfig, linkDe, mudarConfig } from './dados';
import { TIPOS_DO_DESTINO, TIPOS_DO_PRINCIPAL, acharPrincipal, canalPrincipal, clientesVeem, criarTopicos, destinoDe, verDestinos } from './destinos';
import { cargosDosEntregadores, ehEntregador, podeAdministrar } from './equipe';
import { ID_ENT } from './ids';
import { apagarPublicacao, cuidarJa, linhasDo, publicar, publicarTeste } from './motor';
import { CATEGORIAS, PRODUTOS, ehCategoria, nomeDoTopico, type Categoria } from './produtos';
import { lerProva } from './provas';
import { anotarPasso, contar, ehFiltro, gravar, procurar, publicarJa, verEntrega, type Entrega } from './registro';
import { painelDoEntregador, painelEntrega, painelLista } from './telas';

/** O painel da Central de entregas (/painel → Configurações → Central de entregas, ou /entregas). Cada clique confere de novo quem é. */

export function resumoDosEntregues(guildId: string): string {
	if (problema()) return 'parada: o banco não abriu';
	const { ativo, destinos } = lerConfig(guildId);
	const { falhas } = contar(guildId);
	const faltam = CATEGORIAS.filter((c) => !destinos[c]).length;
	return `${ativo ? 'ligada' : 'desligada'}${falhas ? `, com ${plural(falhas, 'falha', 'falhas')}` : ativo && faltam ? `, falta o tópico de ${plural(faltam, 'produto', 'produtos')}` : ''}`;
}

/** O que atrapalha a Central, para o Diagnóstico. Desligada, nada disso importa. */
export function problemasDaCentral(guild: Guild): string[] {
	const { ativo, destinos } = lerConfig(guild.id);
	if (problema()) return [`o registro das entregas não abriu (${problema()})`];
	if (!ativo) return [];
	const faltam = CATEGORIAS.filter((c) => !destinos[c]);
	const { falhas } = contar(guild.id);
	return [
		...(faltam.length ? [`falta escolher o tópico de ${faltam.map((c) => PRODUTOS[c].nome).join(', ')}`] : []),
		...(falhas ? [`${plural(falhas, 'entrega ficou', 'entregas ficaram')} com falha: veja em **Ver as entregas**, no filtro Com falha`] : []),
	];
}

export async function painelEntregues(member: GuildMember, aviso?: string): Promise<Painel> {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const semBanco = problema();
	const principal = canalPrincipal(guild);
	const destinos = await verDestinos(guild);
	const faltam = CATEGORIAS.filter((x) => !destinos[x].canal);
	const n = semBanco ? null : contar(guild.id);
	const entregadores = cargosDosEntregadores(guild);
	const escondidos = CATEGORIAS.filter((x) => destinos[x].canal && !clientesVeem(guild, destinos[x].canal!));
	const menuCanal = new ChannelSelectMenuBuilder().setCustomId(ID_ENT.principal).setChannelTypes(...TIPOS_DO_PRINCIPAL).setPlaceholder('Canal principal, onde ficam os tópicos').setMinValues(0).setMaxValues(1);
	if (principal) menuCanal.setDefaultChannels(principal.id);
	const menuCargos = new RoleSelectMenuBuilder().setCustomId(ID_ENT.entregadores).setPlaceholder('Cargos dos entregadores').setMinValues(0).setMaxValues(10);
	if (entregadores.length) menuCargos.setDefaultRoles(...entregadores.slice(0, 10));
	return painel(
		container([
			texto([`## ${icone('pacote')} Central de entregas`, '-# Cada pedido entregue fica registrado e é publicado no tópico do produto, com o cliente marcado.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : faltam.length || semBanco ? 'aviso' : 'ligar')} **Publicação e DM** · ${c.ativo ? 'ligadas' : 'desligadas: as entregas ficam só no registro'}`,
					`${icone('canal')} **Canal principal** · ${principal ?? 'nenhum'}`,
					`${icone('usuarios')} **Entregadores** · ${entregadores.map((id) => `<@&${id}>`).join(', ') || 'nenhum cargo'}`,
					`${icone('chave')} **Chave Pix da Raspadinha** · ${c.verPix ? 'os entregadores veem' : 'só quem cuida dos pagamentos vê'}`,
					...(n ? [`${icone('historico')} **Entregas** · ${plural(n.entregues, 'registrada', 'registradas')}, ${plural(n.publicadas, 'publicada', 'publicadas')}${n.esperando ? `, ${n.esperando} na fila` : ''}${n.falhas ? ` · ${icone('aviso')} ${n.falhas} com falha` : ''}`] : [`-# ${icone('aviso')} O registro não abriu: ${trecho(semBanco!, 150)}`]),
				].join('\n'),
			),
			separador(),
			texto(['**Onde cada entrega é publicada**', ...CATEGORIAS.map((x) => `${icone(PRODUTOS[x].icone)} **${PRODUTOS[x].nome}** · ${destinos[x].canal ?? `falta ${trecho(destinos[x].falta!, 150)}`}`), ...(escondidos.length ? [`-# ${icone('info')} Os clientes não veem ${escondidos.length === CATEGORIAS.length ? 'esses tópicos' : `os tópicos de ${escondidos.map((x) => PRODUTOS[x].nome).join(', ')}`}: a marcação não chega a eles. Libere a visualização do canal se quiser que vejam.`] : [])].join('\n')),
			linha(menuCanal),
			linha(menuCargos),
			linha(lista(ID_ENT.categoria, ...CATEGORIAS.map((x) => opcao(x, PRODUTOS[x].nome, { emoji: icone(PRODUTOS[x].icone), descricao: destinos[x].canal ? 'Trocar o tópico, o link e a DM, ou testar' : 'Falta escolher o tópico' }))).setPlaceholder('Ajustar ou testar um produto')),
		]),
		linha(
			botao(ID_ENT.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			...(!c.ativo || faltam.length ? [botao(ID_ENT.sozinho, 'Configurar sozinho', { estilo: ButtonStyle.Primary, emoji: icone('automacao') })] : []),
			botao(`${ID_ENT.lista}:todas:0`, 'Ver as entregas', { emoji: icone('historico'), desativado: !!semBanco }),
			botao(ID_ENT.pix, c.verPix ? 'Esconder a chave Pix' : 'Mostrar a chave Pix', { emoji: icone('chave') }),
		),
		linha(
			...(n?.falhas ? [botao(`${ID_ENT.publicar}:todas`, 'Tentar de novo', { emoji: icone('enviar') })] : []),
			botao(`${ID_LOG.ver}:entregues`, 'Canal de registros', { emoji: icone('logs') }),
			botao(ID_ENT.inicio, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

async function painelCategoria(guild: Guild, c: Categoria, aviso?: string): Promise<Painel> {
	const p = PRODUTOS[c];
	const { canal, falta } = await destinoDe(guild, c).catch(() => ({ canal: null, falta: 'o Discord responder: tente de novo em instantes' }));
	const menu = new ChannelSelectMenuBuilder().setCustomId(`${ID_ENT.destino}:${c}`).setChannelTypes(...TIPOS_DO_DESTINO).setPlaceholder('Tópico (ou canal) das entregas').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	const dm = dmLigada(guild.id, c);
	return painel(
		container([
			texto([`## ${icone(p.icone)} Entregas · ${p.nome}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('canal')} **Destino** · ${canal ?? `falta ${trecho(falta!, 250)}`}`,
					`${icone('email')} **DM ao cliente** · ${dm ? 'ligada' : `desligada${p.origem === 'manual' ? '' : ': o site já avisa quem comprou'}`}`,
					`${icone('carrinho')} **${p.comprar.rotulo}** · <${linkDe(guild.id, c)}>`,
				].join('\n'),
			),
			linha(menu),
		]),
		linha(
			botao(`${ID_ENT.testar}:${c}`, 'Testar a publicação', { estilo: ButtonStyle.Primary, emoji: icone('teste'), desativado: !canal }),
			...(canal ? [] : [botao(`${ID_ENT.criar}:${c}`, 'Criar o tópico', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: !canalPrincipal(guild) })]),
			botao(`${ID_ENT.dm}:${c}`, dm ? 'Desligar a DM' : 'Ligar a DM', { emoji: icone('email') }),
			botao(`${ID_ENT.link}:${c}`, 'Trocar o link', { emoji: icone('link') }),
			voltarPara(ID_ENT.inicio),
		),
	);
}

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'entregues.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

// ---------- Ajustes ----------

/** Escolhe (ou tira) o canal principal, por aqui ou por Configurações → Canais. */
export function definirPrincipal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => void (c.canalId = id));
	return id ? bom(`Os tópicos das entregas ficam em <#${id}>. Falta criar ou escolher o de cada produto.`) : bom('Tirei o canal principal. Os tópicos já escolhidos continuam valendo.');
}
/** Escolhe (ou tira) os cargos dos entregadores. */
export function definirEntregadores(guild: Guild, ids: readonly string[]): string {
	const certos = ids.filter((id) => id !== guild.id && guild.roles.cache.get(id)?.managed === false);
	mudarConfig(guild.id, (c) => void (c.entregadores = [...certos]));
	return `${certos.length ? bom(`${certos.map((id) => `<@&${id}>`).join(', ')} ${certos.length === 1 ? 'confirma' : 'confirmam'} as entregas de todos os produtos.`) : bom('Nenhum cargo de entregador: só a equipe de cada módulo confirma as entregas.')}${certos.length < ids.length ? ` ${ruim('deixei de fora @everyone e os cargos de bots')}` : ''}`;
}
function definirDestino(guild: Guild, c: Categoria, id: string | null): string {
	mudarConfig(guild.id, (x) => {
		if (id) x.destinos[c] = id;
		else delete x.destinos[c];
	});
	if (id && !problema()) publicarJa(guild.id, c);
	return id ? bom(`As entregas de ${PRODUTOS[c].nome} saem em <#${id}>.`) : bom(`Tirei o destino de ${PRODUTOS[c].nome}. As entregas esperam até você escolher outro.`);
}

function ligar(guild: Guild, por: string): string {
	if (problema() && !abrir()) return ruim(`não liguei: o registro das entregas não abriu (${problema()})`);
	mudarConfig(guild.id, (c) => Object.assign(c, { ativo: true, desde: Date.now() }));
	registrarAjuste(guild, por, 'publicação das entregas ligada', COR_DO_LOG.bom);
	return bom('Liguei. Vale para o que for entregue a partir de agora.');
}

/** Um clique: usa o canal que já existe, cria os tópicos que faltam, acha o cargo dos entregadores e liga. */
async function configurarSozinho(i: Interacao): Promise<string> {
	const { guild } = i;
	const antes = canalPrincipal(guild);
	const principal = antes ?? acharPrincipal(guild);
	if (!principal) return ruim('não achei o canal **pedidos-entregues**. Escolha o canal principal no menu e clique de novo');
	if (!antes) mudarConfig(guild.id, (c) => void (c.canalId = principal.id));
	const destinos = await verDestinos(guild);
	const { criados, achados, falta } = await criarTopicos(guild, CATEGORIAS.filter((c) => !destinos[c].canal), i.member.displayName);
	if (falta) return ruim(`usei ${principal}, mas não criei os tópicos: falta ${falta}`);
	const feito = [`uso ${principal}`, ...(criados.length ? [`criei ${plural(criados.length, 'tópico', 'tópicos')}`] : []), ...(achados.length ? [`usei ${plural(achados.length, 'tópico que já existia', 'tópicos que já existiam')}`] : [])];
	if (!cargosDosEntregadores(guild).length) {
		const cargos = [...guild.roles.cache.values()].filter((r) => !r.managed && r.id !== guild.id && /^entregador(?:a|es|as)?$/.test(nomeSimples(r.name))).map((r) => r.id);
		if (cargos.length) definirEntregadores(guild, cargos), feito.push(`os entregadores são ${cargos.map((id) => `<@&${id}>`).join(', ')}`);
		else feito.push('não achei um cargo chamado Entregador: escolha no menu');
	}
	registrarAjuste(guild, i.user.id, 'configuração automática da Central de entregas');
	const ligou = lerConfig(guild.id).ativo ? '' : ` ${ligar(guild, i.user.id)}`;
	return `${bom(`${maiuscula(feito.join('; '))}.`)}${ligou}`;
}

async function testar(i: Interacao, c: Categoria): Promise<string> {
	try {
		const { canal, imagem } = await publicarTeste(i.guild, c, { id: i.user.id, username: i.user.username });
		return bom(`Mandei um exemplo em <#${canal}>, com a sua conta no lugar do cliente. Nada foi registrado.${imagem ? '' : ' A imagem do cliente não carregou agora; numa entrega de verdade, eu volto para colocar.'}${c === 'decoracoes' ? ' Numa entrega de verdade, vai a captura de tela enviada pela equipe.' : ''}`);
	} catch (e) {
		return ruim(`o teste não saiu: ${explicarErro(e)}`);
	}
}

const modalDoLink = (guildId: string, c: Categoria) =>
	new ModalBuilder()
		.setCustomId(`${ID_ENT.link}:${c}`)
		.setTitle('Link do botão de comprar')
		.addLabelComponents(rotulo('Endereço', 'Começa com https://. Em branco, volta ao da loja.').setTextInputComponent(campo('link', { max: 400, valor: linkDe(guildId, c) })));
const modalDaBusca = (minhas: boolean) =>
	new ModalBuilder()
		.setCustomId(`${ID_ENT.procurar}${minhas ? ':minhas' : ''}`)
		.setTitle('Procurar uma entrega')
		.addLabelComponents(rotulo('Pedido, cliente ou conta do Roblox', 'O número do pedido, o ID ou o usuário do Discord, ou a conta do Roblox.').setTextInputComponent(campo('busca', { obrigatorio: true, max: 80 })));
const modalDesfazer = (e: Entrega) =>
	new ModalBuilder()
		.setCustomId(`${ID_ENT.desfazer}:${e.chave}`)
		.setTitle('Desfazer o registro')
		.addLabelComponents(rotulo('Motivo', 'Fica no histórico. Apago a publicação; o pedido no site ou na fila não muda.').setTextInputComponent(campo('motivo', { obrigatorio: true, max: 200 })));

const linkCerto = (t: string) => URL.canParse(t) && new URL(t).protocol === 'https:' && !new URL(t).username && t.length <= 400;

// ---------- Cliques ----------

const so = (t: string): Painel => painel(container([texto(t)]));
/** /entregas e o botão do painel: os administradores veem os ajustes; os entregadores, os pedidos e as próprias entregas. */
export const telaInicial = async (member: GuildMember, aviso?: string): Promise<Painel> => (podeAdministrar(member) ? painelEntregues(member, aviso) : painelDoEntregador(member, aviso));
export const podeAbrir = (member: GuildMember) => podeAdministrar(member) || ehEntregador(member);

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('ent:')) return false;
	if (!podeAbrir(i.member)) {
		registrarNegado(i, FUNCOES.entregues.nome);
		await i.reply({ ...painelSemPermissao('entregues'), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	await tratar(i);
	return true;
}

/** O que os entregadores também usam. O resto é dos administradores. */
const DE_TODOS = new Set<string>([ID_ENT.inicio, ID_ENT.minhas, ID_ENT.procurar, ID_ENT.abrir, ID_ENT.entrega, ID_ENT.prova]);

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = '', y = ''] = i.customId.split(':');
	const acao = `ent:${nome}`;
	const admin = podeAdministrar(member, i.memberPermissions);
	if (!admin && !DE_TODOS.has(acao)) {
		registrarNegado(i, FUNCOES.entregues.nome);
		return responder(i, so(ruim('só os administradores mudam os ajustes e corrigem as entregas')));
	}
	const inicio = async (aviso?: string) => {
		if (!i.deferred && !i.replied) await segurar(i);
		return responder(i, await telaInicial(member, aviso));
	};
	const daCategoria = async (aviso?: string) => {
		if (!ehCategoria(x)) return inicio();
		if (!i.deferred && !i.replied) await segurar(i);
		return responder(i, await painelCategoria(guild, x, aviso));
	};
	const mudou = (oQue: string) => registrarAjuste(guild, i.user.id, oQue);

	switch (acao) {
		case ID_ENT.inicio:
			return inicio();
		case ID_ENT.ligar:
			if (!lerConfig(guild.id).ativo) return inicio(ligar(guild, i.user.id));
			mudarConfig(guild.id, (c) => void (c.ativo = false));
			registrarAjuste(guild, i.user.id, 'publicação das entregas desligada', COR_DO_LOG.atencao);
			return inicio(bom('Desliguei. As entregas continuam no registro, sem publicação nem DM.'));
		case ID_ENT.sozinho:
			await segurar(i);
			return inicio(await configurarSozinho(i).catch((e: unknown) => ruim(`não terminei: ${explicarErro(e)}`)));
		case ID_ENT.principal:
			return inicio(i.isChannelSelectMenu() ? definirPrincipal(guild, i.values[0] ?? null) : undefined);
		case ID_ENT.entregadores:
			return inicio(i.isRoleSelectMenu() ? definirEntregadores(guild, i.values) : undefined);
		case ID_ENT.pix: {
			const verPix = !lerConfig(guild.id).verPix;
			mudarConfig(guild.id, (c) => void (c.verPix = verPix));
			return inicio(bom(verPix ? 'Os entregadores veem a chave Pix da Raspadinha para pagar. Corrigir continua só com quem cuida dos pagamentos.' : 'Só quem cuida dos pagamentos vê a chave Pix.'));
		}
		case ID_ENT.categoria: {
			const [c] = i.isStringSelectMenu() ? i.values : [];
			if (!ehCategoria(c)) return inicio();
			await segurar(i);
			return responder(i, await painelCategoria(guild, c));
		}
		case ID_ENT.verCategoria:
			return daCategoria();
		case ID_ENT.destino:
			return daCategoria(ehCategoria(x) && i.isChannelSelectMenu() ? definirDestino(guild, x, i.values[0] ?? null) : undefined);
		case ID_ENT.dm: {
			if (!ehCategoria(x)) return inicio();
			const dm = !dmLigada(guild.id, x);
			mudarConfig(guild.id, (c) => void (c.dm[x] = dm));
			return daCategoria(bom(dm ? 'O cliente recebe uma DM quando o pedido for entregue.' : 'Desliguei a DM deste produto.'));
		}
		case ID_ENT.link: {
			if (!ehCategoria(x)) return inicio();
			if (!i.isModalSubmit()) return i.showModal(modalDoLink(guild.id, x));
			const link = valorDoCampo(i, 'link');
			if (link && !linkCerto(link)) return daCategoria(ruim('o endereço precisa começar com https://'));
			mudarConfig(guild.id, (c) => {
				if (link && link !== PRODUTOS[x].comprar.link) c.links[x] = link;
				else delete c.links[x];
			});
			return daCategoria(bom(link ? 'Link trocado. Vale para as próximas publicações.' : 'O botão voltou ao link da loja.'));
		}
		case ID_ENT.testar:
			if (!ehCategoria(x)) return inicio();
			await segurar(i);
			return daCategoria(await testar(i, x));
		case ID_ENT.criar: {
			if (!ehCategoria(x)) return inicio();
			await segurar(i);
			const r = await criarTopicos(guild, [x], member.displayName).catch((e: unknown) => ({ falta: `resolver isto: ${explicarErro(e)}`, achados: [] }));
			if (!r.falta) mudou(`tópico ${nomeDoTopico(x)} ${r.achados.length ? 'escolhido' : 'criado'}`);
			return daCategoria(r.falta ? ruim(`não criei o tópico: falta ${r.falta}`) : bom(r.achados.length ? 'O tópico já existia: passei a usar ele.' : 'Tópico criado.'));
		}
	}

	if (problema()) return responder(i, so(ruim(`o registro das entregas não abriu (${problema()}): tento de novo sozinho`)));
	switch (acao) {
		case ID_ENT.lista:
			return responder(i, painelLista(member, { minhas: false, filtro: ehFiltro(x) ? x : 'todas', pagina: Number(y) }));
		case ID_ENT.filtro: {
			const [f] = i.isStringSelectMenu() ? i.values : [];
			return responder(i, painelLista(member, { minhas: false, filtro: ehFiltro(f) ? f : 'todas' }));
		}
		case ID_ENT.minhas:
			return responder(i, painelLista(member, { minhas: true, pagina: Number(x) }));
		case ID_ENT.procurar: {
			const minhas = !admin || x === 'minhas';
			if (!i.isModalSubmit()) return i.showModal(modalDaBusca(minhas));
			const busca = valorDoCampo(i, 'busca');
			const achados = procurar(guild.id, busca, minhas ? member.id : null);
			return responder(i, achados.length === 1 ? painelEntrega(member, achados[0]) : achados.length ? painelLista(member, { minhas, achados }) : painelLista(member, { minhas, aviso: ruim(`não achei nenhuma entrega com ${emCodigo(busca, 60)}`) }));
		}
		case ID_ENT.publicar:
			if (x === 'todas') {
				const n = publicarJa(guild.id);
				cuidarJa(i.client);
				return inicio(n ? bom(`Tentando de novo ${plural(n, 'publicação', 'publicações')}.`) : `${icone('info')} Nenhuma publicação está esperando.`);
			}
	}
	return deUmaEntrega(i, acao, (acao === ID_ENT.abrir && i.isStringSelectMenu() ? i.values[0] : x) ?? '', y, admin);
}

/** A mensagem publicada continua no canal? */
async function aindaLa(guild: Guild, e: Entrega): Promise<boolean> {
	const canal = e.canal ? await buscarCanal(guild, e.canal) : null;
	return !!canal?.isTextBased() && !!e.mensagem && mensagemExiste(canal, e.mensagem);
}

/** As ações de uma entrega só. Quem não administra abre apenas as próprias. */
async function deUmaEntrega(i: Interacao, acao: string, qual: string, modo: string, admin: boolean): Promise<unknown> {
	const { guild, member } = i;
	const e = /^\d{1,15}$/.test(qual) ? verEntrega(Number(qual)) : null;
	if (!e || e.guild !== guild.id || (!admin && e.quem !== member.id)) return responder(i, painelLista(member, { minhas: !admin, aviso: ruim('não achei essa entrega') }));
	const ver = (aviso?: string) => responder(i, painelEntrega(member, verEntrega(e.chave)!, aviso));
	const corrigiu = (oQue: string, motivo: string | null = null) => {
		anotarPasso(guild.id, e.pedido, `${oQue}${motivo ? `: ${motivo}` : ''}`, { por: i.user.id });
		void registrarEvento(guild, 'entregues.corrigida', { por: i.user.id, linhas: [...linhasDo(e), ['O que mudou', oQue], ['Motivo', motivo]] });
	};
	switch (acao) {
		case ID_ENT.publicar: {
			if (e.situacao !== 'entregue') return ver(ruim('esta entrega não está valendo'));
			await segurar(i);
			if (modo === 'apagar') {
				await apagarPublicacao(guild, e.chave, i.user.id, '', 'entregue');
				void registrarEvento(guild, 'entregues.corrigida', { por: i.user.id, linhas: [...linhasDo(e), ['O que mudou', 'publicação apagada']] });
				return ver(bom('Publicação apagada. O registro continua.'));
			}
			// Alguém pode ter apagado a mensagem no canal: aí ela sai outra vez
			if (e.publicacao === 'publicada' && (await aindaLa(guild, e))) return ver(`${icone('info')} Ela já está publicada.`);
			gravar(e, { publicacao: 'falta', proxima: 0, vezes: 0, ...(e.publicacao === 'publicada' ? { mensagem: null, comecou: null } : {}) });
			const r = await publicar(guild, e.chave);
			if (r.ok) corrigiu('publicada a pedido da equipe');
			return ver(r.ok ? bom('Publicada.') : ruim(`não publiquei: ${r.motivo}`));
		}
		case ID_ENT.avisar:
			if (e.situacao !== 'entregue' || !e.pessoa) return ver(ruim('esta entrega não tem quem avisar por DM'));
			gravar(e, { dm: 'falta', dmComecou: null, dmVezes: 0, dmProxima: 0, dmErro: null });
			corrigiu('DM pedida de novo');
			cuidarJa(i.client);
			return ver(lerConfig(guild.id).ativo ? bom('A DM sai em instantes. O resultado aparece aqui.') : ruim('a Central está desligada: a DM espera até ela ser ligada'));
		case ID_ENT.desfazer: {
			if (e.situacao === 'desfeita') {
				gravar(e, { situacao: 'entregue', publicacao: 'nao' });
				corrigiu('o registro voltou a valer');
				return ver(bom('O registro voltou a valer, sem publicação. Use **Publicar agora** se quiser.'));
			}
			if (!i.isModalSubmit()) return i.showModal(modalDesfazer(e));
			const motivo = valorDoCampo(i, 'motivo') || 'sem motivo';
			await segurar(i);
			await apagarPublicacao(guild, e.chave, i.user.id, motivo);
			void registrarEvento(guild, 'entregues.corrigida', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [...linhasDo(e), ['O que mudou', 'registro desfeito'], ['Motivo', motivo]] });
			return ver(bom('Registro desfeito, e a publicação saiu do canal. O pedido no site ou na fila continua como está.'));
		}
		case ID_ENT.prova: {
			const bytes = lerProva(e.prova);
			if (!bytes) return ver(ruim('a captura não está mais guardada aqui; ela continua na publicação'));
			return i.reply({ flags: MessageFlags.Ephemeral, content: `Comprovação do pedido ${emCodigo(`#${e.pedido}`, 60)}`, files: [{ attachment: bytes, name: `comprovacao.${e.prova!.split('.').pop()}` }], allowedMentions: { parse: [] } });
		}
		default:
			return ver();
	}
}
