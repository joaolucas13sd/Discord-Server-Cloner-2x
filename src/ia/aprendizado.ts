import { anonimizar } from './anonimizar';
import { ErroDaIa, iaConfigurada, perguntarJson } from './provedor';
import { MAX_ESTILO, MAX_EXEMPLO, MAX_EXEMPLOS, contarPedido, dentroDoLimiteDiario, juntarLicoes, lerIa, salvarIa, verIa } from './dados';

/**
 * A IA aprende sozinha com a equipe: quando um ticket em que a equipe atendeu fecha (ou quando
 * alguém da equipe responde no canal de dúvidas), ela estuda o atendimento e guarda o jeito de
 * escrever da equipe, alguns exemplos e as soluções que servem para outros clientes.
 *
 * Antes de qualquer coisa o texto passa pelo anonimizar (sem e-mails, CPF, telefones, logins,
 * senhas, chaves, links com dados), e o que volta passa de novo.
 */

export interface FalaParaAprender {
	quem: 'cliente' | 'equipe' | 'ia';
	texto: string;
}

/** Tamanho máximo do atendimento mandado para estudo (o começo e o fim, se passar). */
const MAX_ATENDIMENTO = 14_000;
/** A equipe precisa ter escrito pelo menos isso para valer a pena estudar. */
const MINIMO_DA_EQUIPE = 40;

const SCHEMA = {
	type: 'object',
	properties: {
		estilo: { type: 'string' },
		exemplos: { type: 'array', items: { type: 'string' } },
		licoes: {
			type: 'array',
			items: {
				type: 'object',
				properties: { problema: { type: 'string' }, solucao: { type: 'string' } },
				required: ['problema', 'solucao'],
				additionalProperties: false,
			},
		},
	},
	required: ['estilo', 'exemplos', 'licoes'],
	additionalProperties: false,
} as const;

const INSTRUCOES = `Você estuda como a equipe de suporte de uma loja atende os clientes no Discord, para que o assistente virtual da loja aprenda a atender do mesmo jeito.

Do atendimento em <atendimento>, devolva:
1. estilo: como a EQUIPE escreve (tom, formalidade, cumprimentos, despedidas, emojis, tamanho das mensagens, expressões típicas). Junte com o estilo já conhecido (em <estilo_conhecido>) num texto único, em tópicos curtos, com até 800 caracteres. Se o atendimento não mostrar nada novo, devolva o estilo conhecido como está.
2. exemplos: até 2 mensagens curtas da EQUIPE que mostrem bem o jeito de escrever, reescritas sem nenhum dado do cliente (nome, pedido, valores dele, contas, links, códigos). Lista vazia se não houver boas.
3. licoes: até 4 lições que sirvam para OUTROS clientes: "problema" (a dúvida ou o problema, em uma frase) e "solucao" (como a equipe resolveu ou respondeu, passo a passo se precisar). Só o que a equipe fez ou disse: ignore o que o assistente virtual (ia) escreveu. Sem dados do cliente. Nada de casos que só valem para aquele pedido. Não repita lições de <licoes_conhecidas>, a não ser que a equipe tenha mostrado uma solução diferente. Lista vazia se nada servir.
Não invente nada que não esteja no atendimento.`;

function textoDoAtendimento(falas: FalaParaAprender[]): string {
	const nomes = { cliente: 'Cliente', equipe: 'Equipe', ia: 'Assistente virtual (ia)' } as const;
	const linhas = falas.map((f) => `${nomes[f.quem]}: ${anonimizar(f.texto).replace(/\s+\n/g, '\n').trim()}`).filter((l) => l.length > 10);
	const texto = linhas.join('\n');
	if (texto.length <= MAX_ATENDIMENTO) return texto;
	const metade = Math.floor(MAX_ATENDIMENTO / 2);
	return `${texto.slice(0, metade)}\n(…)\n${texto.slice(-metade)}`;
}

/** Vale a pena estudar esse atendimento? (a IA ligada para aprender e a equipe escreveu algo) */
export function valeAprender(guildId: string, falas: FalaParaAprender[]): boolean {
	const c = verIa(guildId);
	if (!c.ligada || !c.aprender || !iaConfigurada()) return false;
	return falas.filter((f) => f.quem === 'equipe').reduce((n, f) => n + f.texto.trim().length, 0) >= MINIMO_DA_EQUIPE;
}

/** Um de cada vez, em segundo plano (aprender nunca atrasa o atendimento). */
let fila: Promise<unknown> = Promise.resolve();

/** Estuda o atendimento e guarda o que aprendeu. Devolve quantas lições novas entraram. */
export function aprender(guildId: string, falas: FalaParaAprender[], origem: 'ticket' | 'duvida'): Promise<number> {
	const vez = fila.then(() => estudar(guildId, falas, origem));
	fila = vez.catch(() => {});
	return vez;
}

async function estudar(guildId: string, falas: FalaParaAprender[], origem: 'ticket' | 'duvida'): Promise<number> {
	if (!valeAprender(guildId, falas) || !dentroDoLimiteDiario(guildId)) return 0;
	const antes = verIa(guildId);
	const conhecidas = antes.licoes
		.slice(-60)
		.map((l) => `- ${l.problema}`)
		.join('\n');
	contarPedido(guildId);
	const r = await perguntarJson<{ estilo?: unknown; exemplos?: unknown; licoes?: unknown }>({
		sistema: [{ texto: INSTRUCOES }],
		falas: [
			{
				papel: 'user',
				texto: `<estilo_conhecido>\n${antes.estilo || '(nenhum ainda)'}\n</estilo_conhecido>\n<licoes_conhecidas>\n${conhecidas || '(nenhuma ainda)'}\n</licoes_conhecidas>\n<atendimento>\n${textoDoAtendimento(falas)}\n</atendimento>`,
			},
		],
		formato: SCHEMA,
		esforco: 'low',
		maxTokens: 6000,
	});
	if (!r || typeof r !== 'object') throw new ErroDaIa('a resposta da IA veio num formato errado', 'resposta');
	const c = lerIa(guildId);
	if (typeof r.estilo === 'string' && r.estilo.trim().length >= 20) c.estilo = anonimizar(r.estilo.trim()).slice(0, MAX_ESTILO);
	const exemplos = Array.isArray(r.exemplos) ? r.exemplos.filter((e): e is string => typeof e === 'string' && e.trim().length >= 8).slice(0, 2) : [];
	for (const e of exemplos) {
		const limpo = anonimizar(e.trim()).slice(0, MAX_EXEMPLO);
		if (!c.exemplos.includes(limpo)) c.exemplos.push(limpo);
	}
	c.exemplos = c.exemplos.slice(-MAX_EXEMPLOS);
	const licoes = Array.isArray(r.licoes)
		? r.licoes
				.filter((l): l is { problema: string; solucao: string } => !!l && typeof l === 'object' && typeof l.problema === 'string' && typeof l.solucao === 'string')
				.slice(0, 4)
				.map((l) => ({ problema: anonimizar(l.problema), solucao: anonimizar(l.solucao) }))
		: [];
	const novas = juntarLicoes(c, licoes, origem);
	c.estatisticas.aprendidas += novas;
	salvarIa(guildId, c);
	return novas;
}
