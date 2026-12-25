import fs from 'node:fs';
import type { Client, Guild } from 'discord.js';
import { naPastaDeDados } from '../armazenamento';
import { conectado } from '../conexao';
import { tarefasLigadas } from '../util/acompanhar';
import { esperaDaTentativa } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { abertas, anotarProblema, atualizarProblema, lerConfig, mudarDados, mudarOcorrencia, ocorrenciaDe, resolver, servidorDaCentral, silenciado, verDados, type Achado, type Auditoria, type Gravidade, type Ocorrencia } from './dados';
import { diagnosticarErro, evidenciasDe } from './diagnostico';
import { integracoes, integracoesUsadas } from './integracoes';
import { inventario } from './inventario';
import { enderecosUsados, fecharHoraDosEnderecos, fecharHoraDosUsos, limpar, usoDe, usosDaHora, type Sinal } from './sinais';
import { achadoDosComandos, achadoDosEventos, comandosQueFaltam, conferirModulos, conferirSempre, ehImportante, eventosSemOuvinte, listarInventario, testarODisco } from './verificacoes';

/**
 * O coração do Olho de Deus: junta o que foi visto em ocorrências (sem repetir), percebe quando algo voltou, faz a
 * auditoria de hora em hora e religa o que é seguro religar. Quem escreve nos canais é o canal.ts.
 */

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
/** De quanto em quanto tempo sai a auditoria completa. */
export const INTERVALO = HORA;
/** Um erro que não volta neste tempo é dado como passado. */
const SEM_REPETIR = 2 * HORA;
/** Avisos e falhas de rede passam sozinhos: só viram ocorrência na terceira vez em uma hora. */
const VEZES_DO_AVISO = 3;

// ---------- O que o bot escreveu no console ou um botão que falhou ----------

const avisos = new Map<string, number[]>();
/** Uma falha que costuma passar sozinha (rede, tempo esgotado, erro do outro lado). */
const passageira = ({ evidencia: e }: Sinal) => (e.status ?? 0) >= 500 || e.status === 429 || /^(?:ECONN|ETIMEDOUT|EPIPE|UND_ERR|ENETUNREACH|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN)/.test(e.codigo ?? '') || /^(?:TimeoutError|AbortError)$/.test(e.nome ?? '') || /fetch failed|não respondeu|demorou demais/i.test(e.mensagem);

function achadoDoSinal(s: Sinal): Achado {
	const { contexto: c, evidencia: e } = s;
	const demorou = e.codigo === 'demorou';
	const caiu = /^Erro inesperado, o bot vai reiniciar/.test(s.texto);
	const importante = ehImportante(c?.modulo);
	const gravidade: Gravidade = caiu ? 'critico' : demorou ? 'baixo' : s.nivel === 'aviso' ? (importante ? 'medio' : 'baixo') : importante ? 'alto' : 'medio';
	const problema =
		c?.tipo === 'interacao'
			? demorou
				? 'Uma resposta não chegou a quem usou: o Discord não esperou.'
				: 'Deu erro quando alguém usou, e a ação não terminou.'
			: s.texto;
	const oque = diagnosticarErro(e);
	return {
		chave: `erro:${s.assinatura}`,
		origem: 'bot',
		area: c?.area ?? 'Bot',
		problema,
		gravidade,
		evidencias: evidenciasDe(e).filter((x) => x !== problema),
		...oque,
		tipo: 'evento',
		modulo: c?.modulo,
	};
}

