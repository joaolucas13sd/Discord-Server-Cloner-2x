import type { Client } from 'discord.js';
import { esperaDaTentativa, falhaPassageira, servidorPronto } from '../../util/discord';
import { plural } from '../../util/texto';
import { comTrava } from '../../util/trava';
import { explicarErro } from '../../util/validacao';
import { levarContas } from '../contas';
import { avisarResponsaveis, nomeDoReserva, principalNoAr, registrar } from './comum';
import { VALE_O_CONVITE, correioDeMentira, correioDeVerdade, pessoasDaSimulacao, type Convite, type Correio, type Falha } from './correio';
import {
	A_CAMINHO,
	autorizadas,
	contarAutorizacoes,
	contarPessoas,
	convitesSoltos,
	criarMigracao,
	esquecerConvite,
	estaAutorizada,
	estaBanida,
	faltaMandar,
	faltamChegar,
	incluirPessoa,
	lerReserva,
	migracaoAberta,
	migracaoDe,
	migracoesAndando,
	migracoesDaPessoa,
	paraConferir,
	passarMigracao,
	passarPessoa,
	pessoaDa,
	principaisDe,
	proximaPessoa,
	repetirFalhas,
	soltarCodigo,
	soltarConvites,
	soltarTodosDela,
	ultimaMigracao,
	type Cenario,
	type Migracao,
	type PessoaDaMigracao,
	type SituacaoDaPessoa,
} from './dados';

/**
 * O motor da migração de emergência: uma pessoa de cada vez, só quem autorizou, e quem entra é ela. Cada passo é gravado
 * antes de acontecer: se o bot reiniciar no meio, ele continua de onde parou, sem mandar nada duas vezes.
 */

const MINUTO = 60_000;
/** Os testes encurtam. `pausa`: quando o Discord manda eu ir mais devagar. */
export const ritmoDaMigracao = { pausa: 30 * MINUTO, conferir: 10 * MINUTO, outroConvite: MINUTO };
/** Falhas do Discord com a mesma pessoa antes de desistir dela (a equipe pode tentar de novo pelo painel). */
const MAX_PASSAGEIRAS = 6;
const MAX_RECUSAS = 3;

const correioDe = (client: Client<true>, m: Migracao): Correio => (m.cenario ? correioDeMentira(m) : correioDeVerdade(client, m));

// ---------- Começar, pausar, continuar, cancelar e encerrar ----------

export const numeros = (m: Migracao): string => {
	const n = contarPessoas(m.id);
	const total = Object.values(n).reduce((a, b) => a + b, 0);
	return `${plural(total, 'pessoa', 'pessoas')} · ${n.entrou + n.ja_estava} no servidor reserva · ${n.notificada} com o convite na mão · ${n.pendente + n.enviando} na fila · ${n.dm_fechada + n.sem_servidor + n.falhou} sem entrega · ${n.revogou} revogaram${n.banida ? ` · ${plural(n.banida, 'banida', 'banidas')} do principal` : ''}`;
};
const nomeDe = (m: Migracao) => (m.cenario ? `simulação ${m.id}` : `migração ${m.id}`);
function contar(client: Client<true>, m: Migracao, o: string, por: string | null, certo = true, detalhe: string | null = null) {
	registrar(client, m.guild, 'migracao', {
		titulo: m.cenario ? `SIMULAÇÃO: ${o}` : `Migração de emergência: ${o}`,
		certo,
		por,
		detalhe: `${nomeDe(m)}: ${o}${detalhe ? ` (${detalhe})` : ''}`,
		linhas: [['Servidor reserva', nomeDoReserva(client, m.reserva)], ['Motivo', m.motivo], ['Números', numeros(m)]],
	});
}

