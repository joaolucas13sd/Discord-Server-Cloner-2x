import {
	ErroDoPremio,
	MAX_CHAVES,
	SEM_MUDANCA,
	abrirCodigo,
	ganhadorDo,
	guardarCodigo,
	guardarGanhador,
	premios,
	resumir,
	transacao,
	type CanalDosPremios,
	type Chave,
	type EstadoDosPremios,
	type Falha,
	type OrigemDoPremio,
	type Premio,
	type Saida,
	type StatusDaChave,
	type StatusDoPremio,
} from './banco';
import { cifrar, decifrar } from '../util/cofre';
import { NOME_DO_PRODUTO, NOME_DO_CONTATO, contatoEscondido, finalDoCodigo, formatarValor, lerCodigo, lerContato, lerValor, numeroDaChave, numeroDoPremio, type TipoDePremio } from './formatos';

/**
 * As regras dos prêmios. O valor é sempre o cadastrado na chave: o que o site mostrou só serve para
 * conferir. Reservar a chave e criar o prêmio são a mesma transação, então uma queda no meio não
 * deixa chave presa nem prêmio em dobro. Qualquer divergência vai para análise, e só a equipe tira.
 */

/** O que aconteceu, para os registros (já sem nenhum dado completo). */
export interface Acontecimento {
	canal: CanalDosPremios;
	titulo: string;
	tom: 'bom' | 'ruim' | 'atencao' | 'neutro';
	/** undefined = não mostra o responsável; null = o próprio bot. */
	por?: string | null;
	linhas: [string, string | null][];
}

/** Um resgate feito na página espera a compra aparecer por esse tempo antes de avisar a equipe. */
export const ESPERA_DA_COMPRA = 5 * 60_000;
/** O relógio da loja e o meu podem não bater. */
const FOLGA = 60_000;

export const NOME_DO_STATUS: Record<TipoDePremio, Record<StatusDoPremio, string>> = {
	pix: { aguardando: 'Aguardando pagamento', processando: 'Em processamento', pago: 'Pago', cancelado: 'Cancelado', analise: 'Em análise' },
	robux: { aguardando: 'Aguardando entrega', processando: 'Em entrega', pago: 'Entregue', cancelado: 'Cancelado', analise: 'Em análise' },
};
export const NOME_DA_CHAVE: Record<StatusDaChave, string> = { disponivel: 'Disponível', reservada: 'Reservada', utilizada: 'Utilizada', desativada: 'Desativada' };

/** Para onde cada status pode ir. "pago" só volta para análise, com o motivo. */
export const PROXIMOS: Record<StatusDoPremio, readonly StatusDoPremio[]> = {
	aguardando: ['processando', 'pago', 'analise', 'cancelado'],
	processando: ['pago', 'aguardando', 'analise', 'cancelado'],
	analise: ['aguardando', 'cancelado'],
	pago: ['analise'],
	cancelado: ['analise'],
};

// ---------- Peças ----------

const acharChave = (e: EstadoDosPremios, numero: number | null) => e.chaves.find((c) => c.numero === numero);
const acharPremio = (e: EstadoDosPremios, numero: number | null) => e.premios.find((p) => p.numero === numero);
const descrever = (c: Pick<Chave, 'numero' | 'final'>) => `${numeroDaChave(c.numero)} (final ${c.final})`;

function mover(e: EstadoDosPremios, agora: number, por: string | null, oQue: string, chave: number | null = null) {
	e.movimentos.push({ em: agora, por, oQue, chave });
}

function passo(p: Premio, agora: number, por: string | null, para: StatusDoPremio, nota: string | null) {
	p.historico.push({ em: agora, por, de: p.status, para, nota });
	p.status = para;
	p.motivo = para === 'analise' ? nota : null;
	if (p.aviso === 'ok') p.aviso = 'mudou';
}

/** Manda para análise. Já em análise, junta o motivo novo ao que havia. */
function analisar(p: Premio, agora: number, motivo: string, por: string | null = null) {
	const junto = p.status === 'analise' && p.motivo && !p.motivo.includes(motivo) ? `${p.motivo}; ${motivo}`.slice(0, 400) : motivo;
	if (p.status === 'analise' && p.motivo === junto) return;
	passo(p, agora, por, 'analise', junto);
}

function reservar(e: EstadoDosPremios, agora: number, c: Chave, p: Premio) {
	c.status = 'reservada';
	c.premio = p.numero;
	c.mudouEm = agora;
	c.motivo = null;
	p.chave = c.numero;
	p.valor = c.valor;
	p.final = c.final;
	p.resumo = c.resumo;
	p.codigo = c.codigo;
	mover(e, agora, null, `reservada para ${numeroDoPremio(p.numero)}`, c.numero);
}

