import { createHash } from 'node:crypto';
import type { Valor } from '../util/banco';
import { problema, recuperado, rodar, todos, transacao, um } from './banco';
import { dmLigada, lerConfig } from './dados';
import type { Categoria, Origem } from './produtos';

/**
 * O registro das entregas: uma linha por pedido, qualquer que seja o produto. O mesmo pedido nunca vira duas entregas, e a
 * publicação, a DM e a loja têm cada uma a sua situação: uma que falha não desfaz as outras.
 */

export interface ContaDoRoblox {
	usuario: string | null;
	id: string | null;
	exibicao: string | null;
	avatar: string | null;
	rosto: string | null;
}
/** O que a publicação mostra além do comum. Só entra o que o pedido trouxe. */
export interface Detalhes {
	roblox?: ContaDoRoblox | null;
	/** Prêmio da Roleta: o número da participação. */
	participacao?: string | null;
	metodo?: string | null;
	via?: string | null;
	/** Quando foi comprado. */
	compradoEm?: number | null;
	gamepass?: { jogo: string | null; nome: string | null } | null;
	/** Raspadinha: a transferência que a equipe fez. `daEquipe` = a hora foi informada por quem pagou. */
	pix?: { em: number; id: string | null; daEquipe: boolean } | null;
	/** O pedido é um teste: a publicação diz isso. */
	teste?: boolean;
}

export type Publicacao = 'nao' | 'falta' | 'publicada' | 'falhou' | 'apagada';
export interface Entrega {
	/** O número da linha: vai nos botões. */
	chave: number;
	guild: string;
	categoria: Categoria;
	pedido: string;
	/** O ID da compra na loja, quando é outro. */
	compra: string | null;
	origem: Origem;
	produto: string;
	quantidade: number | null;
	/** Em centavos: o que foi pago ou, na Raspadinha, o prêmio. */
	valor: number | null;
	moeda: string | null;
	dados: Detalhes;
	pessoa: string | null;
	/** O nome de usuário no Discord, na hora da entrega. */
	usuario: string | null;
	presenteador: string | null;
	quem: string | null;
	quemNome: string | null;
	criado: number;
	em: number;
	situacao: 'confirmando' | 'entregue' | 'desfeita';
	publicacao: Publicacao;
	canal: string | null;
	mensagem: string | null;
	marca: number;
	/** Quando comecei a mandar: se caí no meio, procuro a mensagem antes de repetir. */
	comecou: number | null;
	vezes: number;
	proxima: number;
	erro: string | null;
	/** A imagem do cliente saiu como devia (sem ela, volto na mensagem depois). */
	imagem: boolean;
	refazer: number | null;
	refeitas: number;
	dm: 'nao' | 'falta' | 'enviada' | 'falhou';
	dmComecou: number | null;
	dmVezes: number;
	dmProxima: number;
	dmErro: string | null;
	/** Marcar como entregue na loja, quando a publicação sai primeiro. */
	site: 'nao' | 'falta' | 'feito' | 'recusado';
	siteVezes: number;
	siteProxima: number;
	siteErro: string | null;
	comprovante: string | null;
	nota: string | null;
	/** O arquivo da captura de tela (provas.ts). */
	prova: string | null;
}
type Linha = Omit<Entrega, 'dados' | 'imagem'> & { dados: string; imagem: number };

const daLinha = (l: Linha): Entrega => ({ ...l, dados: JSON.parse(l.dados) as Detalhes, imagem: !!l.imagem });
export const lerEntregas = (resto: string, ...v: Valor[]): Entrega[] => todos<Linha>(`SELECT * FROM entregas WHERE ${resto}`, ...v).map(daLinha);
export const verEntrega = (chave: number): Entrega | null => lerEntregas('chave = ?', chave)[0] ?? null;
export const entregaDo = (guild: string, categoria: Categoria, pedido: string): Entrega | null => lerEntregas('guild = ? AND categoria = ? AND pedido = ?', guild, categoria, pedido)[0] ?? null;
/** A entrega já registrada deste pedido. null também se o banco não abriu. */
export const entregaSalva = (guild: string, categoria: Categoria, pedido: string): Entrega | null => (problema() ? null : entregaDo(guild, categoria, pedido));

const paraOBanco = (v: unknown): Valor => (typeof v === 'boolean' ? Number(v) : v && typeof v === 'object' ? JSON.stringify(v) : ((v as Valor | undefined) ?? null));
type Mudanca = Partial<Omit<Entrega, 'chave' | 'guild' | 'categoria' | 'pedido' | 'marca'>>;
export function gravar(e: Pick<Entrega, 'chave'>, campos: Mudanca): void {
	rodar(`UPDATE entregas SET ${Object.keys(campos).map((k) => `${k} = ?`).join(', ')} WHERE chave = ?`, ...Object.values(campos).map(paraOBanco), e.chave);
}

