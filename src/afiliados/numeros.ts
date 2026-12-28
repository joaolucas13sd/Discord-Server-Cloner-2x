import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { comTrava } from '../util/trava';
import { rodar, todos, transacao, um } from './banco';
import { acertarCargo } from './cargos';
import { lerConfig, metasDe, nivelDe, receberMetas, receberNiveis, type Nivel } from './dados';
import { valorDaMeta, type Conquista } from './mensagem';
import type { PerfilDoSite, RespostaDoPerfil } from './site';
import { quemE, verPerfil, type Perfil } from './vendas';

/** Guarda os números que o site mandou de um afiliado e vê o que mudou: recompensas, cargo e posição nos rankings. */

/** O cargo dele: o que o site disse, se está na lista, ou o do faturamento. */
const nivelDoPerfil = (niveis: readonly Nivel[], p: Pick<PerfilDoSite, 'nivel' | 'total'>) => niveis.find((n) => n.id === p.nivel) ?? nivelDe(niveis, p.total);

/** Registra a conquista; false = ele já tinha. */
const conquistou = (guild: string, afiliado: string, tipo: 'recompensa' | 'nivel', chave: string, nome: string) =>
	rodar('INSERT INTO conquistas (guild, afiliado, tipo, chave, nome, em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', guild, afiliado, tipo, chave, nome, Date.now()) > 0;
export const conquistasDe = (guild: string, afiliado: string) => todos<{ tipo: 'recompensa' | 'nivel'; chave: string; nome: string; em: number }>('SELECT tipo, chave, nome, em FROM conquistas WHERE guild = ? AND afiliado = ? ORDER BY em, rowid', guild, afiliado);

/** O que ele já tinha antes das vendas que chegaram aqui: numa primeira leitura, só o que passou disso é novidade. */
const totalDeAntes = (p: PerfilDoSite, guild: string) =>
	p.total - (um<{ soma: number }>('SELECT COALESCE(SUM(valor), 0) AS soma FROM vendas WHERE guild = ? AND afiliado = ? AND estornada IS NULL', guild, p.afiliado)?.soma ?? 0);

const mudouDeLugar = (nome: string, de: number | null, para: number | null) => (de !== null && para !== null && de !== para ? `#${de.toLocaleString('pt-BR')} → **#${para.toLocaleString('pt-BR')}** ${para < de ? '(subiu)' : '(desceu)'} no ${nome}` : null);

/** Uma resposta do site por vez para cada afiliado. Devolve os números já guardados. */
export const guardarNumeros = (guild: Guild, { perfil: p, niveis: doSite, metas }: RespostaDoPerfil & { perfil: PerfilDoSite }): Promise<Perfil> =>
	comTrava(`afiliado:${guild.id}:${p.afiliado}`, async () => {
		receberNiveis(guild.id, doSite);
		if (metas !== undefined) receberMetas(guild.id, metas);
		const { niveis } = lerConfig(guild.id);
		const nivel = nivelDoPerfil(niveis, p);
		const novas: Conquista = { metas: [], nivel: null };
		const antes = verPerfil(guild.id, p.afiliado);
		const jaLido = !!antes?.lido;
		transacao(() => {
			const jaTinha = jaLido ? antes.total : totalDeAntes(p, guild.id);
			for (const meta of metasDe(guild.id)) {
				if (p.total < meta || !conquistou(guild.id, p.afiliado, 'recompensa', String(meta), valorDaMeta(meta))) continue;
				if (meta > jaTinha) novas.metas.push(meta);
			}
			if (nivel) {
				const novo = conquistou(guild.id, p.afiliado, 'nivel', nivel.id, nivel.nome);
				// O de antes é o mais alto entre o guardado e o que aquele faturamento vale hoje: mexer na lista não anuncia nada
				const anterior = Math.max(...[nivelDe(niveis, jaTinha), niveis.find((n) => jaLido && n.id === antes.nivel)].map((n) => n?.minimo ?? -1));
				if (novo && nivel.minimo > anterior) novas.nivel = nivel.nome;
			}
			rodar(
				`INSERT INTO perfis (guild, afiliado, pessoa, nome, moeda, total, vendas, maior, rank, rankMes, totalMes, nivel, lido) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT (guild, afiliado) DO UPDATE SET pessoa = excluded.pessoa, nome = COALESCE(excluded.nome, nome), moeda = excluded.moeda, total = excluded.total, vendas = excluded.vendas, maior = excluded.maior,
				rank = excluded.rank, rankMes = excluded.rankMes, totalMes = excluded.totalMes, nivel = excluded.nivel, lido = excluded.lido`,
				guild.id, p.afiliado, p.pessoa, p.nome, p.moeda, p.total, p.vendas, p.maior, p.rank, p.rankMes, p.totalMes, nivel?.id ?? null, Date.now(),
			);
			if (novas.metas.length || novas.nivel) {
				const chave = `conquista:${p.afiliado}:${novas.metas.at(-1) ?? ''}:${novas.nivel ? nivel!.id : ''}`;
				rodar("INSERT INTO avisos (guild, chave, tipo, afiliado, dados, criado, estado, erro) VALUES (?, ?, 'conquista', ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", guild.id, chave, p.afiliado, JSON.stringify(novas), Date.now(), p.pessoa ? 'esperando' : 'sem_aviso', p.pessoa ? null : 'o afiliado não conectou o Discord no site');
			}
		});
		const agora = verPerfil(guild.id, p.afiliado)!;
		const afiliado: [string, string] = ['Afiliado', quemE(agora)];
		if (novas.metas.length) void registrarEvento(guild, 'afiliados.recompensa', { cor: COR_DO_LOG.bom, linhas: [afiliado, ['Recompensa', novas.metas.map(valorDaMeta).join(' e ')], ['Faturamento total', valorDaMeta(p.total)]] });
		if (novas.nivel) void registrarEvento(guild, 'afiliados.nivel', { cor: COR_DO_LOG.bom, linhas: [afiliado, ['Novo cargo', escrito(novas.nivel, 60)], ['Cargo no Discord', nivel?.cargoId && `<@&${nivel.cargoId}>`], ['Faturamento total', valorDaMeta(p.total)]] });
		const lugares = jaLido ? [mudouDeLugar('ranking geral', antes.rank, p.rank), mudouDeLugar('ranking mensal', antes.rankMes, p.rankMes)].filter((x): x is string => !!x) : [];
		if (lugares.length) void registrarEvento(guild, 'afiliados.ranking', { linhas: [afiliado, ['Mudou', lugares.join(' · ')]] });
		if (p.pessoa) await acertarCargo(guild, p.pessoa, nivel);
		return agora;
	});