/** Começa. Quem confere se pode (a estrutura, a confirmação e as permissões) é quem chama. */
export function comecar(client: Client<true>, principal: string, o: { motivo: string; por: string | null; cenario?: Cenario }): Migracao | { erro: string } {
	const { servidorId } = lerReserva(principal);
	const cenario = o.cenario ?? null;
	if (!cenario && !servidorId) return { erro: 'ainda não há um servidor reserva escolhido' };
	const pessoas = cenario ? pessoasDaSimulacao(principal, cenario) : autorizadas(principal);
	if (!pessoas.length) return { erro: 'ninguém autorizou receber o convite ainda' };
	const m = criarMigracao({ guild: principal, reserva: servidorId ?? principal, cenario, motivo: o.motivo, por: o.por, elegiveis: contarAutorizacoes(principal).elegiveis }, pessoas);
	if (!m) return { erro: cenario ? 'já há uma simulação andando' : 'já há uma migração andando' };
	contar(client, m, 'começou', o.por);
	return m;
}

export function pausar(client: Client<true>, id: number, por: string): boolean {
	if (!passarMigracao(id, ['andando'], { situacao: 'pausada', espera: null })) return false;
	contar(client, migracaoDe(id)!, 'pausada', por);
	return true;
}
/** Parei sozinho: só a equipe resolve o que falta. */
export function pausarSozinho(client: Client<true>, m: Migracao, motivo: string) {
	if (!passarMigracao(m.id, ['andando'], { situacao: 'pausada', espera: motivo })) return;
	contar(client, m, 'parou e precisa da equipe', null, false, motivo);
	void avisarResponsaveis(client, m.guild, 'A migração parou', [`${motivo}.`, 'Resolva e toque em **Retomar**: continuo de onde parei, sem repetir ninguém.']);
}
export function retomar(client: Client<true>, id: number, por: string): boolean {
	if (!passarMigracao(id, ['pausada'], { situacao: 'andando', espera: null, proxima: 0, seguidas: 0 })) return false;
	contar(client, migracaoDe(id)!, 'retomada', por);
	return true;
}
/** Para de vez: quem ainda não entrou perde o convite. */
export function cancelar(client: Client<true>, id: number, por: string): boolean {
	if (!passarMigracao(id, ['andando', 'pausada'], { situacao: 'cancelada', espera: null, fim: Date.now() })) return false;
	const soltos = soltarConvites(id);
	contar(client, migracaoDe(id)!, 'cancelada', por, true, soltos ? `${plural(soltos, 'convite deixou', 'convites deixaram')} de valer` : null);
	void apagarConvites(client).catch(() => {});
	return true;
}
/** Termina: os convites que já saíram continuam valendo até a data deles. `por` null = acabou sozinha. */
export function encerrar(client: Client<true>, id: number, por: string | null): boolean {
	if (!passarMigracao(id, ['andando', 'pausada'], { situacao: 'concluida', espera: null, fim: Date.now() })) return false;
	const m = migracaoDe(id)!;
	contar(client, m, 'terminou', por);
	if (!m.cenario && !por) void avisarResponsaveis(client, m.guild, 'A migração terminou', [numeros(m), 'O relatório completo está no painel.'], 0x57f287);
	return true;
}
/** As que não chegaram voltam para a fila (só com a migração aberta). */
export function repetirAsFalhas(client: Client<true>, id: number, por: string): number {
	const m = migracaoDe(id);
	const n = m && (m.situacao === 'andando' || m.situacao === 'pausada') ? repetirFalhas(id) : 0;
	if (n) contar(client, m!, 'tentando de novo', por, true, plural(n, 'convite que não tinha chegado', 'convites que não tinham chegado'));
	return n;
}

// ---------- Uma pessoa ----------

const NA_FILA = ['pendente', 'enviando'] as const;
const BANIDA = { situacao: 'banida', motivo: 'foi banida do servidor principal' } as const;

