import type { Client } from 'discord.js';
import { servidoresComModulo } from '../armazenamento';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { conferirSegredo, vencer } from './acoes';
import { abrirBanco, copiarDoDia, fecharBanco, problemaDoBanco, versaoDoBanco } from './banco';
import { acertarPendentes } from './cargos';
import { limparDesvinculadas } from './contas';
import { MODULO_AUTH, estaLigado, lerAplicativo } from './dados';
import { limparEventos } from './eventos';
import { expirarSessoes, limparSessoes, pararSessoes, ritmoDosRetornos, rodadaDosRetornos } from './sessoes';
import { problemaDoWorker, problemaFixoDoWorker } from './site';

/** O que o Auth faz sozinho: termina os logins, vence as verificações, repete os cargos que faltaram e cuida do banco. */

const MINUTO = 60_000;
let relogios: NodeJS.Timeout[] = [];

const usado = () => servidoresComModulo(MODULO_AUTH).some(estaLigado);

/** Só com alguém usando, e sem insistir no que está certo. */
async function conferirSite(client: Client<true>) {
	if (!usado()) return;
	await problemaDoWorker();
	// Um segredo recusado para a verificação: assim que o Discord aceitar de novo, ela volta
	if (lerAplicativo().conferido?.problema) await conferirSegredo(client.user.id);
}

/** Sem o banco, nada disso funciona (e o painel conta por quê). */
const comBanco = (fazer: () => unknown) => () => (problemaDoBanco() ? undefined : fazer());

export function iniciarAuth(client: Client<true>) {
	pararAuth();
	if (abrirBanco()) console.log(`🔐 Auth: banco pronto (Node ${process.version}, SQLite ${versaoDoBanco()}).`);
	else console.error(`❌ Auth: não consegui abrir o banco (${problemaDoBanco()}). A verificação fica parada; o resto do bot funciona.`);
	const servidor = (id: string) => servidorPronto(client, id);
	let acertando: Promise<unknown> | null = null;
	const acertar = (novas: boolean) => (acertando ??= acertarPendentes(servidor, { novas }).finally(() => (acertando = null)));
	relogios = [
		repetir('Auth: terminar os logins', () => rodadaDosRetornos(client), ritmoDosRetornos.rapido),
		repetir('Auth: links vencidos', comBanco(() => void expirarSessoes(client)), MINUTO),
		repetir('Auth: cargos a conferir', comBanco(() => acertar(true)), MINUTO),
		repetir('Auth: cargos que faltaram', comBanco(() => acertar(false)), 10 * MINUTO),
		repetir('Auth: verificações vencidas', comBanco(() => vencer(client)), 5 * MINUTO),
		repetir('Auth: conferir o site', () => (problemaFixoDoWorker() || lerAplicativo().conferido?.problema ? conferirSite(client) : undefined), 10 * MINUTO),
		repetir(
			'Auth: banco',
			() => {
				if (problemaDoBanco() && !abrirBanco()) return;
				copiarDoDia();
				limparSessoes();
				limparEventos();
				limparDesvinculadas();
			},
			60 * MINUTO,
		),
	];
	void conferirSite(client).catch((e) => console.warn('Auth: não consegui conferir o site:', e instanceof Error ? e.message : e));
}

export function pararAuth() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	pararSessoes();
	fecharBanco();
}
