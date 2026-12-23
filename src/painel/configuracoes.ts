import { escapeMarkdown, type GuildMember, type PermissionsBitField } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { CORES_DO_TEMA, icone, lerTemaDosIcones } from '../emojis';
import { ID_EML } from '../emails/ids';
import { resumoDosEmails } from '../emails/painel';
import { ID_ENC } from '../encomendas/ids';
import { resumoDasEncomendas } from '../encomendas/painel';
import { ID_IDC } from '../identificacao/ids';
import { resumoDaIdentificacao } from '../identificacao/painel';
import { ID_PLJ } from '../pedidos/ids';
import { resumoDosPedidos } from '../pedidos/painel';
import { ID_PRM } from '../premios/ids';
import { resumoDosPremios } from '../premios/pagamentos';
import { estado } from '../estado';
import { ID_LOG } from '../logs/ids';
import { resumoDosLogs } from '../logs/painel';
import { podeUsar } from '../permissoes';
import { dependenciasDe, diagnosticar, type DiagnosticoDoModulo, type TipoDeDependencia } from '../registro/conferir';
import { falhasDoRegistro, modulosDeclarados, type ModuloDeclarado } from '../registro/registro';
import { ID_SLC } from '../solicitacoes/ids';
import { resumoDasSolicitacoes } from '../solicitacoes/painel';
import { ID_TEMA } from '../tema/ids';
import { nomeDoFuso } from '../util/tempo';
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

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const podeVer = (member: GuildMember, permissoes: Permissoes) => (m: ModuloDeclarado) => podeUsar(member, m.funcao, permissoes);
const contarProblemas = (d: DiagnosticoDoModulo[]) => d.reduce((n, x) => n + x.problemas.length, 0) + (problemaAoSalvar() ? 1 : 0) + estado.servicosParados.length + falhasDoRegistro().length;

/** Quantos problemas dos módulos o Diagnóstico mostra a essa pessoa (os do bot inteiro já aparecem no painel principal). */
export const problemasDosModulos = (member: GuildMember, permissoes: Permissoes) => diagnosticar(member.guild, podeVer(member, permissoes)).reduce((n, d) => n + d.problemas.length, 0);

// ---------- Início ----------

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
	const topo = [`## ${icone('configuracoes')} Configurações`, `${icone('seta')} O que precisa configurar?`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('cargo')} **Cargos** · ${contar('cargos')}\n-# Quem usa o bot, quem atende e os cargos que eu dou ou marco, de todos os módulos.`,
		`${icone('canal')} **Canais** · ${contar('canais')}\n-# Onde cada módulo posta, avisa e atende.`,
		`${icone('logs')} **Registros (logs)** · ${resumoDosLogs(guild)}\n-# O que eu registro, em qual canal, e o que fica desligado.`,
		`${icone('email')} **Gerenciamento de e-mails** · ${resumoDosEmails(guild.id)}\n-# As caixas autorizadas e os códigos de verificação dos clientes.`,
		`${icone('pedido')} **Encomendas do site** · ${resumoDasEncomendas(guild.id)}\n-# Os pedidos do formulário Sob encomenda, avisados no canal da equipe.`,
		`${icone('loja')} **Pedidos do site** · ${resumoDosPedidos(guild.id)}\n-# Robux, Gamepass, Roleta e Raspadinha: os avisos nos canais, os status e os tickets.`,
		`${icone('carrinho')} **Sistema de Compras** · ${resumoDaIdentificacao(guild.id)}\n-# Nos tickets, o cliente confirma o e-mail e escolhe a compra; a equipe vê o pedido e a entrega.`,
		`${icone('escudo')} **Reembolsos e garantias** · ${resumoDasSolicitacoes(guild.id)}\n-# A IA confere os termos e a compra no ticket e chama os responsáveis.`,
		`${icone('presente')} **Prêmios** · ${resumoDosPremios(guild.id)}\n-# Raspadinha Pix e Roleta Robux: estoque de chaves premiadas, pagamentos e entregas.`,
		`${icone('aparencia')} **Tema da loja** · cor dos ícones: ${CORES_DO_TEMA[lerTemaDosIcones().cor].nome}`,
		`${icone(problemas ? 'aviso' : 'sucesso')} **Diagnóstico** · ${problemas ? `${plural(problemas, 'coisa precisa', 'coisas precisam')} de atenção` : 'tudo certo'}`,
		`${icone('relogio')} **Fuso horário** · ${nomeDoFuso()}`,
	];
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n'))]),
		linha(
			botao(ID_CFG.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') }),
			botao(ID_LOG.abrir, 'Registros', { emoji: icone('logs') }),
			botao(ID_TEMA.abrir, 'Tema da loja', { emoji: icone('aparencia') }),
			botao(ID_CFG.diagnostico, 'Diagnóstico', { emoji: icone(problemas ? 'aviso' : 'sucesso') }),
		),
		linha(
			botao(ID_EML.inicio, 'E-mails', { emoji: icone('email'), desativado: !podeUsar(member, 'emails', permissoes) }),
			botao(ID_ENC.inicio, 'Encomendas', { emoji: icone('pedido'), desativado: !podeUsar(member, 'encomendas', permissoes) }),
			botao(ID_PLJ.inicio, 'Pedidos do site', { emoji: icone('loja'), desativado: !podeUsar(member, 'pedidos', permissoes) }),
			botao(ID_PRM.inicio, 'Prêmios', { emoji: icone('presente'), desativado: !podeUsar(member, 'premios', permissoes) }),
			botao(ID_IDC.inicio, 'Sistema de Compras', { emoji: icone('carrinho'), desativado: !podeUsar(member, 'identificacao', permissoes) }),
		),
		linha(botao(ID_SLC.inicio, 'Reembolsos e garantias', { emoji: icone('escudo'), desativado: !podeUsar(member, 'solicitacoes', permissoes) }), botao(ID_CFG.fuso, 'Fuso horário', { emoji: icone('relogio') }), botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Diagnóstico ----------

/** O que vale para o bot inteiro e não está em nenhum módulo. */
function problemasDoBot(): string[] {
	const linhas: string[] = [];
	const disco = problemaAoSalvar();
	if (disco) linhas.push(`**Dados:** não consigo gravar desde <t:${Math.floor(disco.desde / 1000)}:t> (${escapeMarkdown(disco.motivo)}). Veja se o disco da hospedagem está cheio.`);
	for (const s of estado.servicosParados) linhas.push(`**${s.nome}:** esse serviço não ligou (${trecho(s.motivo, 120)}). Me reinicie; se continuar, veja o log da hospedagem.`);
	for (const f of falhasDoRegistro()) linhas.push(`**Módulo "${f.pasta}":** não carregou as configurações (${trecho(f.motivo, 120)}).`);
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
	else if (i.customId === ID_CFG.fuso || i.customId === ID_CFG.escolherFuso) await tratarFuso(i);
	else return tratarCargosECanais(i);
	return true;
}
