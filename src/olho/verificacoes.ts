import fs from 'node:fs';
import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks';
import type { Client, Guild } from 'discord.js';
import { naPastaDeDados, problemaAoSalvar } from '../armazenamento';
import { conectado } from '../conexao';
import { estado } from '../estado';
import { diagnosticar } from '../registro/conferir';
import { falhasDoRegistro, modulosDeclarados } from '../registro/registro';
import { tarefasLigadas, type Tarefa } from '../util/acompanhar';
import { explicarErro } from '../util/validacao';
import { verDados, type Achado, type Gravidade } from './dados';
import { diagnosticarErro } from './diagnostico';
import { integracoesUsadas } from './integracoes';
import { inventario } from './inventario';
import { MAX_PLANO, memoriaEmUso } from './memoria';
import { limpar, resumoDe, type Evidencia, type TipoDaFalha } from './sinais';
import { estadoDoSite, ultimaDoSite } from './site';

/**
 * O que o Olho de Deus confere sozinho. Nada aqui manda mensagem, chama cliente ou muda dado de verdade: só leio o
 * estado do bot e, na auditoria, pergunto ao Discord a lista dos comandos e gravo e apago um arquivo de teste.
 */

const MINUTO = 60_000;
/** Os módulos que mexem com dinheiro, entrega ou atendimento: um problema neles pesa mais. */
const IMPORTANTES = new Set(['tickets', 'entregas_dm', 'entregas', 'pedidos', 'identificacao', 'compras', 'vendas', 'presentes', 'esgotados', 'robux', 'afiliados', 'niveis', 'entregues', 'streamings', 'nitro', 'decoracoes', 'impulsos', 'premios', 'olho']);
export const ehImportante = (modulo: string | undefined) => !!modulo && IMPORTANTES.has(modulo);

const erroDe = (mensagem: string, mais: Partial<Evidencia> = {}): Evidencia => ({ nome: null, codigo: null, status: null, rota: null, mensagem, onde: null, ...mais });
type Base = Pick<Achado, 'chave' | 'area' | 'problema' | 'gravidade' | 'evidencias'> & Partial<Achado>;
const achado = (a: Base): Achado => ({ origem: 'bot', causas: [], solucoes: [], tipo: 'estado', ...a });
const minutos = (ms: number) => Math.max(1, Math.round(ms / MINUTO));

// ---------- A cada minuto ----------

export function conferirConexao(client: Client): Achado[] {
	if (!conectado(client))
		return [achado({ chave: 'conexao', area: 'Conexão com o Discord', problema: 'O bot perdeu a conexão com o Discord e não recebe comandos nem mensagens.', gravidade: 'critico', evidencias: ['A conexão com o gateway do Discord não está pronta.'], causas: ['Queda da internet da hospedagem ou instabilidade do Discord.'], solucoes: ['O bot tenta voltar sozinho e se reinicia depois de 10 minutos sem conexão.', 'Se não voltar, veja discordstatus.com e o log da hospedagem.'] })];
	const ping = Math.round(client.ws.ping);
	if (ping > 1000) return [achado({ chave: 'latencia', area: 'Tempo de resposta', problema: 'A conexão com o Discord está lenta.', gravidade: 'medio', evidencias: [`Latência do gateway: ${ping} ms (o normal fica abaixo de 300 ms).`], causas: ['Rede da hospedagem lenta ou instabilidade do Discord.'], solucoes: ['Se continuar por horas, veja o estado da hospedagem e discordstatus.com.'] })];
	return [];
}

export function conferirBanco(): Achado[] {
	const p = problemaAoSalvar();
	if (!p) return [];
	const e = erroDe(limpar(p.motivo));
	return [achado({ chave: 'banco', area: 'Banco de dados', problema: 'O bot não consegue gravar os dados. O que muda fica só na memória e se perde se ele reiniciar.', gravidade: 'critico', evidencias: [`Erro ao gravar: ${e.mensagem}`], ...diagnosticarErro(e) })];
}

