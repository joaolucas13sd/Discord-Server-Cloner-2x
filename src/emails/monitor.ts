import { createHash } from 'node:crypto';
import type { Client, Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { cifrar, decifrar } from '../util/cofre';
import { acharCaixa, aplicativoDe, lerAutorizacao, mudarEmails, registrarNoHistorico, salvarAutorizacao, servicosDe, servidoresComEmails, verEmails, type Caixa, type Conexao, type DadosDosEmails, type Registro, regraLigada, vinculosDaConta } from './dados';
import { lerVersoes, mensagemAutentica } from './leitor';
import { ErroDoEmail, type MensagemLida, type Provedor, type ProvedorId } from './provedores/comum';
import { google } from './provedores/google';
import { microsoft } from './provedores/microsoft';
import { site } from './provedores/site';
import { servicoDoRemetente } from './servicos';
import { repetir } from '../util/acompanhar';

/**
 * Lê as caixas autorizadas: a cada minuto, ou a cada poucos segundos quando um cliente está
 * esperando um código. Só abre mensagens dos serviços cadastrados; do resto da caixa não lê nem
 * guarda nada.
 *
 * O código fica só na memória, cifrado, até vencer. Se o bot reiniciar, ele relê os últimos minutos
 * e o código que ainda vale volta, sem repetir o registro no histórico.
 */

export const PROVEDORES: Record<ProvedorId, Provedor> = { google, microsoft, site };

const MINUTO = 60_000;
/** O relógio, o intervalo de cada caixa e o de quando alguém espera (os testes encurtam). */
export const tempos = { relogio: 5000, normal: MINUTO, esperando: 4000 };
const AO_MESMO_TEMPO = 3;
/** Quanto para trás eu leio (depois de ficar desligado, por exemplo): códigos mais velhos já venceram. */
const PARA_TRAS = 60 * MINUTO;
/** A folga entre uma leitura e outra: a mensagem pode aparecer na caixa um pouco depois de recebida. */
const FOLGA = 5 * MINUTO;
const MAIOR_ESPERA = 15 * MINUTO;
/** Falhas seguidas até a caixa aparecer com problema. */
const FALHAS_ATE_AVISAR = 3;

interface Situacao {
	proxima: number;
	comecouEm: number;
	lidaEm: number;
	/** Até quando li tudo: fica para trás enquanto alguma mensagem não abre. */
	completaAte: number;
	falhas: number;
	vistos: Set<string>;
	/** Mensagens que o provedor listou mas não abriu (para avisar uma vez de cada). */
	fechadas: Set<string>;
	lendo: Promise<void> | null;
	acesso: { token: string; venceEm: number } | null;
}

const situacoes = new Map<string, Situacao>();
const situacaoDa = (caixaId: string): Situacao => {
	let s = situacoes.get(caixaId);
	if (!s) situacoes.set(caixaId, (s = { proxima: 0, comecouEm: 0, lidaEm: 0, completaAte: 0, falhas: 0, vistos: new Set(), fechadas: new Set(), lendo: null, acesso: null }));
	return s;
};

/** A última leitura que deu certo desde que liguei (0 = nenhuma ainda). */
export const ultimaLeitura = (caixaId: string) => situacoes.get(caixaId)?.lidaEm ?? 0;

export function esquecerCaixa(caixaId: string) {
	situacoes.delete(caixaId);
	for (const [id, c] of codigos) if (c.caixaId === caixaId) codigos.delete(id);
}

/** Uma caixa que acabou de ser conectada: já tenho o acesso (null = é o próprio link) e começo a ler agora. */
export function comecarCaixa(caixaId: string, acesso: { acesso: string; venceEm: number } | null) {
	const s = situacaoDa(caixaId);
	s.acesso = acesso && { token: acesso.acesso, venceEm: acesso.venceEm };
	s.falhas = 0;
	s.proxima = 0;
}

// ---------- Os códigos, só na memória ----------

interface CodigoGuardado {
	registroId: string;
	guildId: string;
	caixaId: string;
	contaId: string;
	servicoId: string;
	cifrado: string;
	recebidoEm: number;
	venceEm: number;
	/** Quem já recebeu: ninguém mais recebe esse código. */
	clienteId: string | null;
}

const codigos = new Map<string, CodigoGuardado>();
const usoDoCodigo = (registroId: string) => `codigo:${registroId}`;

function limparCodigos(agora = Date.now()) {
	for (const [id, c] of codigos) if (c.venceEm <= agora) codigos.delete(id);
}

export interface CodigoEntregue {
	codigo: string;
	servicoId: string;
	recebidoEm: number;
	venceEm: number;
	/** Esse cliente já tinha recebido este mesmo código. */
	repetido: boolean;
}

/**
 * Entrega a este cliente o código mais novo da conta, recebido depois de `desde`, e marca no
 * histórico: a partir daqui ninguém mais recebe esse código. Tudo de uma vez, sem nada no meio.
 */
export function pegarCodigo(guildId: string, contaId: string, cliente: { id: string; pedidoId: string }, desde: number, { repetir = false } = {}): CodigoEntregue | null {
	const agora = Date.now();
	limparCodigos(agora);
	const daConta = [...codigos.values()].filter((c) => c.guildId === guildId && c.contaId === contaId).sort((a, b) => b.recebidoEm - a.recebidoEm);
	const c = daConta.find((x) => x.clienteId === null && x.recebidoEm >= desde) ?? (repetir ? daConta.find((x) => x.clienteId === cliente.id) : undefined);
	if (!c) return null;
	const codigo = decifrar(c.cifrado, usoDoCodigo(c.registroId));
	if (!codigo) return null;
	const repetido = c.clienteId !== null;
	if (!repetido) {
		c.clienteId = cliente.id;
		mudarEmails(guildId, (d) => {
			const r = d.historico.find((x) => x.id === c.registroId);
			if (r) r.entrega = { em: agora, clienteId: cliente.id, pedidoId: cliente.pedidoId };
		});
	}
	return { codigo, servicoId: c.servicoId, recebidoEm: c.recebidoEm, venceEm: c.venceEm, repetido };
}

/** Já chegou um código novo que este cliente pode receber? (só olha, não entrega) */
export const temCodigo = (guildId: string, contaId: string, desde: number, agora = Date.now()) =>
	[...codigos.values()].some((c) => c.guildId === guildId && c.contaId === contaId && c.clienteId === null && c.recebidoEm >= desde && c.venceEm > agora);

/** Chegou desta conta algo que só a equipe pode olhar (dois números, troca de senha...). */
export const precisaDaEquipe = (guildId: string, contaId: string, desde: number) =>
	(verEmails(guildId)?.historico ?? []).some((r) => r.contaId === contaId && r.recebidaEm >= desde && (r.status === 'duvida' || r.status === 'bloqueada'));

// ---------- Uma leitura ----------

const resumo = (caixaId: string, mensagemId: string) => createHash('sha256').update(`${caixaId}:${mensagemId}`).digest('hex').slice(0, 24);

async function acessoDa(caixa: Readonly<Caixa>, s: Situacao, novo = false): Promise<string> {
	if (!novo && s.acesso && s.acesso.venceEm - Date.now() > 2 * MINUTO) return s.acesso.token;
	const provedor = PROVEDORES[caixa.provedor];
	const app = aplicativoDe(caixa.provedor);
	if (!app && !provedor.semAplicativo) throw new ErroDoEmail(`o aplicativo do ${provedor.nome} não está configurado`, 'aplicativo');
	const renovacao = lerAutorizacao(caixa.id);
	if (!renovacao) throw new ErroDoEmail('não tenho mais a autorização desta caixa', 'reconectar');
	if (!app) return renovacao;
	const t = await provedor.renovar(app, renovacao);
	// A Microsoft troca a autorização a cada renovação. Se a caixa foi removida enquanto isso, não guardo
	if (t.renovacao && t.renovacao !== renovacao && lerAutorizacao(caixa.id) === renovacao) salvarAutorizacao(caixa.id, t.renovacao);
	s.acesso = { token: t.acesso, venceEm: t.venceEm };
	return t.acesso;
}

/** Decide o que fazer com uma mensagem de um serviço conhecido (null = não é de nenhum). */
export function avaliarMensagem(d: Readonly<DadosDosEmails>, caixa: Readonly<Caixa>, m: MensagemLida): { registro: Registro; codigo: { valor: string; minutos: number } | null } | null {
	const servico = servicoDoRemetente(servicosDe(d), m.de);
	if (!servico) return null;
	const registro: Registro = { id: resumo(caixa.id, m.id), caixaId: caixa.id, servicoId: servico.id, contaId: null, recebidaEm: m.recebidaEm, status: 'sem_conta', entrega: null };
	// O link do fornecedor não traz essa conferência: vale a triagem que a caixa fez ao receber
	if (!PROVEDORES[caixa.provedor].semConferencia && !mensagemAutentica(m.autenticacao, servico)) return { registro: { ...registro, status: 'nao_autentica' }, codigo: null };
	const conta = caixa.contas.find((c) => c.servicoId === servico.id && m.para.includes(c.endereco));
	if (!conta) return { registro, codigo: null };
	registro.contaId = conta.id;
	// Numa conta dividida, quem troca a senha tira o acesso dos outros: aí continua só com a equipe
	const recuperacao = regraLigada(d, 'recuperacao') && new Set(vinculosDaConta(d, conta.id).map((v) => v.clienteId)).size <= 1;
	const lida = lerVersoes(servico, m.assunto, m.corpos, recuperacao);
	registro.status = lida.tipo;
	return { registro, codigo: lida.tipo === 'codigo' ? { valor: lida.codigo, minutos: lida.minutos } : null };
}

async function lerUmaVez(guildId: string, caixaId: string, s: Situacao) {
	const d = verEmails(guildId);
	const caixa = acharCaixa(d, caixaId);
	if (!d || !caixa) return;
	const provedor = PROVEDORES[caixa.provedor];
	const comAcesso = async <T>(f: (acesso: string) => Promise<T>): Promise<T> => {
		try {
			return await f(await acessoDa(caixa, s));
		} catch (e) {
			// O acesso venceu antes da hora: renovo e tento só mais uma vez
			if (!(e instanceof ErroDoEmail) || e.status !== 401) throw e;
			return f(await acessoDa(caixa, s, true));
		}
	};
	const inicio = Date.now();
	const servicos = servicosDe(d);
	const dominios = [...new Set(servicos.filter((x) => caixa.contas.some((c) => c.servicoId === x.id)).flatMap((x) => x.dominios))];
	const desde = Math.max(inicio - PARA_TRAS, caixa.autorizadaEm - 10 * MINUTO, s.completaAte - FOLGA);
	const listadas = await comAcesso((a) => provedor.listar(a, desde, dominios));
	const conhecidas = new Map(d.historico.filter((r) => r.caixaId === caixaId).map((r) => [r.id, r]));
	const falta: string[] = [];
	for (const m of listadas) {
		const id = resumo(caixaId, m.id);
		if (s.vistos.has(id)) continue;
		const antes = conhecidas.get(id);
		// Já tratada antes de eu reiniciar: só releio se era um código que ainda pode valer
		const releio = antes?.status === 'codigo' && antes.recebidaEm > inicio - 30 * MINUTO;
		if ((antes && !releio) || (m.de !== null && !servicoDoRemetente(servicos, m.de))) s.vistos.add(id);
		else falta.push(m.id);
	}
	let pulou = false;
	for (const mensagemId of falta) {
		const id = resumo(caixaId, mensagemId);
		let m: MensagemLida | null;
		try {
			m = await comAcesso((a) => provedor.ler(a, mensagemId));
		} catch (e) {
			// Uma mensagem que não abre não segura as outras (ela volta na próxima leitura). O resto vale para a caixa
			// inteira: a autorização, o aplicativo, o limite e o provedor fora do ar (duas seguidas)
			if (!(e instanceof ErroDoEmail) || (e.tipo !== 'rede' && e.tipo !== 'outro') || pulou) throw e;
			pulou = true;
			if (!s.fechadas.has(id)) console.warn(`E-mails: uma mensagem não abriu (${e.message}); tento de novo nas próximas leituras.`);
			s.fechadas.add(id);
			continue;
		}
		s.vistos.add(id);
		s.fechadas.delete(id);
		if (m) guardar(guildId, caixaId, { ...m, id: mensagemId });
	}
	if (s.vistos.size > 2000) s.vistos = new Set([...s.vistos].slice(-500));
	if (s.fechadas.size > 200) s.fechadas.clear();
	s.lidaEm = inicio;
	if (!pulou) s.completaAte = inicio;
}

function guardar(guildId: string, caixaId: string, m: MensagemLida) {
	// A configuração pode ter mudado enquanto a mensagem vinha: vale a de agora
	const d = verEmails(guildId);
	const caixa = acharCaixa(d, caixaId);
	if (!d || !caixa) return;
	const r = avaliarMensagem(d, caixa, m);
	if (!r) return;
	const antes = d.historico.find((x) => x.id === r.registro.id);
	if (!antes) mudarEmails(guildId, (x) => registrarNoHistorico(x, r.registro));
	if (!r.codigo || !r.registro.contaId || codigos.has(r.registro.id)) return;
	const venceEm = m.recebidaEm + r.codigo.minutos * MINUTO;
	if (venceEm <= Date.now()) return;
	codigos.set(r.registro.id, {
		registroId: r.registro.id,
		guildId,
		caixaId,
		contaId: r.registro.contaId,
		servicoId: r.registro.servicoId,
		cifrado: cifrar(r.codigo.valor, usoDoCodigo(r.registro.id)),
		recebidoEm: m.recebidaEm,
		venceEm,
		clienteId: antes?.entrega?.clienteId ?? null,
	});
}

// ---------- Conexão ----------

let cliente: Client<true> | null = null;

function mudarConexao(guildId: string, caixaId: string, estado: Conexao['estado'], motivo: string | null) {
	const antes = acharCaixa(verEmails(guildId), caixaId)?.conexao;
	if (!antes || (antes.estado === estado && antes.motivo === motivo)) return;
	const d = mudarEmails(guildId, (x) => {
		const c = acharCaixa(x, caixaId);
		if (c) c.conexao = { estado, motivo, em: antes.estado === estado ? antes.em : Date.now() };
	});
	const guild = cliente?.guilds.cache.get(guildId);
	const caixa = acharCaixa(d, caixaId);
	if (!guild || !caixa || antes.estado === estado) return;
	void registrarEvento(guild, 'emails.falha', {
		cor: estado === 'ok' ? COR_DO_LOG.bom : COR_DO_LOG.ruim,
		linhas: [
			['Caixa', escrito(caixa.nome, 60)],
			['Situação', estado === 'ok' ? 'voltou a funcionar' : estado === 'reconectar' ? 'precisa conectar de novo' : 'com falha'],
			['Motivo', motivo && escrito(motivo, 200)],
		],
	});
}

/** Lê a caixa agora. Duas leituras da mesma caixa nunca andam juntas: quem chega espera a que já começou. */
export function lerCaixa(guildId: string, caixaId: string): Promise<void> {
	const s = situacaoDa(caixaId);
	if (s.lendo) return s.lendo;
	s.comecouEm = Date.now();
	s.lendo = (async () => {
		try {
			await lerUmaVez(guildId, caixaId, s);
			s.falhas = 0;
			const provedor = acharCaixa(verEmails(guildId), caixaId)?.provedor;
			s.proxima = Date.now() + tempos.normal * ((provedor && PROVEDORES[provedor].ritmo) ?? 1);
			mudarConexao(guildId, caixaId, 'ok', null);
		} catch (e) {
			s.falhas++;
			const erro = e instanceof ErroDoEmail ? e : new ErroDoEmail('erro inesperado ao ler a caixa', 'outro');
			if (!(e instanceof ErroDoEmail)) console.error('E-mails: erro ao ler uma caixa:', e instanceof Error ? e.message : String(e));
			s.proxima = Date.now() + Math.min(MAIOR_ESPERA, Math.max(erro.esperar, tempos.normal * 2 ** Math.min(s.falhas - 1, 6)));
			if (erro.tipo === 'reconectar') {
				s.acesso = null;
				mudarConexao(guildId, caixaId, 'reconectar', erro.message);
			} else if (erro.tipo === 'aplicativo' || s.falhas >= FALHAS_ATE_AVISAR) mudarConexao(guildId, caixaId, 'falha', erro.message);
		} finally {
			s.lendo = null;
		}
	})();
	return s.lendo;
}

/** Um cliente espera um código: leio de novo, sem passar do ritmo nem do que o provedor pediu. */
export async function lerParaQuemEspera(guildId: string, caixaId: string) {
	const s = situacaoDa(caixaId);
	const agora = Date.now();
	if (!s.lendo && (agora - s.comecouEm < tempos.esperando || (s.falhas > 0 && agora < s.proxima))) return;
	await lerCaixa(guildId, caixaId);
}

const podeLer = (d: Readonly<DadosDosEmails>, c: Readonly<Caixa>) => d.ativo && c.ativa && c.contas.length > 0 && c.conexao.estado !== 'reconectar';

// ---------- O relógio ----------

let relogio: NodeJS.Timeout | null = null;

export async function rodada(c: Client<true> = cliente!, agora = Date.now()) {
	limparCodigos(agora);
	const vez: [number, string, string][] = [];
	let lendo = 0;
	for (const guildId of servidoresComEmails()) {
		const d = verEmails(guildId);
		if (!d || !c.guilds.cache.has(guildId)) continue;
		for (const caixa of d.caixas) {
			const s = situacaoDa(caixa.id);
			if (s.lendo) lendo++;
			else if (podeLer(d, caixa) && s.proxima <= agora) vez.push([s.proxima, guildId, caixa.id]);
		}
	}
	vez.sort((a, b) => a[0] - b[0]);
	await Promise.all(vez.slice(0, Math.max(0, AO_MESMO_TEMPO - lendo)).map(([, g, id]) => lerCaixa(g, id)));
}

export function iniciarEmails(c: Client<true>) {
	cliente = c;
	pararRelogio();
	relogio = repetir('E-mails: caixas', () => rodada(c).catch((e) => console.error('E-mails: erro na rodada:', e instanceof Error ? e.message : String(e))), tempos.relogio);
	relogio.unref();
}

const pararRelogio = () => {
	if (relogio) clearInterval(relogio);
	relogio = null;
};

export function pararEmails() {
	pararRelogio();
	codigos.clear();
	situacoes.clear();
}

/** As caixas com problema, para o Diagnóstico. */
export function problemasDosEmails(guild: Guild): string[] {
	const d = verEmails(guild.id);
	if (!d?.ativo) return [];
	return d.caixas.filter((c) => c.ativa && c.conexao.estado !== 'ok').map((c) => `A caixa ${escrito(c.nome, 40)} ${c.conexao.estado === 'reconectar' ? 'precisa ser conectada de novo' : 'está com falha'}: ${c.conexao.motivo ?? 'sem detalhes'}`);
}

/** Para os testes. */
export const _codigosNaMemoria = () => codigos;
