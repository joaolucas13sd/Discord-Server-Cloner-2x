import type { Client } from 'discord.js';
import { iniciarAgendador, pararAgendador } from './agendamentos/agendador';
import { retomarFilaDaDm } from './automacoes/enviar-dm';
import { iniciarLock, pararLock } from './automacoes/lock';
import { conferirSegundoBotDoEnv } from './automacoes/segundo-bot';
import { iniciarAuth, pararAuth } from './auth/iniciar';
import { iniciarAvaliacoes, pararAvaliacoes } from './avaliacoes/canal';
import { iniciarBackups, pararBackups } from './backup/monitor';
import { pararExclusoes, retomarExclusoes } from './boas-vindas/evento';
import { iniciarCargoDeCliente, pararCargoDeCliente } from './clientes/cargo-rodada';
import { iniciarCompras, pararCompras } from './compras/canal';
import { entrarNasCalls, pararCall } from './customizar/call';
import { iniciarStatus, pararStatus } from './customizar/comando';
import { pararCodigosNaTela, retomarCodigosNaTela } from './emails/conversa';
import { iniciarEmails, pararEmails } from './emails/monitor';
import { iniciarEncomendas, pararEncomendas } from './encomendas/canal';
import { estado } from './estado';
import { iniciarHistorico, pararHistorico } from './historico/importar';
import { iniciarPermanentes, pararPermanentes } from './permanentes/servico';
import { iniciarBase, pararBase } from './ia/conhecimento';
import { iniciarGroq, pararGroq } from './ia/groq';
import { iniciarKiro } from './kiro/canal';
import { iniciarLeiloes, pararLeiloes } from './leilao/leiloeiro';
import { iniciarAlteracoes, pararAlteracoes } from './logs/alteracoes';
import { iniciarAtualizacoes, pararAtualizacoes } from './loja/atualizacoes';
import { iniciarDivulgacao, pararDivulgacao } from './loja/divulgacao';
import { iniciarJogosNoTempo, pararJogosNoTempo } from './loja/jogos-tempo';
import { iniciarProdutos, pararProdutos } from './loja/produtos';
import { iniciarFila as iniciarFilaDeEntrega, pararFila as pararFilaDeEntrega } from './filas/rodada';
import { iniciarDonos, pararDonos } from './filas/donos';
import { FILAS } from './filas/todas';
import { ligarDosTickets } from './identificacao/entrega';
import { iniciarOlho, pararOlho } from './olho/canal';
import { declararInventario } from './olho/inventario';
import { iniciarPedidos, pararPedidos } from './pedidos/leitura';
import { iniciarPontos, pararPontos } from './pontos/iniciar';
import { iniciarEsgotados, pararEsgotados } from './esgotados/motor';
import { iniciarPresentes, pararPresentes } from './presentes/canal';
import { iniciarEntregues, pararEntregues } from './entregues/motor';
import { iniciarAfiliados, pararAfiliados } from './afiliados/motor';
import { iniciarNiveis, pararNiveis } from './niveis/motor';
import { iniciarRobux, pararRobux } from './robux/canal';
import { iniciarPremios, pararPremios } from './premios/loja';
import { iniciarPosVenda, pararPosVenda } from './posvenda/rodada';
import { iniciarRestock, pararRestock } from './restock/envio';
import { iniciarInscricoes, pararInscricoes } from './restock/inscricoes';
import { iniciarFila, pararFila } from './site/fila';
import { iniciarSolicitacoes, pararSolicitacoes } from './solicitacoes/caso';
import { iniciarSorteioDiario, pararSorteioDiario } from './sorteios/diario';
import { iniciarValidacao, pararValidacao } from './sorteios/validacao-motor';
import { iniciarSorteador, pararSorteador } from './sorteios/sorteador';
import { iniciarStreamings, pararStreamings } from './streamings/rodada';
import { iniciarRelogioDosTickets, pararRelogioDosTickets } from './tickets/atendimento';
import { iaEmUso } from './tickets/eventos';
import { iniciarRegistrosDasVendas, pararRegistrosDasVendas } from './vendas/registros';
import { emArea, esquecerTarefas } from './util/acompanhar';
import { iniciarVendas, pararVendas } from './vendas/vendas';

/**
 * O que o bot faz sozinho enquanto está ligado (relógios, leituras da loja, status...). Cada serviço
 * liga e desliga por conta própria: se um falhar, os outros continuam, e o painel mostra qual parou.
 * Módulo novo com relógio: é só pôr aqui.
 */
interface Servico {
	nome: string;
	/** O módulo dele (src/<pasta>/dependencias.ts): um erro aqui conta para esse módulo no Olho de Deus. */
	modulo?: string;
	iniciar(c: Client<true>): unknown;
	parar?(): void;
}

