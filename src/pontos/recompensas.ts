import { randomInt } from 'node:crypto';
import {
	MAX_CODIGOS,
	MAX_PREMIOS,
	MAX_RECOMPENSAS,
	ErroDosPontos,
	formatarPontos,
	lojaNaTransacao,
	type Entrega,
	type ModoDeResgate,
	type PremioDaRoleta,
	type Recompensa,
	type RegrasDaRecompensa,
	type Transacao,
} from './banco';

/** Kiro Points: as recompensas de cada loja (criar, conferir, estoque, exemplos e a roleta). */

export const LIMITES = {
	nome: 80,
	descricao: 300,
	custoMax: 10_000_000,
	estoqueMax: 1_000_000,
	/** Cargo temporário: no máximo 1 ano. */
	horasMax: 24 * 365,
	intervaloMax: 24 * 365,
	limitePorPessoaMax: 10_000,
	codigo: 200,
	pesoMax: 1_000_000,
	pontosDoPremioMax: 10_000_000,
} as const;

/** Quantas ainda dá para resgatar (null = sem limite). Com códigos, nunca mais que os códigos que sobraram. */
export function estoqueDe(r: Pick<Recompensa, 'estoque' | 'entrega'>): number | null {
	if (r.entrega.tipo !== 'codigo') return r.estoque;
	const codigos = r.entrega.codigos.length;
	return r.estoque === null ? codigos : Math.min(r.estoque, codigos);
}

/** O que falta configurar para a recompensa poder ser resgatada (null = nada). */
export function problemaDaRecompensa(r: Pick<Recompensa, 'modo' | 'entrega'>, todas: readonly Recompensa[] = []): string | null {
	const e = r.entrega;
	if (e.tipo === 'cargo' && !e.cargoId) return 'falta escolher o cargo da entrega';
	if (e.tipo === 'roleta') {
		if (!e.premios.length) return 'a roleta ainda não tem prêmios';
		if (!premiosQueValem(e.premios, todas).length) return 'nenhum prêmio da roleta está disponível agora';
	}
	if (r.modo === 'automatico' && e.tipo === 'nenhuma') return 'o resgate automático precisa de uma entrega (cargo, código ou roleta)';
	return null;
}

/** Aparece na loja e pode ser resgatada agora: ativa, configurada e com estoque. */
export function disponivel(r: Recompensa, todas: readonly Recompensa[] = []): boolean {
	const estoque = estoqueDe(r);
	return r.ativo && (estoque === null || estoque > 0) && problemaDaRecompensa(r, todas) === null;
}

/** Os prêmios da roleta que dá para entregar agora (os de pontos sempre; os de recompensa, se ela estiver disponível). */
export function premiosQueValem(premios: readonly PremioDaRoleta[], todas: readonly Recompensa[]): PremioDaRoleta[] {
	return premios.filter((p) => {
		if (p.peso <= 0) return false;
		if (p.pontos !== null) return p.pontos > 0;
		const r = todas.find((x) => x.id === p.recompensaId);
		// Prêmio que é outra roleta não vale (sem roleta dentro de roleta)
		return !!r && r.entrega.tipo !== 'roleta' && disponivel(r, []);
	});
}

/** Sorteia um prêmio pelos pesos (aleatório de verdade: crypto.randomInt). */
export function sortear(premios: readonly PremioDaRoleta[], aleatorio: (max: number) => number = randomInt): PremioDaRoleta | null {
	const total = premios.reduce((n, p) => n + Math.max(0, p.peso), 0);
	if (total <= 0) return null;
	let sorteado = aleatorio(total);
	for (const p of premios) {
		if (p.peso <= 0) continue;
		if (sorteado < p.peso) return p;
		sorteado -= p.peso;
	}
	return null;
}

/** A chance de cada prêmio, em texto ("25%"). */
export function chance(premio: PremioDaRoleta, premios: readonly PremioDaRoleta[]): string {
	const total = premios.reduce((n, p) => n + Math.max(0, p.peso), 0);
	if (total <= 0) return '0%';
	const pct = (Math.max(0, premio.peso) / total) * 100;
	return `${pct >= 10 || Number.isInteger(pct) ? Math.round(pct) : pct.toFixed(1).replace('.', ',')}%`;
}

// ---------- Validação ----------

/** Nome e descrição: sem quebras no nome, sem menções em massa. */
export function limparTexto(t: string, max: number, { umaLinha = false } = {}): string {
	let r = t.replace(/[\u200B-\u200F\u2060-\u2064\uFEFF]/gu, '').replace(/@(everyone|here)/gi, '@\u200b$1');
	r = umaLinha ? r.replace(/\s+/g, ' ') : r.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n');
	return r.trim().slice(0, max);
}

