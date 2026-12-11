import path from 'node:path';
import v8 from 'node:v8';

/**
 * Liga o bot gastando menos memória (importante nos planos de 100 MB). O processo se reinicia uma
 * vez, no mesmo lugar (mesmo PID), com:
 * - `--max-semi-space-size=1`: por padrão o V8 deixa a área dos objetos novos crescer até
 *   2 × 16 MB e não devolve essa memória. Com 1 MB ela fica pequena, e o bot não fica mais lento;
 * - `--expose-gc`: para limpar a memória logo depois de montar uma imagem (vestiário das contas);
 * - limites fixos no malloc do Linux (`MALLOC_MMAP_THRESHOLD_` e `MALLOC_TRIM_THRESHOLD_`): o
 *   glibc passa a devolver ao sistema os blocos grandes que o bot solta, em vez de segurar
 *   dezenas de MB.
 * Só acontece no Node 22.15 ou mais novo (process.execve), fora do Windows e fora do pm2, que tem
 * as mesmas opções em ecosystem.config.cjs. Quando não dá para reiniciar, ao menos a área dos
 * objetos novos fica sem crescer (isso o V8 aceita com o processo já ligado).
 * Para desligar tudo: AJUSTE_DE_MEMORIA=0 no ambiente.
 */

const MARCA = 'BOT_MEMORIA_AJUSTADA';
export const OPCOES_DE_MEMORIA = ['--max-semi-space-size=1', '--expose-gc'];
export const MALLOC_ECONOMICO: Record<string, string> = {
	MALLOC_MMAP_THRESHOLD_: '131072',
	MALLOC_TRIM_THRESHOLD_: '131072',
	MALLOC_ARENA_MAX: '2',
};

type Execve = (arquivo: string, args: string[], ambiente: Record<string, string | undefined>) => never;

function reiniciarComMenosMemoria(): void {
	const execve = (process as unknown as { execve?: Execve }).execve;
	if (typeof execve !== 'function' || process.platform === 'win32') return;
	// Com canal de mensagens (pm2, cluster, fork) o processo novo perderia o canal
	if (process.send || process.env.pm_id !== undefined) return;
	const nome = (opcao: string) => opcao.split('=')[0];
	const opcoes = [...process.execArgv, ...OPCOES_DE_MEMORIA.filter((o) => !process.execArgv.some((a) => nome(a) === nome(o)))];
	const ambiente: Record<string, string | undefined> = { ...process.env, [MARCA]: '1' };
	for (const [chave, valor] of Object.entries(MALLOC_ECONOMICO)) ambiente[chave] ??= valor;
	try {
		execve.call(process, process.execPath, [process.execPath, ...opcoes, ...process.argv.slice(1)], ambiente);
	} catch {
		// Não deu para reiniciar: segue do jeito normal
	}
}

// Só o bot em si (lib/index.js), não scripts nem testes que usam os módulos
if (process.env[MARCA] !== '1' && process.env.AJUSTE_DE_MEMORIA !== '0' && require.main?.filename === path.join(__dirname, 'index.js')) {
	reiniciarComMenosMemoria();
	// Se chegou aqui, não reiniciou
	if (!process.execArgv.some((a) => a.startsWith('--max-semi-space-size'))) {
		try {
			v8.setFlagsFromString('--semi-space-growth-factor=1');
		} catch {
			// Fica do jeito padrão
		}
	}
}
