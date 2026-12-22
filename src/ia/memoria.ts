import { randomBytes } from 'node:crypto';
import { lerModulo, salvarModulo } from '../armazenamento';
import { lerIa, salvarIa, type ConfigIa, type InformacoesDaLoja, type Licao } from './dados';

/**
 * A memória permanente da IA: quem ela é, como fala e como atende. Fica no banco do bot
 * (data/dados.json), num módulo só dela, e vai INTEIRA em todo pedido à IA.
 *
 * São quatro coisas separadas, e mexer numa não mexe nas outras:
 * 1. as instruções permanentes (aqui, módulo "ia_memoria"), com as versões anteriores;
 * 2. os conhecimentos ("Ensinar a IA" e as lições) e as configurações (dados.ts, módulo "ia");
 * 3. o histórico das conversas: são as próprias mensagens do Discord, lidas na hora de responder.
 *    Apagar as mensagens apaga só isso;
 * 4. o estado de cada atendimento (o ticket, a espera entre respostas): em tickets/.
 *
 * Só o painel (/painel → Tickets → IA) muda a memória, sempre por mudarMemoria, que guarda a versão de antes.
 */

export const MODULO_MEMORIA = 'ia_memoria';
export const MAX_VERSOES = 10;
/** O que vai inteiro em todo pedido, no máximo (o que a equipe ensinou e não couber vai quando tem a ver com a conversa). */
export const MAX_PERMANENTE = 9000;

export interface InstrucoesPermanentes {
	personalidade: string;
	tratamento: string;
	exemplos: string;
	regras: string;
	prioridades: string;
	encaminhamento: string;
	consulta: string;
}
export type CampoDaMemoria = keyof InstrucoesPermanentes;

/** Os campos, na ordem em que a IA lê. A soma dos máximos cabe em MAX_PERMANENTE. */
export const CAMPOS_DA_MEMORIA: { id: CampoDaMemoria; titulo: string; max: number; ajuda: string; exemplo: string }[] = [
	{ id: 'personalidade', titulo: 'Identidade e personalidade', max: 1200, ajuda: 'Quem ela é e o jeito dela. O nome fica em Nome e limites.', exemplo: 'Ex: Simpático, animado e direto. Gosta de jogos. Usa poucos emojis.' },
	{ id: 'tratamento', titulo: 'Como tratar os clientes', max: 600, ajuda: 'Como chamar cada cliente.', exemplo: 'Ex: Chame os clientes de Rei e as clientes de Rainha. Na dúvida, use o nome da pessoa.' },
	{ id: 'exemplos', titulo: 'Exemplos de comunicação', max: 1200, ajuda: 'Mensagens que mostram o jeito de falar.', exemplo: 'Ex: Fala, meu Rei! Pode deixar que eu te ajudo.' },
	{ id: 'regras', titulo: 'Regras gerais', max: 1200, ajuda: 'O que ela sempre faz e o que nunca faz.', exemplo: 'Ex: Sempre confirme o nome do produto antes de passar o preço.' },
	{ id: 'prioridades', titulo: 'Prioridades de atendimento', max: 800, ajuda: 'O que vem primeiro.', exemplo: 'Ex: 1. Problema com compra. 2. Dúvida de pagamento. 3. Dúvida de produto.' },
	{ id: 'encaminhamento', titulo: 'Quando mandar para o suporte', max: 800, ajuda: 'Os casos da equipe e o que ela tenta antes.', exemplo: 'Ex: Reembolso e conta com problema vão para a equipe. Dúvida simples, responda.' },
	{ id: 'consulta', titulo: 'Como usar os dados da loja', max: 600, ajuda: 'Como usar os produtos, preços e páginas que o bot lê da API e do site.', exemplo: 'Ex: Passe o preço só se estiver nos dados da loja e mande o link do produto.' },
];

/** O que uma versão guarda: tudo o que a equipe definiu (nada do que a IA aprendeu sozinha). */
interface Conteudo {
	nome: string;
	instrucoes: InstrucoesPermanentes;
	informacoes: InformacoesDaLoja;
	licoes: Licao[];
}
export interface VersaoDaMemoria extends Conteudo {
	id: string;
	/** Quando deixou de valer, quem mudou e o que mudou. */
	em: number;
	por: string;
	motivo: string;
}
export interface MemoriaDaIa {
	instrucoes: InstrucoesPermanentes;
	atualizadaEm: number;
	por: string | null;
	/** Da mais antiga para a mais nova. */
	versoes: VersaoDaMemoria[];
}