/** A chave deixa de valer no site (envio.ts leva o pedido). Se ela continuar no estoque, vai de novo depois. */
export function tirarDoSite(e: EstadoDosPremios, agora: number, c: Chave, porque: Saida['porque'], valor = c.valor) {
	c.site = null;
	const { tipo, numero, resumo, codigo, final } = c;
	const antes = e.saindo?.find((s) => s.resumo === resumo);
	// Duas mudanças seguidas de valor: no site ainda está o primeiro
	e.saindo = [...(e.saindo ?? []).filter((s) => s !== antes), { tipo, numero, resumo, codigo, final, valor: antes?.valor ?? valor, porque, em: agora }];
}

const linhasDoPremio = (p: Premio): [string, string | null][] => [
	['Prêmio', `${numeroDoPremio(p.numero)} · ${formatarValor(p.tipo, p.valor)}`],
	['Pedido', p.pedidoId],
	['Chave premiada', p.chave === null ? 'não identificada' : `${numeroDaChave(p.chave)} (final ${p.final})`],
];
const avisoDaAnalise = (p: Premio): Acontecimento => ({ canal: p.tipo, titulo: 'Prêmio em análise', tom: 'atencao', linhas: [...linhasDoPremio(p), ['Motivo', p.motivo]] });
const avisoDaReserva = (p: Premio): Acontecimento => ({ canal: 'estoque', titulo: 'Chave reservada', tom: 'neutro', linhas: linhasDoPremio(p) });

// ---------- Estoque ----------

export interface LinhaLida {
	codigo: string;
	valor: number;
}
export interface Lote {
	novas: LinhaLida[];
	total: number;
	repetidasNaLista: string[];
	jaCadastradas: { final: string; status: StatusDaChave; numero: number }[];
	invalidas: { linha: number; motivo: string }[];
}

/** Lê a lista colada: um código por linha, com o valor ao lado ou o valor padrão. Não grava nada. */
export function lerLista(tipo: TipoDePremio, texto: string, valorPadrao: number | null): Lote {
	const e = premios();
	const cadastradas = new Map(e.chaves.filter((c) => c.tipo === tipo).map((c) => [c.resumo, c]));
	const vistos = new Set<string>();
	const r: Lote = { novas: [], total: 0, repetidasNaLista: [], jaCadastradas: [], invalidas: [] };
	for (const [i, bruta] of texto.split(/\r?\n/).entries()) {
		const linha = bruta.trim();
		if (!linha) continue;
		const m = /^([^\s;,|=]+)[\s;,|=:-]*(.*)$/.exec(linha)!;
		const codigo = lerCodigo(m[1]);
		if (!codigo) {
			r.invalidas.push({ linha: i + 1, motivo: 'código que não vale (de 6 a 40 letras, números, - ou _)' });
			continue;
		}
		const valor = m[2] ? lerValor(tipo, m[2]) : valorPadrao;
		if (valor === null) {
			r.invalidas.push({ linha: i + 1, motivo: m[2] ? 'valor que não entendi' : 'falta o valor' });
			continue;
		}
		if (vistos.has(codigo)) {
			r.repetidasNaLista.push(finalDoCodigo(codigo));
			continue;
		}
		vistos.add(codigo);
		const ja = cadastradas.get(resumir(e, tipo, codigo));
		if (ja) {
			r.jaCadastradas.push({ final: ja.final, status: ja.status, numero: ja.numero });
			continue;
		}
		r.novas.push({ codigo, valor });
		r.total += valor;
	}
	return r;
}

export interface Reabastecimento {
	adicionadas: number;
	total: number;
	ignoradas: number;
	/** Prêmios em análise que esperavam uma destas chaves. */
	ligados: number;
	acontecimentos: Acontecimento[];
}

