import {
	DIA,
	DIAS_DE_AVISO,
	anotar,
	clienteDa,
	codigoDa,
	diasRestantes,
	guardarCliente,
	listar,
	mudarDados,
	recalcular,
	verAssinatura,
	type Assinatura,
	type Compra,
	type DadosDasAssinaturas,
	type DadosDoCliente,
} from './dados';

/** Tudo o que cria ou muda uma assinatura, seja pelo aviso do site ou pela equipe. Cada mudança é gravada de uma vez, com o registro para o canal. */

export interface ItemDoPedido {
	id: string;
	produtoId: string;
	produto: string;
	opcao: string | null;
	quantidade: number;
	dias: number;
}
export interface PedidoDeStreaming {
	id: string;
	sequencia: number;
	vale: boolean;
	/** Por que não vale mais: "compra reembolsada". */
	motivo: string;
	aprovadoEm: number;
	pessoa: string | null;
	cliente: DadosDoCliente;
	itens: ItemDoPedido[];
}

function criar(d: DadosDasAssinaturas, de: Pick<Assinatura, 'produtoId' | 'produto' | 'opcao' | 'pessoa' | 'pessoaPor'>, cliente: DadosDoCliente, compra: Compra): Assinatura {
	const n = ++d.contador;
	const a: Assinatura = {
		n,
		produtoId: de.produtoId,
		produto: de.produto,
		opcao: de.opcao,
		pessoa: de.pessoa,
		pessoaPor: de.pessoaPor,
		cliente: guardarCliente(n, cliente),
		compras: [compra],
		ajuste: null,
		inicio: compra.em,
		venc: compra.em,
		renovadaEm: null,
		cancelada: null,
		venceu: false,
		pediuEm: null,
		avisos: [],
		envio: null,
	};
	recalcular(a);
	d.lista[n] = a;
	return a;
}

/** Com o Discord dos dois lados, só ele vale; sem um deles, o e-mail da compra. */
function mesmoCliente(a: Assinatura, p: PedidoDeStreaming): boolean {
	if (a.pessoa && p.pessoa) return a.pessoa === p.pessoa;
	const email = p.cliente.email?.toLowerCase();
	return !!email && clienteDa(a).email?.toLowerCase() === email;
}

const TOLERANCIA = 30;
/** A assinatura que esta compra renova; null = é uma nova. */
function qualRenova(d: DadosDasAssinaturas, p: PedidoDeStreaming, item: ItemDoPedido, usadas: ReadonlySet<number>): Assinatura | null {
	const candidatas = Object.values(d.lista)
		.filter((a) => a.produtoId === item.produtoId && !a.cancelada && !usadas.has(a.n) && mesmoCliente(a, p))
		.sort((x, y) => x.venc - y.venc);
	const perto = (a: Assinatura) => {
		const dias = diasRestantes(a.venc, p.aprovadoEm);
		return dias <= DIAS_DE_AVISO && dias >= -TOLERANCIA;
	};
	return candidatas.find((a) => a.pediuEm) ?? candidatas.find((a) => a.opcao === item.opcao) ?? candidatas.find(perto) ?? null;
}