/** Não deu: guarda o motivo e decide se tento de novo, se espero ou se paro tudo. */
function falhou(client: Client<true>, m: Migracao, p: PessoaDaMigracao, f: Falha): void {
	const deTodos = f.tipo === 'parar' || f.tipo === 'esperar';
	const tentativas = p.tentativas + (deTodos ? 0 : 1);
	const desistir = f.tipo === 'final' || (f.tipo === 'passageira' && tentativas >= MAX_PASSAGEIRAS) || (f.tipo === 'recusada' && tentativas >= MAX_RECUSAS);
	if (!desistir) passarPessoa(m.id, p.pessoa, NA_FILA, { situacao: 'pendente', tentativas, tentar_em: Date.now() + (deTodos ? 0 : m.cenario ? 1 : esperaDaTentativa(tentativas)), motivo: f.motivo });
	else if (passarPessoa(m.id, p.pessoa, NA_FILA, { situacao: f.tipo === 'final' ? f.situacao : 'falhou', tentativas, motivo: f.motivo })) {
		soltarConvites(m.id, p.pessoa);
		if (!m.cenario) registrar(client, m.guild, 'convite_falhou', { certo: false, pessoa: p.pessoa, detalhe: f.motivo });
	}
	if (f.tipo === 'parar') pausarSozinho(client, m, f.motivo);
	else if (f.tipo === 'esperar') esperar(client, m, ritmoDaMigracao.pausa, f.motivo);
	else if (f.tipo === 'passageira' && !m.cenario) {
		// Uma falha pode ser só com esta pessoa. Três seguidas, com pessoas diferentes, é o Discord
		if (m.seguidas >= 2) esperar(client, m, esperaDaTentativa(m.seguidas - 1), 'o Discord não está respondendo');
		else passarMigracao(m.id, ['andando'], { seguidas: m.seguidas + 1 });
	} else funcionou(m);
}
/** Ninguém recebe nada até lá. O registro sai uma vez por motivo. */
function esperar(client: Client<true>, m: Migracao, ms: number, motivo: string) {
	if (passarMigracao(m.id, ['andando'], { proxima: Date.now() + ms, espera: motivo, seguidas: m.seguidas + 1 }) && m.espera !== motivo) contar(client, m, 'esperando', null, true, motivo);
}
/** O Discord respondeu até o fim: o que eu esperava passou. */
const funcionou = (m: Migracao) => void ((m.seguidas || m.espera) && passarMigracao(m.id, ['andando'], { seguidas: 0, espera: null }));

/** Atende uma pessoa da fila. Devolve se cheguei a abrir uma conversa na DM. */
async function atender(client: Client<true>, m: Migracao, correio: Correio, p: PessoaDaMigracao): Promise<boolean> {
	const { pessoa } = p;
	const semAutorizacao = () => {
		if (correio.autorizada(pessoa)) return false;
		if (passarPessoa(m.id, pessoa, NA_FILA, estaBanida(m.guild, pessoa) ? BANIDA : { situacao: 'revogou', motivo: 'a autorização não vale mais' })) soltarConvites(m.id, pessoa);
		return true;
	};
	if (semAutorizacao()) return false;
	const ja = await correio.chegou(p);
	if (typeof ja === 'object') {
		falhou(client, m, p, ja);
		return false;
	}
	if (ja) {
		// Com um convite na ficha, foi por ele que ela entrou, e eu é que não vi
		if (p.convite) marcarChegada(client, m, pessoa);
		else if (passarPessoa(m.id, pessoa, NA_FILA, { situacao: 'ja_estava', entrou_em: Date.now(), motivo: null }) && !m.cenario) levarContas(m.guild, m.reserva, pessoa);
		return false;
	}
	const deAntes: Convite | null = p.convite && p.convite_ate !== null && p.convite_ate - Date.now() > VALE_O_CONVITE / 2 ? { codigo: p.convite, ate: p.convite_ate } : null;
	let convite = deAntes;
	if (!convite) {
		soltarConvites(m.id, pessoa);
		const r = await correio.convidar(p);
		if ('tipo' in r) {
			falhou(client, m, p, r);
			return false;
		}
		convite = r;
	}
	// Enquanto o Discord respondia, a equipe pode ter parado tudo, e a pessoa pode ter entrado ou revogado
	const { situacao } = migracaoDe(m.id)!;
	if (!passarPessoa(m.id, pessoa, NA_FILA, { situacao: situacao === 'andando' ? 'enviando' : 'pendente', convite: convite.codigo, convite_ate: convite.ate })) {
		if (!m.cenario) soltarCodigo(convite.codigo, m.reserva, convite.ate);
		return false;
	}
	if (situacao === 'cancelada') soltarConvites(m.id, pessoa);
	if (situacao !== 'andando' || semAutorizacao()) return false;
	// Ela já tinha este convite: o bot parou no meio ou o Discord não respondeu, e a mensagem pode ter saído mesmo assim
	const falha = await correio.mandar(p, convite, !!deAntes);
	if (falha) falhou(client, m, p, falha);
	else {
		funcionou(m);
		if (passarPessoa(m.id, pessoa, ['enviando'], { situacao: 'notificada', notificada_em: Date.now(), motivo: null, tentativas: p.tentativas + 1 }) && !m.cenario) registrar(client, m.guild, 'convite', { pessoa, detalhe: 'convite do servidor reserva entregue na DM' });
	}
	return true;
}