/** Sai do pedido, e não da ordem: se eu perder o banco, a mesma entrega acha a mensagem dela no canal. */
const marcaDe = (guild: string, categoria: string, pedido: string) => 100_000_000 + (parseInt(createHash('sha256').update(['entrega', guild, categoria, pedido].join('|')).digest('hex').slice(0, 12), 16) % 800_000_000);

/** O que quem entrega informa. O resto (situação, publicação, DM) é por minha conta. */
export interface NovaEntrega {
	guild: string;
	categoria: Categoria;
	pedido: string;
	compra?: string | null;
	origem: Origem;
	produto: string;
	quantidade?: number | null;
	valor?: number | null;
	moeda?: string | null;
	dados?: Detalhes;
	pessoa?: string | null;
	usuario?: string | null;
	presenteador?: string | null;
	/** Quem entregou. Sem ninguém: a entrega foi feita no site. */
	quem?: { id: string; nome: string } | null;
	em?: number;
	comprovante?: string | null;
	nota?: string | null;
	prova?: string | null;
}
interface Como {
	/** Ainda falta confirmar: a publicação sai antes de a loja saber. */
	confirmando?: boolean;
	/** Publicar? Sem dizer, é o que a Central faz com este produto. */
	publicar?: boolean;
	/** Mandar a DM? Sem dizer, é o ajuste do produto. */
	avisar?: boolean;
}

/** A Central publica as entregas de agora? */
export const publicaSozinha = (guild: string, em: number): boolean => {
	const { ativo, desde } = lerConfig(guild);
	return ativo && em >= (desde ?? 0);
};

/**
 * Registra uma entrega. O mesmo pedido de novo devolve a que já existe (`nova: false`), sem mudar nada; uma que foi desfeita
 * começa outra vez.
 */
export function registrarEntrega(n: NovaEntrega, como: Como = {}): { entrega: Entrega; nova: boolean } {
	return transacao(() => {
		const antes = entregaDo(n.guild, n.categoria, n.pedido);
		if (antes && antes.situacao !== 'desfeita') return { entrega: antes, nova: false };
		const agora = Date.now();
		const em = n.em ?? agora;
		const central = publicaSozinha(n.guild, em);
		const campos = {
			compra: n.compra ?? null,
			origem: n.origem,
			produto: n.produto,
			quantidade: n.quantidade ?? null,
			valor: n.valor ?? null,
			moeda: n.moeda ?? null,
			dados: n.dados ?? {},
			pessoa: n.pessoa ?? null,
			usuario: n.usuario ?? null,
			presenteador: n.presenteador ?? null,
			quem: n.quem?.id ?? null,
			quemNome: n.quem?.nome ?? null,
			criado: agora,
			em,
			situacao: como.confirmando ? 'confirmando' : 'entregue',
			publicacao: como.publicar ?? central ? 'falta' : 'nao',
			canal: antes?.comecou ? antes.canal : null,
			mensagem: null,
			// Uma tentativa anterior ficou sem resposta, ou o banco voltou de uma cópia: a mensagem pode já ter saído
			comecou: antes?.comecou ?? (recuperado() ? agora : null),
			vezes: 0,
			proxima: 0,
			erro: null,
			imagem: false,
			refazer: null,
			refeitas: 0,
			dm: (como.avisar ?? (central && dmLigada(n.guild, n.categoria))) && n.pessoa ? 'falta' : 'nao',
			dmComecou: null,
			dmVezes: 0,
			dmProxima: 0,
			dmErro: null,
			site: como.confirmando ? 'falta' : 'nao',
			siteVezes: 0,
			siteProxima: 0,
			siteErro: null,
			comprovante: n.comprovante ?? null,
			nota: n.nota ?? null,
			prova: n.prova ?? null,
		} satisfies Mudanca;
		if (antes) gravar(antes, campos);
		else {
			const linha = { guild: n.guild, categoria: n.categoria, pedido: n.pedido, marca: marcaDe(n.guild, n.categoria, n.pedido), ...campos };
			rodar(`INSERT INTO entregas (${Object.keys(linha).join(', ')}) VALUES (${Object.keys(linha).map(() => '?').join(', ')})`, ...Object.values(linha).map(paraOBanco));
		}
		return { entrega: entregaDo(n.guild, n.categoria, n.pedido)!, nova: true };
	});
}

