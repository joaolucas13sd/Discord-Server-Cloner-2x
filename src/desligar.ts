/**
 * Desligar direito quando a hospedagem reinicia o bot. Ela pode matar o processo a qualquer momento: o que
 * ainda não foi salvo vai para o disco antes de tudo, e nenhum passo que falhe ou demore segura os outros.
 */
interface Passos {
	/** Grava no disco o que está só na memória. Roda no começo e no fim. */
	salvar(): void;
	/** Manda as últimas mudanças para os canais de registro. */
	registrar(): Promise<unknown>;
	/** Para os relógios. */
	parar(): void;
	/** Fecha a conexão com o Discord. */
	desconectar(): Promise<unknown> | undefined;
}

const avisar = (oQue: string, e: unknown) => console.error(`Ao desligar, não consegui ${oQue}:`, e instanceof Error ? e.message : e);

function tentar(oQue: string, fazer: () => void) {
	try {
		fazer();
	} catch (e) {
		avisar(oQue, e);
	}
}

/** Espera terminar, mas só até o prazo. */
async function comPrazo(oQue: string, fazer: () => Promise<unknown> | undefined, prazo: number) {
	let relogio: NodeJS.Timeout | undefined;
	try {
		await Promise.race([fazer(), new Promise((r) => (relogio = setTimeout(r, prazo)))]);
	} catch (e) {
		avisar(oQue, e);
	} finally {
		clearTimeout(relogio);
	}
}

export async function desligarDireito(passos: Passos, prazo = 3000): Promise<void> {
	tentar('salvar', passos.salvar);
	await comPrazo('mandar os últimos registros', passos.registrar, prazo);
	tentar('parar os serviços', passos.parar);
	// De novo: o que mudou enquanto os registros saíam
	tentar('salvar', passos.salvar);
	await comPrazo('fechar a conexão', passos.desconectar, prazo);
}