/** Põe as chaves no estoque, todas ou nenhuma. Confere de novo as repetidas na hora de gravar. */
export function reabastecer(tipo: TipoDePremio, lista: readonly LinhaLida[], por: string): Reabastecimento {
	return transacao((e, agora) => {
		const existentes = new Set(e.chaves.filter((c) => c.tipo === tipo).map((c) => c.resumo));
		const novas: Chave[] = [];
		for (const { codigo, valor } of lista) {
			const resumo = resumir(e, tipo, codigo);
			if (existentes.has(resumo)) continue;
			existentes.add(resumo);
			novas.push({ numero: e.proximaChave++, tipo, resumo, codigo: guardarCodigo(codigo, resumo), final: finalDoCodigo(codigo), valor, status: 'disponivel', premio: null, criadaEm: agora, criadaPor: por, mudouEm: agora, motivo: null });
		}
		if (!novas.length) return SEM_MUDANCA;
		if (e.chaves.length + novas.length > MAX_CHAVES) throw new ErroDoPremio(`o estoque aceita até ${MAX_CHAVES.toLocaleString('pt-BR')} chaves no total (contando o histórico)`);
		e.chaves.push(...novas);
		const total = novas.reduce((s, c) => s + c.valor, 0);
		mover(e, agora, por, `reabasteceu ${novas.length} ${novas.length === 1 ? 'chave' : 'chaves'} (${formatarValor(tipo, total)})`);
		const acontecimentos: Acontecimento[] = [];
		const ligados = ligarQuemEsperava(e, agora, tipo, acontecimentos);
		const disponiveis = e.chaves.filter((c) => c.tipo === tipo && c.status === 'disponivel').length;
		acontecimentos.unshift({
			canal: 'estoque',
			titulo: 'Estoque reabastecido',
			tom: 'bom',
			por,
			linhas: [['Chaves novas', String(novas.length)], ['Valor somado', formatarValor(tipo, total)], ['Disponíveis agora', String(disponiveis)], ['Ligadas a compras que esperavam', ligados ? String(ligados) : null]],
		});
		return { adicionadas: novas.length, total, ignoradas: lista.length - novas.length, ligados, acontecimentos };
	}) ?? { adicionadas: 0, total: 0, ignoradas: lista.length, ligados: 0, acontecimentos: [] };
}

/** Uma chave que ainda não foi vendida: só nela dá para mexer. */
function chaveLivre(e: EstadoDosPremios, numero: number): Chave {
	const c = acharChave(e, numero);
	if (!c) throw new ErroDoPremio('essa chave não está mais no estoque');
	if (c.premio !== null) throw new ErroDoPremio(`essa chave já está no prêmio ${numeroDoPremio(c.premio)}: o histórico dela não muda`);
	return c;
}

export function editarValor(numero: number, valor: number, por: string): Acontecimento[] {
	return transacao((e, agora) => {
		const c = chaveLivre(e, numero);
		if (c.valor === valor) return SEM_MUDANCA;
		const antes = c.valor;
		c.valor = valor;
		c.mudouEm = agora;
		tirarDoSite(e, agora, c, 'valor', antes);
		mover(e, agora, por, `valor de ${formatarValor(c.tipo, antes)} para ${formatarValor(c.tipo, valor)}`, numero);
		return [{ canal: 'estoque' as const, titulo: 'Valor de chave alterado', tom: 'atencao' as const, por, linhas: [['Chave', descrever(c)], ['Antes', formatarValor(c.tipo, antes)], ['Agora', formatarValor(c.tipo, valor)]] as [string, string][] }];
	}) ?? [];
}

export function ativarChave(numero: number, ativa: boolean, por: string): Acontecimento[] {
	return transacao((e, agora) => {
		const c = chaveLivre(e, numero);
		if ((c.status === 'disponivel') === ativa) return SEM_MUDANCA;
		c.status = ativa ? 'disponivel' : 'desativada';
		c.motivo = ativa ? null : 'desativada pela equipe';
		c.mudouEm = agora;
		if (!ativa) tirarDoSite(e, agora, c, 'desativada');
		mover(e, agora, por, ativa ? 'reativada' : 'desativada', numero);
		const acontecimentos: Acontecimento[] = [{ canal: 'estoque', titulo: ativa ? 'Chave reativada' : 'Chave desativada', tom: 'atencao', por, linhas: [['Chave', descrever(c)], ['Valor', formatarValor(c.tipo, c.valor)]] }];
		if (ativa) ligarQuemEsperava(e, agora, c.tipo, acontecimentos);
		return acontecimentos;
	}) ?? [];
}

export function removerChave(numero: number, por: string): Acontecimento[] {
	return transacao((e, agora) => {
		const c = chaveLivre(e, numero);
		e.chaves = e.chaves.filter((x) => x !== c);
		tirarDoSite(e, agora, c, 'removida');
		mover(e, agora, por, `removida do estoque (final ${c.final}, ${formatarValor(c.tipo, c.valor)})`, numero);
		return [{ canal: 'estoque' as const, titulo: 'Chave removida', tom: 'atencao' as const, por, linhas: [['Chave', descrever(c)], ['Valor', formatarValor(c.tipo, c.valor)]] as [string, string][] }];
	}) ?? [];
}