// ---------- O que falta fazer ----------

const POR_VOLTA = 5;
export const paraPublicar = (guild: string) => lerEntregas("guild = ? AND situacao = 'entregue' AND publicacao = 'falta' AND proxima <= ? ORDER BY em, chave LIMIT ?", guild, Date.now(), POR_VOLTA);
export const paraAvisar = (guild: string) => lerEntregas("guild = ? AND situacao = 'entregue' AND dm = 'falta' AND dmProxima <= ? ORDER BY em, chave LIMIT ?", guild, Date.now(), POR_VOLTA);
export const paraCompletar = (guild: string) => lerEntregas("guild = ? AND publicacao = 'publicada' AND refazer <= ? ORDER BY refazer LIMIT ?", guild, Date.now(), POR_VOLTA);
/** Publicadas, mas a loja ainda não sabe que foram entregues. */
export const paraALoja = (guild: string) => lerEntregas("guild = ? AND situacao != 'desfeita' AND site = 'falta' AND siteProxima <= ? ORDER BY em LIMIT ?", guild, Date.now(), POR_VOLTA);
/** A pessoa pediu para tentar de novo: não espera a próxima hora marcada. */
export const publicarJa = (guild: string, categoria: Categoria | null = null): number =>
	rodar("UPDATE entregas SET proxima = 0, vezes = 0, publicacao = 'falta' WHERE guild = ? AND situacao = 'entregue' AND publicacao IN ('falta', 'falhou') AND (? IS NULL OR categoria = ?)", guild, categoria, categoria);

// ---------- O que aconteceu com o pedido ----------

export interface Passo {
	em: number;
	texto: string;
	por: string | null;
}
/** `codigo` = o que identifica o acontecimento: o mesmo aviso do site, lido duas vezes, não vira dois passos. */
export function anotarPasso(guild: string, pedido: string, texto: string, { por = null, em = Date.now(), codigo = null }: { por?: string | null; em?: number; codigo?: string | null } = {}): void {
	if (problema()) return;
	rodar('INSERT INTO passos (guild, pedido, em, texto, por, codigo) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', guild, pedido, em, texto.slice(0, 300), por, codigo);
}
export const passosDo = (guild: string, pedido: string, limite = 15): Passo[] => (problema() ? [] : todos<Passo>('SELECT em, texto, por FROM (SELECT * FROM passos WHERE guild = ? AND pedido = ? ORDER BY em DESC, n DESC LIMIT ?) ORDER BY em, n', guild, pedido, limite));

// ---------- Os cartões que mostram a situação de um pedido ----------

export interface CartaoSalvo {
	guild: string;
	canal: string;
	mensagem: string;
	pedido: string;
	tipo: string;
	/** O que o cartão precisa para ser refeito, sem nada que não possa ficar no disco. */
	dados: string;
	em: number;
	vezes: number;
}
const CARTOES_DE = 45 * 24 * 60 * 60_000;
export function guardarCartao(c: Omit<CartaoSalvo, 'em' | 'vezes'>): void {
	if (problema()) return;
	rodar('INSERT INTO cartoes (guild, canal, mensagem, pedido, tipo, dados, em) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', c.guild, c.canal, c.mensagem, c.pedido, c.tipo, c.dados, Date.now());
}
/** O pedido mudou: os cartões dele precisam ser refeitos. */
export const cartoesMudaram = (guild: string, pedido: string): number => (problema() ? 0 : rodar('UPDATE cartoes SET mudou = 1, vezes = 0, proxima = 0 WHERE guild = ? AND pedido = ?', guild, pedido));
export const cartoesParaRefazer = (guild: string): CartaoSalvo[] => (problema() ? [] : todos<CartaoSalvo>('SELECT * FROM cartoes WHERE guild = ? AND mudou = 1 AND proxima <= ? ORDER BY em LIMIT 10', guild, Date.now()));
export const cartaoPronto = (c: CartaoSalvo) => rodar('UPDATE cartoes SET mudou = 0, vezes = 0, proxima = 0 WHERE guild = ? AND canal = ? AND mensagem = ?', c.guild, c.canal, c.mensagem);
export const cartaoDepois = (c: CartaoSalvo, proxima: number) => rodar('UPDATE cartoes SET vezes = vezes + 1, proxima = ? WHERE guild = ? AND canal = ? AND mensagem = ?', proxima, c.guild, c.canal, c.mensagem);
export const esquecerCartao = (c: CartaoSalvo) => rodar('DELETE FROM cartoes WHERE guild = ? AND canal = ? AND mensagem = ?', c.guild, c.canal, c.mensagem);
/** Um pedido parado há muito tempo não muda mais: o cartão fica no canal como está. As entregas e o histórico não são apagados. */
export const limparCartoes = () => rodar('DELETE FROM cartoes WHERE em < ?', Date.now() - CARTOES_DE);

