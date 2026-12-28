import type { Guild } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { deixarUmCargo, type AcertoDoCargo } from '../membros/cargo';
import { comTrava } from '../util/trava';
import { rodar, transacao, um } from './banco';
import { FORA, quemE, reais, somaAvisada, verCliente, type Cliente, type Mudanca } from './clientes';
import { cargosDosNiveis, lerConfig, nivelDe, nivelPorId, type Nivel } from './dados';
import { consultarNumeros, mesDe, type Numeros } from './site';

/**
 * Confere um cliente: pede os números oficiais, acha o nível, deixa a pessoa só com o cargo dele, e guarda e registra o que
 * mudou. É o único lugar que muda o nível de alguém.
 */

const comoCargo = (n: Nivel | null) => (n ? (n.cargoId ? `<@&${n.cargoId}>` : n.nome) : 'nenhum');

async function acertarCargo(guild: Guild, pessoa: string, nivel: Nivel | null, dado: string | null): Promise<AcertoDoCargo> {
	// Quem não tem conta ligada só perde o cargo que eu dei: o que a equipe deu à mão fica
	const escada = nivel || verCliente(guild.id, pessoa)?.vinculado ? cargosDosNiveis(guild.id) : [];
	const todos = [...new Set([...escada, ...(dado ? [dado] : [])])];
	if (!todos.length) return { ok: true, dado: null, tirados: [] };
	return deixarUmCargo(guild, pessoa, { escada: todos, quer: nivel?.cargoId ?? null, aQuem: 'a clientes', aoDar: `Nível de cliente: ${nivel?.nome}`, aoTirar: 'Nível de cliente: mudou de nível' });
}

function situacaoDoCargo(r: AcertoDoCargo, nivel: Nivel | null): string {
	if (!r.ok) return r.fora ? '🟡 A pessoa não está no servidor: o cargo sai quando ela entrar.' : `🔴 ${r.motivo}`;
	return nivel && !nivel.cargoId ? '🟡 Este nível ainda não tem um cargo do Discord.' : '🟢 Cargo atualizado.';
}

/** Guarda como ficou o cargo. true = um problema que ninguém mais tinha: a equipe fica sabendo uma vez por motivo, e não por cliente. */
function guardarCargo(guild: string, pessoa: string, r: AcertoDoCargo, nivel: Nivel | null, antes: string | null): boolean {
	const motivo = r.ok ? null : r.fora ? FORA : r.motivo;
	const inedito = !r.ok && !r.fora && !um('SELECT 1 FROM clientes WHERE guild = ? AND problema = ? LIMIT 1', guild, motivo);
	rodar('UPDATE clientes SET cargo = ?, problema = ? WHERE guild = ? AND pessoa = ?', r.ok ? (nivel?.cargoId ?? null) : antes, motivo, guild, pessoa);
	return inedito;
}

/** Esqueço quem nunca teve conta; de quem desligou, guardo o histórico. */
function guardarSemConta(guild: string, antes: Cliente): void {
	if (antes.lido === null) return void rodar('DELETE FROM clientes WHERE guild = ? AND pessoa = ?', guild, antes.pessoa);
	rodar('UPDATE clientes SET vinculado = 0, nivel = NULL, rank = NULL, rankMes = NULL, lido = ? WHERE guild = ? AND pessoa = ?', Date.now(), guild, antes.pessoa);
}
function guardarNumeros(guild: string, pessoa: string, n: Numeros, nivel: Nivel | null): void {
	rodar(
		`INSERT INTO clientes (guild, pessoa, nome, moeda, total, compras, maior, rank, rankMes, totalMes, mes, origem, nivel, lido) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (guild, pessoa) DO UPDATE SET nome = excluded.nome, moeda = excluded.moeda, total = excluded.total, compras = excluded.compras, maior = excluded.maior, rank = excluded.rank, rankMes = excluded.rankMes,
		totalMes = excluded.totalMes, mes = excluded.mes, origem = excluded.origem, vinculado = 1, nivel = excluded.nivel, lido = excluded.lido`,
		guild, pessoa, n.nome, n.moeda, n.total, n.compras, n.maior, n.rank, n.rankMes, n.totalMes, mesDe(Date.now()), n.origem, nivel?.id ?? null, Date.now(),
	);
}

/** O que mudou nesta conferência. */
interface Resultado {
	/** null = este Discord não está ligado a nenhuma conta do site. */
	cliente: Cliente | null;
	cargo: AcertoDoCargo | null;
}

