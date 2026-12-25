import type { Client, Guild, GuildMember } from 'discord.js';
import { MAX_RESPOSTA, blocoDaEquipe } from '../ia/atendente';
import { baseDoSite } from '../ia/conhecimento';
import { contarPedido, dentroDoLimiteDiario, verIa } from '../ia/dados';
import { textoPermanente } from '../ia/memoria';
import { ErroDaIa, perguntarJson, refazerSemImagens, traduzirErro, type FalaParaIa, type ParteDoSistema } from '../ia/provedor';
import { semAcentos } from '../util/busca';
import type { Pedido } from './confirmar';
import { instrucoes, instrucoesDoResultado, ofertaPara, paraContinuar, type Oferta } from './contexto';
import { kiroLigado } from './dados';
import { usarFerramenta, type Chamada, type Saida } from './executar';
import { anotarConversa, emFalas, guardarTarefa, lembrarAqui, preferenciaServe } from './memoria';
import { apareceAqui, nivelDe, quemViu } from './niveis';
import type { FerramentaDeclarada } from './registro';
import type { Lugar, Nivel, Resultado } from './tipos';

/**
 * Quem conduz a conversa: entende o pedido com a IA, usa a ferramenta certa pelo caminho que confere tudo (executar.ts) e
 * responde com o que ela trouxe. A IA escolhe; o bot decide se pode. O que ela escreve sobre um resultado só vale se os
 * números estiverem nele, e sem a IA uma consulta clara ainda funciona.
 */

export interface PedidoAoKiro {
	client: Client<true>;
	guild: Guild;
	member: GuildMember;
	lugar: Lugar;
	texto: string;
	imagens?: string[];
	/** As mensagens recentes do canal; sem isto, o que o Kiro lembra da conversa com a pessoa. */
	historico?: FalaParaIa[];
	/** Num canal em que nem toda mensagem é para ele. */
	podeIgnorar?: boolean;
	/** A IA do ticket já escolheu a ferramenta: começo por ela, sem perguntar de novo. */
	decidido?: { ferramenta: string; parametros: unknown; analisar: boolean };
	andamento?(texto: string): void;
}

export interface RespostaDoKiro {
	/** Em `limite` e `falhou`, a IA não respondeu: o texto é o motivo, para a equipe. */
	acao: 'respondeu' | 'perguntou' | 'nao_sei' | 'ignorou' | 'limite' | 'falhou';
	texto: string;
	/** O que as ferramentas trouxeram, para mostrar embaixo. */
	resultado: Resultado | null;
	confirmar: { pedido: Pedido; ferramenta: FerramentaDeclarada; mudou: boolean } | null;
	/** Só quem pediu pode ver. */
	privada: boolean;
	/** Uma preferência que a pessoa pediu para guardar (só guardo depois que ela tocar no botão). */
	lembrar: string | null;
	/** A ferramenta foi recusada ou falhou: o pedido continua sem solução. */
	semSaida: boolean;
	/** O nível de quem pediu. */
	nivel: Nivel;
}
/** Enquanto monto a resposta, o nível ainda não entrou nela. */
type Parcial = Omit<RespostaDoKiro, 'nivel'>;

/** Quantas ferramentas uma pergunta pode usar em sequência. */
const MAX_PASSOS = 3;
const MAX_DADOS = 2400;

// ---------- O que a IA devolve ----------

const ACOES = ['responder', 'perguntar', 'usar_ferramenta', 'nao_sei', 'ignorar'] as const;
interface Decisao {
	acao: (typeof ACOES)[number];
	mensagem: string;
	ferramenta: string;
	parametros: Record<string, string>;
	analisar: boolean;
	lembrar: string | null;
}

const formato = (ferramentas: readonly FerramentaDeclarada[], podeIgnorar: boolean) => ({
	type: 'object',
	properties: {
		acao: { type: 'string', enum: ACOES.filter((a) => podeIgnorar || a !== 'ignorar') },
		mensagem: { type: 'string' },
		ferramenta: { type: 'string', enum: ['', ...ferramentas.map((f) => f.id)] },
		parametros: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, valor: { type: 'string' } }, required: ['nome', 'valor'], additionalProperties: false } },
		analisar: { type: 'boolean' },
		lembrar: { type: 'string' },
	},
	required: ['acao', 'mensagem', 'ferramenta', 'parametros', 'analisar', 'lembrar'],
	additionalProperties: false,
});