export interface DadosDaRecompensa {
	nome: string;
	descricao: string;
	custo: number;
	estoque: number | null;
	modo: ModoDeResgate;
}

export function conferirDados(d: DadosDaRecompensa): DadosDaRecompensa {
	const nome = limparTexto(d.nome, LIMITES.nome, { umaLinha: true });
	if (!nome) throw new ErroDosPontos('a recompensa precisa de um nome', 'invalido');
	if (!Number.isSafeInteger(d.custo) || d.custo < 1 || d.custo > LIMITES.custoMax) throw new ErroDosPontos(`o custo vai de 1 a ${formatarPontos(LIMITES.custoMax)}`, 'invalido');
	if (d.estoque !== null && (!Number.isSafeInteger(d.estoque) || d.estoque < 0 || d.estoque > LIMITES.estoqueMax)) {
		throw new ErroDosPontos(`a quantidade vai de 0 a ${LIMITES.estoqueMax.toLocaleString('pt-BR')} (ou vazia, sem limite)`, 'invalido');
	}
	return { nome, descricao: limparTexto(d.descricao, LIMITES.descricao), custo: d.custo, estoque: d.estoque, modo: d.modo === 'automatico' ? 'automatico' : 'manual' };
}

const regrasVazias = (): RegrasDaRecompensa => ({ limitePorPessoa: null, intervaloHoras: null, cargoExigido: null });

/** Cria uma recompensa na loja do servidor. */
export function criarRecompensa(t: Transacao, guildId: string, dados: DadosDaRecompensa, entrega: Entrega = { tipo: 'nenhuma' }): Recompensa {
	const loja = lojaNaTransacao(t, guildId);
	if (loja.recompensas.length >= MAX_RECOMPENSAS) throw new ErroDosPontos(`cada loja tem no máximo ${MAX_RECOMPENSAS} recompensas (o limite do menu do Discord)`, 'limite');
	const d = conferirDados(dados);
	const r: Recompensa = {
		id: `r${loja.proximaRecompensa++}`,
		...d,
		ativo: true,
		entrega,
		regras: regrasVazias(),
		resgatados: 0,
		criadaEm: t.agora,
		atualizadaEm: t.agora,
	};
	loja.recompensas.push(r);
	return r;
}

/** A recompensa da loja (dentro da transação), ou erro se ela não existe mais. */
export function recompensaNaTransacao(t: Transacao, guildId: string, id: string): Recompensa {
	const r = lojaNaTransacao(t, guildId).recompensas.find((x) => x.id === id);
	if (!r) throw new ErroDosPontos('essa recompensa não existe mais', 'inativa');
	return r;
}

