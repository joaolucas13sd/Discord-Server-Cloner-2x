import type { NomeIcone } from '../emojis';
import type { idsDaEquipe, idsDoPainel } from './ids';

/**
 * As filas de entrega manual. Cada compra aprovada no site abre um canal privado, com o cliente e os entregadores. O motor é
 * um só, o desta pasta, e cada fila é uma definição destas (nitro.ts, decoracoes.ts), com os próprios ajustes, banco,
 * categorias, canais, botões, registros e rotas do site: o que acontece numa nunca mexe na outra.
 *
 * Uma fila nova é outro arquivo assim, posto em todas.ts, e a função dela em src/permissoes.ts e src/comandos.ts.
 */

export interface Item {
	produto: string;
	opcao: string | null;
	quantidade: number;
}

/** Os textos da mensagem do canal. `{cliente}`, `{pedido}` e `{produto}` viram os dados do pedido. */
export interface Textos {
	/** Em cima do cartão. */
	topo: string;
	titulo: string;
	/** No fim do cartão, enquanto o pedido espera. */
	entrega: string;
	/** Depois da entrega. */
	fim: string;
}

export interface Fila {
	/** O nome do módulo: os ajustes, a função, o banco (data/<id>.db), as rotas do site, os registros e as travas. Nunca muda. */
	id: 'nitro' | 'decoracoes';
	/** O nome nas Configurações, no console e no motivo das mudanças do Discord. */
	nome: string;
	/** O que ela entrega, na tela que mostra todas. */
	curto: string;
	/** O botão dela no Painel de Controle. */
	noPainel: string;
	/** Do console e de "Entrega manual". */
	emoji: string;
	icone: NomeIcone;
	/** O título das telas. */
	titulo: string;
	/** O que abre um canal, numa frase. */
	sobre: string;
	/** Dentro das frases: "pedidos de Nitro" e "entregadores do Nitro". */
	pedidos: string;
	entregadores: string;
	painel: ReturnType<typeof idsDoPainel>;
	equipe: ReturnType<typeof idsDaEquipe>;
	comando: { nome: string; descricao: string };
	/** Reuso a categoria que já tiver esse nome (com qualquer emoji); sem nenhuma, crio. */
	categorias: { fila: string; arquivo: string };
	/** O começo do nome dos canais que ainda esperam a entrega. */
	esperando: string;
	/**
	 * O começo do assunto dos canais: "<assunto> #<pedido> ·". É por ele que acho um canal que já criei, então cada fila tem o
	 * seu: o mesmo pedido pode estar nas duas.
	 */
	assunto: string;
	textos: Textos;
	/** O exemplo do formulário de "Notificar comprador". */
	exemplo: string;
	/** O contrato com o site (docs/fila-de-nitro-site.md e docs/fila-de-decoracoes-site.md). */
	site: {
		/** O começo dos eventos: "NITRO_ORDER" + "_PAID", "_UPDATED" e "_CANCELLED". */
		evento: string;
		/** O `tipo` dos itens que são desta fila. */
		tipo: string;
		/** O motivo de recusa quando nenhum item é. */
		recusa: string;
		/** O começo do ID das mudanças que o bot conta. */
		mudanca: string;
	};
	/** O tipo de produto, escrito antes do nome dele e em todos os registros; `jaDiz` acha o nome que já começa com ele (null = o nome do produto basta). */
	produto: { tipo: string; jaDiz: RegExp } | null;
	/** O pedido de teste. */
	teste: { item: Item; total: number };
	/** Ligada pela primeira vez sem entregadores, começa com os desta fila. */
	entregadoresDe: Fila | null;
}