async function conferir(guild: Guild, pessoa: string): Promise<Resultado> {
	const n = await consultarNumeros(guild, pessoa);
	const { ativo, niveis } = lerConfig(guild.id);
	const antes = verCliente(guild.id, pessoa);
	if (!n && !antes) return { cliente: null, cargo: null };

	const jaLido = !!antes?.lido && !!antes.vinculado;
	// Do outro jeito de contar o total pode ser outro sem a pessoa ter comprado nada
	const mesmaConta = jaLido && antes.origem === n?.origem;
	const nivel = n ? nivelDe(niveis, n.total) : null;
	const de = antes?.lido ? nivelPorId(guild.id, antes.nivel) : null;
	// O que ele já valia antes desta compra: mexer nos valores do painel, ou ler um cliente antigo pela primeira vez, não anuncia nada
	const jaValia = n && (mesmaConta ? antes.total : n.total - somaAvisada(guild.id, pessoa));
	const doQueValia = jaValia === null ? null : nivelDe(niveis, jaValia);
	const novidade = !!nivel && nivel.minimo > Math.max(doQueValia?.minimo ?? -1, de?.minimo ?? -1);
	const eraDe = jaLido ? de : novidade ? doQueValia : de;
	const mudou = (nivel?.id ?? null) !== (eraDe?.id ?? null);
	const motivo: Mudanca['motivo'] = !n ? 'desvinculou' : !jaLido && !novidade ? 'primeira' : (nivel?.minimo ?? -1) > (eraDe?.minimo ?? -1) ? 'subiu' : 'desceu';

	transacao(() => {
		if (n) guardarNumeros(guild.id, pessoa, n, nivel);
		else guardarSemConta(guild.id, antes!);
		if (mudou) rodar('INSERT INTO historico (guild, pessoa, de, para, total, motivo, em) VALUES (?, ?, ?, ?, ?, ?, ?)', guild.id, pessoa, eraDe?.id ?? null, nivel?.id ?? null, n?.total ?? antes!.total, motivo, Date.now());
		// Uma DM por nível, para sempre: quem cai e volta não recebe de novo
		if (ativo && novidade) rodar("INSERT INTO avisos (guild, pessoa, nivel, total, criado, estado) VALUES (?, ?, ?, ?, ?, 'esperando') ON CONFLICT DO NOTHING", guild.id, pessoa, nivel.id, n!.total, Date.now());
	});
	// Desligado, só os números mudam. Quem eu nunca vi e não tem conta fica como está
	if (!ativo || (!n && !antes!.lido)) return { cliente: n ? verCliente(guild.id, pessoa) : null, cargo: null };

	const r = await acertarCargo(guild, pessoa, nivel, antes?.cargo ?? null);
	const inedito = guardarCargo(guild.id, pessoa, r, nivel, antes?.cargo ?? null);
	const agora = verCliente(guild.id, pessoa)!;
	const quem = quemE(agora);
	const mexeu = r.ok && (r.dado !== null || r.tirados.length > 0);
	if (inedito && !r.ok) void registrarEvento(guild, 'niveis.falha', { cor: COR_DO_LOG.ruim, linhas: [['Cliente', quem], ['Nível', nivel?.nome ?? 'nenhum'], ['Motivo', r.motivo]] });
	const tirados = r.ok ? r.tirados.map((id) => `<@&${id}>`).join(', ') : '';
	if (mudou && motivo !== 'primeira') {
		void registrarEvento(guild, motivo === 'subiu' ? 'niveis.novo' : 'niveis.mudou', {
			cor: motivo === 'subiu' ? COR_DO_LOG.bom : COR_DO_LOG.atencao,
			linhas: [
				['Cliente', quem],
				['Cargo anterior', `${comoCargo(eraDe)}${tirados ? ' (removido)' : ''}`],
				['Novo cargo', comoCargo(nivel)],
				['Total gasto', reais(agora.total, agora.moeda)],
				['Motivo', !n ? 'o Discord foi desligado da conta do site' : motivo === 'desceu' ? 'o total do site diminuiu (estorno, cancelamento ou correção da equipe), ou os valores dos níveis mudaram' : null],
				['Status', situacaoDoCargo(r, nivel)],
			],
		});
	} else if (mexeu) void registrarEvento(guild, 'niveis.cargo', { linhas: [['Cliente', quem], ['Nível', nivel?.nome ?? 'nenhum'], ['Cargo dado', r.dado && `<@&${r.dado}>`], ['Cargo removido', tirados || null], ['Total gasto', reais(agora.total, agora.moeda)]] });
	return { cliente: n ? agora : null, cargo: r };
}

/** Um cliente por vez, para dois avisos juntos não darem dois cargos. Lança se o site não respondeu. */
export const conferirCliente = (guild: Guild, pessoa: string): Promise<Resultado> => comTrava(`nivel:${guild.id}:${pessoa}`, () => conferir(guild, pessoa));
