import type { Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { COR_DO_LOG, registrarEvento, type Registro } from '../logs/registrar';
import { esperaDaTentativa } from '../util/discord';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ErroDosPedidos } from './api';
import { chamarRota, faltaDoSite, idDoSite, lerTotais, objeto, objetos, total, type Objeto } from './site';

/**
 * As filas de avisos que o site guarda para o bot, pela conexão assinada dos Pedidos do site: compras de streaming,
 * presentes... Todas têm as mesmas três rotas (`<rota>/eventos/pegar`, `<rota>/eventos/confirmar` e `<rota>/saude`).
 * Cada módulo só diz como ler um aviso e o que guardar.
 */

/** Os testes encurtam. */
export const ritmo = { avisos: 60_000, semRota: 10 * 60_000, saude: 5 * 60_000 };
const POR_VEZ = 10;
const MAX_VEZES = 20;

interface Fila<T> {
	/** O começo das rotas: "streamings". */
	rota: string;
	/** O registro das falhas e recusas: "streamings.integracao". */
	evento: string;
	/** O que vem primeiro em cada um desses registros. */
	linhas?: NonNullable<Registro['linhas']>;
	/** Como aparece no console: "📺 Streamings". */
	nome: string;
	/** Confere o aviso inteiro. Um texto é o motivo da recusa, e volta para o site. */
	ler(aviso: Objeto): T | string;
	/** Guarda os aceitos. Repetir um aviso não pode mudar nada. */
	guardar(guild: Guild, aceitos: T[]): void;
	/** De quanto em quanto tempo busco (sem isto, uma vez por minuto). */
	ritmo?: { avisos: number };
	/** O site também assina as respostas destas rotas: sem a assinatura certa, não leio nada. */
	respostaAssinada?: boolean;
}

export function criarLeitorDeAvisos<T extends object>(fila: Fila<T>) {
	const estado = {
		/** O site ainda não tem estas rotas. */
		semRota: false,
		falha: null as { em: number; motivo: string } | null,
		lidoEm: null as number | null,
		recusados: 0,
		saude: null as { pendentes: number | null; recusados: number | null; resposta: Objeto } | null,
		vezes: 0,
		proxima: 0,
		proximaSaude: 0,
	};
	const chamar = (metodo: 'GET' | 'POST', rota: string, dados: Record<string, unknown>) => chamarRota(metodo, `${fila.rota}/${rota}`, dados, { respostaAssinada: fila.respostaAssinada });
	const registrar = (guild: Guild, r: Registro) => void registrarEvento(guild, fila.evento, { ...r, linhas: [...(fila.linhas ?? []), ...(r.linhas ?? [])] });

	async function lerTudo(guild: Guild) {
		for (let n = 0; n < MAX_VEZES; n++) {
			const eventos = objetos(objeto(await chamar('POST', 'eventos/pegar', { limite: POR_VEZ })).eventos);
			if (!eventos.length) return;
			const ids: string[] = [];
			const recusados: { id: string; motivo: string }[] = [];
			const aceitos: T[] = [];
			for (const e of eventos) {
				const id = idDoSite(e.id);
				if (!id) continue;
				const lido = fila.ler(e);
				if (typeof lido === 'string') recusados.push({ id, motivo: lido });
				else {
					ids.push(id);
					aceitos.push(lido);
				}
			}
			if (aceitos.length) fila.guardar(guild, aceitos);
			// O site só esquece o aviso depois que ele está no disco
			salvarPendencias();
			if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo os avisos');
			if (!ids.length && !recusados.length) throw new Error('o site mandou avisos sem ID');
			await chamar('POST', 'eventos/confirmar', { ids, recusados });
			if (recusados.length) {
				estado.recusados += recusados.length;
				registrar(guild, { titulo: 'Avisos do site recusados', cor: COR_DO_LOG.atencao, linhas: [['Quantos', recusados.length], ['Motivo', [...new Set(recusados.map((r) => r.motivo))].join(', ')], ['Avisos', recusados.map((r) => `\`${r.id}\``).join(', ')]] });
			}
			if (eventos.length < POR_VEZ) return;
		}
	}

	/** Busca os avisos, se já está na hora. Um erro espera cada vez mais, e a equipe fica sabendo uma vez. */
	async function buscar(guild: Guild): Promise<void> {
		const agora = Date.now();
		if (agora < estado.proxima || faltaDoSite(guild.id).length) return;
		try {
			await lerTudo(guild);
			if (agora >= estado.proximaSaude) {
				estado.proximaSaude = agora + ritmo.saude;
				const resposta = objeto(await chamar('GET', 'saude', {}).catch(() => ({})));
				const t = lerTotais(resposta);
				estado.saude = { pendentes: total(t, 'pendentes'), recusados: total(t, 'recusados'), resposta };
			}
			if (estado.falha) registrar(guild, { titulo: 'O site voltou a responder', cor: COR_DO_LOG.bom });
			if (estado.semRota || !estado.lidoEm) console.log(`${fila.nome}: lendo os avisos do site.`);
			Object.assign(estado, { semRota: false, falha: null, vezes: 0, lidoEm: Date.now(), proxima: Date.now() + (fila.ritmo ?? ritmo).avisos });
		} catch (e) {
			if (e instanceof ErroDosPedidos && e.status === 404) {
				if (!estado.semRota) console.log(`${fila.nome}: o site ainda não tem estas rotas. Confiro de novo a cada 10 minutos.`);
				Object.assign(estado, { semRota: true, falha: null, vezes: 0, proxima: Date.now() + ritmo.semRota });
				return;
			}
			const motivo = explicarErro(e);
			if (estado.falha?.motivo !== motivo) {
				console.warn(`${fila.nome}: ${motivo}`);
				registrar(guild, { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
			}
			estado.vezes++;
			Object.assign(estado, { semRota: false, falha: { em: estado.falha?.em ?? Date.now(), motivo }, proxima: Date.now() + esperaDaTentativa(estado.vezes) });
		}
	}

	/** O que o site está respondendo, numa frase. */
	function situacao(guildId: string, semRota: string): { bom: boolean; texto: string } {
		const quando = (em: number) => `<t:${segundos(em)}:R>`;
		const falta = faltaDoSite(guildId);
		if (falta.length) return { bom: false, texto: `falta ${falta.join(' e ')}` };
		if (estado.semRota) return { bom: false, texto: semRota };
		if (estado.falha) return { bom: false, texto: `${trecho(estado.falha.motivo, 250)} · ${quando(estado.falha.em)}` };
		if (!estado.lidoEm) return { bom: true, texto: 'ainda não li os avisos' };
		const pendentes = estado.saude?.pendentes;
		const n = estado.saude?.recusados ?? estado.recusados;
		return { bom: !n, texto: `lido ${quando(estado.lidoEm)}${pendentes ? ` · ${plural(pendentes, 'aviso na fila', 'avisos na fila')}` : ''}${n ? ` · ${plural(n, 'aviso recusado', 'avisos recusados')}: veja os registros` : ''}` };
	}

	return {
		buscar,
		situacao,
		estado: () => estado as Readonly<typeof estado>,
		/** A próxima volta do relógio busca de qualquer jeito. */
		buscarJa: () => void Object.assign(estado, { proxima: 0, proximaSaude: 0 }),
	};
}