/** Lê os códigos colados (um por linha; vírgulas e ponto e vírgula também separam). Tira repetidos. */
export function lerCodigos(texto: string): { codigos: string[]; invalidos: number; repetidos: number } {
	const partes = texto
		.split(/[\n,;]+/)
		.map((c) => c.trim())
		.filter(Boolean);
	const codigos: string[] = [];
	let invalidos = 0;
	let repetidos = 0;
	for (const c of partes) {
		if (c.length > LIMITES.codigo || /[`\u0000-\u001f]/.test(c)) {
			invalidos++;
			continue;
		}
		if (codigos.includes(c)) repetidos++;
		else codigos.push(c);
	}
	return { codigos, invalidos, repetidos };
}

/** Junta códigos novos aos da recompensa (sem repetir, até o máximo). */
export function adicionarCodigos(r: Recompensa, novos: string[]): { adicionados: number; repetidos: number; sobrando: number } {
	if (r.entrega.tipo !== 'codigo') r.entrega = { tipo: 'codigo', codigos: [] };
	const lista = r.entrega.codigos;
	let adicionados = 0;
	let repetidos = 0;
	let sobrando = 0;
	for (const c of novos) {
		if (lista.includes(c)) {
			repetidos++;
			continue;
		}
		if (lista.length >= MAX_CODIGOS) {
			sobrando++;
			continue;
		}
		lista.push(c);
		adicionados++;
	}
	return { adicionados, repetidos, sobrando };
}

/**
 * Lê os prêmios da roleta, um por linha: "peso | 500 pontos" ou "peso | r3" (o id de outra
 * recompensa da loja). Ex.: "40 | 500 pontos".
 */
export function lerPremios(texto: string, todas: readonly Recompensa[], proprioId: string | null): { premios: PremioDaRoleta[]; erros: string[] } {
	const premios: PremioDaRoleta[] = [];
	const erros: string[] = [];
	const linhas = texto
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	for (const [n, l] of linhas.entries()) {
		const m = /^(\d{1,7})\s*[|;:]\s*(.+)$/.exec(l);
		if (!m) {
			erros.push(`linha ${n + 1}: use "peso | 500 pontos" ou "peso | r3"`);
			continue;
		}
		const peso = Number(m[1]);
		const alvo = m[2].trim();
		if (peso < 1 || peso > LIMITES.pesoMax) {
			erros.push(`linha ${n + 1}: o peso vai de 1 a ${LIMITES.pesoMax.toLocaleString('pt-BR')}`);
			continue;
		}
		const pontos = /^(\d{1,9}(?:\.\d{3})*)\s*(pontos?|pts?)?$/i.exec(alvo);
		if (pontos) {
			const valor = Number(pontos[1].replace(/\./g, ''));
			if (valor < 1 || valor > LIMITES.pontosDoPremioMax) {
				erros.push(`linha ${n + 1}: os pontos vão de 1 a ${formatarPontos(LIMITES.pontosDoPremioMax)}`);
				continue;
			}
			premios.push({ peso, pontos: valor, recompensaId: null, nome: formatarPontos(valor) });
			continue;
		}
		const r = todas.find((x) => x.id.toLowerCase() === alvo.toLowerCase());
		if (!r) {
			erros.push(`linha ${n + 1}: não achei a recompensa "${alvo.slice(0, 20)}" (use o id, como r3)`);
			continue;
		}
		if (r.id === proprioId || r.entrega.tipo === 'roleta') {
			erros.push(`linha ${n + 1}: o prêmio não pode ser uma roleta`);
			continue;
		}
		premios.push({ peso, pontos: null, recompensaId: r.id, nome: r.nome });
	}
	if (premios.length > MAX_PREMIOS) erros.push(`a roleta tem no máximo ${MAX_PREMIOS} prêmios`);
	return { premios: premios.slice(0, MAX_PREMIOS), erros };
}

/** Os prêmios em texto, para o formulário ("40 | 500 pontos"). */
export const premiosEmTexto = (premios: readonly PremioDaRoleta[]) =>
	premios.map((p) => `${p.peso} | ${p.pontos !== null ? `${p.pontos} pontos` : p.recompensaId}`).join('\n');

// ---------- Exemplos ----------

/**
 * As recompensas de exemplo (as da ideia da loja). Todas manuais: a equipe entrega pelo tópico
 * privado até alguém configurar a entrega automática (cupom com códigos, cargo...).
 */
export function criarExemplos(t: Transacao, guildId: string): Recompensa[] {
	const feitas: Recompensa[] = [];
	const nova = (nome: string, descricao: string, custo: number) => {
		const r = criarRecompensa(t, guildId, { nome, descricao, custo, estoque: null, modo: 'manual' });
		feitas.push(r);
		return r;
	};
	const cupom5 = nova('Cupom de 5%', 'Cupom de 5% de desconto para usar na loja.', 100);
	const cupom10 = nova('Cupom de 10%', 'Cupom de 10% de desconto para usar na loja.', 300);
	const vip = nova('Cargo VIP', 'Cargo VIP exclusivo aqui no servidor.', 700);
	const roleta = criarRecompensa(
		t,
		guildId,
		{ nome: 'Roleta de recompensas', descricao: 'Gire a roleta e ganhe um prêmio surpresa na hora.', custo: 1000, estoque: null, modo: 'automatico' },
		{
			tipo: 'roleta',
			premios: [
				{ peso: 40, pontos: 500, recompensaId: null, nome: formatarPontos(500) },
				{ peso: 25, pontos: null, recompensaId: cupom5.id, nome: cupom5.nome },
				{ peso: 20, pontos: null, recompensaId: cupom10.id, nome: cupom10.nome },
				{ peso: 10, pontos: 1500, recompensaId: null, nome: formatarPontos(1500) },
				{ peso: 5, pontos: null, recompensaId: vip.id, nome: vip.nome },
			],
		},
	);
	feitas.push(roleta);
	nova('Atendimento prioritário por 24h', 'Seu atendimento passa na frente por 24 horas.', 1500);
	nova('Vale-presente de R$30', 'Vale-presente de R$30 para gastar na loja.', 2000);
	return feitas;
}