/** Leva a situação de um pedido para as assinaturas. Repetir o mesmo aviso, ou um mais velho, não muda nada. */
export function aplicarPedido(d: DadosDasAssinaturas, p: PedidoDeStreaming) {
	if ((d.pedidos[p.id] ?? -1) >= p.sequencia) return;
	d.pedidos[p.id] = p.sequencia;
	const minhas = Object.values(d.lista).filter((a) => a.compras.some((c) => c.pedido === p.id));
	for (const a of minhas) {
		if (!a.pessoaPor) a.pessoa = p.pessoa;
		if (p.cliente.nome || p.cliente.email) a.cliente = guardarCliente(a.n, p.cliente);
	}
	if (!p.vale) {
		for (const a of minhas) {
			const daqui = a.compras.filter((c) => c.pedido === p.id && !c.desfeita);
			if (!daqui.length) continue;
			for (const c of daqui) c.desfeita = true;
			if (recalcular(a)) {
				if (!a.cancelada) anotar(d, 'alterada', a, { motivo: `${p.motivo}: tirei os dias dela`, pedido: p.id });
			} else if (!a.cancelada) {
				Object.assign(a, { cancelada: { em: Date.now(), motivo: p.motivo, por: null }, envio: null, pediuEm: null });
				anotar(d, 'cancelada', a, { motivo: p.motivo, pedido: p.id });
			}
		}
		return;
	}
	const usadas = new Set<number>();
	for (const item of p.itens) {
		// A equipe já tinha registrado este pedido à mão
		const aMao = minhas.find((a) => a.produtoId === item.produtoId && a.compras.some((c) => c.pedido === p.id && !c.item));
		if (aMao) for (const c of aMao.compras) if (c.pedido === p.id) c.item = item.id;
		const ja = minhas.filter((a) => a.compras.some((c) => c.pedido === p.id && c.item === item.id));
		if (ja.length) {
			// O reembolso foi desfeito: a compra volta a contar
			for (const a of ja) {
				const daqui = a.compras.filter((c) => c.pedido === p.id && c.item === item.id && c.desfeita);
				if (!daqui.length) continue;
				for (const c of daqui) delete c.desfeita;
				if (a.cancelada && !a.cancelada.por) a.cancelada = null;
				recalcular(a);
				if (!a.cancelada) anotar(d, 'reativada', a, { motivo: 'a compra voltou a valer', pedido: p.id });
			}
			continue;
		}
		for (let k = 0; k < item.quantidade; k++) {
			const compra: Compra = { pedido: p.id, item: item.id, em: p.aprovadoEm, dias: item.dias, opcao: item.opcao };
			const a = qualRenova(d, p, item, usadas);
			if (a) {
				a.compras.push({ ...compra, clienteAntes: a.cliente });
				Object.assign(a, { produto: item.produto, renovadaEm: Date.now(), pediuEm: null });
				if (!a.pessoaPor) a.pessoa = p.pessoa ?? a.pessoa;
				if (p.cliente.nome || p.cliente.email) a.cliente = guardarCliente(a.n, p.cliente);
				recalcular(a);
				usadas.add(a.n);
				anotar(d, 'renovada', a, { pedido: p.id });
			} else {
				const nova = criar(d, { ...item, pessoa: p.pessoa, pessoaPor: null }, p.cliente, compra);
				usadas.add(nova.n);
				anotar(d, 'nova', nova, { pedido: p.id });
			}
		}
	}
}

// ---------- A equipe ----------

/** Muda uma assinatura, se ela ainda existe. */
function mudar(guildId: string, n: number, fazer: (a: Assinatura, d: DadosDasAssinaturas) => string | null): string | null {
	if (!verAssinatura(guildId, n)) return `não achei a assinatura ${codigoDa(n)}`;
	let erro: string | null = null;
	mudarDados(guildId, (d) => void (erro = fazer(d.lista[n], d)));
	return erro;
}

export function adicionar(guildId: string, por: string, o: { produtoId: string; produto: string; opcao: string | null; pessoa: string; dias: number; em: number; pedido: string | null; email: string | null }): Assinatura | { erro: string } {
	if (o.pedido && listar(guildId).some((a) => a.compras.some((c) => c.pedido === o.pedido && !c.desfeita))) return { erro: `o pedido ${o.pedido} já tem assinatura` };
	let nova!: Assinatura;
	mudarDados(guildId, (d) => {
		nova = criar(d, { ...o, pessoaPor: por }, { nome: null, email: o.email }, { pedido: o.pedido, item: null, em: o.em, dias: o.dias, opcao: o.opcao, por });
		anotar(d, 'nova', nova, { por, ...(o.pedido ? { pedido: o.pedido } : {}) });
	});
	return nova;
}

