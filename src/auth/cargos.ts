import type { Guild, GuildMember, Role } from 'discord.js';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { insistir } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { contaDe, contasPendentes, marcarPendente } from './contas';
import { lerConfig, mudarConfig } from './dados';
import { anotar } from './eventos';

/**
 * Os cargos da verificação. Só mexo nos que foram escolhidos no painel, um de cada vez: os outros cargos da pessoa nunca
 * mudam. O que não der certo fica marcado na conta, e eu tento de novo sozinho.
 */

export interface Acerto {
	dados: Role[];
	tirados: Role[];
	/** O que não consegui fazer, para a equipe resolver. */
	falhas: string[];
	/** Não é erro, mas também não dá para fazer agora. */
	esperando: string | null;
}

/** O começo do último erro quando é dos cargos: some sozinho quando os cargos voltam a funcionar. */
const PROBLEMA = 'não consegui mexer nos cargos';

/** O que me impede de tirar esse cargo (as permissões dele não importam: não estou dando nada a ninguém). */
function problemaParaTirar(guild: Guild, cargo: Role | undefined): string | null {
	const p = problemaDoCargoDeMembro(guild, cargo);
	return p && p.tipo !== 'perigoso' && p.tipo !== 'apagado' ? explicarProblemaDoCargo(p, `@${cargo?.name}`).replaceAll('**', '') : null;
}

async function mexer(guild: Guild, membro: GuildMember, dar: readonly string[], tirar: readonly string[], motivo: string, aQuem = 'a quem se verifica'): Promise<Acerto> {
	const r: Acerto = { dados: [], tirados: [], falhas: [], esperando: null };
	for (const id of dar) {
		if (membro.roles.cache.has(id)) continue;
		const cargo = guild.roles.cache.get(id);
		const p = problemaDoCargoDeMembro(guild, cargo);
		if (p || !cargo) {
			r.falhas.push(explicarProblemaDoCargo(p ?? { tipo: 'apagado' }, `@${cargo?.name}`, aQuem).replaceAll('**', ''));
			continue;
		}
		try {
			await insistir(() => membro.roles.add(cargo, motivo), 1);
			r.dados.push(cargo);
		} catch (e) {
			r.falhas.push(`não consegui dar o cargo @${cargo.name}: ${explicarErro(e)}`);
		}
	}
	for (const id of tirar) {
		if (!membro.roles.cache.has(id)) continue;
		const cargo = guild.roles.cache.get(id);
		const p = problemaParaTirar(guild, cargo);
		if (p || !cargo) {
			if (p) r.falhas.push(p);
			continue;
		}
		try {
			await insistir(() => membro.roles.remove(cargo, motivo), 1);
			r.tirados.push(cargo);
		} catch (e) {
			r.falhas.push(`não consegui tirar o cargo @${cargo.name}: ${explicarErro(e)}`);
		}
	}
	return r;
}

const nomes = (cargos: readonly Role[]) => cargos.map((c) => `<@&${c.id}>`).join(' ');
const SEM_VERIFICAR = 'a quem ainda não se verificou';

/** O que não deu certo fica no painel até os cargos voltarem a funcionar. Devolve se é um problema que a equipe ainda não viu. */
function guardarProblema(guild: Guild, motivo: string): boolean {
	const problema = `${PROBLEMA}: ${motivo}`;
	if (lerConfig(guild.id).ultimoErro?.motivo === problema) return false;
	mudarConfig(guild.id, (x) => (x.ultimoErro = { em: Date.now(), motivo: problema }));
	return true;
}

/**
 * Deixa os cargos da pessoa de acordo com a situação dela: quem está verificado ganha os da verificação e perde os de
 * "não verificado"; quem se desvinculou (ou venceu, se o servidor quis assim) volta ao que era antes.
 */
