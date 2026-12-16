import { randomBytes } from 'node:crypto';
import { lerModulo, salvarModulo, verModulo } from '../armazenamento';

/**
 * A IA de atendimento de cada servidor: se está ligada, o que a equipe ensinou, o que ela
 * aprendeu sozinha (o jeito de escrever da equipe e as soluções) e os canais de dúvidas.
 */

export const MODULO_IA = 'ia';
/** Lições guardadas por servidor (as mais antigas aprendidas sozinha saem primeiro). */
export const MAX_LICOES = 150;
/** Mensagens da equipe guardadas como exemplo do jeito de escrever. */
export const MAX_EXEMPLOS = 20;
export const MAX_ESTILO = 1200;
export const MAX_PROBLEMA = 200;
export const MAX_SOLUCAO = 700;
export const MAX_EXEMPLO = 300;
/** Cada campo do "Ensinar a IA". */
export const MAX_INFORMACAO = 4000;
/** Canais de dúvidas por servidor. */
export const MAX_CANAIS_DUVIDAS = 5;

export interface Licao {
	id: string;
	problema: string;
	solucao: string;
	/** De onde veio: um ticket, o canal de dúvidas ou a equipe escreveu. */
	origem: 'ticket' | 'duvida' | 'manual';
	em: number;
}

export interface InformacoesDaLoja {
	regras: string;
	pagamento: string;
	entrega: string;
	extras: string;
}

export interface ConfigIa {
	/** A IA atende neste servidor (nas opções de ticket com a IA ligada e nos canais de dúvidas). */
	ligada: boolean;
	/** Como a IA se apresenta. */
	nome: string;
	/** Aprender com o atendimento da equipe. */
	aprender: boolean;
	/** O que a equipe escreveu para a IA saber ("Ensinar a IA"). */
	informacoes: InformacoesDaLoja;
	duvidas: {
		canais: string[];
		/** O canal citado quando ela não sabe responder ("abra um ticket em #canal"). */
		citarId: string | null;
		/** Segundos entre uma resposta e outra para a mesma pessoa (com "todas", o que ela mandar nesse tempo é respondido junto, no fim). */
		espera: number;
		/** Responder toda mensagem do canal, até da equipe (e não só as perguntas). Dados antigos não têm: vale como ligado. */
		todas: boolean;
	};
	limites: {
		/** Respostas da IA em cada ticket (depois disso ela chama a equipe). */
		porTicket: number;
		/** Pedidos à IA por dia neste servidor (protege a conta da API). */
		porDia: number;
	};
	uso: { dia: string; pedidos: number };
	/** O jeito de escrever da equipe, aprendido. */
	estilo: string;
	exemplos: string[];
	licoes: Licao[];
	estatisticas: { respostas: number; chamouEquipe: number; duvidas: number; naoSoube: number; aprendidas: number };
}

export const padraoIa = (): ConfigIa => ({
	ligada: true,
	nome: 'Assistente',
	aprender: true,
	informacoes: { regras: '', pagamento: '', entrega: '', extras: '' },
	duvidas: { canais: [], citarId: null, espera: 20, todas: true },
	limites: { porTicket: 20, porDia: 400 },
	uso: { dia: '', pedidos: 0 },
	estilo: '',
	exemplos: [],
	licoes: [],
	estatisticas: { respostas: 0, chamouEquipe: 0, duvidas: 0, naoSoube: 0, aprendidas: 0 },
});

/** A IA responde toda mensagem dos canais de dúvidas? (verIa não completa o padrão: sem o campo, vale como ligado) */
export const respondeTodas = (c: Readonly<ConfigIa>): boolean => c.duvidas.todas !== false;

/** Uma cópia (para mudar e salvar com salvarIa). */
export const lerIa = (guildId: string) => lerModulo(guildId, MODULO_IA, padraoIa);
/** Sem copiar (para olhar rápido). Não mude o objeto. */
export const verIa = (guildId: string): Readonly<ConfigIa> => verModulo<ConfigIa>(guildId, MODULO_IA) ?? padraoIa();

export function salvarIa(guildId: string, c: ConfigIa, { logo = true } = {}) {
	if (c.licoes.length > MAX_LICOES) c.licoes = podarLicoes(c.licoes);
	if (c.exemplos.length > MAX_EXEMPLOS) c.exemplos = c.exemplos.slice(-MAX_EXEMPLOS);
	salvarModulo(guildId, MODULO_IA, c, { logo });
}