// ---------- As voltas ----------

/** Uma volta de uma migração: atende quem está na vez, ou termina. */
async function andar(client: Client<true>, id: number): Promise<void> {
	const m = migracaoDe(id)!;
	if (m.situacao !== 'andando' || m.proxima > Date.now()) return;
	const correio = correioDe(client, m);
	const p = proximaPessoa(m.id);
	if (!p) return acabou(client, m, correio);
	const falta = correio.problema();
	if (falta) return falta.tipo === 'parar' ? pausarSozinho(client, m, falta.motivo) : esperar(client, m, esperaDaTentativa(m.seguidas + 1), falta.motivo);
	let abriConversa = false;
	try {
		abriConversa = await atender(client, m, correio, p);
	} catch (e) {
		// Um erro meu com uma pessoa não pode prender a fila inteira nela
		console.error(`Auth: erro com uma pessoa da migração ${id}:`, explicarErro(e));
		falhou(client, m, p, { tipo: 'recusada', motivo: 'tive um erro interno ao preparar este convite' });
	}
	// O Discord bloqueia quem abre muitas conversas de uma vez. Sem conversa nenhuma, a próxima pessoa vem logo
	if (abriConversa && !m.cenario) passarMigracao(id, ['andando'], { proxima: Math.max(migracaoDe(id)!.proxima, Date.now() + lerReserva(m.guild).ritmo * 1000) });
}

/** Ninguém mais para avisar: espero as pessoas entrarem, até o último convite vencer. */
async function acabou(client: Client<true>, m: Migracao, correio: Correio): Promise<void> {
	if (faltaMandar(m.id)) return;
	if (m.cenario) {
		await conferirEntradas(client, m, correio, 1000, 0);
		return void encerrar(client, m.id, null);
	}
	funcionou(m);
	const { n, ate } = faltamChegar(m.id);
	if (!n || Math.max(ate, m.inicio + VALE_O_CONVITE) <= Date.now()) encerrar(client, m.id, null);
}

let andando: Promise<void> | null = null;
/** Chamada a cada segundo: uma pessoa por migração (as simulações vão mais rápido, para não levar horas). */
export function rodadaDasMigracoes(client: Client<true>): Promise<void> {
	const abertas = andando ? [] : migracoesAndando();
	if (!abertas.length) return andando ?? Promise.resolve();
	andando = (async () => {
		for (const m of abertas) {
			const total = m.cenario ? Object.values(contarPessoas(m.id)).reduce((a, b) => a + b, 0) : 1;
			for (let k = 0; k < Math.max(1, Math.ceil(total / 40)); k++) await andar(client, m.id).catch((e) => console.error('Auth: erro na migração:', explicarErro(e)));
		}
	})().finally(() => (andando = null));
	return andando;
}