/** As chaves que "Remover todas" tira: as que nunca saíram num prêmio. `ate`: só as cadastradas até esse número. */
export const chavesLivres = (chaves: readonly Chave[], tipo: TipoDePremio, ate = Infinity): Chave[] => chaves.filter((c) => c.tipo === tipo && c.premio === null && c.numero <= ate);

/** Tira de uma vez todas as chaves de um produto que ainda não saíram. As que já estão num prêmio ficam, com o histórico. */
export function removerChaves(tipo: TipoDePremio, ate: number, por: string): { removidas: number; acontecimentos: Acontecimento[] } {
	return transacao((e, agora) => {
		const saem = new Set(chavesLivres(e.chaves, tipo, ate));
		if (!saem.size) return SEM_MUDANCA;
		const total = formatarValor(tipo, [...saem].reduce((s, c) => s + c.valor, 0));
		e.chaves = e.chaves.filter((c) => !saem.has(c));
		for (const c of saem) tirarDoSite(e, agora, c, 'removida');
		mover(e, agora, por, `removeu ${saem.size} ${saem.size === 1 ? 'chave' : 'chaves'} do estoque de uma vez (${total})`);
		const linhas: [string, string][] = [['Produto', NOME_DO_PRODUTO[tipo]], ['Chaves removidas', String(saem.size)], ['Valor somado', total]];
		return { removidas: saem.size, acontecimentos: [{ canal: 'estoque' as const, titulo: 'Chaves removidas', tom: 'atencao' as const, por, linhas }] };
	}) ?? { removidas: 0, acontecimentos: [] };
}

// ---------- Compras ----------

const SEM_CODIGO = 'a loja ainda não entregou o código premiado';

export interface CompraDePremio {
	/** Único por entrega: "<pedido>:<entrega>" ou o id do evento do site. */
	id: string;
	origem: Exclude<OrigemDoPremio, 'pagina'>;
	tipo: TipoDePremio;
	pedidoId: string;
	nome: string | null;
	/** Como veio: confiro aqui. */
	contato: string | null;
	pago: number | null;
	compradoEm: number;
	codigo: string | null;
	/** O valor que o site mostrou ao cliente, se veio. */
	valorDoSite?: number | null;
	banido?: boolean;
	/** Algo na compra que a equipe precisa conferir. */
	conferir?: string | null;
}

function novoPremio(e: EstadoDosPremios, agora: number, x: Pick<Premio, 'tipo' | 'origem' | 'pedidoId' | 'pago' | 'compradoEm'> & { id: string; nome: string | null; contato: string | null; codigo: string | null }): Premio {
	const numero = e.proximoPremio++;
	const resumo = x.codigo ? resumir(e, x.tipo, x.codigo) : null;
	const p: Premio = {
		numero,
		tipo: x.tipo,
		chave: null,
		resumo,
		codigo: x.codigo && resumo ? guardarCodigo(x.codigo, resumo) : null,
		final: x.codigo ? finalDoCodigo(x.codigo) : null,
		valor: null,
		origem: x.origem,
		ids: [x.id],
		pedidoId: x.pedidoId,
		pago: x.pago,
		compradoEm: x.compradoEm,
		resgatadoEm: null,
		dados: guardarGanhador(numero, { nome: x.nome, contato: x.contato, outro: null }),
		status: 'aguardando',
		motivo: null,
		reembolsado: false,
		historico: [{ em: agora, por: null, de: null, para: 'aguardando', nota: x.origem === 'pagina' ? 'resgate na página do site' : 'compra confirmada' }],
		aviso: 'novo',
		avisarEm: 0,
		canalId: null,
		mensagemId: null,
	};
	e.premios.push(p);
	return p;
}

/** Junta um contato novo ao prêmio. Um diferente do que já havia vai para análise. */
function juntarContato(p: Premio, agora: number, nome: string | null, contato: string | null) {
	const g = ganhadorDo(p);
	const antes = JSON.stringify(g);
	if (nome && !g.nome) g.nome = nome;
	if (contato && !g.contato) {
		g.contato = contato;
		p.historico.push({ em: agora, por: null, de: p.status, para: p.status, nota: `cliente informou ${p.tipo === 'pix' ? 'a chave Pix' : 'o usuário do Roblox'}: ${contatoEscondido(p.tipo, contato)}` });
	} else if (contato && g.contato && contato.toLowerCase() !== g.contato.toLowerCase()) {
		g.outro = contato;
		if (p.status !== 'pago') analisar(p, agora, `chegou ${p.tipo === 'pix' ? 'outra chave Pix' : 'outro usuário do Roblox'} para o mesmo prêmio`);
	}
	if (JSON.stringify(g) === antes) return;
	p.dados = guardarGanhador(p.numero, g);
	if (p.aviso === 'ok') p.aviso = 'mudou';
}

