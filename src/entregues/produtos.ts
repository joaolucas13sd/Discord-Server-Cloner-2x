import type { NomeIcone } from '../emojis';

/**
 * Os produtos da Central de entregas. Para incluir outro, basta uma entrada aqui e quem avise a entrega (registro.ts): o
 * registro, a publicação, a DM, o histórico e o painel já servem para ele.
 */

export const CATEGORIAS = ['robux', 'gamepass', 'roleta', 'raspadinha', 'nitro', 'decoracoes', 'impulsos'] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const ehCategoria = (v: unknown): v is Categoria => CATEGORIAS.includes(v as Categoria);

export type Origem = 'site' | 'manual' | 'roleta';
export const NOME_DA_ORIGEM: Record<Origem, string> = { site: 'site', manual: 'entrega manual', roleta: 'prêmio da Roleta Robux' };

export interface Produto {
	nome: string;
	icone: NomeIcone;
	origem: Origem;
	/** O tópico das entregas dele. */
	topico: { emoji: string; nome: string };
	/** O botão de comprar, e para onde ele vai se a equipe não trocar. */
	comprar: { rotulo: string; link: string };
	/** O que vai na publicação: a skin do Roblox, o comprovante, o banner do Nitro, a captura de tela ou nenhuma. */
	imagem: 'skin' | 'comprovante' | 'nitro' | 'prova' | 'nenhuma';
	/** Quem entrega pode anexar o print do envio: ele sai na publicação, no lugar do cartão desenhado. */
	print?: true;
	/** A DM ao cliente já vem ligada: o site não avisa a entrega destes. */
	dm: boolean;
}

const ROBUX = 'https://www.reidosnitros.com.br/robux';
export const PRODUTOS: Record<Categoria, Produto> = {
	robux: { nome: 'Robux', icone: 'moedas', origem: 'site', topico: { emoji: '💰', nome: 'entregas-robux' }, comprar: { rotulo: 'Adquirir também', link: ROBUX }, imagem: 'skin', print: true, dm: false },
	gamepass: { nome: 'Gamepass', icone: 'jogo', origem: 'site', topico: { emoji: '🎮', nome: 'entregas-gamepass' }, comprar: { rotulo: 'Adquirir também', link: 'https://www.reidosnitros.com.br' }, imagem: 'skin', dm: false },
	roleta: { nome: 'Roleta Robux', icone: 'dado', origem: 'roleta', topico: { emoji: '💸', nome: 'entregas-roleta-robux' }, comprar: { rotulo: 'Adquirir também', link: ROBUX }, imagem: 'skin', print: true, dm: false },
	raspadinha: {
		nome: 'Raspadinha Pix',
		icone: 'ticket',
		origem: 'site',
		topico: { emoji: '🎟️', nome: 'entregas-raspadinha-pix' },
		comprar: { rotulo: 'Comprar também', link: 'https://www.reidosnitros.com.br/product/17869388132751565144210621030489' },
		imagem: 'comprovante',
		dm: false,
	},
	nitro: {
		nome: 'Discord Nitro',
		icone: 'diamante',
		origem: 'manual',
		topico: { emoji: '💎', nome: 'entregas-discord-nitro' },
		comprar: { rotulo: 'Comprar também', link: 'https://www.reidosnitros.com.br/product/17869366917313457345291232032892/114392' },
		imagem: 'nitro',
		dm: true,
	},
	decoracoes: {
		nome: 'Decoração de Perfil',
		icone: 'aparencia',
		origem: 'manual',
		topico: { emoji: '🎨', nome: 'entregas-decoração' },
		comprar: { rotulo: 'Comprar também', link: 'https://www.reidosnitros.com.br/product/1786937484424577648129901144/114412' },
		imagem: 'prova',
		dm: true,
	},
	impulsos: {
		nome: 'Impulsos Discord',
		icone: 'foguete',
		origem: 'manual',
		topico: { emoji: '🚀', nome: 'impulsos-entregues' },
		comprar: { rotulo: 'Comprar também', link: 'https://www.reidosnitros.com.br' },
		imagem: 'nenhuma',
		dm: true,
	},
};
export const nomeDoTopico = (c: Categoria) => `${PRODUTOS[c].topico.emoji}・${PRODUTOS[c].topico.nome}`;
