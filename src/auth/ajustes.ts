import type { Guild } from 'discord.js';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { cargosDeMembro, recusaParaDar } from '../permissoes';
import type { QuemMuda } from '../registro/registro';
import { bom, ruim } from '../util/texto';
import { faltaNoLogin } from './acoes';
import { problemaDoBanco } from './banco';
import { aplicarValidade, marcarTodas, quantasPendentes } from './contas';
import { MAX_CARGOS, lerConfig, mudarConfig, type ConfigDoAuth } from './dados';
import { anotar } from './eventos';
import { paineisNoAr, publicarPainel, tirarPainel } from './paineis';

/** O que a equipe escolhe para o servidor, no painel do Auth ou em Configurações → Cargos e Canais: conferir e guardar. */

/** Guarda e deixa no histórico quem mudou o quê (o antes e o depois vão para o registro de alterações). */
export function mudar(guild: Guild, por: string, oQue: string, f: (c: ConfigDoAuth) => void): ConfigDoAuth {
	const c = mudarConfig(guild.id, f);
	anotar(guild, 'config', { por, detalhe: oQue });
	return c;
}

const mencoes = (ids: readonly string[]) => ids.map((id) => `<@&${id}>`).join(' ');

/** Os cargos de quem se verifica (`dar`) ou os que saem na verificação (`tirar`). Devolve o aviso para o painel. */
export function definirCargos(guild: Guild, qual: 'dar' | 'tirar', ids: string[], quem: QuemMuda): string {
	const c = lerConfig(guild.id);
	const outra = c[qual === 'dar' ? 'tirar' : 'dar'];
	// Só os novos são conferidos: os que já estavam foram escolhidos por quem podia
	for (const id of ids.filter((x) => !c[qual].includes(x))) {
		const cargo = guild.roles.cache.get(id);
		if (!cargo) return ruim('não achei um dos cargos. Tente de novo');
		const recusa = recusaParaDar(quem.member, cargo, quem.permissoes);
		if (recusa) return ruim(recusa);
		if (outra.includes(id)) return ruim(`${cargo} já está na outra lista: um cargo não pode entrar e sair na mesma verificação`);
		const p = problemaDoCargoDeMembro(guild, cargo);
		if (p?.tipo === 'perigoso') return ruim(explicarProblemaDoCargo(p, `${cargo}`, qual === 'dar' ? 'a quem se verifica' : 'a quem ainda não se verificou'));
	}
	const antes = c[qual];
	mudar(guild, quem.member.id, qual === 'dar' ? 'cargos de quem se verifica' : 'cargos de quem não se verificou', (x) => (x[qual] = ids.slice(0, MAX_CARGOS)));
	const problemas = ids.flatMap((id) => {
		const p = problemaDoCargoDeMembro(guild, guild.roles.cache.get(id));
		return p ? [explicarProblemaDoCargo(p, `<@&${id}>`, 'a quem se verifica')] : [];
	});
	if (problemas.length) return ruim(`salvei, mas ${problemas[0]}`);
	const deTodos = qual === 'dar' ? ids.filter((id) => cargosDeMembro(guild.id).includes(id)) : [];
	if (deTodos.length) return ruim(`salvei, mas ${mencoes(deTodos)} também é um Cargo de Membro: quem entra já recebe, mesmo sem se verificar. Tire de lá em **Configurações → Cargos**`);
	if (!ids.length) return bom(qual === 'dar' ? 'Quem se verifica não ganha nenhum cargo.' : 'Nenhum cargo sai na verificação.');
	const novos = ids.some((id) => !antes.includes(id));
	return bom(`${qual === 'dar' ? 'Quem se verificar ganha' : 'Quem se verificar perde'} ${mencoes(ids)}.${novos ? ' Quem já se verificou não muda: para dar a eles também, toque em **Aplicar a todos**.' : ''}`);
}

export function definirValidade(guild: Guild, dias: number | null, por: string): string {
	mudar(guild, por, 'validade da verificação', (c) => (c.validade = dias));
	const n = problemaDoBanco() ? 0 : aplicarValidade(guild.id, dias);
	return bom(dias === null ? 'A verificação não vence mais.' : `A verificação vale por ${dias} dias, contados da última vez que a pessoa se verificou${n ? '. Já vale para quem está verificado' : ''}.`);
}

/** Confere de novo os cargos de todo mundo, aos poucos. */
export function aplicarATodos(guild: Guild, por: string): number {
	const n = marcarTodas(guild.id);
	anotar(guild, 'admin', { por, detalhe: `mandou conferir os cargos de ${n} ${n === 1 ? 'conta' : 'contas'}` });
	return n;
}

/** Os canais com o painel de verificação: publica nos novos e tira dos que saíram. */
export async function definirCanais(guild: Guild, ids: string[], por: string): Promise<string> {
	const antes = lerConfig(guild.id).paineis.map((p) => p.canalId);
	const erros: string[] = [];
	const anote = (erro: string | null) => void (erro && erros.push(erro));
	for (const id of antes.filter((x) => !ids.includes(x))) anote(await tirarPainel(guild, id));
	for (const id of ids.filter((x) => !antes.includes(x))) anote(await publicarPainel(guild, id));
	anotar(guild, 'config', { por, detalhe: 'canais do painel de verificação' });
	if (erros.length) return ruim(erros[0]);
	return bom(ids.length ? `Painel de verificação em ${ids.map((id) => `<#${id}>`).join(' ')}.` : 'Tirei o painel de verificação dos canais.');
}

/** O que precisa de atenção agora, para o painel, o Diagnóstico e o Olho de Deus. */
export function problemasDoAuth(guild: Guild): string[] {
	const c = lerConfig(guild.id);
	if (!c.ativo) return [];
	const pendentes = problemaDoBanco() ? 0 : quantasPendentes(guild.id);
	return [
		...faltaNoLogin(guild.client.user.id).map((f) => `ninguém consegue se verificar: falta ${f}`),
		...(paineisNoAr(guild).length ? [] : ['o painel de verificação não está em nenhum canal']),
		...(pendentes ? [`${pendentes} ${pendentes === 1 ? 'conta espera' : 'contas esperam'} os cargos`] : []),
	];
}