/** Recebe um sinal e decide se ele vira ocorrência. Devolve o ID. */
export function receberSinal(s: Sinal): string | null {
	const guildId = servidorDaCentral();
	if (!guildId) return null;
	const jaAbertas = abertas(guildId);
	const chave = `erro:${s.assinatura}`;
	const conhecida = jaAbertas.some((o) => o.chave === chave);
	const passa = passageira(s);
	if (!conhecida) {
		// Com uma API fora do ar, cada módulo que a usa reclama: a ocorrência dela já diz quem foi afetado
		if (passa && jaAbertas.some((o) => o.chave.startsWith('api:') || o.chave === 'conexao')) return null;
		// O último erro do módulo já virou ocorrência pelo Diagnóstico
		if (s.nivel === 'aviso' && s.contexto?.modulo && jaAbertas.some((o) => o.chave.startsWith(`modulo:${s.contexto!.modulo}:`))) return null;
	}
	let vezes = 1;
	if (!conhecida && (s.nivel === 'aviso' || passa)) {
		const recentes = [...(avisos.get(s.assinatura) ?? []), s.em].filter((em) => s.em - em < HORA);
		if (recentes.length < VEZES_DO_AVISO) {
			if (avisos.size >= 300 && !avisos.has(s.assinatura)) avisos.delete(avisos.keys().next().value!);
			avisos.set(s.assinatura, recentes);
			return null;
		}
		avisos.delete(s.assinatura);
		vezes = recentes.length;
	}
	return anotarProblema(guildId, achadoDoSinal(s), { em: s.em, vezes });
}

// ---------- O que continua e o que passou ----------

type Grupo = 'sempre' | 'modulos' | 'auditoria';
/** Quantas conferências limpas seguidas para dar como resolvido (a auditoria é de hora em hora: uma basta). */
const LIMPAS: Record<Grupo, number> = { sempre: 2, modulos: 2, auditoria: 1 };
const limpas = new Map<string, { vezes: number; desde: number }>();
/** A conexão cai e volta em segundos o tempo todo, e uma tarefa pode só estar atrasada: conta se continuar na conferência seguinte. */
const precisaConfirmar = (chave: string) => chave === 'conexao' || chave === 'latencia' || chave.startsWith('tarefa:');
const suspeitas = new Map<string, number>();

/** Uma API só voltou quando respondeu bem: ninguém ter chamado de novo não prova nada. */
function voltouMesmo(o: Readonly<Ocorrencia>, agora: number): { sim: boolean; medir: boolean; como?: string } {
	if (!o.chave.startsWith('api:')) return { sim: true, medir: true };
	const boa = enderecosUsados().find((e) => `api:${e.host}` === o.chave)?.ultimaBoa ?? 0;
	if (boa > o.abertaEm) return { sim: true, medir: true, como: 'o serviço voltou a responder' };
	return { sim: agora - o.ultimaEm > 6 * HORA, medir: false, como: 'não falhou mais em 6 horas; não houve uma chamada nova para confirmar' };
}

/** Compara o que acabei de ver com as ocorrências abertas do mesmo grupo. */
export function conciliar(guildId: string, grupo: Grupo, achados: Achado[], agora = Date.now()) {
	const vistos = new Set(achados.map((a) => a.chave));
	for (const chave of suspeitas.keys()) if (grupo === 'sempre' && !vistos.has(chave)) suspeitas.delete(chave);
	for (const a of achados) {
		const aberta = abertas(guildId).find((o) => o.chave === a.chave);
		if (aberta) {
			limpas.delete(aberta.id);
			atualizarProblema(guildId, aberta.id, a);
			continue;
		}
		if (silenciado(guildId, a, grupo, agora)) continue;
		let em = agora;
		if (precisaConfirmar(a.chave)) {
			const desde = suspeitas.get(a.chave);
			if (!desde) {
				suspeitas.set(a.chave, agora);
				continue;
			}
			em = desde;
			suspeitas.delete(a.chave);
		}
		anotarProblema(guildId, { ...a, conferidoPor: grupo }, { em });
	}
	for (const o of abertas(guildId)) {
		if (o.tipo !== 'estado' || o.conferidoPor !== grupo || vistos.has(o.chave)) continue;
		const l = limpas.get(o.id) ?? { vezes: 0, desde: agora };
		l.vezes++;
		limpas.set(o.id, l);
		// Conectado é conectado: não preciso ver duas vezes
		if (l.vezes < LIMPAS[grupo] && o.chave !== 'conexao') continue;
		const v = voltouMesmo(o, agora);
		if (!v.sim) continue;
		limpas.delete(o.id);
		const sozinho = o.recuperacoes.at(-1);
		resolver(guildId, o.id, v.como ?? (sozinho?.certo ? `a recuperação automática funcionou (${sozinho.oQue})` : 'conferi de novo e o problema não aparece mais'), { em: l.desde, medir: v.medir });
	}
}