export const novoIdDeLicao = () => randomBytes(4).toString('hex');

/** Tira as lições a mais: primeiro as aprendidas sozinha, das mais antigas; as escritas pela equipe ficam. */
export function podarLicoes(licoes: Licao[]): Licao[] {
	const sobra = licoes.length - MAX_LICOES;
	if (sobra <= 0) return licoes;
	const sair = new Set(
		[...licoes]
			.filter((l) => l.origem !== 'manual')
			.sort((a, b) => a.em - b.em)
			.slice(0, sobra)
			.map((l) => l.id),
	);
	const ficam = licoes.filter((l) => !sair.has(l.id));
	// Só lições da equipe e ainda passou: as mais antigas delas saem
	return ficam.length > MAX_LICOES ? [...ficam].sort((a, b) => a.em - b.em).slice(-MAX_LICOES) : ficam;
}

// ---------- Uso diário ----------

const FUSO = 'America/Sao_Paulo';
/** "2026-12-11" no horário de Brasília. */
export const hoje = (agora = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(agora));

/** Pedidos à IA feitos hoje neste servidor. */
export function usoDeHoje(guildId: string): number {
	const u = verIa(guildId).uso;
	return u.dia === hoje() ? u.pedidos : 0;
}

/** Ainda dá para pedir à IA hoje? */
export const dentroDoLimiteDiario = (guildId: string) => usoDeHoje(guildId) < verIa(guildId).limites.porDia;

/** Conta um pedido à IA (salva junto com as próximas mudanças). */
export function contarPedido(guildId: string) {
	const c = lerIa(guildId);
	const dia = hoje();
	if (c.uso.dia !== dia) c.uso = { dia, pedidos: 0 };
	c.uso.pedidos++;
	salvarIa(guildId, c, { logo: false });
}

// ---------- Lições parecidas ----------

const PALAVRAS_VAZIAS = new Set(
	'a o as os um uma uns umas de da do das dos em no na nos nas por para pra com sem que e ou se é eu meu minha voce você vc ele ela isso esse essa este esta como qual quando onde não nao sim mais muito já ja tem ter foi ser está esta estou'.split(
		' ',
	),
);

/** As palavras que importam de um texto (sem acento, sem as palavras vazias). */
export function palavrasDe(texto: string): Set<string> {
	return new Set(
		texto
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.filter((p) => p.length > 1 && !PALAVRAS_VAZIAS.has(p)),
	);
}

/** Quanto dois textos se parecem (0 a 1), pelas palavras em comum. */
export function parecenca(a: string, b: string): number {
	const pa = palavrasDe(a);
	const pb = palavrasDe(b);
	if (!pa.size || !pb.size) return 0;
	let comuns = 0;
	for (const p of pa) if (pb.has(p)) comuns++;
	return comuns / (pa.size + pb.size - comuns);
}

/** A partir de quanto duas lições contam como a mesma (a nova atualiza a antiga). */
export const MESMA_LICAO = 0.55;

/**
 * Junta lições novas às que já existem: uma parecida com uma antiga atualiza a antiga (a solução
 * mais nova vale); as outras entram. Devolve quantas entraram de verdade.
 */
export function juntarLicoes(c: ConfigIa, novas: { problema: string; solucao: string }[], origem: Licao['origem'], agora = Date.now()): number {
	let entraram = 0;
	for (const n of novas) {
		const problema = n.problema.trim().slice(0, MAX_PROBLEMA);
		const solucao = n.solucao.trim().slice(0, MAX_SOLUCAO);
		if (problema.length < 5 || solucao.length < 5) continue;
		const parecida = c.licoes
			.map((l) => ({ l, p: parecenca(l.problema, problema) }))
			.filter((x) => x.p >= MESMA_LICAO)
			.sort((a, b) => b.p - a.p)[0]?.l;
		// Uma lição escrita pela equipe não é trocada pelo que a IA aprendeu sozinha
		if (parecida) {
			if (parecida.origem === 'manual' && origem !== 'manual') continue;
			parecida.problema = problema;
			parecida.solucao = solucao;
			parecida.origem = origem;
			parecida.em = agora;
			continue;
		}
		c.licoes.push({ id: novoIdDeLicao(), problema, solucao, origem, em: agora });
		entraram++;
	}
	if (c.licoes.length > MAX_LICOES) c.licoes = podarLicoes(c.licoes);
	return entraram;
}
