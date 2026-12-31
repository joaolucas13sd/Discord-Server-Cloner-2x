import type { Guild } from 'discord.js';
import { daEreemby } from '../identificacao/pedido';
import { mascararEmail } from '../identificacao/verificacao';
import { emailCadastrado, verAndamento } from '../identificacao/dados';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarComprasDoCliente, buscarComprasPorEmail, comoConectarALoja, lojaConfigurada, servicosEntregues } from '../loja/ereemby';
import { numeroDoTicket, type Ticket } from '../tickets/dados';
import { segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { acharConta, nomeDoServico, regraLigada, registrarConsulta, servicosDe, verEmails, vinculoVale, vinculosDoCliente, type Conta, type DadosDosEmails, type Vinculo } from './dados';
import { simples } from './leitor';
import { chaveDoLigamento, ligarPedido, prazoDoPedido } from './ligar';
import { ehPronto, type Servico } from './servicos';

/**
 * De quem é a conta: bastam o e-mail da compra e o e-mail da conta. O bot acha na loja a compra paga que liga os dois,
 * sem pedir ID de pedido nem confirmação. Quem já comprou com o Discord ligado à loja só precisa do e-mail da conta.
 */

const HORA = 3_600_000;
const DIA = 24 * HORA;
/** Compras olhadas para achar a entrega da conta. */
const MAX_COMPRAS = 12;
/** E-mails de compra tentados de uma vez (o cliente pode ter corrigido um). */
const MAX_EMAILS_DE_COMPRA = 3;

/** Conferências na loja por hora de cada pessoa: ninguém testa e-mails até acertar. */
const conferencias = new Map<string, number[]>();
const CONFERENCIAS_POR_HORA = 6;
function passouDasConferencias(chave: string, agora = Date.now()): boolean {
	const recentes = (conferencias.get(chave) ?? []).filter((em) => agora - em < HORA);
	if (conferencias.size > 1000) conferencias.clear();
	if (recentes.length >= CONFERENCIAS_POR_HORA) return true;
	conferencias.set(chave, [...recentes, agora]);
	return false;
}

/** Como o serviço pode aparecer: "disney+", "disneyplus", "disney". */
export function termosDo(s: Servico): string[] {
	const nome = simples(s.nome).trim();
	return [...new Set([nome, nome.replace(/\+/g, 'plus').replace(/\s+/g, ''), nome.replace(/\+/g, ' plus'), ...(ehPronto(s.id) ? [nome.split(/[\s+]/)[0]] : [])])].filter((x) => x.length >= 3);
}

/** As contas cadastradas com este e-mail (a mesma pode servir a mais de um serviço). */
export const contasDoEmail = (d: Readonly<DadosDosEmails> | undefined, email: string): Conta[] => (d?.caixas ?? []).flatMap((c) => c.contas).filter((c) => c.endereco === email);

/**
 * Qual e-mail é o da conta e quais podem ser o da compra, em qualquer ordem (os mais novos primeiro): o da conta é o que
 * está cadastrado numa caixa. `conta` null = nenhum deles está.
 */
export function separarEmails(d: Readonly<DadosDosEmails> | undefined, emails: readonly string[]): { conta: string | null; compras: string[] } {
	const cadastrados = emails.filter((e) => contasDoEmail(d, e).length);
	return { conta: cadastrados.at(-1) ?? null, compras: emails.filter((e) => !cadastrados.includes(e)).reverse() };
}

// ---------- Ligar sozinho ----------

interface Candidato {
	id: string;
	em: number;
	/** A compra veio pelo e-mail dela, e não pelo Discord ligado à loja. */
	peloEmail: boolean;
}

/** Os pedidos pagos que são com certeza deste cliente. */
async function pedidosDele(guildId: string, t: Readonly<Ticket>): Promise<Candidato[]> {
	const achados = new Map<string, Candidato>();
	for (const c of await buscarComprasDoCliente(t.donoId, 25)) achados.set(c.id, { id: c.id, em: c.pagoEm, peloEmail: false });
	for (const c of verAndamento(guildId, t.canalId)?.compras ?? []) if (daEreemby(c.pedido) && !achados.has(c.pedido)) achados.set(c.pedido, { id: c.pedido, em: c.em, peloEmail: true });
	return [...achados.values()];
}

const pagosDoEmail = async (email: string): Promise<Candidato[]> => (await buscarComprasPorEmail(email, 1)).filter((c) => c.pagamento === 'paid').map((c) => ({ id: c.id, em: c.criadaEm, peloEmail: true }));

const termosDasContas = (d: Readonly<DadosDosEmails>, contas: readonly Conta[]) => Object.fromEntries(servicosDe(d).filter((s) => contas.some((c) => c.servicoId === s.id)).map((s) => [s.id, termosDo(s)]));

/**
 * Liga as contas que uma destas compras dá: a loja entregou essa conta nela ou, com os dois e-mails (`pelosDois`), ela é
 * desse serviço e a entrega foi feita à mão, sem a conta escrita na loja. Lança se a loja não responder.
 */
async function ligarPelasCompras(guild: Guild, t: Readonly<Ticket>, email: string, contas: readonly Conta[], candidatos: Candidato[], pelosDois: boolean): Promise<{ ligados: Vinculo[]; motivo: string | null }> {
	const agora = Date.now();
	const ligados: Vinculo[] = [];
	let motivo: string | null = null;
	const { dias } = verEmails(guild.id)!.regras;
	const olhar = candidatos.filter((c) => !dias || c.em >= agora - dias * DIA).sort((a, b) => b.em - a.em).slice(0, MAX_COMPRAS);
	const termos = termosDasContas(verEmails(guild.id)!, contas);
	const lidas: { c: Candidato; r: NonNullable<Awaited<ReturnType<typeof servicosEntregues>>> }[] = [];
	for (const c of olhar) {
		const r = await servicosEntregues(c.id, email, termos);
		if (r) lidas.push({ c, r });
	}
	// Primeiro as que provam a conta; só depois as que só dizem o serviço
	for (const provada of pelosDois ? [true, false] : [true]) {
		for (const { c, r } of lidas) {
			for (const conta of contas) {
				const d = verEmails(guild.id);
				if (!d || !(provada ? r.servicos : r.semConta).includes(conta.servicoId) || ligados.some((v) => v.contaId === conta.id)) continue;
				// A equipe desligou este pedido: só ela liga de novo
				if (d.desligados?.includes(chaveDoLigamento(c.id, conta.id))) {
					motivo = 'a equipe desligou esse pedido dessa conta';
					continue;
				}
				// Sem a conta escrita na loja, cada compra vale para uma conta só de cada serviço
				if (!provada && d.vinculos.some((v) => v.pedidoId === c.id && v.contaId !== conta.id && acharConta(d, v.contaId)?.conta.servicoId === conta.servicoId)) {
					motivo = 'essa compra já está ligada a outra conta';
					continue;
				}
				const prazo = prazoDoPedido(d, r.em);
				if (prazo !== null && prazo <= agora) {
					motivo = 'a compra passou do prazo';
					continue;
				}
				const feito = await ligarPedido(guild, guild.client.user.id, { contaId: conta.id, clienteId: t.donoId, pedidoId: c.id, confirmado: c.peloEmail, desde: r.em, contaODesde: true, como: provada ? 'entrega' : 'emails' });
				if ('vinculo' in feito) ligados.push(feito.vinculo);
				else if (/a loja não respondeu/.test(feito.erro)) throw new Error(feito.erro);
				else motivo = feito.erro;
			}
			if (ligados.length === contas.length) return { ligados, motivo };
		}
	}
	return { ligados, motivo };
}

export type Direito = { vinculo: Vinculo } | { escolher: string[]; vinculos: Vinculo[] } | { outroServico: string[] } | { faltaACompra: true } | { semDireito: string } | { lojaFora: true };

/** Qual conta é deste cliente, pelos e-mails que ele escreveu (o da conta e o da compra, em qualquer ordem). */
export async function acharDireito(guild: Guild, t: Readonly<Ticket>, emails: readonly string[], servicoId: string | null): Promise<Direito> {
	const d = verEmails(guild.id);
	const { conta: email, compras } = separarEmails(d, emails);
	const cadastrado = emailCadastrado(guild.id, t.donoId);
	if (cadastrado && !compras.includes(cadastrado)) compras.push(cadastrado);
	const servicoDe = (v: Vinculo) => acharConta(verEmails(guild.id), v.contaId)!.conta.servicoId;
	const contas = email ? contasDoEmail(d, email) : [];
	const deles = vinculosDoCliente(d, t.donoId).filter((v) => contas.some((c) => c.id === v.contaId));
	const escolher = (vinculos: Vinculo[]): Direito | null => {
		const servem = servicoId ? vinculos.filter((v) => servicoDe(v) === servicoId) : vinculos;
		const servicos = [...new Set(servem.map(servicoDe))];
		if (servicos.length > 1) return { escolher: servicos, vinculos: servem };
		return servem.length ? { vinculo: [...servem].sort((a, b) => b.criadoEm - a.criadoEm)[0] } : null;
	};
	const pronto = escolher(deles);
	if (pronto) return pronto;
	const faltam = contas.filter((c) => !servicoId || c.servicoId === servicoId);
	let motivo: string | null = null;
	if (d && email && faltam.length && lojaConfigurada() && regraLigada(d, 'sozinho')) {
		if (passouDasConferencias(`${guild.id}:${t.donoId}`)) return { semDireito: 'muitos e-mails tentados em uma hora' };
		try {
			let r = await ligarPelasCompras(guild, t, email, faltam, await pedidosDele(guild.id, t), false);
			for (const c of compras.slice(0, MAX_EMAILS_DE_COMPRA)) if (!r.ligados.length) r = await ligarPelasCompras(guild, t, email, faltam, await pagosDoEmail(c), true);
			const achado = escolher(r.ligados);
			if (achado) return achado;
			({ motivo } = r);
		} catch (e) {
			console.warn('E-mails: não consegui conferir as compras de um cliente:', explicarErro(e));
			return { lojaFora: true };
		}
	}
	if (deles.length) return { outroServico: [...new Set(deles.map(servicoDe))] };
	// A mesma pergunta com a conta cadastrada ou não: ela não conta para ninguém quais contas a loja tem
	if (emails.length < 2 && !cadastrado && regraLigada(d, 'sozinho')) return { faltaACompra: true };
	return { semDireito: motivo ?? (contas.length ? 'a conta existe, mas nenhuma compra paga desse e-mail é dela' : 'nenhuma conta cadastrada com esse e-mail') };
}

// ---------- A equipe liga ----------

/**
 * A equipe escreveu os dois e-mails: isso já é a confirmação. Liga a conta à compra paga mais certa desse e-mail, mesmo
 * que a loja não tenha registrado a entrega ou que a compra esteja noutro Discord. `contas` = o e-mail serve a mais de um
 * serviço e a compra não diz qual: falta escolher.
 */
export async function ligarPelaEquipe(guild: Guild, por: string, o: { clienteId: string; compra: string; conta: string; contaId?: string }): Promise<{ vinculos: Vinculo[] } | { erro: string } | { pedidoId: string; contas: Conta[] }> {
	const d = verEmails(guild.id);
	const compra = o.compra.trim().toLowerCase();
	const conta = o.conta.trim().toLowerCase();
	// Trocados: tanto faz a ordem
	const emails = contasDoEmail(d, conta).length || !contasDoEmail(d, compra).length ? { compra, conta } : { compra: conta, conta: compra };
	const contas = contasDoEmail(d, emails.conta).filter((c) => !o.contaId || c.id === o.contaId);
	if (!d || !contas.length) return { erro: `a conta ${mascararEmail(emails.conta)} não está cadastrada: adicione em **/painel → Configurações → E-mails**` };
	if (!lojaConfigurada()) return { erro: comoConectarALoja() };
	let pagas: Candidato[];
	const lidas: { id: string; em: number; servicos: string[]; nota: number }[] = [];
	try {
		pagas = await pagosDoEmail(emails.compra);
		const termos = termosDasContas(d, contas);
		for (const c of pagas.slice(0, MAX_COMPRAS)) {
			const r = await servicosEntregues(c.id, emails.conta, termos);
			lidas.push({ id: c.id, em: r?.em ?? c.em, servicos: r?.servicos.length ? r.servicos : (r?.semConta ?? []), nota: r?.servicos.length ? 2 : r ? 1 : 0 });
		}
	} catch (e) {
		return { erro: `a loja não respondeu agora (${explicarErro(e)}): tente de novo` };
	}
	if (!pagas.length) return { erro: `não achei nenhuma compra paga com o e-mail ${mascararEmail(emails.compra)}` };
	const deOutro = (id: string) => verEmails(guild.id)?.vinculos.some((v) => v.pedidoId === id && v.clienteId !== o.clienteId && vinculoVale(v)) ?? false;
	const [melhor] = [...lidas].sort((a, b) => Number(deOutro(a.id)) - Number(deOutro(b.id)) || b.nota - a.nota || b.em - a.em);
	const certas = contas.filter((c) => melhor.servicos.includes(c.servicoId));
	const ligar = certas.length ? certas : contas;
	if (!certas.length && ligar.length > 1) return { pedidoId: melhor.id, contas: ligar };
	const vinculos: Vinculo[] = [];
	for (const c of ligar) {
		const r = await ligarPedido(guild, por, { contaId: c.id, clienteId: o.clienteId, pedidoId: melhor.id, confirmado: true, desde: melhor.em, como: 'equipe' });
		if ('erro' in r) return { erro: r.erro };
		vinculos.push(r.vinculo);
	}
	return { vinculos };
}

// ---------- O registro ----------

/** Guarda a consulta no histórico e no canal de registros: o e-mail mascarado e nunca o código. */
export function anotarConsulta(guild: Guild, t: Readonly<Ticket>, email: string, resultado: string, o: { achou?: boolean; reenvio?: boolean; servicoId: string | null }) {
	const c = { em: Date.now(), ticket: t.numero, clienteId: t.donoId, email: mascararEmail(email), servicoId: o.servicoId, achou: !!o.achou, reenvio: !!o.reenvio, resultado };
	registrarConsulta(guild.id, c);
	void registrarEvento(guild, 'emails.consulta', {
		cor: o.achou ? COR_DO_LOG.bom : COR_DO_LOG.atencao,
		linhas: [
			['Ticket', `#${numeroDoTicket(t.numero)} · <#${t.canalId}> (\`${t.canalId}\`)`],
			['Cliente', `<@${t.donoId}>`],
			['E-mail informado', c.email],
			['Serviço', o.servicoId ? trecho(nomeDoServico(verEmails(guild.id), o.servicoId), 40) : 'não informado'],
			['Consulta', `<t:${segundos(c.em)}:F>`],
			['Código encontrado', o.achou ? 'sim' : 'não'],
			['Reenvio', o.reenvio ? 'sim' : 'não'],
			['Resultado', resultado],
		],
	});
}

/** Para os testes. */
export const _esquecerConferencias = () => conferencias.clear();
