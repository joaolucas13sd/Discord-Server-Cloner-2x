import type { NomeIcone } from '../emojis';
import type { idsDaEquipe, idsDoPainel } from './ids';

/**
 * As filas de entrega manual. Cada compra aprovada no site abre um canal privado, com o cliente e os entregadores. O motor é
 * um só, o desta pasta, e cada fila é uma definição destas (nitro.ts, decoracoes.ts, impulsos.ts), com os próprios ajustes, banco,
 * categorias, canais, botões e registros: o que acontece numa nunca mexe na outra. As rotas do site são as mesmas, e cada
 * aviso diz de que fila é.
 *
 * Uma fila nova é outro arquivo assim, posto em todas.ts, e a função dela em src/permissoes.ts e src/comandos.ts.
 */

export interface Item {
	produto: string;
	opcao: string | null;
	quantidade: number;
	/** O que o cliente escolheu, se ele escreveu na compra: "Aurora". */
	decoracao?: string;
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

/** O que o cliente responde no canal antes da entrega. Além dos dados dos textos, `{faixa}` e `{quantidade}` dizem o que ele comprou. */
export interface Perguntas {
	/** Em cima delas. */
	titulo: string;
	/** Só quando ele não disse na compra qual quer. */
	escolha: string;
	/** Uma por linha, em todo pedido. */
	outras: string;
}

export interface Fila {
	/** O nome do módulo: os ajustes, a função, o banco (data/<id>.db), os registros e as travas. Nunca muda. */
	id: 'nitro' | 'decoracoes' | 'impulsos';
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
	/** Quantas letras do número do pedido aparecem no nome do canal e nas listas. */
	codigo: number;
	textos: Textos;
	/** O exemplo do formulário de "Notificar comprador". */
	exemplo: string;
	/** O contrato com o site (docs/fila-de-nitro-site.md, docs/fila-de-decoracoes-site.md e docs/fila-de-impulsos-site.md). */
	site: {
		/** O começo dos eventos: "NITRO_ORDER" + "_PAID", "_UPDATED" e "_CANCELLED". */
		evento: string;
		/** O nome dela lá: a `fila` de cada aviso e o `tipo` dos itens que são dela. */
		tipo: string;
		/** O motivo de recusa quando nenhum item é. */
		recusa: string;
		/** A equipe também muda a situação pelo painel do site, e ele conta aqui. */
		mudaLa?: true;
	};
	/** O tipo de produto, escrito antes do nome dele e em todos os registros; `jaDiz` acha o nome que já começa com ele (null = o nome do produto basta). */
	produto: { tipo: string; jaDiz: RegExp } | null;
	/** As perguntas ao cliente, que a equipe muda no painel (null = nenhuma, e o painel não tem esse botão). */
	perguntas: {
		textos: Perguntas;
		/** O nome da `escolha` no formulário. */
		rotulo: string;
		/** A explicação dela no formulário, quando não é a de um item sem nome. */
		quando?: string;
		/** A `escolha` de fábrica, que acompanha quantas ele comprou e de quantas faixas. */
		escolha: (quantas: number, faixas: number) => string;
	} | null;
	/** A entrega é num servidor do cliente: o pedido traz o convite e quantos impulsos são. */
	servidor?: true;
	/** O canal privado com uma mensagem para cada pedido, onde a equipe também entrega (src/filas/quadro.ts). */
	quadro?: { emoji: string; nome: string; titulo: string };
	/** Só vira "Entregue" com a captura de tela que comprova. */
	exigeProva: boolean;
	/** O presente de terceiros: o emoji e o começo do nome do canal, e as palavras que dizem que o produto é desta fila. */
	presente: { emoji: string; canal: string; palavras: string };
	/** Dias de garantia, contados da entrega (null = a mensagem não fala disso). */
	garantia: number | null;
	/** O pedido de teste. */
	teste: { item: Item; total: number; servidor?: { convite: string; impulsos: number } };
	/** Ligada pela primeira vez sem entregadores, começa com os desta fila. */
	entregadoresDe: Fila | null;
}