/** Liga o prêmio à chave dele no estoque, ou diz por que não dá. */
function ligarChave(e: EstadoDosPremios, agora: number, p: Premio): string | null {
	if (!p.resumo) return SEM_CODIGO;
	const c = e.chaves.find((x) => x.tipo === p.tipo && x.resumo === p.resumo);
	if (!c) return `o código (final ${p.final}) não está cadastrado no estoque de prêmios`;
	if (c.status === 'desativada') return `a chave ${numeroDaChave(c.numero)} está desativada`;
	if (c.status !== 'disponivel') return `a chave ${numeroDaChave(c.numero)} já está no prêmio ${c.premio === null ? 'de outra compra' : numeroDoPremio(c.premio)}`;
	reservar(e, agora, c, p);
	return null;
}

export interface Tratada {
	premio: Premio;
	nova: boolean;
	acontecimentos: Acontecimento[];
}

/** Uma compra confirmada com o código entregue. A mesma entrega, lida de novo, não muda nada. */
export function reconhecerCompra(x: CompraDePremio): Tratada | null {
	const jaVi = premios().premios.some((p) => p.ids.includes(x.id));
	if (jaVi) return null;
	return transacao((e, agora) => {
		if (e.premios.some((p) => p.ids.includes(x.id))) return SEM_MUDANCA;
		const acontecimentos: Acontecimento[] = [];
		const contato = lerContato(x.tipo, x.contato);
		const resumo = x.codigo ? resumir(e, x.tipo, x.codigo) : null;
		const chave = resumo ? e.chaves.find((c) => c.tipo === x.tipo && c.resumo === resumo) : undefined;
		const dono = chave ? acharPremio(e, chave.premio) : undefined;

		// O mesmo pedido, contado por outro caminho (a loja e o evento do site)
		if (dono && dono.pedidoId === x.pedidoId) {
			dono.ids.push(x.id);
			juntarContato(dono, agora, x.nome, contato);
			return { premio: dono, nova: false, acontecimentos };
		}
		// O cliente resgatou na página antes de eu ler a compra
		if (dono && !dono.pedidoId && dono.status === 'analise') {
			dono.ids.push(x.id);
			Object.assign(dono, { origem: x.origem, pedidoId: x.pedidoId, pago: x.pago, compradoEm: x.compradoEm });
			const antesDaCompra = (dono.resgatadoEm ?? 0) + FOLGA < x.compradoEm;
			const soEsperava = dono.motivo === ESPERANDO_A_COMPRA;
			juntarContato(dono, agora, x.nome, contato);
			dono.avisarEm = 0;
			if (antesDaCompra) analisar(dono, agora, 'o código foi usado na página antes desta compra: confirme com o cliente quem pediu');
			else if (soEsperava && dono.motivo === ESPERANDO_A_COMPRA) passo(dono, agora, null, 'aguardando', 'a compra foi confirmada');
			if (x.banido) analisar(dono, agora, 'o comprador está na lista de banidos da loja');
			acontecimentos.push(avisoDaReserva(dono));
			if (dono.status === 'analise') acontecimentos.push(avisoDaAnalise(dono));
			return { premio: dono, nova: false, acontecimentos };
		}

		// A loja demorou a entregar: o prêmio já existe, só faltava o código
		const semCodigo = resumo ? e.premios.find((y) => y.tipo === x.tipo && y.pedidoId === x.pedidoId && !y.resumo && y.status === 'analise') : undefined;
		if (semCodigo && resumo) {
			const soFaltava = semCodigo.motivo === SEM_CODIGO;
			semCodigo.ids.push(x.id);
			Object.assign(semCodigo, { resumo, codigo: guardarCodigo(x.codigo!, resumo), final: finalDoCodigo(x.codigo!) });
			juntarContato(semCodigo, agora, x.nome, contato);
			const falta = ligarChave(e, agora, semCodigo);
			if (!falta) acontecimentos.push(avisoDaReserva(semCodigo));
			if (falta && soFaltava) passo(semCodigo, agora, null, 'analise', falta);
			else if (falta) analisar(semCodigo, agora, falta);
			else if (soFaltava && semCodigo.motivo === SEM_CODIGO) passo(semCodigo, agora, null, 'aguardando', 'a loja entregou o código');
			return { premio: semCodigo, nova: false, acontecimentos };
		}

		const p = novoPremio(e, agora, { ...x, contato });
		const problema = ligarChave(e, agora, p);
		if (problema) analisar(p, agora, problema);
		else acontecimentos.push(avisoDaReserva(p));
		conferirValor(p, agora, x.valorDoSite ?? null);
		if (x.contato && !contato) analisar(p, agora, x.tipo === 'pix' ? 'a chave Pix informada na compra não vale' : 'o usuário do Roblox informado na compra não vale');
		if (x.banido) analisar(p, agora, 'o comprador está na lista de banidos da loja');
		if (x.conferir) analisar(p, agora, x.conferir);
		if (p.status === 'analise') acontecimentos.push(avisoDaAnalise(p));
		return { premio: p, nova: true, acontecimentos };
	});
}