const SERVICOS: readonly Servico[] = [
	// Primeiro: o que os outros mudarem já é acompanhado
	{ nome: 'Registro de alterações', modulo: 'alteracoes', iniciar: iniciarAlteracoes, parar: pararAlteracoes },
	{ nome: 'Boas-vindas', modulo: 'boas_vindas', iniciar: retomarExclusoes, parar: pararExclusoes },
	{ nome: 'Call', modulo: 'call', iniciar: (c) => entrarNasCalls(c), parar: pararCall },
	{ nome: 'Mensagens automáticas', modulo: 'automaticas', iniciar: iniciarAgendador, parar: pararAgendador },
	// Antes dos sorteios: um que acabou com o bot desligado já encontra o banco aberto
	{ nome: 'Validação de ganhadores', modulo: 'sorteios', iniciar: iniciarValidacao, parar: pararValidacao },
	{ nome: 'Sorteios', modulo: 'sorteios', iniciar: iniciarSorteador, parar: pararSorteador },
	{ nome: 'Sorteio diário', modulo: 'sorteios', iniciar: iniciarSorteioDiario, parar: pararSorteioDiario },
	{ nome: 'Leilões', modulo: 'leiloes', iniciar: iniciarLeiloes, parar: pararLeiloes },
	{ nome: 'Lock-Unlock', modulo: 'lock', iniciar: iniciarLock, parar: pararLock },
	{ nome: 'Status do bot', iniciar: iniciarStatus, parar: pararStatus },
	{ nome: 'Produtos', modulo: 'posts', iniciar: iniciarProdutos, parar: pararProdutos },
	{ nome: 'Postagem automática de jogos', modulo: 'posts', iniciar: iniciarJogosNoTempo, parar: pararJogosNoTempo },
	{ nome: 'Divulgação', modulo: 'divulgacao', iniciar: iniciarDivulgacao, parar: pararDivulgacao },
	{ nome: 'Canal de compras', modulo: 'compras', iniciar: iniciarCompras, parar: pararCompras },
	{ nome: 'Feedbacks do site', modulo: 'avaliacoes', iniciar: iniciarAvaliacoes, parar: pararAvaliacoes },
	{ nome: 'Vendas no Discord', modulo: 'vendas', iniciar: iniciarVendas, parar: pararVendas },
	{ nome: 'Cargo de cliente', modulo: 'clientes', iniciar: iniciarCargoDeCliente, parar: pararCargoDeCliente },
	{ nome: 'Registros das vendas', modulo: 'vendas', iniciar: iniciarRegistrosDasVendas, parar: pararRegistrosDasVendas },
	{ nome: 'Atualizações do site', modulo: 'atualizacoes', iniciar: iniciarAtualizacoes, parar: pararAtualizacoes },
	// Antes do backup: uma restauração que parou no meio precisa do registro das mensagens aberto
	{ nome: 'Mensagens permanentes', modulo: 'backup', iniciar: iniciarPermanentes, parar: pararPermanentes },
	{ nome: 'Backup', modulo: 'backup', iniciar: iniciarBackups, parar: pararBackups },
	{ nome: 'Histórico dos registros', modulo: 'backup', iniciar: iniciarHistorico, parar: pararHistorico },
	{ nome: 'Tickets', modulo: 'tickets', iniciar: iniciarRelogioDosTickets, parar: pararRelogioDosTickets },
	{ nome: 'O que a IA sabe do site', modulo: 'ia', iniciar: (c) => iniciarBase(c, () => iaEmUso(c)), parar: pararBase },
	// A IA grátis (Groq): confere os modelos da chave ao ligar e a cada 12 horas
	{ nome: 'IA (Groq)', modulo: 'ia', iniciar: iniciarGroq, parar: pararGroq },
	{ nome: 'Kiro', modulo: 'kiro', iniciar: iniciarKiro },
	// Abre o banco das contas e termina os logins que voltam do Discord
	{ nome: 'Auth', modulo: 'auth', iniciar: iniciarAuth, parar: pararAuth },
	// Lê os pedidos aprovados na Ereemby, retoma resgates e atualiza as lojas
	{ nome: 'Kiro Points', modulo: 'pontos', iniciar: iniciarPontos, parar: pararPontos },
	{ nome: 'E-mails e códigos', modulo: 'emails', iniciar: (c) => (iniciarEmails(c), retomarCodigosNaTela(c)), parar: () => (pararEmails(), pararCodigosNaTela()) },
	{ nome: 'Encomendas do site', modulo: 'encomendas', iniciar: iniciarEncomendas, parar: pararEncomendas },
	{ nome: 'Prêmios', modulo: 'premios', iniciar: iniciarPremios, parar: pararPremios },
	// Antes de quem entrega: abre o registro das entregas
	{ nome: 'Central de entregas', modulo: 'entregues', iniciar: iniciarEntregues, parar: pararEntregues },
	{ nome: 'Pedidos do site', modulo: 'pedidos', iniciar: iniciarPedidos, parar: pararPedidos },
	{ nome: 'Reembolsos e garantias', modulo: 'solicitacoes', iniciar: iniciarSolicitacoes, parar: pararSolicitacoes },
	{ nome: 'Notificações de restock', modulo: 'restock', iniciar: iniciarRestock, parar: pararRestock },
	{ nome: 'Inscrições na lista de espera', modulo: 'restock', iniciar: iniciarInscricoes, parar: pararInscricoes },
	{ nome: 'Entregas por DM e pedidos de avaliação', modulo: 'entregas_dm', iniciar: iniciarPosVenda, parar: pararPosVenda },
	{ nome: 'Administração de streamings', modulo: 'streamings', iniciar: iniciarStreamings, parar: pararStreamings },
	{ nome: 'Logs de presentes', modulo: 'presentes', iniciar: iniciarPresentes, parar: pararPresentes },
	{ nome: 'Alertas de estoque esgotado', modulo: 'esgotados', iniciar: iniciarEsgotados, parar: pararEsgotados },
	{ nome: 'Compras de Robux', modulo: 'robux', iniciar: iniciarRobux, parar: pararRobux },
	{ nome: 'Afiliados', modulo: 'afiliados', iniciar: iniciarAfiliados, parar: pararAfiliados },
	{ nome: 'Níveis de clientes', modulo: 'niveis', iniciar: iniciarNiveis, parar: pararNiveis },
	// Filas de Nitro, de Decorações de Perfil e de Impulsos: cada uma liga, falha e para sozinha
	...FILAS.map((f): Servico => ({ nome: f.nome, modulo: f.id, iniciar: (c) => iniciarFilaDeEntrega(f, c), parar: () => pararFilaDeEntrega(f) })),
	// Depois das filas: quem comprou sem o Discord conectado e já se identificou num ticket
	{ nome: 'Clientes das filas', modulo: 'identificacao', iniciar: (c) => iniciarDonos(c, ligarDosTickets), parar: pararDonos },
	// Depois de quem recebe: busca no Worker o que o site mandou
	{ nome: 'Fila do site', modulo: 'encomendas', iniciar: iniciarFila, parar: pararFila },
	// Com o token do segundo bot no .env, confiro ele em segundo plano; e retomo as DMs que faltaram
	{ nome: 'Enviar DM', modulo: 'enviar_dm', iniciar: (c) => (retomarFilaDaDm(c), conferirSegundoBotDoEnv()) },
	// Por último: vigia todos os outros
	{ nome: 'Olho de Deus', modulo: 'olho', iniciar: iniciarOlho, parar: pararOlho },
];