export function conferirServicos(): Achado[] {
	const modulos = new Map(inventario.servicos().map((s) => [s.nome, s.modulo]));
	return [
		...estado.servicosParados.map((s) => {
			const e = erroDe(limpar(s.motivo));
			const modulo = modulos.get(s.nome);
			return achado({ chave: `servico:${s.nome}`, area: s.nome, problema: 'O serviço não ligou: o que ele faz sozinho está parado.', gravidade: ehImportante(modulo) ? 'critico' : 'alto', evidencias: [`Erro ao ligar: ${e.mensagem}`], ...diagnosticarErro(e), modulo, correcao: { tipo: 'servico', nome: s.nome } });
		}),
		...falhasDoRegistro().map((f) => achado({ chave: `registro:${f.pasta}`, area: `Módulo "${f.pasta}"`, problema: 'O módulo não carregou e ficou fora das Configurações.', gravidade: 'alto', evidencias: [limpar(f.motivo)], causas: ['Defeito no código do módulo.'], solucoes: ['Mande esta ocorrência a quem cuida do código.'] })),
	];
}

/** Uma volta que não termina segura todas as outras: a tarefa parece ligada e não faz nada. */
const presaHa = (t: Readonly<Tarefa>, agora: number) => (t.abertas.size ? agora - Math.min(...t.abertas) : 0);
const limiteDaVolta = (t: Readonly<Tarefa>) => Math.max(15 * MINUTO, 3 * (t.aCada ?? 0));
export function conferirTarefas(agora = Date.now()): Achado[] {
	return tarefasLigadas().flatMap((t) => {
		const presa = presaHa(t, agora);
		if (presa > limiteDaVolta(t))
			return [achado({ chave: `tarefa:${t.nome}`, area: `Tarefa ${t.nome}`, problema: 'A tarefa começou e não terminou: as próximas voltas ficam esperando por ela.', gravidade: 'alto', evidencias: ['Uma volta passou do tempo máximo sem terminar.'], causas: ['Uma espera que nunca acabou, como um serviço que não respondeu nem deu erro.'], solucoes: ['Autorize o reinício do bot: é o que solta a tarefa presa.'], correcao: { tipo: 'reiniciar' } })];
		if (t.aCada && agora - t.comecou > 3 * t.aCada + 2 * MINUTO)
			return [achado({ chave: `tarefa:${t.nome}`, area: `Tarefa ${t.nome}`, problema: 'A tarefa que se repete sozinha parou de rodar.', gravidade: 'alto', evidencias: [`Deveria rodar a cada ${t.aCada >= MINUTO ? `${minutos(t.aCada)} min` : `${Math.round(t.aCada / 1000)} s`} e passou do prazo.`], causas: ['O relógio da tarefa foi desligado e não voltou.'], solucoes: ['Ligar o serviço de novo.'], correcao: { tipo: 'servico', nome: t.contexto.area } })];
		return [];
	});
}

const PROBLEMA_DA_API: Record<TipoDaFalha, { problema: string; gravidade: Gravidade }> = {
	rede: { problema: 'não está respondendo.', gravidade: 'alto' },
	servidor: { problema: 'está respondendo com erro interno.', gravidade: 'alto' },
	autenticacao: { problema: 'está recusando a chave do bot (falha de autenticação).', gravidade: 'alto' },
	limite: { problema: 'está recusando pedidos: o limite de uso foi atingido.', gravidade: 'medio' },
};
const SEGUIDAS = { rede: 3, servidor: 3, autenticacao: 3, limite: 5 } as const;
export function conferirApis(): Achado[] {
	return integracoesUsadas().flatMap(({ i, e }) => {
		const f = e.ultimaFalha;
		if (!f || e.seguidas < SEGUIDAS[f.tipo]) return [];
		const p = PROBLEMA_DA_API[f.tipo];
		const status = /^\d+$/.test(f.codigo) ? Number(f.codigo) : null;
		const nomes = modulosDeclarados().filter((m) => i.modulos.includes(m.id)).map((m) => m.nome);
		return [
			achado({
				chave: `api:${e.host}`,
				area: i.nome,
				problema: `${i.nome} ${p.problema}`,
				gravidade: i.essencial ? 'critico' : p.gravidade,
				evidencias: [`${e.seguidas} chamadas seguidas com falha, a última com ${status ? `HTTP ${status}` : f.codigo}.`, ...(nomes.length ? [`Afeta: ${nomes.join(', ')}.`] : [])],
				...diagnosticarErro(erroDe('', { status, codigo: status ? null : f.codigo })),
			}),
		];
	});
}