/** Quem recebeu o convite já entrou? O aviso de entrada pode ter se perdido com o bot desligado. */
async function conferirEntradas(client: Client<true>, m: Migracao, correio: Correio, limite: number, intervalo: number): Promise<void> {
	for (const p of paraConferir(m.id, Date.now() - intervalo, limite)) {
		const ja = await correio.chegou(p);
		// O Discord não respondeu: fica para a próxima volta
		if (typeof ja === 'object') return;
		if (ja) marcarChegada(client, m, p.pessoa);
		else passarPessoa(m.id, p.pessoa, [p.situacao], { conferida_em: Date.now(), em: p.em });
	}
}
function marcarChegada(client: Client<true>, m: Pick<Migracao, 'id' | 'guild' | 'reserva' | 'cenario'>, pessoa: string): boolean {
	if (!passarPessoa(m.id, pessoa, A_CAMINHO, { situacao: 'entrou', entrou_em: Date.now(), motivo: null })) return false;
	soltarConvites(m.id, pessoa);
	if (m.cenario) return true;
	if (estaAutorizada(m.guild, pessoa)) levarContas(m.guild, m.reserva, pessoa);
	registrar(client, m.guild, 'entrou', { pessoa, detalhe: `entrou no servidor reserva (${nomeDoReserva(client, m.reserva)})` });
	return true;
}

/** A cada minuto: quem já chegou sem eu ver, e os convites que não valem mais. */
export async function rodadaDaConferencia(client: Client<true>): Promise<void> {
	for (const m of migracoesAndando()) {
		if (m.cenario || !servidorPronto(client, m.reserva)) continue;
		await conferirEntradas(client, m, correioDe(client, m), 10, ritmoDaMigracao.conferir);
	}
	await apagarConvites(client);
}

let apagando: Promise<void> | null = null;
/** Apaga no Discord os convites que ninguém deve mais usar. */
export function apagarConvites(client: Client<true>): Promise<void> {
	apagando ??= (async () => {
		for (const c of convitesSoltos(20)) {
			const g = servidorPronto(client, c.reserva);
			if (c.ate < Date.now()) esquecerConvite(c.codigo);
			else if (g)
				try {
					await g.invites.delete(c.codigo, 'Convite que não vale mais');
					esquecerConvite(c.codigo);
				} catch (e) {
					// Usado, vencido ou apagado por alguém: não existe mais. Sem permissão, ele vence sozinho
					if (falhaPassageira(e)) return;
					esquecerConvite(c.codigo);
				}
		}
	})().finally(() => (apagando = null));
	return apagando;
}

// ---------- O que vem de fora ----------

/**
 * Alguém entrou num servidor que é o reserva de outro: se autorizou, a verificação dela já vale aqui, e a migração sabe
 * que ela chegou. Não espera nada: os cargos vêm logo depois.
 */
export function aoChegar(client: Client<true>, reserva: string, pessoa: string): void {
	for (const p of migracoesDaPessoa(reserva, pessoa)) if (A_CAMINHO.includes(p.situacao)) marcarChegada(client, { id: p.migracao, guild: p.guild, reserva, cenario: null }, pessoa);
	for (const principal of principaisDe(reserva)) if (estaAutorizada(principal, pessoa)) levarContas(principal, reserva, pessoa);
}

/** A autorização dela passou a valer no meio de uma migração: entra na fila. */
export function aoAutorizar(principal: string, pessoa: string): void {
	const m = migracaoAberta(principal);
	if (!m || !estaAutorizada(principal, pessoa) || incluirPessoa(m.id, pessoa)) return;
	passarPessoa(m.id, pessoa, SEM_VEZ, { situacao: 'pendente', tentativas: 0, tentar_em: 0, motivo: null });
}
/** Quem saiu da fila sem ter chegado. */
const SEM_VEZ: readonly SituacaoDaPessoa[] = ['revogou', 'banida'];
/** Sai da fila, e nenhum convite dela vale mais. */
function tirarDaFila(client: Client<true>, principal: string, pessoa: string, como: { situacao: SituacaoDaPessoa; motivo: string }): void {
	const m = migracaoAberta(principal) ?? ultimaMigracao(principal);
	if (m) passarPessoa(m.id, pessoa, A_CAMINHO, como);
	if (soltarTodosDela(principal, pessoa)) void apagarConvites(client).catch(() => {});
}
export const aoRevogar = (client: Client<true>, principal: string, pessoa: string): void => tirarDaFila(client, principal, pessoa, { situacao: 'revogou', motivo: 'a pessoa revogou a autorização' });
/** Foi banida do principal. */
export const aoPerderOConvite = (client: Client<true>, principal: string, pessoa: string): void => tirarDaFila(client, principal, pessoa, BANIDA);

