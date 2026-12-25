import type { Client } from 'discord.js';
import { iniciarAgendador, pararAgendador } from './agendamentos/agendador';
import { retomarFilaDaDm } from './automacoes/enviar-dm';
import { iniciarLock, pararLock } from './automacoes/lock';
import { conferirSegundoBotDoEnv } from './automacoes/segundo-bot';
import { iniciarAvaliacoes, pararAvaliacoes } from './avaliacoes/canal';
import { iniciarBackups, pararBackups } from './backup/painel';
import { pararExclusoes, retomarExclusoes } from './boas-vindas/evento';
import { iniciarCargoDeCliente, pararCargoDeCliente } from './clientes/cargo-rodada';
import { iniciarCompras, pararCompras } from './compras/canal';
import { entrarNasCalls, pararCall } from './customizar/call';
import { iniciarStatus, pararStatus } from './customizar/comando';
import { pararCodigosNaTela, retomarCodigosNaTela } from './emails/conversa';
import { iniciarEmails, pararEmails } from './emails/monitor';
import { iniciarEncomendas, pararEncomendas } from './encomendas/canal';
import { estado } from './estado';
import { iniciarBase, pararBase } from './ia/conhecimento';
import { iniciarGroq, pararGroq } from './ia/groq';
import { iniciarLeiloes, pararLeiloes } from './leilao/leiloeiro';
import { iniciarAlteracoes, pararAlteracoes } from './logs/alteracoes';
import { iniciarAtualizacoes, pararAtualizacoes } from './loja/atualizacoes';
import { iniciarDivulgacao, pararDivulgacao } from './loja/divulgacao';
import { iniciarProdutos, pararProdutos } from './loja/produtos';
import { iniciarPedidos, pararPedidos } from './pedidos/leitura';
import { iniciarPontos, pararPontos } from './pontos/iniciar';
import { iniciarPresentes, pararPresentes } from './presentes/canal';
import { iniciarPremios, pararPremios } from './premios/loja';
import { iniciarPosVenda, pararPosVenda } from './posvenda/rodada';
import { iniciarRestock, pararRestock } from './restock/envio';
import { iniciarInscricoes, pararInscricoes } from './restock/inscricoes';
import { iniciarFila, pararFila } from './site/fila';
import { iniciarSolicitacoes, pararSolicitacoes } from './solicitacoes/caso';
import { iniciarSorteioDiario, pararSorteioDiario } from './sorteios/diario';
import { iniciarSorteador, pararSorteador } from './sorteios/sorteador';
import { iniciarStreamings, pararStreamings } from './streamings/rodada';
import { iniciarRelogioDosTickets, pararRelogioDosTickets } from './tickets/atendimento';
import { iaEmUso } from './tickets/eventos';
import { iniciarRegistrosDasVendas, pararRegistrosDasVendas } from './vendas/registros';
import { iniciarVendas, pararVendas } from './vendas/vendas';

/**
 * O que o bot faz sozinho enquanto está ligado (relógios, leituras da loja, status...). Cada serviço
 * liga e desliga por conta própria: se um falhar, os outros continuam, e o painel mostra qual parou.
 * Módulo novo com relógio: é só pôr aqui.
 */
interface Servico {
	nome: string;
	iniciar(c: Client<true>): unknown;
	parar?(): void;
}