/** A memória e o processador, com várias medidas seguidas para um pico não virar alarme. */
const recursos = { memoria: 0, cpu: 0, lento: 0, cpuAntes: null as { uso: NodeJS.CpuUsage; em: number } | null, atraso: null as IntervalHistogram | null };
export const medirAtraso = () => {
	recursos.atraso ??= monitorEventLoopDelay({ resolution: 100 });
	recursos.atraso.enable();
};
export const pararDeMedir = () => void recursos.atraso?.disable();
/** O limite de memória do bot, em bytes; null quando a hospedagem não diz (aí não invento uma porcentagem). */
export function limiteDeMemoria(): number | null {
	const doAmbiente = Number(process.env.MEMORIA_MB);
	if (doAmbiente > 0) return doAmbiente * 1024 * 1024;
	const n = process.constrainedMemory?.() ?? 0;
	return n > 0 && n <= MAX_PLANO ? n : null;
}
export interface Medida {
	memoria: number;
	limite: number | null;
	/** De 0 a 1 (um núcleo inteiro). */
	cpu: number | null;
	/** Quanto o bot ficou travado, no pior momento (ms). */
	atraso: number | null;
}
export function medir(agora = Date.now()): Medida {
	const uso = process.cpuUsage();
	const antes = recursos.cpuAntes;
	recursos.cpuAntes = { uso, em: agora };
	const cpu = antes && agora > antes.em ? (uso.user - antes.uso.user + uso.system - antes.uso.system) / 1000 / (agora - antes.em) : null;
	const atraso = recursos.atraso ? Math.round(recursos.atraso.max / 1e6) : null;
	recursos.atraso?.reset();
	return { memoria: memoriaEmUso(), limite: limiteDeMemoria(), cpu, atraso };
}
const VEZES = 5;
export function conferirRecursos(m = medir()): Achado[] {
	const parte = m.limite ? m.memoria / m.limite : 0;
	recursos.memoria = parte > 0.95 ? recursos.memoria + 1 : 0;
	recursos.cpu = (m.cpu ?? 0) > 0.9 ? recursos.cpu + 1 : 0;
	recursos.lento = (m.atraso ?? 0) > 3000 ? recursos.lento + 1 : 0;
	const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
	return [
		...(recursos.memoria >= VEZES ? [achado({ chave: 'memoria', area: 'Consumo de recursos', problema: 'A memória do bot está quase no limite. Se passar, a hospedagem desliga o bot.', gravidade: 'alto', evidencias: [`Uso de ${mb(m.memoria)} de ${mb(m.limite!)} em ${VEZES} medidas seguidas.`], causas: ['O bot está usando mais memória do que o plano dá.'], solucoes: ['Aumente a memória no plano da hospedagem.', 'Reiniciar o bot alivia por um tempo.'], correcao: { tipo: 'reiniciar' as const } })] : []),
		...(recursos.cpu >= VEZES ? [achado({ chave: 'cpu', area: 'Consumo de recursos', problema: 'O bot está usando quase todo o processador.', gravidade: 'medio', evidencias: [`Mais de 90% do processador em ${VEZES} medidas seguidas.`], causas: ['Muito trabalho ao mesmo tempo, ou uma tarefa repetindo sem parar.'], solucoes: ['Veja se alguma tarefa aparece com problema.', 'Se continuar, reinicie o bot.'], correcao: { tipo: 'reiniciar' as const } })] : []),
		...(recursos.lento >= VEZES ? [achado({ chave: 'travando', area: 'Tempo de resposta', problema: 'O bot está travando por alguns segundos e pode perder o prazo de resposta do Discord.', gravidade: 'medio', evidencias: [`Ficou parado por mais de 3 segundos em ${VEZES} minutos seguidos.`], causas: ['Pouco processador na hospedagem, ou uma tarefa pesada (como montar imagens).'], solucoes: ['Aumente o plano da hospedagem se acontecer todo dia.'] })] : []),
	];
}

