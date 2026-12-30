import { escapeMarkdown, type GuildMember, type PermissionsBitField } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { ID_RDN } from '../clientes/ids';
import { resumoDaIntegracao } from '../clientes/painel';
import { CORES_DO_TEMA, icone, lerTemaDosIcones, type NomeIcone } from '../emojis';
import { ID_EML } from '../emails/ids';
import { resumoDosEmails } from '../emails/painel';
import { ID_ENC } from '../encomendas/ids';
import { resumoDasEncomendas } from '../encomendas/painel';
import { NOME_DE_QUEM_ENTREGA, quemEntrega, tratarQuemEntrega } from '../entregas/comando';
import { ID_IDC } from '../identificacao/ids';
import { resumoDaIdentificacao } from '../identificacao/painel';
import { ID_PLJ } from '../pedidos/ids';
import { resumoDosPedidos } from '../pedidos/painel';
import { ID_PRM, ID_PRP } from '../premios/ids';
import { resumoDosPremios } from '../premios/pagamentos';
import { ID_EDM, ID_FBK } from '../posvenda/ids';
import { resumoDasEntregas } from '../posvenda/painel-entregas';
import { resumoDoFeedback } from '../posvenda/painel-feedback';
import { ID_RST } from '../restock/ids';
import { resumoDoRestock } from '../restock/painel';
import { falhasDasFerramentas } from '../kiro/registro';
import { ID_ODD } from '../olho/ids';
import { resumoDoOlho } from '../olho/painel';
import { ID_ESG } from '../esgotados/ids';
import { resumoDosEsgotados } from '../esgotados/painel';
import { ID_PRS } from '../presentes/ids';
import { resumoDosPresentes } from '../presentes/painel';
import { ID_ENT } from '../entregues/ids';
import { resumoDosEntregues } from '../entregues/painel';
import { ID_AFL, ID_SAQ } from '../afiliados/ids';
import { resumoDosAfiliados } from '../afiliados/painel';
import { ID_NIV } from '../niveis/ids';
import { resumoDosNiveis } from '../niveis/painel';
import { ID_RBX } from '../robux/ids';
import { resumoDoRobux } from '../robux/painel';
import { ID_STM } from '../streamings/ids';
import { resumoDosStreamings } from '../streamings/painel';
import { estado } from '../estado';
import { ID_LOG } from '../logs/ids';
import { resumoDosLogs } from '../logs/painel';
import { podeUsar, type Funcao } from '../permissoes';
import { dependenciasDe, diagnosticar, type DiagnosticoDoModulo, type TipoDeDependencia } from '../registro/conferir';
import { falhasDoRegistro, modulosDeclarados, type ModuloDeclarado } from '../registro/registro';
import { ID_SLC } from '../solicitacoes/ids';
import { resumoDasSolicitacoes } from '../solicitacoes/painel';
import { ID_TEMA } from '../tema/ids';
import { resumoTickets } from '../tickets/comando';
import { nomeDoFuso } from '../util/tempo';
import { plural } from '../util/texto';
import {
	botao,
	container,
	linha,
	maiuscula,
	mostrar,
	painel,
	separador,
	texto,
	trecho,
	type Componente,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { tratarCargosECanais } from './cargos-canais';
import { tratarFuso } from './fuso';
import { ID_CFG, ID_PAINEL } from './ids';

/**
 * Configurações (/painel → Configurações): a entrada e o Diagnóstico, montados com o que cada módulo
 * declara no registro (src/registro). As telas de Cargos e de Canais ficam em cargos-canais.ts.
 */

type Permissoes = Readonly<PermissionsBitField>;

/** Quanto texto cabe nas listas, com folga para o limite de 4.000 caracteres do Discord. */
const MAX_TEXTO = 3300;


const podeVer = (member: GuildMember, permissoes: Permissoes) => (m: ModuloDeclarado) => podeUsar(member, m.funcao, permissoes);
const contarProblemas = (d: DiagnosticoDoModulo[]) => d.reduce((n, x) => n + x.problemas.length, 0) + (problemaAoSalvar() ? 1 : 0) + estado.servicosParados.length + falhasDoRegistro().length + falhasDasFerramentas().length;

/** Quantos problemas dos módulos o Diagnóstico mostra a essa pessoa (os do bot inteiro já aparecem no painel principal). */
export const problemasDosModulos = (member: GuildMember, permissoes: Permissoes) => diagnosticar(member.guild, podeVer(member, permissoes)).reduce((n, d) => n + d.problemas.length, 0);

// ---------- Início ----------

interface ItemDasConfiguracoes {
	id: string;
	emoji: NomeIcone;
	/** O nome do botão; `rotulo` é o do texto, quando é diferente. */
	nome: string;
	rotulo?: string;
	situacao: () => string;
	ajuda?: string;
	pode: boolean;
}

export function painelConfiguracoes(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const diagnostico = diagnosticar(guild, podeVer(member, permissoes));
	const problemas = contarProblemas(diagnostico);
	const contar = (tipo: TipoDeDependencia) => {
		let escolhidos = 0;
		let total = 0;
		for (const m of modulosDeclarados()) {
			const { itens } = dependenciasDe(guild, m, tipo);
			total += itens.length;
			escolhidos += itens.filter((d) => d.ids.length).length;
		}
		return `${escolhidos} de ${total} ${escolhidos === 1 ? 'escolhido' : 'escolhidos'}`;
	};
	const libera = (f: Funcao) => podeUsar(member, f, permissoes);
	const geral = libera('configuracoes');
	const grupos: { nome: string; itens: ItemDasConfiguracoes[] }[] = [
		{
			nome: 'Geral',
			itens: [
				{ id: ID_CFG.cargos, emoji: 'cargo', nome: 'Cargos', rotulo: 'Cargos e permissões', situacao: () => contar('cargos'), ajuda: 'Quem usa o bot, quem atende e os cargos que eu dou ou marco.', pode: geral },
				{ id: ID_CFG.canais, emoji: 'canal', nome: 'Canais', situacao: () => contar('canais'), ajuda: 'Onde cada módulo posta, avisa e atende.', pode: geral },
				{ id: ID_LOG.abrir, emoji: 'logs', nome: 'Registros', rotulo: 'Registros (logs)', situacao: () => resumoDosLogs(guild), ajuda: 'O que eu registro, em qual canal, e o que fica desligado.', pode: geral },
				{ id: ID_TEMA.abrir, emoji: 'aparencia', nome: 'Tema da loja', situacao: () => `cor dos ícones: ${CORES_DO_TEMA[lerTemaDosIcones().cor].nome}`, pode: geral },
				{ id: ID_CFG.fuso, emoji: 'relogio', nome: 'Fuso horário', situacao: () => nomeDoFuso(), pode: geral },
			],
		},
		{
			nome: 'Atendimento',
			itens: [
				{ id: `${ID_PAINEL.ir}:tickets`, emoji: 'ticket', nome: 'Tickets', situacao: () => resumoTickets(guild), pode: libera('tickets') },
				{ id: ID_IDC.inicio, emoji: 'carrinho', nome: 'Sistema de Compras', situacao: () => resumoDaIdentificacao(guild.id), ajuda: 'No ticket, o cliente confirma o e-mail e escolhe a compra; a equipe vê o pedido e a entrega.', pode: libera('identificacao') },
				{ id: ID_RDN.inicio, emoji: 'verificado', nome: 'Rei dos Nitros', rotulo: 'Integração com a Rei dos Nitros', situacao: () => resumoDaIntegracao(guild.id), ajuda: 'Reconhece o cliente pelo Discord ligado à conta do site.', pode: libera('identificacao') },
				{ id: ID_SLC.inicio, emoji: 'escudo', nome: 'Reembolsos e garantias', situacao: () => resumoDasSolicitacoes(guild.id), ajuda: 'A IA confere os termos e a compra no ticket e chama os responsáveis.', pode: libera('solicitacoes') },
				{ id: ID_EML.inicio, emoji: 'email', nome: 'E-mails', rotulo: 'Gerenciamento de e-mails', situacao: () => resumoDosEmails(guild.id), ajuda: 'As caixas autorizadas e os códigos de verificação dos clientes.', pode: libera('emails') },
			],
		},
		{
			nome: 'Compras e entregas',
			itens: [
				{ id: ID_PLJ.inicio, emoji: 'loja', nome: 'Pedidos do site', situacao: () => resumoDosPedidos(guild.id), ajuda: 'Robux, Gamepass, Roleta e Raspadinha: os avisos, os status e os tickets.', pode: libera('pedidos') },
				{ id: ID_ENT.inicio, emoji: 'pacote', nome: 'Central de entregas', situacao: () => resumoDosEntregues(guild.id), ajuda: 'O registro de cada entrega e a publicação no tópico do produto.', pode: libera('entregues') },
				{ id: ID_ENC.inicio, emoji: 'pedido', nome: 'Encomendas', rotulo: 'Encomendas do site', situacao: () => resumoDasEncomendas(guild.id), ajuda: 'Os pedidos do formulário Sob encomenda.', pode: libera('encomendas') },
				{ id: libera('premios') ? ID_PRM.inicio : `${ID_PRP.lista}:pix:todos:0`, emoji: 'presente', nome: 'Prêmios', situacao: () => resumoDosPremios(guild.id), ajuda: 'Raspadinha Pix e Roleta Robux: chaves premiadas, pagamentos e entregas.', pode: libera('premios') || libera('premios_pagamentos') },
				{ id: ID_CFG.entregas, emoji: 'entrega', nome: 'Entregas', rotulo: 'Entregas (/entregar)', situacao: () => `quem usa: ${NOME_DE_QUEM_ENTREGA[quemEntrega(guild.id)]}`, pode: geral },
			],
		},
		{
			nome: 'Sistemas automatizados',
			itens: [
				{ id: ID_RST.inicio, emoji: 'reestoque', nome: 'Restock', rotulo: 'Notificações de restock', situacao: () => resumoDoRestock(guild.id), ajuda: 'A DM para quem tocou em AVISAR QUANDO VOLTAR no site.', pode: libera('restock') },
				{ id: ID_EDM.inicio, emoji: 'entrega', nome: 'Sistema de Entregas', situacao: () => resumoDasEntregas(guild), ajuda: 'O produto na DM de quem comprou, assim que o site libera.', pode: libera('posvenda') },
				{ id: ID_FBK.inicio, emoji: 'feedback', nome: 'Sistema de Feedback', situacao: () => resumoDoFeedback(guild), ajuda: 'O pedido de avaliação na DM, com lembretes até o cliente avaliar.', pode: libera('posvenda') },
				{ id: ID_STM.inicio, emoji: 'calendario', nome: 'Streamings', rotulo: 'Administração de streamings', situacao: () => resumoDosStreamings(guild.id), ajuda: 'O prazo de cada assinatura e a DM nos últimos 7 dias.', pode: libera('streamings') },
				{ id: ID_PRS.inicio, emoji: 'presente', nome: 'Presentes', rotulo: 'Logs de presentes', situacao: () => resumoDosPresentes(guild.id), ajuda: 'Cada presente criado ou resgatado no site, no canal privado.', pode: libera('presentes') },
				{ id: ID_RBX.inicio, emoji: 'moedas', nome: 'Compras de Robux', situacao: () => resumoDoRobux(guild), ajuda: 'Cada compra aprovada no site, com a skin do cliente no Roblox.', pode: libera('robux') },
				{ id: libera('afiliados') ? ID_AFL.inicio : ID_SAQ.inicio, emoji: 'trofeu', nome: 'Afiliados', situacao: () => resumoDosAfiliados(guild), ajuda: 'A DM de cada venda, o perfil em imagem, os cargos e os saques.', pode: libera('afiliados') || libera('saques') },
				{ id: ID_NIV.inicio, emoji: 'diamante', nome: 'Níveis de clientes', situacao: () => resumoDosNiveis(guild), ajuda: 'Os sete cargos por total gasto, e o /perfil em imagem.', pode: libera('niveis') },
				{ id: `${ID_PAINEL.ir}:automacoes`, emoji: 'automacao', nome: 'Automações', situacao: () => 'mensagens automáticas, Lock-Unlock, feedbacks, convites e DM', pode: libera('automacoes') || libera('automaticas') },
				{ id: `${ID_PAINEL.ir}:protecao`, emoji: 'escudo', nome: 'Proteção', situacao: () => 'moderação, Anti-Raid e backup', pode: libera('protecao') },
			],
		},
	];
	const topo = [`## ${icone('configuracoes')} Configurações`, `${icone('seta')} O que precisa configurar?`];
	if (aviso) topo.push(aviso);
	// No topo, junto do título: a tela está perto do limite de componentes do Discord
	if (geral) topo.push(`${icone(problemas ? 'aviso' : 'sucesso')} **Diagnóstico** · ${problemas ? `${plural(problemas, 'coisa precisa', 'coisas precisam')} de atenção` : 'tudo certo'}`);
	const olho = libera('olho');
	if (olho) topo.push(`${icone('olho')} **Olho de Deus** · ${resumoDoOlho(guild.id)}`);
	const esgotados = libera('esgotados');
	if (esgotados) topo.push(`${icone('estoque')} **Estoque esgotado** · ${resumoDosEsgotados(guild.id)}`);
	const itens: ItemDoContainer[] = [];
	for (const g of grupos) {
		// Quem só cuida de alguns módulos vê só os dele
		const daPessoa = geral ? g.itens : g.itens.filter((x) => x.pode);
		if (!daPessoa.length) continue;
		// O título vai junto do primeiro grupo, pelo mesmo motivo
		itens.push(
			texto([...(itens.length ? [] : topo), `### ${g.nome}`, ...daPessoa.map((x) => `${icone(x.emoji)} **${x.rotulo ?? x.nome}** · ${x.situacao()}${x.ajuda ? `\n-# ${x.ajuda}` : ''}`)].join('\n')),
			...[daPessoa.slice(0, 5), daPessoa.slice(5)].filter((dela) => dela.length).map((dela) => linha(...dela.map((x) => botao(x.id, x.nome, { emoji: icone(x.emoji), desativado: !x.pode })))),
		);
	}
	const fim = [botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })];
	if (geral) fim.push(botao(ID_CFG.diagnostico, 'Diagnóstico', { emoji: icone(problemas ? 'aviso' : 'sucesso') }));
	if (olho) fim.push(botao(ID_ODD.inicio, 'Olho de Deus', { emoji: icone('olho') }));
	if (esgotados) fim.push(botao(ID_ESG.inicio, 'Estoque esgotado', { emoji: icone('estoque') }));
	return painel(container(itens), linha(...fim));
}

/**
 * Quem não tem as Configurações, mas cuida de módulos que ficam nelas: com um só, abre direto nele; com mais de um,
 * escolhe qual. Devolve quantos são.
 */
export const areasDaPessoa = (member: GuildMember, permissoes: Permissoes): number =>
	(['emails', 'encomendas', 'pedidos', 'identificacao', 'restock', 'posvenda', 'streamings', 'presentes', 'esgotados', 'robux', 'niveis', 'entregues', 'olho', 'solicitacoes'] as const).filter((f) => podeUsar(member, f, permissoes)).length +
	(podeUsar(member, 'premios', permissoes) || podeUsar(member, 'premios_pagamentos', permissoes) ? 1 : 0) +
	(podeUsar(member, 'afiliados', permissoes) || podeUsar(member, 'saques', permissoes) ? 1 : 0);

// ---------- Diagnóstico ----------

/** O que vale para o bot inteiro e não está em nenhum módulo. */
function problemasDoBot(): string[] {
	const linhas: string[] = [];
	const disco = problemaAoSalvar();
	if (disco) linhas.push(`**Dados:** não consigo gravar desde <t:${Math.floor(disco.desde / 1000)}:t> (${escapeMarkdown(disco.motivo)}). Veja se o disco da hospedagem está cheio.`);
	for (const s of estado.servicosParados) linhas.push(`**${s.nome}:** esse serviço não ligou (${trecho(s.motivo, 120)}). Me reinicie; se continuar, veja o log da hospedagem.`);
	for (const f of falhasDoRegistro()) linhas.push(`**Módulo "${f.pasta}":** não carregou as configurações (${trecho(f.motivo, 120)}).`);
	for (const f of falhasDasFerramentas()) linhas.push(`**Ferramentas de "${f.pasta}":** o Kiro não carregou (${trecho(f.motivo, 120)}).`);
	return linhas;
}

export function painelDiagnostico(member: GuildMember, permissoes: Permissoes): Painel {
	const guild = member.guild;
	const modulos = diagnosticar(guild, podeVer(member, permissoes));
	const total = contarProblemas(modulos);
	const certos = modulos.reduce((n, m) => n + m.certos, 0);
	const linhas: string[] = [];
	const doBot = problemasDoBot();
	if (doBot.length) linhas.push(`${icone('automacao')} **Bot**`, ...doBot.map((l) => `-# ${icone('aviso')} ${l}`));
	for (const { modulo, problemas } of modulos) {
		if (!problemas.length) continue;
		linhas.push(`${icone(modulo.emoji)} **${modulo.nome}**`, ...problemas.map((x) => `-# ${icone('aviso')} ${x.onde ? `**${trecho(x.onde, 60)}:** ` : ''}${x.onde ? x.motivo : maiuscula(x.motivo)}.`));
	}
	let mostradas = linhas.length;
	while (linhas.slice(0, mostradas).join('\n').length > MAX_TEXTO) mostradas--;
	if (mostradas < linhas.length) linhas.splice(mostradas, linhas.length, `-# …e mais. Resolva estes e toque em **Conferir de novo**.`);
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone(total ? 'aviso' : 'sucesso')} Diagnóstico`,
				`-# Conferi agora (<t:${Math.floor(Date.now() / 1000)}:T>) os cargos, os canais, as permissões e o que cada módulo precisa para funcionar.`,
				total ? `${plural(total, 'coisa precisa', 'coisas precisam')} de atenção · ${plural(certos, 'cargo ou canal certo', 'cargos e canais certos')}.` : `Tudo certo: ${plural(certos, 'cargo ou canal conferido', 'cargos e canais conferidos')}.`,
			].join('\n'),
		),
	];
	if (linhas.length) itens.push(separador(), texto(linhas.join('\n')));
	return painel(
		container(itens),
		linha(
			botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_CFG.diagnostico, 'Conferir de novo', { emoji: icone('repetir') }),
			botao(ID_CFG.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') }),
		),
	);
}

// ---------- Interações ----------

/** Botões e menus das Configurações ("cfg:"). Devolve false para um botão que não existe mais. */
export async function tratarConfiguracoes(i: Componente): Promise<boolean> {
	if (i.customId === ID_CFG.inicio) await mostrar(i, painelConfiguracoes(i.member, i.memberPermissions));
	else if (i.customId === ID_CFG.diagnostico) await mostrar(i, painelDiagnostico(i.member, i.memberPermissions));
	else if (i.customId === ID_CFG.entregas || i.customId === ID_CFG.quemEntrega) await tratarQuemEntrega(i);
	else if (i.customId === ID_CFG.fuso || i.customId === ID_CFG.escolherFuso) await tratarFuso(i);
	else return tratarCargosECanais(i);
	return true;
}