const SERVICOS: readonly Servico[] = [
	// Primeiro: o que os outros mudarem já é acompanhado
	{ nome: 'Registro de alterações', iniciar: iniciarAlteracoes, parar: pararAlteracoes },
	{ nome: 'Boas-vindas', iniciar: retomarExclusoes, parar: pararExclusoes },
	{ nome: 'Call', iniciar: (c) => entrarNasCalls(c), parar: pararCall },
	{ nome: 'Mensagens automáticas', iniciar: iniciarAgendador, parar: pararAgendador },
	{ nome: 'Sorteios', iniciar: iniciarSorteador, parar: pararSorteador },
	{ nome: 'Sorteio diário', iniciar: iniciarSorteioDiario, parar: pararSorteioDiario },
	{ nome: 'Leilões', iniciar: iniciarLeiloes, parar: pararLeiloes },
	{ nome: 'Lock-Unlock', iniciar: iniciarLock, parar: pararLock },
	{ nome: 'Status do bot', iniciar: iniciarStatus, parar: pararStatus },
	{ nome: 'Produtos', iniciar: iniciarProdutos, parar: pararProdutos },
	{ nome: 'Divulgação', iniciar: iniciarDivulgacao, parar: pararDivulgacao },
	{ nome: 'Canal de compras', iniciar: iniciarCompras, parar: pararCompras },
	{ nome: 'Feedbacks do site', iniciar: iniciarAvaliacoes, parar: pararAvaliacoes },
	{ nome: 'Vendas no Discord', iniciar: iniciarVendas, parar: pararVendas },
	{ nome: 'Cargo de cliente', iniciar: iniciarCargoDeCliente, parar: pararCargoDeCliente },
	{ nome: 'Registros das vendas', iniciar: iniciarRegistrosDasVendas, parar: pararRegistrosDasVendas },
	{ nome: 'Atualizações do site', iniciar: iniciarAtualizacoes, parar: pararAtualizacoes },
	{ nome: 'Backup', iniciar: iniciarBackups, parar: pararBackups },
	{ nome: 'Tickets', iniciar: iniciarRelogioDosTickets, parar: pararRelogioDosTickets },
	{ nome: 'O que a IA sabe do site', iniciar: (c) => iniciarBase(c, () => iaEmUso(c)), parar: pararBase },
	// A IA grátis (Groq): confere os modelos da chave ao ligar e a cada 12 horas
	{ nome: 'IA (Groq)', iniciar: iniciarGroq, parar: pararGroq },
	// Lê os pedidos aprovados na Ereemby, retoma resgates e atualiza as lojas
	{ nome: 'Kiro Points', iniciar: iniciarPontos, parar: pararPontos },
	{ nome: 'E-mails e códigos', iniciar: (c) => (iniciarEmails(c), retomarCodigosNaTela(c)), parar: () => (pararEmails(), pararCodigosNaTela()) },
	{ nome: 'Encomendas do site', iniciar: iniciarEncomendas, parar: pararEncomendas },
	{ nome: 'Prêmios', iniciar: iniciarPremios, parar: pararPremios },
	{ nome: 'Pedidos do site', iniciar: iniciarPedidos, parar: pararPedidos },
	{ nome: 'Reembolsos e garantias', iniciar: iniciarSolicitacoes, parar: pararSolicitacoes },
	{ nome: 'Notificações de restock', iniciar: iniciarRestock, parar: pararRestock },
	{ nome: 'Inscrições na lista de espera', iniciar: iniciarInscricoes, parar: pararInscricoes },
	{ nome: 'Entregas por DM e pedidos de avaliação', iniciar: iniciarPosVenda, parar: pararPosVenda },
	{ nome: 'Administração de streamings', iniciar: iniciarStreamings, parar: pararStreamings },
	{ nome: 'Logs de presentes', iniciar: iniciarPresentes, parar: pararPresentes },
	// Depois de quem recebe: busca no Worker o que o site mandou
	{ nome: 'Fila do site', iniciar: iniciarFila, parar: pararFila },
	// Com o token do segundo bot no .env, confiro ele em segundo plano; e retomo as DMs que faltaram
	{ nome: 'Enviar DM', iniciar: (c) => (retomarFilaDaDm(c), conferirSegundoBotDoEnv()) },
];

function falhou(nome: string, e: unknown) {
	estado.servicosParados.push({ nome, motivo: e instanceof Error ? e.message : String(e) });
	console.error(`❌ ${nome}: não consegui ligar esse serviço (os outros continuam):`, e);
}

export function ligarServicos(c: Client<true>, servicos = SERVICOS) {
	estado.servicosParados = [];
	for (const s of servicos) {
		try {
			const r = s.iniciar(c);
			if (r instanceof Promise) r.catch((e) => falhou(s.nome, e));
		} catch (e) {
			falhou(s.nome, e);
		}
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