/** O site: consigo falar com ele, e as auditorias dele estão chegando? */
const SILENCIO = 90 * MINUTO;
export function conferirSite(guildId: string, agora = Date.now()): Achado[] {
	const { falha, semRota } = estadoDoSite();
	const ultima = ultimaDoSite(verDados(guildId).site);
	const fora: Achado[] = [];
	if (falha && agora - falha.em > 5 * MINUTO) {
		const e = erroDe(limpar(falha.motivo));
		fora.push(achado({ chave: 'site:comunicacao', area: 'Integração com o site', problema: 'O bot não consegue buscar os avisos do Olho de Deus do site.', gravidade: 'alto', evidencias: [e.mensagem], ...diagnosticarErro(e) }));
	}
	if (ultima && !falha && !semRota && agora - ultima > SILENCIO)
		fora.push(achado({ chave: 'site:silencio', origem: 'site', area: 'Auditoria do site', problema: 'O Olho de Deus do site parou. Sem as auditorias, não dá para dizer que o site está funcionando.', gravidade: 'alto', evidencias: ['A fila do site responde, mas a última auditoria tem mais de 90 minutos.'], causas: ['A tarefa de auditoria do site parou ou está falhando.'], solucoes: ['Confira a tarefa agendada do Olho de Deus no site.'] }));
	return fora;
}

/** Só lê: dá para chamar a qualquer hora. (A de recursos conta quantos minutos seguidos ficou alta, e só o relógio pode chamar.) */
export const conferirAgora = (client: Client, guild: Guild): Achado[] => [...conferirConexao(client), ...conferirBanco(), ...conferirServicos(), ...conferirTarefas(), ...conferirApis(), ...conferirSite(guild.id)];
export const conferirSempre = (client: Client, guild: Guild): Achado[] => [...conferirAgora(client, guild), ...conferirRecursos()];

// ---------- A cada 5 minutos ----------

const semMarcas = (t: string) => limpar(t.replace(/\s*\(<t:\d+(?::\w)?>\)/g, '').replace(/<t:\d+(?::\w)?>/g, '').replace(/<a?:\w+:\d+>/g, '').replaceAll('**', ''));

/** Os cargos, os canais, as permissões e o último erro de cada módulo: o mesmo que o Diagnóstico do painel. */
export function conferirModulos(guild: Guild): Achado[] {
	// Uma API fora do ar derruba vários módulos: já existe uma ocorrência dela, que diz quais são
	const semApi = new Set(integracoesUsadas().flatMap(({ i, e }) => (e.ultimaFalha && e.seguidas >= SEGUIDAS[e.ultimaFalha.tipo] ? i.modulos : [])));
	return diagnosticar(guild).flatMap(({ modulo, problemas }) => {
		if (modulo.id === 'olho') return [];
		const meus = problemas.filter((p) => p.onde || !semApi.has(modulo.id)).map((p) => ({ onde: p.onde ? limpar(p.onde, 80) : null, motivo: semMarcas(p.motivo).replace(/\.$/, '') }));
		const configurar = meus.filter((p) => /^falta /i.test(p.motivo));
		const base = { area: modulo.nome, modulo: modulo.id, evidencias: ['Visto ao conferir a configuração, as permissões e o último erro do módulo.'] };
		return [
			// Vários canais ou cargos por escolher são uma pendência só
			...(configurar.length
				? [achado({ ...base, chave: `modulo:${modulo.id}:configurar`, problema: `Configuração incompleta: ${[...new Set(configurar.map((p) => (p.onde ? `${p.onde} (${p.motivo})` : p.motivo)))].join('; ').slice(0, 400)}.`, gravidade: 'baixo', ...diagnosticarErro(erroDe(configurar[0].motivo)) })]
				: []),
			...meus
				.filter((p) => !configurar.includes(p))
				.map((p) => achado({ ...base, chave: `modulo:${modulo.id}:${resumoDe(p.onde ?? p.motivo)}`, problema: `${p.onde ? `${p.onde}: ` : ''}${p.motivo}${/[.!?…]$/.test(p.motivo) ? '' : '.'}`, gravidade: ehImportante(modulo.id) ? 'alto' : 'medio', ...diagnosticarErro(erroDe(p.motivo)) })),
		];
	});
}