export const acertarCargos = (guild: Guild, pessoa: string, { por = null, membro, emMassa = false }: { por?: string | null; membro?: GuildMember; emMassa?: boolean } = {}): Promise<Acerto> =>
	comTrava(`auth-cargos:${guild.id}:${pessoa}`, async () => {
		const c = lerConfig(guild.id);
		const conta = contaDe(guild.id, pessoa);
		const vazio: Acerto = { dados: [], tirados: [], falhas: [], esperando: null };
		if (!conta || (conta.situacao === 'expirada' && !c.tirarAoVencer)) {
			if (conta?.pendente) marcarPendente(guild.id, pessoa, null);
			return vazio;
		}
		let r: Acerto;
		try {
			const m = membro ?? (await insistir(() => buscarMembro(guild, pessoa), 1));
			// Quem está fora ganha os cargos quando voltar (aoEntrar), e quem não aceitou as regras, quando aceitar
			if (!m || m.pending) r = { ...vazio, esperando: m ? 'a pessoa ainda não aceitou as regras do servidor' : 'a pessoa não está no servidor' };
			else if (conta.situacao === 'ativa') r = await mexer(guild, m, c.dar, c.tirar, 'Conta verificada');
			else r = await mexer(guild, m, c.naEntrada ? c.tirar : [], c.dar, conta.situacao === 'expirada' ? 'A verificação venceu' : 'Conta desvinculada', SEM_VERIFICAR);
		} catch (e) {
			r = { ...vazio, falhas: [explicarErro(e)] };
		}
		const motivo = r.falhas.join('; ') || null;
		marcarPendente(guild.id, pessoa, motivo);
		if (r.dados.length || r.tirados.length)
			anotar(guild, 'cargo', {
				titulo: conta.situacao === 'ativa' ? 'Cargo entregue' : 'Cargo retirado',
				pessoa: membro?.user ?? pessoa,
				por,
				detalhe: conta.situacao === 'ativa' ? 'cargos da verificação entregues' : 'cargos da verificação retirados',
				linhas: [['Cargos dados', nomes(r.dados)], ['Cargos retirados', nomes(r.tirados)]],
			});
		const novo = !!motivo && guardarProblema(guild, motivo);
		// As novas tentativas não enchem o canal com o mesmo problema: uma vez por pessoa, e uma vez só quando são muitas
		if (motivo && motivo !== conta.pendente && (novo || !emMassa)) anotar(guild, 'cargo_falhou', { certo: false, pessoa: membro?.user ?? pessoa, por, detalhe: motivo });
		else if (!motivo && c.ultimoErro?.motivo.startsWith(PROBLEMA) && (r.dados.length || r.tirados.length)) mudarConfig(guild.id, (x) => (x.ultimoErro = null));
		return r;
	});

/** Quem entra: já verificado, recebe os cargos de volta; senão, os de "não verificado" (se o servidor quis assim). */
export async function receberMembro(membro: GuildMember): Promise<void> {
	const { guild } = membro;
	if (contaDe(guild.id, membro.id)?.situacao === 'ativa') return void (await acertarCargos(guild, membro.id, { membro }));
	const c = lerConfig(guild.id);
	if (!c.naEntrada || !c.tirar.length) return;
	const { falhas } = await comTrava(`auth-cargos:${guild.id}:${membro.id}`, () => mexer(guild, membro, c.tirar, [], 'Ainda não se verificou', SEM_VERIFICAR));
	const motivo = falhas.join('; ');
	if (motivo && guardarProblema(guild, motivo)) anotar(guild, 'cargo_falhou', { certo: false, pessoa: membro.user, detalhe: motivo });
}

/** Confere os cargos que faltaram: só os que ainda não tentei (`novas`), ou todos. Devolve quantas contas ficaram certas. */
export async function acertarPendentes(servidor: (id: string) => Guild | undefined, { limite = 40, novas = false } = {}): Promise<number> {
	let certas = 0;
	for (const c of contasPendentes(limite, novas)) {
		const guild = servidor(c.guild);
		if (guild && !(await acertarCargos(guild, c.pessoa, { emMassa: true })).falhas.length) certas++;
	}
	return certas;
}
