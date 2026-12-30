import {
	InteractionContextType,
	SlashCommandBuilder,
	type ChatInputCommandInteraction,
} from 'discord.js';
import { painelIcones } from '../anuncio/painel';
import { telaInicial } from '../anuncio/comando';
import { painelAutomacoes } from '../automacoes/hub';
import { configAtual, painelBoasVindas } from '../boas-vindas/comando';
import { painelCustomizar } from '../customizar/comando';
import { abrirFormulario } from '../dm/comando';
import { painelEmails } from '../emails/painel';
import { painelEncomendas } from '../encomendas/painel';
import { painelEstoque } from '../estoque/comando';
import { painelIdentificacao } from '../identificacao/painel';
import { painelRestock } from '../restock/painel';
import { painelStreamings } from '../streamings/painel';
import { painelPedidos } from '../pedidos/painel';
import { painelDeEntrada } from '../premios/painel';
import { painelProdutos } from '../loja/painel';
import { funcoesLiberadas, painelSemPermissao, podeUsar } from '../permissoes';
import { painelKiro } from '../kiro/painel';
import { painelAuth } from '../auth/painel';
import { painelDasFilas } from '../filas/acompanhar';
import { DECORACOES } from '../filas/decoracoes';
import { IMPULSOS } from '../filas/impulsos';
import { NITRO } from '../filas/nitro';
import { painelDosAjustes } from '../filas/painel';
import { painelOlho } from '../olho/painel';
import { painelEsgotados } from '../esgotados/painel';
import { painelPresentes } from '../presentes/painel';
import { painelEntregues } from '../entregues/painel';
import { painelAfiliados } from '../afiliados/painel';
import { painelSaques } from '../afiliados/saques-painel';
import { painelNiveisDeClientes } from '../niveis/painel';
import { painelRobux } from '../robux/painel';
import { painelProtecao } from '../protecao/hub';
import { painelLeiloes } from '../leilao/comando';
import { painelSolicitacoes } from '../solicitacoes/painel';
import { painelSorteios } from '../sorteios/comando';
import { painelTickets } from '../tickets/comando';
import { painelPontos } from '../pontos/painel';
import { abrirTemaNaPrimeiraVez } from '../tema/painel';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, mostrar, type Componente, type Interacao, type Painel } from '../util/ui';
import { painelConfiguracoes, tratarConfiguracoes, areasDaPessoa } from './configuracoes';
import { ID_PAINEL } from './ids';
import { DESTINOS, painelPrincipal, podeAbrir, type Destino } from './painel';

export const data = new SlashCommandBuilder()
	.setName('painel')
	.setDescription('Abre o painel de controle do bot, com todas as funções')
	.setContexts(InteractionContextType.Guild);

/** O painel confere sozinho o que cada pessoa pode usar (cada botão tem a sua permissão). */
export const funcao = null;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	if (!funcoesLiberadas(i.member, i.memberPermissions).length) return i.reply({ ...painelSemPermissao(), flags: FLAGS_PAINEL_NOVO });
	// No primeiro /painel, o dono escolhe o tema da loja antes (e depois conecta a loja)
	if (await abrirTemaNaPrimeiraVez(i)) return;
	await i.reply({ ...painelPrincipal(i.member, i.memberPermissions), flags: FLAGS_PAINEL_NOVO });
}