// ---------- Só na auditoria ----------

/** Os comandos que este código tem e que não estão no Discord; null = o Discord não respondeu. */
export async function comandosQueFaltam(client: Client<true>): Promise<string[]> {
	const guildId = process.env.GUILD_ID?.trim();
	const doDiscord = await (guildId ? client.application.commands.fetch({ guildId }) : client.application.commands.fetch());
	const nomes = new Set([...doDiscord.values()].map((c) => c.name));
	return inventario.comandos().filter((n) => !nomes.has(n));
}
export const achadoDosComandos = (faltando: string[]): Achado[] =>
	faltando.length ? [achado({ chave: 'comandos', area: 'Comandos slash', problema: `Comandos que não aparecem no Discord: ${faltando.map((n) => `/${n}`).join(', ')}.`, gravidade: 'alto', evidencias: ['Perguntei ao Discord quais comandos o bot tem registrados e comparei com os do código.'], causas: ['O registro dos comandos falhou quando o bot ligou, ou eles foram apagados.'], solucoes: ['Autorize registrar os comandos de novo.'], correcao: { tipo: 'comandos' } })] : [];

export const eventosSemOuvinte = (client: Client): string[] => [...inventario.eventos].filter((e) => !client.listenerCount(e));
export const achadoDosEventos = (sem: string[]): Achado[] =>
	sem.length ? [achado({ chave: 'eventos', area: 'Eventos do Discord', problema: `O bot deixou de escutar: ${sem.join(', ')}.`, gravidade: 'alto', evidencias: ['Contei quem escuta cada evento dentro do bot.'], causas: ['Um ouvinte foi removido com o bot ligado.'], solucoes: ['Autorize o reinício do bot.'], correcao: { tipo: 'reiniciar' } })] : [];

/** Grava, lê e apaga um arquivo de teste ao lado dos dados. Os dados de verdade não são tocados. */
export function testarODisco(): Achado[] {
	const arquivo = naPastaDeDados('.olho-teste');
	const marca = String(Date.now());
	try {
		fs.writeFileSync(arquivo, marca);
		const voltou = fs.readFileSync(arquivo, 'utf8');
		fs.rmSync(arquivo, { force: true });
		if (voltou === marca) return [];
		throw new Error('o que li não é o que gravei');
	} catch (e) {
		const x = erroDe(limpar(explicarErro(e)), { codigo: (e as NodeJS.ErrnoException).code ?? null });
		return [achado({ chave: 'disco', area: 'Banco de dados', problema: 'O teste de gravação na pasta de dados falhou.', gravidade: 'critico', evidencias: [x.mensagem], ...diagnosticarErro(x) })];
	}
}

/** Tudo o que existe para vigiar, com o nome que a equipe vê. */
export const listarInventario = (): string[] => [
	...modulosDeclarados().map((m) => `Módulo ${m.nome}`),
	...inventario.servicos().map((s) => `Serviço ${s.nome}`),
	...inventario.comandos().map((n) => `Comando /${n}`),
];

/** Só para os testes. */
export const _zerarRecursos = () => void Object.assign(recursos, { memoria: 0, cpu: 0, lento: 0, cpuAntes: null });