/** Um erro não tem como ser "conferido": passa quando a mesma ação volta a dar certo, ou quando não se repete. */
export function esquecerOsQuePassaram(guildId: string, agora = Date.now()) {
	for (const o of abertas(guildId)) {
		if (o.tipo !== 'evento' || o.origem !== 'bot') continue;
		const uso = /^erro:uso-(.+?)(?:-demorou)?$/.exec(o.chave)?.[1];
		if (uso && (usoDe(uso)?.bonsSeguidos ?? 0) >= 3) resolver(guildId, o.id, 'a mesma ação deu certo nas 3 últimas vezes', { em: agora, medir: false });
		else if (agora - o.ultimaEm > SEM_REPETIR) resolver(guildId, o.id, 'não voltou a acontecer em 2 horas', { em: agora, medir: false });
	}
}

// ---------- Recuperação automática ----------

const MAX_SERVICO = 5;
const MAX_TAREFA = 2;
const tentativas = new Map<string, { vezes: number; proxima: number }>();

async function religarServico(guildId: string, o: Readonly<Ocorrencia>, nome: string, quem: string): Promise<string | null> {
	let erro: string | null = null;
	try {
		await inventario.religarServico(nome);
	} catch (e) {
		erro = limpar(explicarErro(e));
	}
	mudarOcorrencia(guildId, o.id, (x) => {
		x.recuperacoes = [...x.recuperacoes, { em: Date.now(), oQue: `${quem}: ligar de novo "${nome}"`, certo: !erro }].slice(-10);
		x.mudou = true;
	});
	return erro;
}

/** Só o que não muda dado, configuração nem código: ligar de novo um serviço que falhou ou uma tarefa que parou. */
export async function recuperar(guildId: string, agora = Date.now()) {
	if (!lerConfig(guildId).recuperar) return;
	const candidatas = abertas(guildId).filter((o) => o.correcao?.tipo === 'servico' && /^(?:servico|tarefa):/.test(o.chave));
	for (const chave of tentativas.keys()) if (!candidatas.some((o) => o.chave === chave)) tentativas.delete(chave);
	for (const o of candidatas) {
		const { nome } = o.correcao as { nome: string };
		if (!inventario.servicos().some((s) => s.nome === nome)) continue;
		const t = tentativas.get(o.chave) ?? { vezes: 0, proxima: 0 };
		if (t.vezes >= (o.chave.startsWith('servico:') ? MAX_SERVICO : MAX_TAREFA) || agora < t.proxima) continue;
		t.vezes++;
		t.proxima = agora + esperaDaTentativa(t.vezes);
		tentativas.set(o.chave, t);
		await religarServico(guildId, o, nome, 'recuperação automática');
	}
}

/** A equipe autorizou a correção. Devolve o erro, se não deu certo. */
export async function corrigir(guildId: string, id: string): Promise<string | null> {
	const o = ocorrenciaDe(guildId, id);
	if (!o || o.resolvida) return 'essa ocorrência já foi resolvida';
	if (!o.correcao) return 'essa ocorrência não tem uma correção que eu possa fazer';
	const c = o.correcao;
	if (c.tipo === 'servico') return religarServico(guildId, o, c.nome, 'autorizado pela equipe');
	let erro: string | null = null;
	const oQue = c.tipo === 'comandos' ? 'autorizado pela equipe: registrar os comandos de novo' : 'autorizado pela equipe: reiniciar o bot';
	const anotar = () =>
		mudarOcorrencia(
			guildId,
			id,
			(x) => {
				x.recuperacoes = [...x.recuperacoes, { em: Date.now(), oQue, certo: !erro }].slice(-10);
				x.mudou = true;
			},
			{ logo: true },
		);
	try {
		if (c.tipo === 'reiniciar') {
			// Depois do reinício ninguém volta aqui para anotar
			anotar();
			baterPonto({ desligando: true });
			await inventario.reiniciar();
			return null;
		}
		await inventario.registrarComandos();
	} catch (e) {
		erro = limpar(explicarErro(e));
	}
	anotar();
	return erro;
}