// ---------- Consultar ----------

export const NA_PAGINA = 8;
export const FILTROS = {
	todas: { nome: 'Todas', onde: '1 = 1' },
	falhas: { nome: 'Com falha', onde: "(publicacao IN ('falta', 'falhou') AND erro IS NOT NULL OR site = 'recusado' OR (site = 'falta' AND siteErro IS NOT NULL))" },
	semDm: { nome: 'DM que não chegou', onde: "dm = 'falhou'" },
	naoPublicadas: { nome: 'Sem publicação', onde: "publicacao IN ('nao', 'apagada')" },
	robux: { nome: 'Robux', onde: "categoria = 'robux'" },
	gamepass: { nome: 'Gamepass', onde: "categoria = 'gamepass'" },
	roleta: { nome: 'Roleta Robux', onde: "categoria = 'roleta'" },
	raspadinha: { nome: 'Raspadinha Pix', onde: "categoria = 'raspadinha'" },
	nitro: { nome: 'Discord Nitro', onde: "categoria = 'nitro'" },
	decoracoes: { nome: 'Decoração de Perfil', onde: "categoria = 'decoracoes'" },
	impulsos: { nome: 'Impulsos Discord', onde: "categoria = 'impulsos'" },
	desfeitas: { nome: 'Desfeitas', onde: "situacao = 'desfeita'" },
} as const;
export type Filtro = keyof typeof FILTROS;
export const ehFiltro = (v: unknown): v is Filtro => typeof v === 'string' && Object.hasOwn(FILTROS, v);

/** `quem` = só as entregas desta pessoa. */
export function listar(guild: string, filtro: Filtro, pagina: number, quem: string | null = null, porPagina = NA_PAGINA): { total: number; itens: Entrega[] } {
	const onde = `guild = ? AND (? IS NULL OR quem = ?) AND ${filtro === 'desfeitas' ? '' : "situacao != 'desfeita' AND "}${FILTROS[filtro].onde}`;
	const total = um<{ n: number }>(`SELECT count(*) AS n FROM entregas WHERE ${onde}`, guild, quem, quem)!.n;
	return { total, itens: porPagina ? lerEntregas(`${onde} ORDER BY em DESC, chave DESC LIMIT ? OFFSET ?`, guild, quem, quem, porPagina, pagina * porPagina) : [] };
}
/** Pelo pedido, pela compra, pelo cliente (ID ou nome no Discord) ou pela conta do Roblox. */
export function procurar(guild: string, busca: string, quem: string | null = null, limite = NA_PAGINA): Entrega[] {
	const b = busca.trim().replace(/^[#@]/, '').toLowerCase();
	if (!b) return [];
	const parte = `%${b.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
	return lerEntregas(
		`guild = ? AND (? IS NULL OR quem = ?) AND (lower(pedido) = ? OR lower(compra) = ? OR lower(pedido) LIKE ? ESCAPE '\\' OR pessoa = ? OR lower(usuario) = ? OR lower(json_extract(dados, '$.roblox.usuario')) = ? OR json_extract(dados, '$.roblox.id') = ?) ORDER BY em DESC, chave DESC LIMIT ?`,
		guild, quem, quem, b, b, parte, b, b, b, b, limite,
	);
}
export const daPessoa = (guild: string, pessoa: string, limite = 10) => lerEntregas("guild = ? AND pessoa = ? AND situacao = 'entregue' ORDER BY em DESC, chave DESC LIMIT ?", guild, pessoa, limite);

export interface Contagem {
	entregues: number;
	publicadas: number;
	esperando: number;
	falhas: number;
}
export const contar = (guild: string, quem: string | null = null): Contagem =>
	um<Contagem>(
		`SELECT coalesce(sum(situacao = 'entregue'), 0) AS entregues, coalesce(sum(publicacao = 'publicada'), 0) AS publicadas, coalesce(sum(publicacao = 'falta'), 0) AS esperando, coalesce(sum(${FILTROS.falhas.onde}), 0) AS falhas FROM entregas WHERE guild = ? AND (? IS NULL OR quem = ?) AND situacao != 'desfeita'`,
		guild, quem, quem,
	)!;