const instrucoesVazias = (): InstrucoesPermanentes => ({ personalidade: '', tratamento: '', exemplos: '', regras: '', prioridades: '', encaminhamento: '', consulta: '' });
const padrao = (): MemoriaDaIa => ({ instrucoes: instrucoesVazias(), atualizadaEm: 0, por: null, versoes: [] });

/** Uma cópia. Para mudar, use mudarMemoria. */
export const lerMemoria = (guildId: string): MemoriaDaIa => lerModulo(guildId, MODULO_MEMORIA, padrao);

const conteudoDe = (c: Readonly<ConfigIa>, m: Readonly<MemoriaDaIa>): Conteudo =>
	structuredClone({ nome: c.nome, instrucoes: m.instrucoes, informacoes: c.informacoes, licoes: c.licoes.filter((l) => l.origem === 'manual') });

/**
 * O único jeito de mudar o que a equipe definiu: guarda como estava (para poder restaurar), muda e
 * salva na hora. Devolve false se nada mudou.
 */
export function mudarMemoria(guildId: string, por: string, motivo: string, mudar: (c: ConfigIa, m: MemoriaDaIa) => void): boolean {
	const c = lerIa(guildId);
	const m = lerMemoria(guildId);
	const antes = conteudoDe(c, m);
	mudar(c, m);
	const mudou = JSON.stringify(antes) !== JSON.stringify(conteudoDe(c, m));
	if (mudou) {
		const em = Date.now();
		m.versoes = [...m.versoes, { ...antes, id: randomBytes(4).toString('hex'), em, por, motivo }].slice(-MAX_VERSOES);
		m.atualizadaEm = em;
		m.por = por;
		salvarModulo(guildId, MODULO_MEMORIA, m);
	}
	salvarIa(guildId, c);
	return mudou;
}

/** Volta ao que era numa versão guardada (o de agora também vira uma versão). O que a IA aprendeu sozinha continua. */
export function restaurarMemoria(guildId: string, versaoId: string, por: string): boolean {
	const v = lerMemoria(guildId).versoes.find((x) => x.id === versaoId);
	if (!v) return false;
	mudarMemoria(guildId, por, 'restaurou uma versão', (c, m) => {
		c.nome = v.nome;
		c.informacoes = structuredClone(v.informacoes);
		const daVersao = new Set(v.licoes.map((l) => l.id));
		c.licoes = [...c.licoes.filter((l) => l.origem !== 'manual' && !daVersao.has(l.id)), ...structuredClone(v.licoes)];
		m.instrucoes = { ...instrucoesVazias(), ...v.instrucoes };
	});
	return true;
}

export const TITULOS_DAS_INFORMACOES: Record<keyof InformacoesDaLoja, string> = { regras: 'Regras e políticas', pagamento: 'Pagamento', entrega: 'Entrega', extras: 'Outras informações' };

export interface TextoPermanente {
	texto: string;
	/** O que já foi inteiro aqui (e não se repete no resto do pedido). */
	informacoes: Set<keyof InformacoesDaLoja>;
	licoes: Set<string>;
}

/**
 * O texto que vai inteiro em todo pedido: as instruções permanentes e, no espaço que sobra, o que a
 * equipe escreveu em "Ensinar a IA" e nas lições (nunca o que a IA aprendeu sozinha).
 */
export function textoPermanente(guildId: string, c: Readonly<ConfigIa>): TextoPermanente {
	const { instrucoes } = lerMemoria(guildId);
	const partes: string[] = [];
	let usado = 0;
	const cabe = (t: string) => {
		if (usado + t.length + 2 > MAX_PERMANENTE) return false;
		usado += t.length + 2;
		return true;
	};
	for (const f of CAMPOS_DA_MEMORIA) {
		const valor = instrucoes[f.id].trim();
		if (!valor) continue;
		const t = `## ${f.titulo}\n${valor}`;
		usado += t.length + 2;
		partes.push(t);
	}
	const informacoes = new Set<keyof InformacoesDaLoja>();
	for (const [id, titulo] of Object.entries(TITULOS_DAS_INFORMACOES) as [keyof InformacoesDaLoja, string][]) {
		const valor = c.informacoes[id].trim();
		const t = `## ${titulo}\n${valor}`;
		if (!valor || !cabe(t)) continue;
		informacoes.add(id);
		partes.push(t);
	}
	const licoes = new Set<string>();
	const linhas: string[] = [];
	for (const l of c.licoes) {
		const t = `- ${l.problema} → ${l.solucao}`;
		if (l.origem !== 'manual' || !cabe(t)) continue;
		licoes.add(l.id);
		linhas.push(t);
	}
	if (linhas.length) partes.push(`## Regras escritas pela equipe (situação → o que fazer)\n${linhas.join('\n')}`);
	return { texto: partes.join('\n\n'), informacoes, licoes };
}