function lerDecisao(bruto: Partial<Record<keyof Decisao, unknown>>): Decisao {
	const parametros: Record<string, string> = {};
	for (const p of Array.isArray(bruto.parametros) ? bruto.parametros.slice(0, 12) : []) {
		const { nome, valor } = (p ?? {}) as { nome?: unknown; valor?: unknown };
		if (typeof nome === 'string' && nome !== '__proto__' && (typeof valor === 'string' || typeof valor === 'number')) parametros[nome.trim()] = String(valor);
	}
	const mensagem = typeof bruto.mensagem === 'string' ? bruto.mensagem.trim().slice(0, MAX_RESPOSTA) : '';
	const ferramenta = typeof bruto.ferramenta === 'string' ? bruto.ferramenta.trim().toLowerCase() : '';
	const pedida = ACOES.find((a) => a === bruto.acao) ?? 'nao_sei';
	// Escolheu a ferramenta e errou a ação, ou o contrário
	const acao = pedida === 'usar_ferramenta' && !ferramenta ? (mensagem ? 'responder' : 'nao_sei') : pedida;
	return { acao, mensagem, ferramenta, parametros, analisar: bruto.analisar === true, lembrar: typeof bruto.lembrar === 'string' ? preferenciaServe(bruto.lembrar) : null };
}

const TENTA_DE_NOVO = new Set(['limite', 'ocupada', 'fora', 'resposta']);
/** Quanto espero para tentar de novo: a segunda espera dá tempo de o limite por minuto passar. */
export const esperas = { entreTentativas: [3000, 25_000] };

interface Pergunta {
	sistema: ParteDoSistema[];
	falas: FalaParaIa[];
	ferramentas: readonly FerramentaDeclarada[];
	podeIgnorar?: boolean;
	/** O pedido que vem depois de um resultado. */
	curto?: boolean;
	andamento?(texto: string): void;
}

async function perguntar(guildId: string, { sistema, falas, ferramentas, podeIgnorar = false, curto = false, andamento }: Pergunta): Promise<Decisao> {
	let semImagens = false;
	for (let vez = 0; ; vez++) {
		if (!dentroDoLimiteDiario(guildId)) throw new ErroDaIa('os pedidos de hoje acabaram', 'limite');
		contarPedido(guildId);
		try {
			const enviar = semImagens ? falas.map((f) => ({ ...f, imagens: undefined })) : falas;
			return lerDecisao(await perguntarJson({ sistema, falas: enviar, formato: formato(ferramentas, podeIgnorar), esforco: 'low', maxTokens: 3000, curto }));
		} catch (e) {
			const erro = traduzirErro(e);
			if (erro.tipo === 'pedido' && !semImagens && falas.some((f) => f.imagens?.length) && refazerSemImagens()) {
				semImagens = true;
				vez--;
				continue;
			}
			// No pedido curto, o resultado já está na mão: não faço a pessoa esperar
			if (vez >= esperas.entreTentativas.length || curto || !TENTA_DE_NOVO.has(erro.tipo)) throw erro;
			if (vez) andamento?.('Tem muita gente falando comigo agora. Já te respondo');
			await new Promise((r) => setTimeout(r, esperas.entreTentativas[vez]));
			// Enquanto eu esperava, a equipe pode ter me desligado
			if (!kiroLigado(guildId)) throw erro;
		}
	}
}

// ---------- O que a IA escreveu confere? ----------