/** O valor que vale é o do cadastro; o do site só serve para conferir. */
function conferirValor(p: Premio, agora: number, doSite: number | null) {
	if (doSite !== null && p.valor !== null && doSite !== p.valor) analisar(p, agora, `o site mostrou ${formatarValor(p.tipo, doSite)}, mas o cadastro da chave diz ${formatarValor(p.tipo, p.valor)}`);
}

/** Depois de reabastecer ou reativar: prêmios em análise só por falta da chave seguem sozinhos. */
function ligarQuemEsperava(e: EstadoDosPremios, agora: number, tipo: TipoDePremio, acontecimentos: Acontecimento[]): number {
	let n = 0;
	for (const p of e.premios) {
		if (p.tipo !== tipo || p.status !== 'analise' || p.chave !== null || !p.resumo) continue;
		const antes = p.motivo ?? '';
		if (ligarChave(e, agora, p)) continue;
		n++;
		acontecimentos.push(avisoDaReserva(p));
		// Só este motivo havia: resolvido. Com outro junto, a equipe decide
		if (/^(o código \(final .{1,4}\) não está cadastrado no estoque de prêmios|a chave #CHAVE-\d+ está desativada)$/.test(antes)) passo(p, agora, null, 'aguardando', 'a chave foi encontrada no estoque');
		else if (p.aviso === 'ok') p.aviso = 'mudou';
	}
	return n;
}

/** A loja devolveu o dinheiro da compra. */
export function reembolsarPedido(pedidoId: string): Acontecimento[] {
	if (!premios().premios.some((p) => p.pedidoId === pedidoId && !p.reembolsado) && !premios().esperando[pedidoId]) return [];
	return transacao((e, agora) => {
		delete e.esperando[pedidoId];
		const acontecimentos: Acontecimento[] = [];
		for (const p of e.premios.filter((y) => y.pedidoId === pedidoId && !y.reembolsado)) {
			p.reembolsado = true;
			if (p.aviso === 'ok') p.aviso = 'mudou';
			if (p.status === 'pago') {
				p.historico.push({ em: agora, por: null, de: 'pago', para: 'pago', nota: 'a compra foi reembolsada depois do prêmio pago' });
				acontecimentos.push({ canal: 'pagamentos', titulo: 'Compra reembolsada depois do prêmio pago', tom: 'ruim', linhas: linhasDoPremio(p) });
			} else if (p.status !== 'cancelado') {
				analisar(p, agora, 'a compra foi reembolsada');
				acontecimentos.push(avisoDaAnalise(p));
			}
		}
		return acontecimentos;
	}) ?? [];
}

// ---------- Resgate na página ----------

export const ESPERANDO_A_COMPRA = 'resgatado na página sem uma compra confirmada desse código';

export interface Resgate {
	id: string;
	tipo: TipoDePremio;
	codigo: string;
	nome: string | null;
	contato: string;
	valorDoSite: number | null;
	em: number;
}

/** O cliente raspou (ou girou) e informou para onde vai o prêmio. Nunca confirma uma compra sozinho. */
export function resgatarNaPagina(x: Resgate): { premio: Premio; acontecimentos: Acontecimento[] } | { falha: string } | null {
	const e0 = premios();
	if (e0.eventos[x.id]) return null;
	const contato = lerContato(x.tipo, x.contato);
	if (!contato) return { falha: x.tipo === 'pix' ? 'a chave Pix informada não vale' : 'o usuário do Roblox informado não vale' };
	const resumo = resumir(e0, x.tipo, x.codigo);
	const chave = e0.chaves.find((c) => c.tipo === x.tipo && c.resumo === resumo);
	// Compras cujo código ainda não está no estoque também recebem o contato
	const dono = e0.premios.find((p) => (chave?.premio ? p.numero === chave.premio : p.tipo === x.tipo && p.resumo === resumo && p.status !== 'cancelado'));
	if (!dono && !chave) return { falha: 'o código não está cadastrado no estoque de prêmios' };
	if (!dono && chave!.status !== 'disponivel') return { falha: `a chave ${numeroDaChave(chave!.numero)} está ${NOME_DA_CHAVE[chave!.status].toLowerCase()}` };
	if (dono?.status === 'pago') return { falha: `o prêmio ${numeroDoPremio(dono.numero)} já foi pago` };
	if (dono?.status === 'cancelado') return { falha: `o prêmio ${numeroDoPremio(dono.numero)} foi cancelado` };
	return transacao((e, agora) => {
		e.eventos[x.id] = agora;
		const acontecimentos: Acontecimento[] = [];
		let p = dono && acharPremio(e, dono.numero)!;
		if (!p) {
			p = novoPremio(e, agora, { id: x.id, origem: 'pagina', tipo: x.tipo, pedidoId: null, pago: null, compradoEm: x.em, nome: x.nome, contato, codigo: x.codigo });
			ligarChave(e, agora, p);
			p.avisarEm = agora + ESPERA_DA_COMPRA;
			analisar(p, agora, ESPERANDO_A_COMPRA);
		} else {
			const jaTinha = ganhadorDo(p).contato === contato;
			juntarContato(p, agora, x.nome, contato);
			if (!jaTinha) acontecimentos.push({ canal: p.tipo, titulo: 'Cliente resgatou o prêmio na página', tom: 'bom', linhas: [...linhasDoPremio(p), [NOME_DO_CONTATO[p.tipo], contatoEscondido(p.tipo, contato)]] });
		}
		p.resgatadoEm ??= x.em;
		const antes = p.motivo;
		conferirValor(p, agora, x.valorDoSite);
		if (p.status === 'analise' && p.motivo !== antes) acontecimentos.push(avisoDaAnalise(p));
		return { premio: p, acontecimentos };
	});
}

// ---------- Falhas ----------

/** O que chegou do site e não deu para tratar fica guardado (cifrado) até alguém reprocessar ou dispensar. */
export function guardarFalha(id: string, tipo: TipoDePremio, daPagina: boolean, motivo: string, evento: unknown) {
	return transacao((e, agora) => {
		const ja = e.falhas.find((f) => f.id === id);
		if (ja?.motivo === motivo) return SEM_MUDANCA;
		if (ja) Object.assign(ja, { motivo, em: agora });
		else e.falhas.push({ id, em: agora, tipo, daPagina, motivo, evento: cifrar(JSON.stringify(evento), `premio:falha:${id}`) });
	});
}
export function eventoDaFalha(f: Readonly<Falha>): unknown {
	const aberto = decifrar(f.evento, `premio:falha:${f.id}`);
	return aberto ? JSON.parse(aberto) : null;
}
export const tirarFalha = (id: string) => transacao((e) => (e.falhas.some((f) => f.id === id) ? void (e.falhas = e.falhas.filter((f) => f.id !== id)) : SEM_MUDANCA));

// ---------- Equipe ----------

/** Muda o status à mão. "Pago" exige a chave identificada, o contato e o valor conferido por quem pagou. */
export function mudarStatus(numero: number, para: StatusDoPremio, por: string, o: { nota?: string | null; valorConferido?: number } = {}): { premio: Premio; acontecimentos: Acontecimento[] } {
	const r = transacao((e, agora) => {
		const p = acharPremio(e, numero);
		if (!p) throw new ErroDoPremio('esse prêmio não existe');
		const nomes = NOME_DO_STATUS[p.tipo];
		if (p.status === para) throw new ErroDoPremio(`ele já está como ${nomes[para]}`);
		if (!PROXIMOS[p.status].includes(para)) throw new ErroDoPremio(`de ${nomes[p.status]} não dá para ir direto para ${nomes[para]}`);
		const c = acharChave(e, p.chave);
		if (para === 'aguardando' || para === 'processando' || para === 'pago') {
			if (!c || p.valor === null) throw new ErroDoPremio('a chave premiada ainda não foi identificada no estoque');
			if (para === 'pago') {
				if (!ganhadorDo(p).contato) throw new ErroDoPremio(p.tipo === 'pix' ? 'falta a chave Pix do cliente' : 'falta o usuário do Roblox do cliente');
				if (o.valorConferido !== p.valor) throw new ErroDoPremio(`o valor que você digitou não é o do prêmio (${formatarValor(p.tipo, p.valor)})`);
			}
		}
		if ((para === 'cancelado' || para === 'analise') && !o.nota) throw new ErroDoPremio('falta o motivo');
		const de = p.status;
		passo(p, agora, por, para, o.nota ?? null);
		const acontecimentos: Acontecimento[] = [
			{ canal: 'pagamentos', titulo: p.tipo === 'pix' ? 'Pagamento atualizado' : 'Entrega atualizada', tom: para === 'pago' ? 'bom' : para === 'cancelado' ? 'ruim' : 'neutro', por, linhas: [...linhasDoPremio(p), ['Antes', nomes[de]], ['Agora', nomes[para]], ['Nota', o.nota ?? null]] },
		];
		if (c) {
			const novo: StatusDaChave = para === 'pago' ? 'utilizada' : para === 'cancelado' ? 'desativada' : 'reservada';
			if (c.status !== novo) {
				c.status = novo;
				c.mudouEm = agora;
				if (novo === 'desativada') tirarDoSite(e, agora, c, 'cancelada');
				// O cliente já viu o código: cancelado, ele não volta para o estoque
				c.motivo = novo === 'desativada' ? `prêmio ${numeroDoPremio(p.numero)} cancelado` : null;
				mover(e, agora, por, `${NOME_DA_CHAVE[novo].toLowerCase()} (${numeroDoPremio(p.numero)}: ${nomes[para]})`, c.numero);
				acontecimentos.push({ canal: 'estoque', titulo: `Chave ${NOME_DA_CHAVE[novo].toLowerCase()}`, tom: novo === 'utilizada' ? 'bom' : 'neutro', por, linhas: linhasDoPremio(p) });
			}
		}
		return { premio: p, acontecimentos };
	});
	return r!;
}

/** A equipe informa (ou corrige) o nome e o contato. Prêmio pago não muda. */
export function informarContato(numero: number, por: string, nome: string | null, contatoBruto: string): Premio {
	return transacao((e, agora) => {
		const p = acharPremio(e, numero);
		if (!p) throw new ErroDoPremio('esse prêmio não existe');
		if (p.status === 'pago') throw new ErroDoPremio('esse prêmio já foi pago: os dados dele não mudam');
		const contato = lerContato(p.tipo, contatoBruto);
		if (!contato) throw new ErroDoPremio(p.tipo === 'pix' ? 'essa chave Pix não vale (CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória)' : 'esse usuário do Roblox não vale (3 a 20 letras, números ou _)');
		const g = ganhadorDo(p);
		p.dados = guardarGanhador(numero, { nome: nome ?? g.nome, contato, outro: null });
		p.historico.push({ em: agora, por, de: p.status, para: p.status, nota: `informou ${p.tipo === 'pix' ? 'a chave Pix' : 'o usuário do Roblox'}: ${contatoEscondido(p.tipo, contato)}` });
		if (p.aviso === 'ok') p.aviso = 'mudou';
		return p;
	})!;
}

/** Procura de novo a chave de um prêmio em análise. null = deu certo. */
export function conferirDeNovo(numero: number, por: string): { motivo: string | null; acontecimentos: Acontecimento[] } {
	const atual = premios().premios.find((p) => p.numero === numero);
	if (!atual) throw new ErroDoPremio('esse prêmio não existe');
	if (atual.chave !== null || atual.status !== 'analise') return { motivo: null, acontecimentos: [] };
	let motivo: string | null = null;
	const acontecimentos = transacao((e, agora) => {
		const p = acharPremio(e, numero)!;
		motivo = ligarChave(e, agora, p);
		if (motivo) return SEM_MUDANCA;
		mover(e, agora, por, `ligada a ${numeroDoPremio(numero)} na conferência`, p.chave);
		if (p.aviso === 'ok') p.aviso = 'mudou';
		return [avisoDaReserva(p)];
	});
	return { motivo, acontecimentos: acontecimentos ?? [] };
}

/** O código inteiro de uma chave, para quem pode ver. */
export const codigoCompleto = (x: Parameters<typeof abrirCodigo>[0]) => abrirCodigo(x);
