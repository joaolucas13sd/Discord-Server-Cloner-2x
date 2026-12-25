import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * De onde vem o que está rodando agora (um serviço, um comando, um evento do Discord) e como andam as tarefas que se
 * repetem. O Olho de Deus lê daqui: um erro no meio de uma tarefa aparece com o nome dela, sem cada módulo avisar.
 */
export interface Contexto {
	tipo: 'servico' | 'interacao' | 'evento';
	/** Como aparece para a equipe: "Sorteios", "Comando /painel". */
	area: string;
	/** O módulo (src/<pasta>/dependencias.ts), quando dá para saber. */
	modulo?: string;
}
const contexto = new AsyncLocalStorage<Contexto>();
export const emArea = <T>(c: Contexto, fazer: () => T): T => contexto.run(c, fazer);
export const areaAtual = (): Contexto | undefined => contexto.getStore();

export interface Tarefa {
	nome: string;
	/** O serviço que a ligou: um erro no meio dela aparece com o nome dele. */
	contexto: Contexto;
	/** De quanto em quanto tempo repete; null = só quando chega a hora de algo. */
	aCada: number | null;
	/** A última volta que começou e a última que terminou. */
	comecou: number;
	terminou: number | null;
	/** As voltas que ainda não terminaram. */
	abertas: Set<number>;
}
const tarefas = new Map<string, Tarefa>();
export const tarefasLigadas = (): readonly Readonly<Tarefa>[] => [...tarefas.values()];
/** O serviço vai parar ou ligar de novo: as tarefas dele começam do zero. */
export function esquecerTarefas(servico: string) {
	for (const [k, t] of tarefas) if (t.contexto.area === servico) tarefas.delete(k);
}

function anotar(nome: string, aCada: number | null): Tarefa {
	const atual = areaAtual();
	const t: Tarefa = { nome, contexto: atual?.tipo === 'servico' ? atual : { tipo: 'servico', area: nome }, aCada, comecou: Date.now(), terminou: null, abertas: new Set() };
	tarefas.set(nome, t);
	return t;
}
/** Uma volta da tarefa. Um erro solto na promessa vai para o console com o nome dela. */
function volta(t: Tarefa, fazer: () => unknown): void {
	const inicio = Date.now();
	t.comecou = inicio;
	const r = fazer();
	if (!(r instanceof Promise)) {
		t.terminou = Date.now();
		return;
	}
	if (t.abertas.size < 50) t.abertas.add(inicio);
	r.catch((e: unknown) => console.error(`${t.nome}: erro na tarefa:`, e)).finally(() => {
		t.abertas.delete(inicio);
		t.terminou = Date.now();
	});
}

/** `setInterval` de uma tarefa do bot. Devolva a promessa da volta em `fazer`: é assim que se vê uma que ficou presa. */
export function repetir(nome: string, fazer: () => unknown, ms: number): NodeJS.Timeout {
	const t = anotar(nome, ms);
	return setInterval(
		() =>
			emArea(t.contexto, () => {
				try {
					volta(t, fazer);
				} catch (e) {
					console.error(`${nome}: erro na tarefa:`, e);
				}
			}),
		ms,
	);
}

/** Para as tarefas que marcam a própria hora com `setTimeout`: `setTimeout(tarefa('Sorteios', verificar), espera)`. */
export function tarefa(nome: string, fazer: () => unknown): () => void {
	return () => {
		// Quem marcou a hora pode ter sido um botão do painel: o erro é da tarefa, e não de quem tocou nele
		const t = tarefas.get(nome) ?? anotar(nome, null);
		emArea(t.contexto, () => volta(t, fazer));
	};
}