export type Pedido = { convite: Convite; reserva: string } | { recusa: 'sem_migracao' | 'banida' | 'pausada' | 'ja_esta' | 'enviando' | 'espere' | 'falhou' };
const pediu = new Map<string, number>();

/**
 * A própria pessoa pediu o convite (na DM ou na página): sai na hora, mesmo com a fila andando. O anterior deixa de valer.
 * Vale também depois que a migração terminou: quem demorou a ver ainda encontra a loja.
 */
export const conviteParaQuemPediu = (client: Client<true>, principal: string, pessoa: string): Promise<Pedido> =>
	comTrava(`migracao:${principal}:${pessoa}`, async (): Promise<Pedido> => {
		const m = migracaoAberta(principal) ?? ultimaMigracao(principal);
		if (!m || m.situacao === 'cancelada') return { recusa: 'sem_migracao' };
		if (!estaAutorizada(principal, pessoa)) return { recusa: estaBanida(principal, pessoa) ? 'banida' : 'sem_migracao' };
		if (m.situacao === 'pausada') return { recusa: 'pausada' };
		const correio = correioDe(client, m);
		const p = pessoaDa(m.id, pessoa);
		// Há mais de um minuto assim, a mensagem não está saindo: o bot parou no meio
		const saindo = (x: typeof p) => x?.situacao === 'enviando' && Date.now() - x.em < MINUTO;
		if (saindo(p)) return { recusa: 'enviando' };
		const chave = `${principal}:${pessoa}`;
		for (const [k, em] of pediu) if (Date.now() - em >= ritmoDaMigracao.outroConvite) pediu.delete(k);
		if (pediu.has(chave)) return { recusa: 'espere' };
		pediu.set(chave, Date.now());
		const falhou = ({ motivo }: Falha): Pedido => {
			registrar(client, principal, 'convite_falhou', { certo: false, pessoa, detalhe: `a pessoa pediu o convite, e não consegui: ${motivo}` });
			return { recusa: 'falhou' };
		};
		const falta = correio.problema();
		if (falta) return falhou(falta);
		const ficha = p ?? { pessoa, situacao: 'pendente' as const, tentativas: 0 };
		const ja = await correio.chegou(ficha);
		if (typeof ja === 'object') return falhou(ja);
		if (ja) {
			if (!marcarChegada(client, m, pessoa)) levarContas(m.guild, m.reserva, pessoa);
			return { recusa: 'ja_esta' };
		}
		const r = await correio.convidar(ficha);
		if ('tipo' in r) return falhou(r);
		incluirPessoa(m.id, pessoa);
		// A fila chegou nela enquanto o Discord respondia: a DM está saindo agora, com outro convite
		if (saindo(pessoaDa(m.id, pessoa))) {
			soltarCodigo(r.codigo, m.reserva, r.ate);
			return { recusa: 'enviando' };
		}
		soltarConvites(m.id, pessoa);
		// Quem saiu do servidor reserva e pediu para voltar também recebe outro
		passarPessoa(m.id, pessoa, [...A_CAMINHO, ...SEM_VEZ, 'entrou', 'ja_estava'], { situacao: 'notificada', convite: r.codigo, convite_ate: r.ate, notificada_em: Date.now(), motivo: null });
		registrar(client, principal, 'convite', { pessoa, detalhe: 'a própria pessoa pediu o convite do servidor reserva' });
		return { convite: r, reserva: nomeDoReserva(client, m.reserva) };
	});

export const _esquecerPedidosDeConvite = () => pediu.clear();
/** Ainda dou convites a quem pedir? Durante a migração, e depois dela enquanto o principal continuar fora. */
export const continuaChegando = (client: Client, principal: string): boolean => {
	const m = migracaoAberta(principal) ?? ultimaMigracao(principal);
	return !!m && (m.situacao === 'andando' || (m.situacao === 'concluida' && !principalNoAr(client, principal)));
};
