/**
 * O bot se religa sozinho depois de um erro inesperado. Nem toda hospedagem faz isso: na Discloud, por
 * exemplo, o reinício automático (AUTORESTART) só existe nos planos pagos mais altos, e no grátis um
 * único erro deixaria o bot desligado até alguém perceber.
 *
 * O processo recomeça no mesmo lugar (mesmo PID), como em memoria-inicial.ts. As últimas quedas vão no
 * ambiente do processo novo: se ele cair várias vezes seguidas, a espera entre uma e outra cresce até 5
 * minutos (o Discord aceita no máximo 1.000 entradas de um bot por dia).
 */

const MARCA = 'BOT_QUEDAS';
/** Quedas mais velhas que isso não contam mais. */
const JANELA = 30 * 60_000;
const ESPERAS = [1_000, 5_000, 30_000, 2 * 60_000, 5 * 60_000];

type Execve = (arquivo: string, args: string[], ambiente: Record<string, string | undefined>) => never;

/** Quando o bot caiu nos últimos 30 minutos (ms). */
export function quedasRecentes(agora = Date.now(), marca = process.env[MARCA]): number[] {
	return (marca ?? '')
		.split(',')
		.map(Number)
		.filter((em) => em > 0 && em <= agora && agora - em < JANELA);
}

/** Quanto esperar antes de religar, contando a queda de agora. */
export const esperaDaQueda = (quedas: number) => ESPERAS[Math.min(Math.max(quedas, 1), ESPERAS.length) - 1];

/**
 * Religa o bot do zero. Só volta se não der (Windows, Node antigo ou pm2, que já religa sozinho):
 * aí quem chamou encerra com erro, e a hospedagem decide.
 */
export function religar(): void {
	const execve = (process as unknown as { execve?: Execve }).execve;
	if (typeof execve !== 'function' || process.platform === 'win32' || process.send || process.env.pm_id !== undefined) return;
	const agora = Date.now();
	const quedas = [...quedasRecentes(agora), agora].slice(-ESPERAS.length);
	const espera = esperaDaQueda(quedas.length);
	console.error(`🔁 Religando o bot em ${espera / 1000} s (queda ${quedas.length} dos últimos 30 minutos).`);
	// O processo está num estado incerto: espero parado, sem deixar mais nada rodar
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, espera);
	try {
		execve.call(process, process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], { ...process.env, [MARCA]: quedas.join(',') });
	} catch (e) {
		console.error('Não consegui religar o bot sozinho:', e instanceof Error ? e.message : e);
	}
}