function falhou(nome: string, e: unknown) {
	estado.servicosParados.push({ nome, motivo: e instanceof Error ? e.message : String(e) });
	console.error(`❌ ${nome}: não consegui ligar esse serviço (os outros continuam):`, e);
}

/** Liga um serviço. Tudo o que ele deixar rodando aparece no monitoramento com o nome dele. */
const ligarUm = (s: Servico, c: Client<true>) => emArea({ tipo: 'servico', area: s.nome, modulo: s.modulo }, () => s.iniciar(c));

export function ligarServicos(c: Client<true>, servicos = SERVICOS) {
	estado.servicosParados = [];
	declararInventario({ servicos: () => servicos.map(({ nome, modulo }) => ({ nome, modulo })), religarServico: (nome) => religarServico(c, servicos, nome) });
	for (const s of servicos) {
		esquecerTarefas(s.nome);
		try {
			const r = ligarUm(s, c);
			if (r instanceof Promise) r.catch((e) => falhou(s.nome, e));
		} catch (e) {
			falhou(s.nome, e);
		}
	}
}

/** Desliga e liga de novo um serviço só. Lança o erro se ele não ligar. */
async function religarServico(c: Client<true>, servicos: readonly Servico[], nome: string) {
	const s = servicos.find((x) => x.nome === nome);
	if (!s) throw new Error(`não existe um serviço "${nome}"`);
	desligarServicos([s]);
	esquecerTarefas(nome);
	estado.servicosParados = estado.servicosParados.filter((x) => x.nome !== nome);
	try {
		await ligarUm(s, c);
		console.log(`🔁 ${nome}: liguei de novo.`);
	} catch (e) {
		falhou(nome, e);
		throw e;
	}
}

export function desligarServicos(servicos = SERVICOS) {
	for (const s of servicos) {
		try {
			s.parar?.();
		} catch (e) {
			console.error(`Erro ao parar ${s.nome}:`, e);
		}
	}
}