// ---------- A auditoria de hora em hora ----------

let auditando: Promise<Auditoria> | null = null;
export const auditoriaRodando = () => !!auditando;

/** Quando sai a próxima: no mesmo minuto de cada hora, a não ser que esta tenha atrasado. */
export const proximaAuditoria = (marcada: number | null, agora: number) => (marcada !== null && agora >= marcada && agora - marcada < 5 * MINUTO ? marcada : agora) + INTERVALO;

async function fazerAuditoria(client: Client<true>, guild: Guild): Promise<Auditoria> {
	const comecou = Date.now();
	const semConferir: string[] = [];
	conciliar(guild.id, 'sempre', conferirSempre(client, guild));
	conciliar(guild.id, 'modulos', conferirModulos(guild));
	const daAuditoria: Achado[] = [...testarODisco()];
	const semOuvinte = eventosSemOuvinte(client);
	daAuditoria.push(...achadoDosEventos(semOuvinte));
	let faltando: string[] | null = null;
	try {
		faltando = await comandosQueFaltam(client);
		daAuditoria.push(...achadoDosComandos(faltando));
	} catch (e) {
		semConferir.push(`comandos no Discord (${limpar(explicarErro(e), 120)})`);
		// Sem resposta, não dá para dizer que passou: a ocorrência aberta continua
		const antes = abertas(guild.id).find((o) => o.chave === 'comandos');
		if (antes) daAuditoria.push(antes);
	}
	conciliar(guild.id, 'auditoria', daAuditoria);
	esquecerOsQuePassaram(guild.id);
	const usadas = integracoesUsadas();
	const usos = usosDaHora();
	const lista = listarInventario();
	const daTarefa = abertas(guild.id).filter((o) => o.chave.startsWith('tarefa:')).length;
	const conta = (comeco: string) => lista.filter((x) => x.startsWith(comeco)).length;
	const agora = Date.now();
	const a: Auditoria = {
		em: agora,
		durou: agora - comecou,
		modulos: conta('Módulo '),
		servicos: conta('Serviço '),
		comandos: { total: conta('Comando '), faltando },
		botoes: inventario.botoes().length,
		integracoes: { total: integracoes().size, usadas: usadas.filter(({ e }) => e.chamadas).length, comProblema: abertas(guild.id).filter((o) => o.chave.startsWith('api:')).length },
		tarefas: { total: tarefasLigadas().length, comProblema: daTarefa },
		eventos: { total: inventario.eventos.size, semOuvinte: semOuvinte.length },
		usos: usos.reduce((n, u) => n + u.usos, 0),
		usosComErro: usos.reduce((n, u) => n + u.falhas, 0),
		novos: [],
		sairam: [],
		semConferir,
	};
	mudarDados(
		guild.id,
		(d) => {
			// Na primeira vez tudo seria "novo"
			if (d.inventario.length) {
				a.novos = lista.filter((x) => !d.inventario.includes(x)).slice(0, 30);
				a.sairam = d.inventario.filter((x) => !lista.includes(x)).slice(0, 30);
			}
			d.inventario = lista;
			d.auditoria = a;
			d.proxima = proximaAuditoria(d.proxima, agora);
			d.relatorio = { em: agora };
			d.historico = [...d.historico, { em: agora, abertos: d.ocorrencias.filter((o) => !o.resolvida).length }].slice(-48);
		},
		{ logo: true },
	);
	fecharHoraDosEnderecos();
	fecharHoraDosUsos();
	return a;
}
/** Faz a auditoria completa agora. Duas nunca andam juntas. */
export const auditar = (client: Client<true>, guild: Guild): Promise<Auditoria> => (auditando ??= fazerAuditoria(client, guild).finally(() => void (auditando = null)));