/** Os números com 2 algarismos ou mais, sem os pontos e as vírgulas: "1.234,50" → "123450". */
const numerosDe = (t: string) => [...t.matchAll(/\d[\d.,]*\d/g)].map((m) => m[0].replace(/[.,]/g, ''));
const temNumeroDeFora = (t: string, fontes: string) => {
	const conhecidos = new Set(numerosDe(fontes));
	return numerosDe(t).some((n) => !conhecidos.has(n));
};
/** "1.234,50", "19.90" e "20" em centavos. */
function centavos(n: string): number {
	const [, inteiro, fracao = ''] = /^([\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(n.replace(/[.,]+$/, '')) ?? [];
	return Number((inteiro ?? '').replace(/[.,]/g, '')) * 100 + Number(fracao.padEnd(2, '0'));
}
/** Um preço que não está em nada do que a loja informa. */
function precoDeFora(guild: Guild, t: string, conversa: string): boolean {
	const precos = [...t.matchAll(/R\$\s*(\d[\d.,]*)/g)].map((m) => centavos(m[1]));
	if (!precos.length) return false;
	const c = verIa(guild.id);
	const permanente = textoPermanente(guild.id, c);
	const conhecidos = new Set([permanente.texto, blocoDaEquipe(c, permanente), baseDoSite()?.texto ?? '', conversa].flatMap((x) => [...x.matchAll(/\d[\d.,]*/g)].map((m) => centavos(m[0]))));
	return precos.some((p) => !conhecidos.has(p));
}

// ---------- As respostas ----------

const resposta = (acao: RespostaDoKiro['acao'], texto: string, r: Partial<Parcial> = {}): Parcial => ({ acao, texto, resultado: null, confirmar: null, privada: false, lembrar: null, semSaida: false, ...r });
/** A IA achou que não era para ela, mas ali toda mensagem recebe resposta. */
const SEM_PERGUNTA = 'Opa! Se precisar de algo, é só falar que eu te ajudo.';

type Feito = Extract<Saida, { tipo: 'feito' }>;
/** O que as ferramentas trouxeram, na ordem. */
const juntar = (feitos: Feito[]): Resultado => ({
	resposta: feitos.map((f) => f.resultado.resposta).join('\n'),
	blocos: feitos.flatMap((f) => f.resultado.blocos ?? []),
	botoes: feitos.flatMap((f) => f.resultado.botoes ?? []).slice(0, 5),
	arquivo: feitos.map((f) => f.resultado.arquivo).find(Boolean),
});
/** A frase da IA que vem antes do resultado: curta e sem contar nada que ela ainda não viu. */
const abertura = (d: Decisao, f: FerramentaDeclarada) => (f.categoria === 'consulta' && d.mensagem.length <= 160 && !/\d|\n/.test(d.mensagem) ? d.mensagem : '');

/** A IA não respondeu. Uma consulta clara, que não pede nenhum dado, ainda dá para fazer. */
async function semIa(p: PedidoAoKiro, chamada: Chamada, oferta: Oferta, erro: ErroDaIa): Promise<Parcial> {
	const pedido = semAcentos(p.texto);
	const f = oferta.pode.find((x) => x.categoria === 'consulta' && x.pistas?.test(pedido) && !x.parametros?.some((y) => y.obrigatorio));
	const saida = f && (await usarFerramenta(chamada, f.id, {}));
	if (saida?.tipo === 'feito') return resposta('respondeu', `${saida.resultado.resposta}\n-# A minha IA está sem resposta agora, então fiz só esta consulta.`, { resultado: saida.resultado, privada: !apareceAqui(saida.ferramenta, p.lugar, p.member.id) });
	return resposta(erro.tipo === 'limite' && !dentroDoLimiteDiario(p.guild.id) ? 'limite' : 'falhou', erro.message);
}

async function decidir(p: PedidoAoKiro, nivel: Nivel): Promise<Parcial> {
	const { guild, member, lugar } = p;
	const memoria = lembrarAqui(guild.id, member.id, lugar);
	const oferta = ofertaPara(guild, member, nivel);
	const chamada: Chamada = { client: p.client, guild, pessoaId: member.id, lugar, andamento: p.andamento };
	const pergunta: FalaParaIa = { papel: 'user', texto: p.texto || '(mandou só uma imagem)', imagens: p.imagens?.map((url) => ({ url })) };
	const historico = p.historico ?? emFalas(memoria);
	const assunto = [...historico.slice(-3).map((f) => f.texto.slice(-300)), p.texto].join(' ');
	const outras = paraContinuar(oferta, p.texto);
	const feitos: Feito[] = [];
	const pedidas = new Set<string>();
	/** O que mandei à IA depois dos resultados (sem o histórico: o pedido é curto). */
	const doResultado: FalaParaIa[] = [{ papel: 'user', texto: p.texto.slice(0, 1200) || '(uma imagem)' }];
	let privada = false;
	/** Termina com o que as ferramentas trouxeram. */
	const comResultado = (texto: string): Parcial => {
		const junto = juntar(feitos);
		return resposta('respondeu', texto || junto.resposta, { resultado: junto, privada });
	};
	let decidida = p.decidido ? lerDecisao({ ...p.decidido, acao: 'usar_ferramenta' }) : null;
	for (;;) {
		let d: Decisao;
		const depois = feitos.length > 0;
		try {
			d =
				decidida ??
				(depois
					? await perguntar(guild.id, { sistema: instrucoesDoResultado(guild, member, nivel, outras), falas: doResultado, ferramentas: outras, curto: true })
					: await perguntar(guild.id, { sistema: instrucoes(guild, member, nivel, lugar, memoria, oferta, assunto, !!p.podeIgnorar), falas: [...historico, pergunta], ferramentas: [...oferta.pode, ...oferta.restritas], podeIgnorar: p.podeIgnorar, andamento: p.andamento }));
			decidida = null;
		} catch (e) {
			const erro = traduzirErro(e);
			console.warn(`Kiro: a IA não respondeu em ${guild.name}:`, erro.message);
			return depois ? comResultado('') : semIa(p, chamada, oferta, erro);
		}
		if (d.acao !== 'usar_ferramenta') {
			if (depois) return comResultado(d.mensagem && !temNumeroDeFora(d.mensagem, doResultado.map((f) => f.texto).join('\n')) ? d.mensagem : '');
			if (d.acao === 'ignorar') return p.podeIgnorar ? resposta('ignorou', '') : resposta('respondeu', d.mensagem || SEM_PERGUNTA);
			// Um preço que não veio de lugar nenhum: confiro na loja em vez de repassar
			const conferir = precoDeFora(guild, d.mensagem, [...historico, pergunta].map((f) => f.texto).join('\n')) && oferta.pode.find((f) => f.id === 'buscar_produtos');
			if (!conferir) {
				const acao = d.acao === 'responder' && d.mensagem ? 'respondeu' : d.acao === 'perguntar' && d.mensagem ? 'perguntou' : 'nao_sei';
				return resposta(acao, d.mensagem, { lembrar: d.lembrar });
			}
			d = { ...d, acao: 'usar_ferramenta', mensagem: '', ferramenta: conferir.id, parametros: { busca: p.texto.slice(0, 150) }, analisar: false };
		}
		// A mesma consulta de novo, ou consultas demais: o que já veio é a resposta
		const marca = `${d.ferramenta}:${JSON.stringify(d.parametros)}`;
		if (depois && (pedidas.has(marca) || feitos.length >= MAX_PASSOS)) return comResultado('');
		pedidas.add(marca);
		const saida = await usarFerramenta(chamada, d.ferramenta, d.parametros);
		// O que é particular continua particular quando a ferramenta pergunta ou falha: a frase pode citar uma compra ou um pedido
		if ('ferramenta' in saida && saida.ferramenta) privada ||= !apareceAqui(saida.ferramenta, lugar, member.id);
		const antes = depois ? `${juntar(feitos).resposta}\n` : '';
		const parcial = { ...(depois ? { resultado: juntar(feitos) } : {}), privada };
		switch (saida.tipo) {
			case 'negado':
				return resposta('respondeu', `${antes}Isso eu não posso fazer para você: ${saida.motivo}.`, { ...parcial, semSaida: true });
			case 'falha':
			case 'palavra_errada':
				return resposta('respondeu', `${antes}Não consegui fazer isso: ${saida.tipo === 'falha' ? saida.motivo : 'a confirmação não valeu'}.`, { ...parcial, semSaida: true });
			case 'falta':
				guardarTarefa(guild.id, member.id, { ferramenta: saida.ferramenta.id, valores: saida.valores, falta: saida.parametro.nome, viu: quemViu(lugar, privada) });
				return resposta('perguntou', `${antes}${saida.motivo}`, parcial);
			case 'confirmar':
				guardarTarefa(guild.id, member.id, null);
				return resposta('respondeu', antes.trim(), { ...parcial, confirmar: saida });
			case 'feito':
				guardarTarefa(guild.id, member.id, null);
		}
		feitos.push(saida);
		if (!d.analisar || saida.resultado.pronta) {
			const inicio = depois ? '' : abertura(d, saida.ferramenta);
			return comResultado([inicio, juntar(feitos).resposta].filter(Boolean).join('\n'));
		}
		doResultado.push({ papel: 'assistant', texto: `(usei ${saida.ferramenta.id} ${JSON.stringify(d.parametros)})` }, { papel: 'user', texto: `Resultado de ${saida.ferramenta.id}:\n${(saida.resultado.dados ?? [saida.resultado.resposta, ...(saida.resultado.blocos ?? [])].join('\n')).slice(0, MAX_DADOS)}` });
	}
}

/** Atende um pedido e anota a conversa na memória da pessoa. */
export async function pensar(p: PedidoAoKiro): Promise<RespostaDoKiro> {
	const nivel = await nivelDe(p.client, p.member);
	const r = { ...(await decidir(p, nivel)), nivel };
	if (r.acao === 'respondeu' || r.acao === 'perguntou' || r.acao === 'nao_sei') {
		const disse = r.confirmar ? `${r.texto} (pedi a confirmação: ${r.confirmar.pedido.mudanca.titulo})` : r.texto;
		if (disse.trim()) anotarConversa(p.guild.id, p.member.id, p.texto, disse, quemViu(p.lugar, r.privada));
	}
	return r;
}
