import { ButtonStyle, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { bom, ruim, segundos } from '../util/texto';
import { explicarErro } from '../util/validacao';
import { FLAGS_PAINEL_NOVO, botao, campo, container, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, separador, texto, type Componente, type Interacao, type Painel } from '../util/ui';
import { ErroDoPremio, daqui, ganhadorDo, premios, type Premio, type StatusDoPremio } from './banco';
import { ICONE_DO_STATUS, avisarJa, avisosDo, camposDoPremio, registrar, temStatus } from './canal';
import { ICONE_DO_PRODUTO, NOME_DO_CONTATO, NOME_DO_PRODUTO, ehTipo, formatarValor, lerChavePix, lerValor, numeroDoPremio, type TipoDePremio } from './formatos';
import { contarACentral } from './entrega';
import { ID_PRM, ID_PRP } from './ids';
import { NOME_DO_STATUS, PROXIMOS, conferirDeNovo, informarContato, mudarStatus } from './regras';

/**
 * Os pagamentos da Raspadinha Pix e as entregas da Roleta Robux. O bot só guarda o que a equipe fez:
 * ele nunca faz Pix nem entrega Robux, e "Pago" pede que a pessoa digite o valor que transferiu.
 */

const POR_PAGINA = 10;
export const STATUS: readonly StatusDoPremio[] = ['aguardando', 'processando', 'analise', 'pago', 'cancelado'];

export const podeGerir = (m: GuildMember) => podeUsar(m, 'premios');
export const podePagar = (m: GuildMember) => podeGerir(m) || podeUsar(m, 'premios_pagamentos');

const voltarDaqui = (member: GuildMember) =>
	podeGerir(member) ? botao(ID_PRM.inicio, 'Voltar', { emoji: icone('voltar') }) : botao(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') });

type Filtro = StatusDoPremio | 'todos' | 'abertos';
const lerFiltro = (t: string | undefined): Filtro => (temStatus(t) || t === 'todos' ? (t as Filtro) : 'abertos');
const cabe = (p: Premio, f: Filtro) => f === 'todos' || (f === 'abertos' ? p.status === 'aguardando' || p.status === 'processando' || p.status === 'analise' : p.status === f);

export function painelLista(member: GuildMember, tipo: TipoDePremio, filtro: Filtro = 'abertos', pagina = 0, aviso?: string): Painel {
	const todos = daqui(member.guild.id) ? premios().premios.filter((p) => p.tipo === tipo) : [];
	// Os abertos: quem espera há mais tempo primeiro. O histórico: os mais novos primeiro
	const escolhidos = todos.filter((p) => cabe(p, filtro));
	if (filtro !== 'abertos') escolhidos.reverse();
	const paginas = Math.max(1, Math.ceil(escolhidos.length / POR_PAGINA));
	const n = Math.min(paginas - 1, Math.max(0, pagina || 0));
	const aqui = escolhidos.slice(n * POR_PAGINA, (n + 1) * POR_PAGINA);
	const nomes = NOME_DO_STATUS[tipo];
	const soma = escolhidos.reduce((s, p) => s + (p.valor ?? 0), 0);
	const quantos = (f: Filtro) => todos.filter((p) => cabe(p, f)).length;
	const titulo = tipo === 'pix' ? 'Pagamentos de prêmios · Raspadinha Pix' : 'Entregas da Roleta Robux';
	const outro: TipoDePremio = tipo === 'pix' ? 'robux' : 'pix';
	return painel(
		container([
			texto(
				[
					`## ${icone(ICONE_DO_PRODUTO[tipo])} ${titulo}${paginas > 1 ? ` (${n + 1}/${paginas})` : ''}`,
					`-# ${filtro === 'todos' ? 'Todos' : filtro === 'abertos' ? 'Em aberto' : nomes[filtro]}: ${escolhidos.length} · ${soma ? formatarValor(tipo, soma) : 'nada somado'}${filtro === 'abertos' ? ' · os mais antigos primeiro' : ''}`,
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				aqui.length
					? aqui.map((p) => `${icone(ICONE_DO_STATUS[p.status])} **${numeroDoPremio(p.numero)}** · ${formatarValor(tipo, p.valor)} · ${escrito(ganhadorDo(p).nome ?? 'sem nome', 30)} · <t:${segundos(p.compradoEm)}:R>`).join('\n')
					: `${icone('info')} ${filtro === 'todos' ? 'Nenhum prêmio ainda.' : 'Nada aqui.'}`,
			),
		]),
		...(aqui.length
			? [linha(lista(ID_PRP.abrir, ...aqui.map((p) => opcao(String(p.numero), `${numeroDoPremio(p.numero)} · ${formatarValor(tipo, p.valor)}`, { descricao: nomes[p.status], emoji: icone(ICONE_DO_STATUS[p.status]) }))).setPlaceholder(tipo === 'pix' ? 'Abrir um pagamento' : 'Abrir uma entrega'))]
			: []),
		linha(
			lista(
				`${ID_PRP.filtro}:${tipo}`,
				opcao('abertos', `Em aberto (${quantos('abertos')})`, { emoji: icone('ampulheta'), padrao: filtro === 'abertos' }),
				...STATUS.map((s) => opcao(s, `${nomes[s]} (${quantos(s)})`, { emoji: icone(ICONE_DO_STATUS[s]), padrao: filtro === s })),
				opcao('todos', `Histórico completo (${todos.length})`, { emoji: icone('historico'), padrao: filtro === 'todos' }),
			),
		),
		linha(
			botao(`${ID_PRP.lista}:${tipo}:${filtro}:${n - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: n <= 0 }),
			botao(`${ID_PRP.lista}:${tipo}:${filtro}:${n + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			botao(`${ID_PRP.lista}:${outro}:abertos:0:outro`, NOME_DO_PRODUTO[outro], { emoji: icone(ICONE_DO_PRODUTO[outro]) }),
			voltarDaqui(member),
		),
	);
}

const ACAO: Record<StatusDoPremio, { pix: string; robux: string; estilo: ButtonStyle }> = {
	processando: { pix: 'Em processamento', robux: 'Em entrega', estilo: ButtonStyle.Primary },
	pago: { pix: 'Marcar como pago', robux: 'Marcar como entregue', estilo: ButtonStyle.Success },
	aguardando: { pix: 'Aguardando', robux: 'Aguardando', estilo: ButtonStyle.Secondary },
	analise: { pix: 'Pôr em análise', robux: 'Pôr em análise', estilo: ButtonStyle.Secondary },
	cancelado: { pix: 'Cancelar', robux: 'Cancelar', estilo: ButtonStyle.Danger },
};
const DE_ONDE: Record<Premio['origem'], string> = { loja: 'compra lida na loja', site: 'compra enviada e assinada pelo site', pagina: 'resgate na página, sem compra confirmada' };

function painelPremio(member: GuildMember, numero: number, aviso?: string): Painel {
	const p = daqui(member.guild.id) ? premios().premios.find((x) => x.numero === numero) : undefined;
	if (!p) return painelLista(member, 'pix', 'abertos', 0, ruim('não achei esse prêmio'));
	const nomes = NOME_DO_STATUS[p.tipo];
	const historico = p.historico.slice(-6).map((h) => `-# <t:${segundos(h.em)}:f> · ${h.por ? `<@${h.por}>` : 'o bot'} · ${h.de === h.para ? '' : `**${nomes[h.para]}**`}${h.nota ? `${h.de === h.para ? '' : ': '}${escrito(h.nota, 160)}` : ''}`);
	const avisos = avisosDo(p);
	const semChave = p.chave === null && p.status === 'analise';
	return painel(
		container([
			texto([`## ${icone(ICONE_DO_PRODUTO[p.tipo])} ${NOME_DO_PRODUTO[p.tipo]} · ${numeroDoPremio(p.numero)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto([camposDoPremio(p), `**Origem:** ${DE_ONDE[p.origem]}`].join('\n')),
			...(avisos.length ? [separador(), texto(avisos.join('\n'))] : []),
			separador(),
			texto(['**Histórico**', ...(p.historico.length > 6 ? [`-# … e mais ${p.historico.length - 6} antes`] : []), ...historico].join('\n')),
		]),
		linha(...PROXIMOS[p.status].map((s) => botao(`${ID_PRP.mudar}:${p.numero}:${s}`, ACAO[s][p.tipo], { estilo: ACAO[s].estilo, emoji: icone(ICONE_DO_STATUS[s]), desativado: p.chave === null && s !== 'analise' && s !== 'cancelado' }))),
		linha(
			botao(`${ID_PRP.contato}:${p.numero}`, p.tipo === 'pix' ? 'Ver chave Pix' : 'Copiar usuário', { emoji: icone('olho'), desativado: !ganhadorDo(p).contato }),
			botao(`${ID_PRP.informar}:${p.numero}`, p.tipo === 'pix' ? 'Informar chave Pix' : 'Informar usuário', { emoji: icone('editar'), desativado: p.status === 'pago' }),
			...(semChave ? [botao(`${ID_PRP.conferir}:${p.numero}`, 'Conferir de novo', { emoji: icone('repetir') })] : []),
			botao(`${ID_PRP.lista}:${p.tipo}:abertos:0`, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

const modalPago = (p: Premio) =>
	new ModalBuilder()
		.setCustomId(`${ID_PRP.modal}:mudar:${p.numero}:pago`)
		.setTitle(p.tipo === 'pix' ? 'Confirmar o pagamento' : 'Confirmar a entrega')
		.addLabelComponents(
			rotulo(p.tipo === 'pix' ? 'Valor que você transferiu' : 'Robux que você entregou', p.tipo === 'pix' ? 'Eu não faço Pix: só marque depois de transferir. Digite o valor, para conferir.' : 'Eu não entrego Robux: só marque depois de entregar. Digite a quantidade, para conferir.').setTextInputComponent(
				campo('valor', { obrigatorio: true, max: 20, dica: p.tipo === 'pix' ? 'Ex: 10,00' : 'Ex: 1000' }),
			),
			rotulo('Comprovante ou observação', 'Opcional. Ex: o ID da transação. Fica no histórico.').setTextInputComponent(campo('nota', { max: 200 })),
		);

const modalMotivo = (p: Premio, para: StatusDoPremio) =>
	new ModalBuilder()
		.setCustomId(`${ID_PRP.modal}:mudar:${p.numero}:${para}`)
		.setTitle(para === 'cancelado' ? 'Cancelar o prêmio' : 'Pôr em análise')
		.addLabelComponents(
			rotulo('Motivo', para === 'cancelado' ? 'Fica no histórico. A chave premiada é desativada e não volta para o estoque.' : 'Fica no histórico e no aviso do canal.').setTextInputComponent(campo('nota', { obrigatorio: true, max: 200 })),
		);

const modalContato = (p: Premio) =>
	new ModalBuilder()
		.setCustomId(`${ID_PRP.modal}:informar:${p.numero}`)
		.setTitle(p.tipo === 'pix' ? 'Chave Pix do cliente' : 'Usuário do Roblox')
		.addLabelComponents(
			rotulo(NOME_DO_CONTATO[p.tipo], p.tipo === 'pix' ? 'CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória. Confirme com o cliente.' : 'O nome de usuário, sem o @. Confirme com o cliente.').setTextInputComponent(campo('contato', { obrigatorio: true, max: 80 })),
			rotulo('Nome do cliente', 'Opcional. Vazio = continua o que já está.').setTextInputComponent(campo('nome', { max: 80 })),
		);

const sussurro = (i: Interacao, t: string) => {
	const m = { content: t, flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] } };
	return i.deferred || i.replied ? i.followUp(m) : i.reply(m);
};

async function mudar(i: Interacao, guild: Guild, numero: number, para: StatusDoPremio, o: { nota?: string | null; valorConferido?: number } = {}) {
	try {
		const { premio, acontecimentos } = mudarStatus(numero, para, i.user.id, o);
		registrar(guild, acontecimentos);
		avisarJa(guild);
		// O que der errado na Central não desfaz o pagamento já marcado
		await contarACentral(guild, premio, i.member, o.nota ?? null).catch((e: unknown) => console.error(`📦 Central de entregas: não registrei um prêmio pago: ${explicarErro(e)}`));
		return await mostrar(i, painelPremio(i.member, numero, bom(`${NOME_DO_STATUS[premio.tipo][para]}.`)));
	} catch (e) {
		if (e instanceof ErroDoPremio) return mostrar(i, painelPremio(i.member, numero, ruim(`não mudei: ${e.message}`)));
		throw e;
	}
}

async function tratarBotao(i: Componente) {
	const { guild, member } = i;
	const [, acao, a, b, c] = i.customId.split(':');
	const premio = premios().premios.find((p) => p.numero === Number(a));

	switch (acao) {
		case 'lista':
			return ehTipo(a) ? mostrar(i, painelLista(member, a, lerFiltro(b), Number(c))) : undefined;
		case 'filtro':
			return ehTipo(a) && i.isStringSelectMenu() ? mostrar(i, painelLista(member, a, lerFiltro(i.values[0]))) : undefined;
		case 'abrir':
			return i.isStringSelectMenu() ? mostrar(i, painelPremio(member, Number(i.values[0]))) : undefined;
		case 'painel':
			return mostrar(i, painelPremio(member, Number(a)));
		case 'ver':
			return i.reply({ ...painelPremio(member, Number(a)), flags: FLAGS_PAINEL_NOVO });
		case 'mudar': {
			if (!premio || !temStatus(b)) return mostrar(i, painelPremio(member, Number(a)));
			// O painel estava velho: mostro o de agora em vez de abrir um formulário que vai falhar
			if (!PROXIMOS[premio.status].includes(b)) return mostrar(i, painelPremio(member, premio.numero, `${icone('info')} Ele mudou enquanto isso: confira.`));
			if (b === 'pago') return i.showModal(modalPago(premio));
			if (b === 'cancelado' || b === 'analise') return i.showModal(modalMotivo(premio, b));
			return mudar(i, guild, premio.numero, b);
		}
		case 'contato': {
			const contato = premio && ganhadorDo(premio).contato;
			if (!premio || !contato) return mostrar(i, painelPremio(member, Number(a), ruim('o cliente ainda não informou')));
			const outro = ganhadorDo(premio).outro;
			if (premio.tipo === 'pix') registrar(guild, [{ canal: 'pagamentos', titulo: 'Chave Pix consultada', tom: 'neutro', por: i.user.id, linhas: [['Prêmio', `${numeroDoPremio(premio.numero)} · ${formatarValor('pix', premio.valor)}`]] }]);
			const mostrarUm = (x: string) => `${premio.tipo === 'pix' ? `**${maiuscula(lerChavePix(x)?.tipo ?? 'Chave')}**\n` : ''}\`\`\`\n${x.replace(/`/g, '')}\n\`\`\``;
			return sussurro(
				i,
				[
					`${icone('olho')} ${NOME_DO_CONTATO[premio.tipo]} do ${numeroDoPremio(premio.numero)} (${formatarValor(premio.tipo, premio.valor)}). Só você vê esta mensagem.`,
					mostrarUm(contato),
					...(outro ? [`${icone('aviso')} O cliente informou outra depois. Confirme com ele antes de pagar:`, mostrarUm(outro)] : []),
				].join('\n'),
			);
		}
		case 'informar':
			return premio && premio.status !== 'pago' ? i.showModal(modalContato(premio)) : mostrar(i, painelPremio(member, Number(a), ruim('esse prêmio já foi pago: os dados dele não mudam')));
		case 'conferir': {
			try {
				const r = conferirDeNovo(Number(a), i.user.id);
				registrar(guild, r.acontecimentos);
				avisarJa(guild);
				return mostrar(i, painelPremio(member, Number(a), r.motivo ? ruim(r.motivo) : bom('Achei a chave no estoque. Confira os dados e mude para Aguardando.')));
			} catch (e) {
				if (e instanceof ErroDoPremio) return mostrar(i, painelPremio(member, Number(a), ruim(e.message)));
				throw e;
			}
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const [, , nome, numero, para] = i.customId.split(':');
	const p = premios().premios.find((x) => x.numero === Number(numero));
	if (!p) return mostrar(i, painelPremio(i.member, Number(numero)));
	if (nome === 'mudar' && temStatus(para)) {
		const nota = i.fields.getTextInputValue('nota').trim() || null;
		if (para !== 'pago') return mudar(i, i.guild, p.numero, para, { nota });
		const valor = lerValor(p.tipo, i.fields.getTextInputValue('valor'));
		if (valor === null) return mostrar(i, painelPremio(i.member, p.numero, ruim(`não entendi o valor. Digite como ${p.tipo === 'pix' ? '10,00' : '1000'}`)));
		return mudar(i, i.guild, p.numero, 'pago', { nota, valorConferido: valor });
	}
	if (nome === 'informar') {
		try {
			informarContato(p.numero, i.user.id, i.fields.getTextInputValue('nome').trim() || null, i.fields.getTextInputValue('contato'));
			avisarJa(i.guild);
			return mostrar(i, painelPremio(i.member, p.numero, bom('Guardei.')));
		} catch (e) {
			if (e instanceof ErroDoPremio) return mostrar(i, painelPremio(i.member, p.numero, ruim(e.message)));
			throw e;
		}
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('prp:')) return false;
	if (!podePagar(i.member)) {
		await sussurro(i, `${icone('cadeado')} Só quem cuida dos prêmios vê os pagamentos e as entregas. O acesso é dado em Configurações → Cargos.`);
		return true;
	}
	if (!daqui(i.guildId)) {
		await sussurro(i, ruim(premios().guildId ? 'os prêmios são cuidados em outro servidor' : 'os prêmios ainda não foram ligados. Quem é administrador liga em Configurações → Prêmios'));
		return true;
	}
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarBotao(i);
	return true;
}

/** Numa linha, para as Configurações. */
export function resumoDosPremios(guildId: string): string {
	try {
		if (!daqui(guildId) || !premios().config.ativo) return 'desligados';
	} catch {
		// O arquivo dos prêmios estragou: as Configurações continuam abrindo, e o Diagnóstico conta
		return `${icone('aviso')} não consigo ler os dados`;
	}
	const abertos = premios().premios.filter((p) => cabe(p, 'abertos'));
	const analise = abertos.filter((p) => p.status === 'analise').length;
	return abertos.length ? `${abertos.length} em aberto${analise ? ` (${analise} em análise)` : ''}` : 'nada em aberto';
}
/** Para o painel da gestão. */
export const somaAberta = (tipo: TipoDePremio) => {
	const l = premios().premios.filter((p) => p.tipo === tipo && cabe(p, 'abertos'));
	return { n: l.length, analise: l.filter((p) => p.status === 'analise').length, valor: l.reduce((s, p) => s + (p.valor ?? 0), 0) };
};