// ---------- O sinal de vida ----------

/** Um arquivo gravado a cada minuto: quando o bot volta, a diferença mostra quanto tempo ele ficou desligado. */
const ARQUIVO = 'olho-sinal.json';
export function baterPonto({ desligando = false } = {}) {
	try {
		const arquivo = naPastaDeDados(ARQUIVO);
		fs.writeFileSync(`${arquivo}.novo`, JSON.stringify({ em: Date.now(), desligando }));
		fs.renameSync(`${arquivo}.novo`, arquivo);
	} catch {
		/* o disco já é conferido à parte */
	}
}
const ACEITAVEL = 10 * MINUTO;
/** Ao ligar: fiquei desligado sem querer, ou tempo demais? Vira uma ocorrência já resolvida, com a duração medida. */
export function conferirAVolta(guildId: string, agora = Date.now()): string | null {
	let ultimo: { em: number; desligando: boolean };
	try {
		ultimo = JSON.parse(fs.readFileSync(naPastaDeDados(ARQUIVO), 'utf8'));
	} catch {
		return null;
	}
	const parado = agora - ultimo.em;
	if (typeof ultimo.em !== 'number' || parado < 0 || (ultimo.desligando && parado < ACEITAVEL)) return null;
	const id = anotarProblema(
		guildId,
		{
			chave: 'fora-do-ar',
			origem: 'bot',
			area: 'Inicialização',
			problema: ultimo.desligando ? 'O bot ficou desligado.' : 'O bot parou de repente e ligou de novo.',
			gravidade: parado >= ACEITAVEL ? 'alto' : 'medio',
			evidencias: [ultimo.desligando ? 'A hospedagem mandou desligar, e ele só voltou depois.' : 'O último sinal de vida não veio de um desligamento normal.'],
			causas: ultimo.desligando ? ['A hospedagem desligou o bot (manutenção, plano ou alguém no painel dela).'] : ['A hospedagem encerrou o processo sem avisar (acontece numa atualização do bot ou por falta de memória), ou houve um erro inesperado.'],
			solucoes: ['Se não foi uma atualização, veja o log da hospedagem perto desse horário.'],
			tipo: 'evento',
		},
		{ em: ultimo.em },
	);
	if (id) resolver(guildId, id, 'o bot está ligado de novo', { em: agora });
	return id;
}

// ---------- A volta de cada minuto ----------

const CADA_MODULOS = 5 * MINUTO;
let ultimaDosModulos = 0;

/** Confere, recupera e audita quando dá a hora. */
export async function vigiar(client: Client<true>, guild: Guild, agora = Date.now()) {
	baterPonto();
	conciliar(guild.id, 'sempre', conferirSempre(client, guild), agora);
	// Sem conexão, os canais e os cargos podem estar incompletos: tudo pareceria apagado
	if (!conectado(client)) return;
	if (agora - ultimaDosModulos >= CADA_MODULOS) {
		ultimaDosModulos = agora;
		conciliar(guild.id, 'modulos', conferirModulos(guild), agora);
	}
	esquecerOsQuePassaram(guild.id, agora);
	await recuperar(guild.id, agora);
	if (agora >= (verDados(guild.id).proxima ?? 0)) await auditar(client, guild);
}

/** Ligou de novo: o que estava só na memória começa do zero. */
export function esquecerMemoria() {
	avisos.clear();
	limpas.clear();
	suspeitas.clear();
	tentativas.clear();
	ultimaDosModulos = 0;
}
