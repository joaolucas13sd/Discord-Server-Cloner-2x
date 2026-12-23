import type { NomeIcone } from '../emojis';

/**
 * Os formatos de entrega: como reconhecer cada um e o que explicar ao cliente. Um formato novo é só uma linha nesta
 * tabela: o painel, as instruções e a DM são montados a partir dela. A ordem é a da conferência.
 */

interface Pista {
	/** O nome do produto e a categoria, em minúsculas e sem acentos. */
	nome: string;
	/** O que a loja entregou neste item. */
	conteudos: readonly string[];
}
interface Formato {
	nome: string;
	icone: NomeIcone;
	instrucoes: string;
	/** Sem isto, é o que sobra. */
	parece?(p: Pista): boolean;
}

const SO_LINK = /^https:\/\/\S+$/;
const EMAIL_E_SENHA = /[^\s:|;]+@[^\s:|;]+\.[a-z]{2,}\s*[:|;]\s*\S+/i;
const ROTULO_DE_CONTA = /\b(senha|password|login|usu[aá]rio)\s*[:=]/i;
const CODIGO = /^[A-Z0-9]{3,}(?:-[A-Z0-9]{3,}){1,7}$|^(?=.*\d)[A-Z0-9]{10,40}$/;
const todos = (p: Pista, f: (c: string) => boolean) => p.conteudos.length > 0 && p.conteudos.every((c) => f(c.trim()));

export const FORMATOS = {
	arquivo: {
		nome: 'Arquivo digital',
		icone: 'link',
		instrucoes: 'Abra o link acima para baixar o seu arquivo e guarde uma cópia.',
		parece: (p) => todos(p, (c) => SO_LINK.test(c)) && !/gift ?card|codigo|resgat|nitro/.test(p.nome),
	},
	conta: {
		nome: 'Conta',
		icone: 'usuario',
		instrucoes: 'Entre com os dados de acesso acima. Antes de mudar a senha ou o e-mail, veja no anúncio do produto se isso é permitido. Não passe esses dados para ninguém.',
		parece: (p) => p.conteudos.some((c) => EMAIL_E_SENHA.test(c) || ROTULO_DE_CONTA.test(c)) || (/\b(contas?|perfil|login)\b/.test(p.nome) && !todos(p, (c) => CODIGO.test(c))),
	},
	codigo: {
		nome: 'Código ou key',
		icone: 'chave',
		instrucoes: 'Copie o código acima e resgate no site ou no aplicativo do serviço. Cada código funciona uma vez só.',
		parece: (p) => todos(p, (c) => CODIGO.test(c)) || /\b(keys?|chaves?|codigos?|gift ?cards?|serial)\b/.test(p.nome),
	},
	assinatura: {
		nome: 'Assinatura',
		icone: 'repetir',
		instrucoes: 'Siga o que está escrito acima para usar a sua assinatura. Se ela já foi ativada na sua conta, é só entrar no serviço.',
		parece: (p) => /\b(assinaturas?|mensal|anual|trimestral|premium|nitro|streaming)\b/.test(p.nome),
	},
	outro: { nome: 'Outro produto', icone: 'pacote', instrucoes: '' },
} as const satisfies Record<string, Formato>;

export type FormatoId = keyof typeof FORMATOS;
export const IDS_DOS_FORMATOS = Object.keys(FORMATOS) as FormatoId[];
export const ehFormato = (v: unknown): v is FormatoId => typeof v === 'string' && Object.hasOwn(FORMATOS, v);

export const semAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O formato de um item: o que a equipe escolheu para o produto ou o que o nome, a categoria e a entrega mostram. */
export function formatoDe(o: { produtoId: string | null; nome: string; categoria: string | null; conteudos: readonly string[] }, escolhidos: Readonly<Record<string, FormatoId>>): FormatoId {
	const escolhido = o.produtoId && Object.hasOwn(escolhidos, o.produtoId) ? escolhidos[o.produtoId] : null;
	if (ehFormato(escolhido)) return escolhido;
	const pista: Pista = { nome: semAcentos(`${o.nome} ${o.categoria ?? ''}`), conteudos: o.conteudos };
	return IDS_DOS_FORMATOS.find((id) => (FORMATOS[id] as Formato).parece?.(pista)) ?? 'outro';
}

/** O link, quando a entrega é só um endereço https:// (vira um botão). */
export function linkDaEntrega(conteudo: string): string | null {
	const t = conteudo.trim();
	if (!SO_LINK.test(t) || t.length > 512) return null;
	try {
		const u = new URL(t);
		return u.username || u.password ? null : u.href.length <= 512 ? u.href : null;
	} catch {
		return null;
	}
}