export const renovar = (guildId: string, n: number, dias: number, por: string) =>
	mudar(guildId, n, (a, d) => {
		if (a.cancelada) return 'ela está cancelada: reative antes de renovar';
		a.compras.push({ pedido: null, item: null, em: Date.now(), dias, por });
		Object.assign(a, { renovadaEm: Date.now(), pediuEm: null });
		recalcular(a);
		anotar(d, 'renovada', a, { por });
		return null;
	});

export const cancelar = (guildId: string, n: number, motivo: string, por: string) =>
	mudar(guildId, n, (a, d) => {
		if (a.cancelada) return 'ela já está cancelada';
		Object.assign(a, { cancelada: { em: Date.now(), motivo, por }, envio: null, pediuEm: null });
		anotar(d, 'cancelada', a, { motivo, por });
		return null;
	});

export const reativar = (guildId: string, n: number, por: string) =>
	mudar(guildId, n, (a, d) => {
		if (!a.cancelada) return 'ela não está cancelada';
		if (a.compras.every((c) => c.desfeita)) return 'a compra dela foi devolvida. Use **/streaming adicionar** para criar outra';
		a.cancelada = null;
		anotar(d, 'reativada', a, { por });
		return null;
	});

export const mudarVencimento = (guildId: string, n: number, venc: number, por: string) =>
	mudar(guildId, n, (a, d) => {
		if (a.cancelada) return 'ela está cancelada: reative antes de mudar a data';
		a.ajuste = venc;
		for (const c of a.compras) {
			if (c.desfeita) delete c.antes;
			else c.antes = true;
		}
		recalcular(a);
		anotar(d, 'alterada', a, { por });
		return null;
	});

export const ligarPessoa = (guildId: string, n: number, pessoa: string, por: string) =>
	mudar(guildId, n, (a) => {
		Object.assign(a, { pessoa, pessoaPor: por, envio: null });
		return null;
	});

/** A compra não era renovação: ela vira outra assinatura, e a antiga volta ao período de antes. Devolve o número da nova. */
export function separar(guildId: string, n: number, pedido: string, por: string): number | { erro: string } {
	let nova = 0;
	const erro = mudar(guildId, n, (a, d) => {
		const compra = a.compras.find((c) => c.pedido === pedido && !c.desfeita);
		if (!compra || !a.compras.some((c) => c !== compra && !c.desfeita)) return 'essa compra já não está nesta assinatura, ou é a única dela';
		a.compras = a.compras.filter((c) => c !== compra);
		const { clienteAntes, ...daNova } = compra;
		const outra = criar(d, a, clienteDa(a), daNova);
		if (clienteAntes !== undefined) a.cliente = clienteAntes;
		recalcular(a);
		nova = outra.n;
		anotar(d, 'alterada', a, { motivo: `a compra virou a ${codigoDa(nova)}`, por });
		anotar(d, 'nova', outra, { pedido, por });
		return null;
	});
	return erro ? { erro } : nova;
}

/** O cliente pediu para renovar pela DM. */
export const pediuRenovacao = (guildId: string, n: number, link: string | null, motivo: string | null) =>
	mudar(guildId, n, (a, d) => {
		// Tocar de novo no mesmo dia não enche o canal
		if (!a.pediuEm || Date.now() - a.pediuEm > DIA || link) anotar(d, 'pedido', a, { ...(link ? { link } : {}), ...(motivo ? { motivo } : {}) });
		a.pediuEm = Date.now();
		return null;
	});

/** Procura por código, pedido, Discord, produto, nome ou e-mail. */
export function procurar(guildId: string, texto: string): Readonly<Assinatura>[] {
	const simples = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
	const t = simples(texto);
	const id = /\d{17,20}/.exec(t)?.[0];
	return listar(guildId)
		.filter((a) => {
			if (id && !t.startsWith('ord_')) return a.pessoa === id;
			const { nome, email } = clienteDa(a);
			return [codigoDa(a.n), a.produto, a.opcao, nome, email, ...a.compras.map((c) => c.pedido)].some((x) => x && simples(x).includes(t));
		})
		.sort((x, y) => y.n - x.n);
}
