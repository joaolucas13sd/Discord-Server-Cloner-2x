import type { User } from 'discord.js';
import type { Atendente } from '../pedidos/api';
import { chamarSite, dataDe, escrita, idDoSite, lerTotais, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';

/**
 * As entregas como o site as vê, para o painel da equipe: a lista, o histórico, os totais e o que a equipe pode fazer.
 * O contrato diz o que cada rota traz, mas não os nomes de todos os campos: leio os prováveis e o que faltar não aparece.
 */

/** Um valor que a tela mostra enquanto é recente, para não perguntar ao site a cada clique. */
class Recente<T> {
	private guardado: { em: number; v: T } | null = null;
	constructor(private readonly buscar: () => Promise<T>) {}
	ver = () => this.guardado;
	async atualizar(validade = 0): Promise<void> {
		if (this.guardado && Date.now() - this.guardado.em < validade) return;
		this.guardado = { em: Date.now(), v: await this.buscar() };
	}
}
export const totaisDasEntregas = new Recente(async () => lerTotais(await chamarSite((l) => l.entregaSaude())));
export const totaisDoFeedback = new Recente(async () => lerTotais(await chamarSite((l) => l.feedbackSaude())));

export const STATUS = {
	aguardando_pagamento: { nome: 'Esperando o pagamento', emoji: 'ampulheta' },
	pagamento_aprovado: { nome: 'Pagamento aprovado', emoji: 'ampulheta' },
	aguardando_preparacao: { nome: 'Esperando a equipe preparar', emoji: 'pacote' },
	pronto_para_entrega: { nome: 'Pronta para sair', emoji: 'enviar' },
	enviando_por_discord: { nome: 'Saindo agora', emoji: 'enviar' },
	entregue_por_dm: { nome: 'Entregue na DM', emoji: 'sucesso' },
	falha_no_envio: { nome: 'Falhou', emoji: 'aviso' },
	cancelado: { nome: 'Cancelada', emoji: 'fechar' },
} as const;
export type StatusDaEntrega = keyof typeof STATUS;
const ehStatus = (v: unknown): v is StatusDaEntrega => typeof v === 'string' && Object.hasOwn(STATUS, v);

const MOTIVO: Record<string, string> = {
	dm_fechada: 'DM fechada ou bot bloqueado',
	fora_do_servidor: 'o cliente não está no servidor',
	usuario_inexistente: 'a conta do Discord não existe mais',
	temporario: 'o Discord não respondeu',
};

export interface EntregaNoSite {
	id: string;
	status: StatusDaEntrega | null;
	numero: string;
	produto: string;
	produtoId: string | null;
	pessoa: string | null;
	motivo: string | null;
	em: number | null;
	formato: string | null;
	/** Robux e Gamepass têm o próprio fluxo: a confirmação sai sozinha quando o pedido fica entregue. */
	acompanhada: boolean;
	/** As datas que o site guardou. */
	datas: { nome: string; em: number }[];
}

const legivel = (t: string) => t.replace(/_em$/, '').replace(/_/g, ' ').trim();

function lerEntrega(x: Objeto): EntregaNoSite | null {
	const id = idDoSite(x.id);
	if (!id) return null;
	const [pedido, produto, entrega] = [objeto(x.pedido), objeto(x.produto), objeto(x.entrega)];
	const motivo = escrita(200, x.motivo, x.falha, x.erro, objeto(x.falha).motivo);
	const dasChaves = Object.entries(x).flatMap(([k, v]) => {
		const em = k.endsWith('_em') ? dataDe(v) : null;
		return em ? [{ nome: legivel(k), em }] : [];
	});
	const doHistorico = objetos(x.historico).flatMap((h) => {
		const em = dataDe(h.em, h.quando, h.data, h.criado_em);
		const nome = escrita(80, h.status, h.tipo, h.evento, h.acao);
		return em && nome ? [{ nome: ehStatus(nome) ? STATUS[nome].nome : legivel(nome), em }] : [];
	});
	return {
		id,
		status: ehStatus(x.status) ? x.status : null,
		numero: escrita(60, pedido.numero, x.pedido_numero, x.numero, pedido.id, x.pedido, x.pedido_id) ?? 'sem número',
		produto: escrita(150, produto.nome, x.produto_nome, x.produto) ?? 'Produto',
		produtoId: idDoSite(produto.id) ?? idDoSite(x.produto_id),
		pessoa: pessoaDe(x.discord_id) ?? pessoaDe(objeto(x.cliente).discord_id),
		motivo: motivo && Object.hasOwn(MOTIVO, motivo) ? MOTIVO[motivo] : motivo,
		em: dataDe(x.entregue_em, x.atualizado_em, x.atualizada_em, x.criado_em, x.criada_em, pedido.comprado_em),
		formato: escrita(40, entrega.formato, x.formato),
		acompanhada: Array.isArray(pedido.itens_acompanhados) && pedido.itens_acompanhados.length > 0,
		datas: (doHistorico.length ? doHistorico : dasChaves).sort((a, b) => a.em - b.em).slice(-10),
	};
}

export const buscarEntregas = async (filtro: Record<string, unknown>): Promise<EntregaNoSite[]> => objetos(await chamarSite((l) => l.entregas(filtro))).flatMap((x) => lerEntrega(x) ?? []);
export async function buscarEntrega(id: string): Promise<EntregaNoSite | null> {
	const r = objeto(await chamarSite((l) => l.entregaDetalhe(id)));
	const e = objeto(r.entrega);
	// `entrega` pode ser o registro ou, dentro dele, só o formato e as instruções
	return lerEntrega(idDoSite(e.id) ? { ...e, historico: r.historico ?? e.historico } : r);
}

const BASE = ['auto', 'codigo', 'conta', 'link', 'instrucoes', 'confirmacao'];
const NOMES: Record<string, string> = { auto: 'Reconhecer sozinho', codigo: 'Código ou key', conta: 'Conta', link: 'Link', instrucoes: 'Instruções', confirmacao: 'Só a confirmação' };
/** Os formatos que o site aceita. */
export const formatosDoSite = new Recente(async () => {
	const { opcoes } = objeto(await chamarSite((l) => l.entregaFormatos()));
	const lista = Array.isArray(opcoes) ? opcoes : Object.keys(objeto(opcoes));
	const lidos = lista.flatMap((o) => {
		const id = idDoSite(o) ?? idDoSite(objeto(o).id) ?? idDoSite(objeto(o).formato);
		return id ? [{ id, nome: NOMES[id] ?? escrita(80, objeto(o).nome) ?? legivel(id) }] : [];
	});
	return lidos.length ? lidos.slice(0, 24) : BASE.map((id) => ({ id, nome: NOMES[id] }));
});
export const formatos = () => formatosDoSite.ver()?.v ?? BASE.map((id) => ({ id, nome: NOMES[id] }));

export const atendenteDe = (u: Pick<User, 'id' | 'username'>): Atendente => ({ id: u.id, nome: u.username });