/** Botões do painel ("painel:") e das configurações ("cfg:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('painel:')) {
		if (!i.isModalSubmit()) await tratarPainel(i);
		return true;
	}
	if (!i.customId.startsWith('cfg:')) return false;
	// Um botão (ou formulário) das telas antigas: abre as Configurações de agora
	if (i.isModalSubmit() ? i.isFromMessage() : !(await tratarConfiguracoes(i))) await mostrar(i, painelConfiguracoes(i.member, i.memberPermissions));
	return true;
}

async function tratarPainel(i: Componente) {
	if (i.customId === ID_PAINEL.inicio) {
		if (!funcoesLiberadas(i.member, i.memberPermissions).length) return i.reply({ ...painelSemPermissao(), flags: FLAGS_PAINEL_NOVO });
		// attachments: [] tira anexos antigos; o banner vai de novo em files (fica um só)
		return i.update({ ...painelPrincipal(i.member, i.memberPermissions), attachments: [], flags: FLAGS_PAINEL });
	}
	const destino = i.customId.split(':')[2] as Destino;
	if (!Object.hasOwn(DESTINOS, destino)) return;
	if (!podeAbrir(i.member, destino, i.memberPermissions)) {
		return i.reply({ ...painelSemPermissao(DESTINOS[destino]?.[0]), flags: FLAGS_PAINEL_NOVO });
	}
	// Saindo do painel principal: tira o banner (ele é um anexo da mensagem)
	const trocar = (p: Painel) => i.update({ ...p, attachments: [], flags: FLAGS_PAINEL });
	switch (destino) {
		case 'anuncios':
			return trocar(telaInicial(i.guild, i.member));
		case 'automacoes':
			return trocar(painelAutomacoes(i.member, i.memberPermissions));
		case 'boas_vindas':
			return trocar(painelBoasVindas(configAtual(i.guildId), i.guild));
		case 'dm':
			if (!i.isButton()) return;
			return abrirFormulario(i);
		case 'sorteios':
			return trocar(painelSorteios(i.guild));
		case 'leiloes':
			return trocar(painelLeiloes(i.guild));
		case 'estoque':
			return trocar(painelEstoque(i.guild));
		case 'produtos':
			return trocar(painelProdutos(i.guild));
		case 'tickets':
			return trocar(painelTickets(i.guild));
		case 'pontos':
			return trocar(painelPontos(i.guild));
		case 'protecao':
			return trocar(painelProtecao(i.guild));
		case 'customizar':
			return trocar(painelCustomizar(i.guild));
		case 'kiro':
			return trocar(painelKiro(i.member));
		case 'auth':
			return trocar(painelAuth(i.member));
		case 'nitro':
			return trocar(painelDosAjustes(NITRO, i.member));
		case 'decoracoes':
			return trocar(painelDosAjustes(DECORACOES, i.member));
		case 'impulsos':
			return trocar(painelDosAjustes(IMPULSOS, i.member));
		case 'filas':
			return trocar(painelDasFilas(i.member));
		case 'icones':
			return trocar(painelIcones({ voltar: true }));
		case 'configuracoes':
			if (podeUsar(i.member, 'configuracoes', i.memberPermissions)) return trocar(painelConfiguracoes(i.member, i.memberPermissions));
			// Quem cuida de mais de um módulo (ou do depois da compra, que tem duas telas) escolhe qual abrir
			if (areasDaPessoa(i.member, i.memberPermissions) > 1 || podeUsar(i.member, 'posvenda', i.memberPermissions)) return trocar(painelConfiguracoes(i.member, i.memberPermissions));
			if (podeUsar(i.member, 'emails', i.memberPermissions)) return trocar(painelEmails(i.member));
			if (podeUsar(i.member, 'encomendas', i.memberPermissions)) return trocar(painelEncomendas(i.member));
			if (podeUsar(i.member, 'pedidos', i.memberPermissions)) return trocar(painelPedidos(i.member));
			if (podeUsar(i.member, 'identificacao', i.memberPermissions)) return trocar(painelIdentificacao(i.member));
			if (podeUsar(i.member, 'restock', i.memberPermissions)) return trocar(painelRestock(i.member));
			if (podeUsar(i.member, 'streamings', i.memberPermissions)) return trocar(painelStreamings(i.member));
			if (podeUsar(i.member, 'presentes', i.memberPermissions)) return trocar(painelPresentes(i.member));
			if (podeUsar(i.member, 'esgotados', i.memberPermissions)) return trocar(painelEsgotados(i.member));
			if (podeUsar(i.member, 'robux', i.memberPermissions)) return trocar(painelRobux(i.member));
			if (podeUsar(i.member, 'afiliados', i.memberPermissions)) return trocar(painelAfiliados(i.member));
			if (podeUsar(i.member, 'saques', i.memberPermissions)) return trocar(painelSaques(i.member));
			if (podeUsar(i.member, 'niveis', i.memberPermissions)) return trocar(painelNiveisDeClientes(i.member));
			if (podeUsar(i.member, 'entregues', i.memberPermissions)) return trocar(await painelEntregues(i.member));
			if (podeUsar(i.member, 'olho', i.memberPermissions)) return trocar(painelOlho(i.member));
			return trocar(podeUsar(i.member, 'solicitacoes', i.memberPermissions) ? painelSolicitacoes(i.member) : painelDeEntrada(i.member));
	}
}
