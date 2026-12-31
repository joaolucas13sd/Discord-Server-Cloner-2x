/* O site de mentira das entregas, avaliações e restock (CONTRATO-BOT): confere a assinatura, reserva, recusa confirmação errada e guarda tudo o que o bot disse. */
import crypto from 'node:crypto';
import { ChannelType, Collection, PermissionsBitField } from 'discord.js';
import { BOT_ID, clicar, client, comoJson, dms, erroDoDiscord, foraDoAr, membro, novoId, usuario, usuarios } from './discord';

export const LOJA = 'https://loja.exemplo.com';
const SEGREDO = 's'.repeat(40);
Object.assign(process.env, { EREEMBY_API_KEY: 'chave-de-teste', KIRO_API_URL: 'https://kiro.exemplo.workers.dev', KIRO_API_SEGREDO: 'k'.repeat(40), LOJA_URL: 'https://pedidos.exemplo.workers.dev', BOT_SEGREDO: SEGREDO });
for (const v of ['RDN_API_URL', 'RDN_API_KEY', 'LOJA_SEGREDO']) delete process.env[v];

// ---------- O relógio ----------
let desvio = 0;
const relogioDeVerdade = Date.now;
Date.now = () => relogioDeVerdade() + desvio;
export const MINUTO = 60_000, HORA = 60 * MINUTO, DIA = 24 * HORA;
export const andar = (ms: number) => void (desvio += ms);
export const iso = (ms = Date.now()) => new Date(ms).toISOString();
// As esperas do rdn-loja.mjs entre uma tentativa e outra
const esperarDeVerdade = globalThis.setTimeout;
globalThis.setTimeout = ((f: any, ms: number, ...a: any[]) => esperarDeVerdade(f, ms === 800 || ms === 1600 ? 1 : ms, ...a)) as any;

// ---------- O site ----------
type Reg = Record<string, any>;
export const site = {
	fora: false,
	/** Rotas que respondem erro: 'entrega/resultado' → 500 */
	quebradas: new Set<string>(),
	/** A resposta se perde depois que o site processou */
	perde: new Set<string>(),
	pedidas: [] as { rota: string; dados: any }[],
	assinaturaRuim: 0,
	entregas: new Map<string, Reg>(),
	feedbacks: new Map<string, Reg>(),
	eventosDeFeedback: [] as Reg[],
	aviso: null as string | null,
	avaliacoes: [] as Reg[],
	reposicoes: [] as Reg[],
	avisos: new Map<string, Reg>(),
	formatos: [] as Reg[],
	/** O site de antes desta parte: 404 em restock/inscricoes/... */
	semInscricoes: false,
	inscricoes: new Map<string, Reg>(),
	eventosDeInscricao: [] as Reg[],
	/** O estoque do produto acabou de novo antes de a equipe chamar */
	esgotado: false,
	saudeDoWhatsapp: null as Reg | null,
	/** O serviço de antes do cargo de cliente: 404 em clientes/... */
	semClientes: false,
	/** O segredo do bot não é o do site */
	segredoErrado: false,
	/** A loja não responde ao site: ele devolve o que sabia */
	emDia: true,
	/** Quem vinculou o Discord e as compras de cada um */
	clientes: new Map<string, { vinculado: boolean; sequencia: number; compras: Reg[] }>(),
	avisosDeCliente: [] as Reg[],
	/** O site já tem a rota clientes/perfil (docs/niveis-de-cliente-site.md) */
	comPerfil: false,
	/** O site ainda está contando as compras antigas: clientes/perfil responde 404 `carga` */
	contando: false,
	/** Troca campos da resposta de clientes/perfil */
	forcarCliente: null as Reg | null,
	/** clientes/elegiveis: quantos por página, e em que página quebra */
	porPagina: 500,
	quebraNaPagina: 0,
	/** O serviço de antes destas filas: 404 em <fila>/... (as de entrega usam as mesmas rotas, nitro/...) */
	semFila: '',
	/** O site de antes da fila de decorações: não olha `filas` nem `fila`, e responde sempre pela de Nitro */
	semDecoracoes: false,
	/** O site que já tem as decorações, mas ainda não a fila de impulsos. */
	semImpulsos: false,
	/** A fila de entrega ('nitro', 'decoracoes' ou 'impulsos') que quebra o site: toda chamada que fala dela dá erro 500 */
	quebraCom: '',
	avisosDe: { streamings: [], presentes: [], olho: [], nitro: [], decoracoes: [], impulsos: [], afiliados: [], saques: [] } as Record<string, Reg[]>,
	/** olho/saude: a última auditoria que o site fez */
	auditadoEm: null as string | null,
	recusadosDe: { streamings: [], presentes: [], olho: [], nitro: [], decoracoes: [], impulsos: [], afiliados: [], saques: [] } as Record<string, Reg[]>,
	/** Quem é afiliado, com as vendas que valem. Os números e os rankings saem daqui */
	afiliados: new Map<string, { discord_id: string | null; nome: string | null; vendas: { id: string; valor: number; comissao: number; em: number }[]; nivel_id?: string }>(),
	/** O saldo de cada afiliado, em centavos: pedir um saque reserva, rejeitar devolve, pagar gasta (docs/saques-site.md) */
	saldos: new Map<string, { disponivel: number; reservado: number }>(),
	saques: new Map<string, Reg>(),
	/** As chaves da Roleta e da Raspadinha que o site aceita, pelo código */
	chaves: new Map<string, { tipo: string; valor: number; usada: boolean }>(),
	/** O que o bot contou dos saques e o site aceitou, uma vez cada */
	decisoes: [] as Reg[],
	/** O erro que afiliados/saques/status devolve */
	recusarSaque: null as null | [number, string, string],
	/** Troca campos da resposta de afiliados/saques/status */
	forcarSaque: null as Reg | null,
	/** A lista de cargos que o site manda; null = não manda */
	niveisDeAfiliado: null as Reg[] | null,
	/** Troca campos da resposta de afiliados/perfil */
	forcarPerfil: null as Reg | null,
	/** As respostas das filas de entrega e dos afiliados saem assinadas. 'sem', 'errada', 'velha' e 'outra' (a de outro pedido) imitam quem finge ser o site */
	assinarResposta: 'certa' as 'certa' | 'sem' | 'errada' | 'velha' | 'outra',
	/** O que o bot contou dos pedidos de cada fila de entrega, na ordem em que chegou */
	mudancasDe: { nitro: [], decoracoes: [], impulsos: [] } as Record<string, Reg[]>,
	/** Recusa a mudança com este erro: { status, erro } */
	recusarMudanca: null as null | { status: number; erro: string },
};
export const quantas = (rota: string) => site.pedidas.filter((p) => p.rota === rota).length;
const hex = () => crypto.randomBytes(16).toString('hex');
const RESERVA = 3 * MINUTO;
let n = 0;

/** Uma entrega pronta. `conteudos` vazio com o formato 'confirmacao' = Robux e Gamepass. */
export function entregaNova(pessoa: string | null, conteudos: string[], mais: Reg = {}) {
	const id = `ent_${hex()}`;
	const numero = `PEDIDO-${String(++n).padStart(4, '0')}`;
	const { entrega, produto, pedido, ...resto } = mais;
	site.entregas.set(id, {
		id, discord_id: pessoa, estado: 'pronto_para_entrega', tentativa: 0, ate: 0, volta: 0, historico: [{ status: 'pronto_para_entrega', em: iso() }],
		pedido: { id: `ord_T${n}`, numero, comprado_em: iso(), itens_acompanhados: [], ...pedido },
		produto: { id: 'prod_nitro', opcao_id: 'var_1', nome: 'Nitro Gaming', categoria: 'Discord', quantidade: 1, ...produto },
		entrega: { formato: 'auto', conteudos, instrucoes: null, link: null, ...entrega }, ...resto,
	});
	return id;
}
export const daEntrega = (id: string) => site.entregas.get(id)!;
const semConteudo = (e: Reg) => ({ id: e.id, status: e.estado, discord_id: e.discord_id, pedido: e.pedido, produto: e.produto, motivo: e.motivo ?? null, criado_em: e.historico[0].em, entregue_em: e.entregue_em ?? null });

/** Como a loja: a avaliação só é liberada quando a DM da entrega chega. */
function liberarFeedback(e: Reg) {
	const id = `fbk_${hex()}`;
	const f = { id, discord_id: e.discord_id, pedido: e.pedido, produto: e.produto, status: 'pendente', link: `${LOJA}/products/nitro?avaliar=${e.pedido.id}#avaliacoes`, liberado_em: iso() };
	site.feedbacks.set(id, f);
	e.feedback = id;
	novidade('FEEDBACK_LIBERADO', f);
}
export const novidade = (tipo: string, feedback: Reg) => void site.eventosDeFeedback.push({ id: `fev_${hex()}`, tipo, feedback });
export const feedbackDe = (ent: string) => site.feedbacks.get(daEntrega(ent).feedback)!;
export function avaliou(f: Reg) {
	f.status = 'concluido';
	novidade('FEEDBACK_CONCLUIDO', f);
}

/** Uma reposição com quem espera por ela. */
export function reposicao(pessoas: string[], mais: Reg = {}) {
	const id = `rst_${hex()}`;
	const avisos = pessoas.map((discord_id) => ({ id: `avs_${hex()}`, discord_id, link: `${LOJA}/products/nitro?variant=var_1`, estado: 'fila', ate: 0, tentativa: 0 }));
	for (const a of avisos) site.avisos.set(a.id, a);
	const { produto, ...resto } = mais;
	site.reposicoes.push({ id, produto: { id: 'prod_nitro', nome: 'Nitro Gaming', opcao: '1 mês', imagem: `${LOJA}/nitro.png`, link: `${LOJA}/products/nitro`, ...produto }, estoque: 7, reposto_em: iso(), avisos, ...resto });
	return avisos.map((a) => a.id);
}

/** Alguém tocou em AVISAR QUANDO VOLTAR. `pessoa` null = sem o Discord ligado. */
export function inscrever(pessoa: string | null, mais: Reg = {}) {
	const id = `ins_${hex()}`;
	const { produto, cliente: quem, ...resto } = mais;
	const x = { id, discord_id: pessoa, produto: { id: 'prod_nitro', nome: 'Nitro Gaming', opcao_id: 'var_1', opcao: '1 mês', link: `${LOJA}/products/nitro?variant=var_1`, ...produto }, cliente: { nome: null, email: null, ...quem }, criada_em: iso(), ativa: true, ...resto };
	site.inscricoes.set(id, x);
	site.eventosDeInscricao.push({ id: `iev_${hex()}`, tipo: 'INSCRICAO_CRIADA', inscricao: comNumeros(x) });
	return id;
}
const naFila = (x: Reg) => [...site.inscricoes.values()].filter((y) => y.ativa && y.produto?.id === x.produto?.id && y.produto?.opcao_id === x.produto?.opcao_id);
const comNumeros = (x: Reg) => ({ posicao: naFila(x).indexOf(x) + 1 || null, interessados: naFila(x).length, ...x });
export function saiuDaLista(id: string) {
	site.inscricoes.get(id)!.ativa = false;
	site.eventosDeInscricao.push({ id: `iev_${hex()}`, tipo: 'INSCRICAO_ENCERRADA', inscricao: { id } });
}
/** Alguém deixou o WhatsApp no site. */
export function inscreverNoWhatsapp(numero: string, mais: Reg = {}) {
	const { whatsapp, ...resto } = mais;
	const numero_formatado = numero.replace(/^\+55(\d\d)(\d{5})(\d{4})$/, '+55 ($1) $2-$3');
	return inscrever(null, { canal: 'whatsapp', whatsapp: { numero, numero_formatado, autorizado: true, autorizado_em: iso(), situacao: 'esperando', link_conversa: null, ...whatsapp }, ...resto });
}
export const linkDaConversa = (numero: string) => `https://wa.me/${numero.slice(1)}?text=${encodeURIComponent('Oi! O Nitro Gaming voltou ao estoque.')}`;
/** O produto voltou: a equipe precisa chamar esta pessoa. */
export function voltouNoWhatsapp(id: string, mais: Reg = {}) {
	const x = site.inscricoes.get(id)!;
	Object.assign(x.whatsapp, { situacao: 'avisar', link_conversa: linkDaConversa(x.whatsapp.numero), ...mais });
	const evento = `iev_${hex()}`;
	site.eventosDeInscricao.push({ id: evento, tipo: 'WHATSAPP_AVISAR', inscricao: structuredClone(comNumeros(x)) });
	return evento;
}

const falha = (status: number, erro: string, mensagem: string) => Object.assign(new Error(mensagem), { status, erro });
const vistos = new Map<string, any>();
/** O bot guardou estes avisos, ou recusou: eles saem da fila deles. Os IDs de mais de uma podem vir juntos. */
function confirmar(filas: readonly string[], { ids, recusados }: any) {
	if (!Array.isArray(ids) || !Array.isArray(recusados)) throw falha(400, 'dados', 'Dados inválidos.');
	const conta = { confirmados: 0, recusados: 0 };
	for (const fila of filas)
		site.avisosDe[fila] = site.avisosDe[fila].filter((e) => {
			const r = recusados.find((x) => x.id === e.id);
			if (r) site.recusadosDe[fila].push(r), conta.recusados++;
			else if (ids.includes(e.id)) conta.confirmados++;
			else return true;
			return false;
		});
	return conta;
}
const saudeDa = (fila: string) => ({ pendentes: site.avisosDe[fila].length, recusados: site.recusadosDe[fila].length });
/** As três rotas de uma fila de avisos (docs/streamings-site.md, docs/presentes-site.md e docs/olho-de-deus-site.md). */
const filaDeAvisos = (fila: string): Record<string, (d: any) => any> => ({
	[`${fila}/eventos/pegar`]: ({ limite }) => ({ eventos: site.avisosDe[fila].slice(0, Math.min(10, limite)) }),
	[`${fila}/eventos/confirmar`]: (d) => confirmar([fila], d),
	[`${fila}/saude`]: () => saudeDa(fila),
});

// ---------- Os afiliados (docs/afiliados-site.md) ----------
const somaDe = (id: string, desde = 0) => site.afiliados.get(id)!.vendas.filter((v) => v.em >= desde).reduce((s, v) => s + v.valor, 0);
/** O primeiro instante do mês, em Brasília. */
const comecoDoMes = () => {
	const [ano, mes] = new Date(Date.now() - 3 * HORA).toISOString().split('-').map(Number);
	return Date.UTC(ano, mes - 1, 1, 3);
};
function perfilDeAfiliado(pessoa?: string, afiliado?: string) {
	const id = afiliado ?? [...site.afiliados].find(([, a]) => a.discord_id === pessoa)?.[0];
	const a = id ? site.afiliados.get(id) : undefined;
	if (!id || !a) return null;
	const posicao = (desde?: number) => (somaDe(id, desde) ? [...site.afiliados.keys()].filter((x) => somaDe(x, desde) > somaDe(id, desde)).length + 1 : null);
	const mes = comecoDoMes();
	return {
		afiliado_id: id, discord_id: a.discord_id, nome: a.nome, moeda: 'BRL', faturamento_total_centavos: somaDe(id), vendas_total: a.vendas.length, maior_comissao_centavos: a.vendas.length ? Math.max(...a.vendas.map((v) => v.comissao)) : null,
		posicao_geral: posicao(), posicao_mensal: posicao(mes), faturamento_mes_centavos: somaDe(id, mes), mes: iso(mes).slice(0, 7), ...(a.nivel_id && { nivel_id: a.nivel_id }), atualizado_em: iso(), ...site.forcarPerfil,
	};
}
let nVenda = 0;
const avisoDeVenda = (tipo: 'approved' | 'reversed', afiliado: string, v: Reg) => {
	const a = site.afiliados.get(afiliado)!;
	return {
		id: `afe_${hex()}`, tipo: `affiliate.sale.${tipo}`, criado_em: iso(), afiliado: { id: afiliado, discord_id: a.discord_id, nome: a.nome },
		venda: { id: v.id, valor_centavos: v.valor, comissao_centavos: v.comissao, moeda: 'BRL', produto: 'Nitro Gaming', aprovada_em: iso(v.em), ...(tipo === 'reversed' && { estornada_em: iso() }) },
	};
};
/** Uma venda aprovada pelo link do afiliado: entra nas contas do site e na fila do bot. */
export function vender(afiliado: string, valor: number, comissao: number, mais: { em?: number; semAviso?: boolean; id?: string } = {}) {
	const v = { id: mais.id ?? `ord_af${++nVenda}`, valor, comissao, em: mais.em ?? Date.now() };
	site.afiliados.get(afiliado)!.vendas.push(v);
	const aviso = avisoDeVenda('approved', afiliado, v);
	if (!mais.semAviso) site.avisosDe.afiliados.push(aviso);
	return aviso;
}
export function estornar(afiliado: string, venda: string) {
	const a = site.afiliados.get(afiliado)!;
	const v = a.vendas.find((x) => x.id === venda)!;
	a.vendas = a.vendas.filter((x) => x !== v);
	const aviso = avisoDeVenda('reversed', afiliado, v);
	site.avisosDe.afiliados.push(aviso);
	return aviso;
}

// ---------- Os saques dos afiliados (docs/saques-site.md) ----------
let nSaque = 10_249;
const esconde = (c: string) => `${c.slice(0, 2)}***${c.slice(-4)}`;
/** O saque como o site mostra: a chave inteira só vai enquanto ele está aberto. */
const verSaqueNoSite = (s: Reg, comChave = true) => {
	const a = site.afiliados.get(s.afiliado)!;
	const { afiliado, pix, ...resto } = s;
	const aberto = ['aguardando_aprovacao', 'aprovado'].includes(s.situacao);
	return { afiliado: { id: afiliado, discord_id: a.discord_id, nome: a.nome }, saque: { ...resto, pix: pix && { tipo: pix.tipo, chave: comChave && aberto ? pix.chave : null, escondida: esconde(pix.chave) } } };
};
const avisoDeSaque = (tipo: 'requested' | 'updated', s: Reg) => ({ id: `afw_${tipo === 'requested' ? s.id : hex()}`, tipo: `affiliate.withdrawal.${tipo}`, criado_em: iso(), ...verSaqueNoSite(s, tipo === 'requested') });
/** O afiliado pede um saque no site: o valor sai do disponível e fica reservado. */
export function pedirSaque(afiliado: string, valor: number, pix: Reg, mais: Reg = {}) {
	const saldo = site.saldos.get(afiliado)!;
	if (saldo.disponivel < valor) throw new Error('sem saldo');
	saldo.disponivel -= valor;
	saldo.reservado += valor;
	const s: Reg = { id: `SAQ-${++nSaque}`, afiliado, valor_centavos: valor, moeda: 'BRL', situacao: 'aguardando_aprovacao', solicitado_em: iso(), aprovado_em: null, pago_em: null, rejeitado_em: null, motivo: null, pix, ...mais };
	site.saques.set(s.id, s);
	const aviso = avisoDeSaque('requested', s);
	site.avisosDe.saques.push(aviso);
	return aviso;
}
const DEPOIS_DO_SAQUE: Record<string, string[]> = { aguardando_aprovacao: ['aprovado', 'rejeitado'], aprovado: ['pago', 'rejeitado'] };
/** A situação e o saldo mudam juntos. false = já estava assim. */
function moverSaque(s: Reg, situacao: string, motivo: string | null): boolean {
	if (s.situacao === situacao) return false;
	if (!DEPOIS_DO_SAQUE[s.situacao]?.includes(situacao)) throw falha(409, 'situacao', `Este saque já está ${s.situacao}.`);
	const saldo = site.saldos.get(s.afiliado)!;
	if (situacao !== 'aprovado') saldo.reservado -= s.valor_centavos;
	if (situacao === 'rejeitado') saldo.disponivel += s.valor_centavos;
	Object.assign(s, { situacao, motivo, [`${situacao}_em`]: iso() });
	return true;
}
/** A equipe mexe pelo painel do site: o bot fica sabendo por um aviso. */
export function mudarSaqueNoSite(id: string, situacao: string, op: { motivo?: string; semAviso?: boolean } = {}) {
	const s = site.saques.get(id)!;
	moverSaque(s, situacao, op.motivo ?? null);
	if (!op.semAviso) site.avisosDe.saques.push(avisoDeSaque('updated', s));
}
const rotasDosSaques: Record<string, (d: any) => any> = {
	// A situação é sempre a de agora, mesmo num aviso que esperou
	'afiliados/saques/pegar': ({ limite }) => ({ eventos: site.avisosDe.saques.slice(0, Math.min(20, limite)).map((e) => (site.saques.has(e.saque.id) && !e.fixo ? { ...e, ...verSaqueNoSite(site.saques.get(e.saque.id)!, e.tipo.endsWith('requested')) } : e)) }),
	// As chaves da Roleta e da Raspadinha: o que o serviço de pedidos responde a `premios/chaves/...`
	'premios/chaves/enviar'({ tipo, chaves }) {
		if (!Array.isArray(chaves) || !chaves.length || chaves.length > 100) throw falha(400, 'quantidade', 'Mande de 1 a 100 chaves.');
		const [formato, valores] = tipo === 'roleta' ? [/^RN-[A-Z0-9]{4}-[A-Z0-9]{4}$/, [10, 50, 100, 500, 1000, 5000, 10000]] : [/^PX-[A-Z0-9]{4}-[A-Z0-9]{4}$/, [100, 200, 500, 1000, 2000]];
		const r = { ok: true, aceitas: [] as string[], ja_existiam: [] as string[], recusadas: [] as Reg[] };
		for (const { codigo, valor } of chaves) {
			const ja = site.chaves.get(codigo);
			const motivo = !formato.test(codigo) ? 'formato_invalido' : !valores.includes(valor) ? 'valor_invalido' : codigo.includes('TEST') ? 'codigo_de_teste' : ja && ja.valor !== valor ? 'valor_diferente' : null;
			if (motivo) r.recusadas.push({ codigo, motivo });
			else if (ja) r.ja_existiam.push(codigo);
			else (site.chaves.set(codigo, { tipo, valor, usada: false }), r.aceitas.push(codigo));
		}
		return r;
	},
	'premios/chaves/remover'({ codigos }) {
		if (!Array.isArray(codigos) || !codigos.length || codigos.length > 100) throw falha(400, 'quantidade', 'Mande de 1 a 100 chaves.');
		const r = { ok: true, removidas: [] as string[], ja_usadas: [] as string[], nao_achadas: [] as string[] };
		for (const c of codigos) (!site.chaves.has(c) ? r.nao_achadas : site.chaves.get(c)!.usada ? r.ja_usadas : (site.chaves.delete(c), r.removidas)).push(c);
		return r;
	},
	'afiliados/saques/confirmar': (d) => confirmar(['saques'], d),
	'afiliados/saques/ver'({ id }) {
		const s = site.saques.get(id);
		if (!s) throw falha(404, 'saque_nao_encontrado', 'Não existe um saque com esse ID.');
		return verSaqueNoSite(s);
	},
	'afiliados/saques/status'(d) {
		if (site.recusarSaque) throw falha(...site.recusarSaque);
		const s = site.saques.get(d.saque_id);
		if (!s) throw falha(404, 'saque_nao_encontrado', 'Não existe um saque com esse ID.');
		if (!['aprovado', 'pago', 'rejeitado'].includes(d.situacao)) throw falha(400, 'situacao_invalida', 'Situação inválida.');
		if (typeof d.motivo !== 'string' || d.motivo.length > 300 || (d.situacao === 'rejeitado' && !d.motivo)) throw falha(400, 'motivo', 'Motivo inválido.');
		if (!d.atendente?.id || !d.atendente.nome) throw falha(400, 'atendente', 'Falta quem fez.');
		const mudou = moverSaque(s, d.situacao, d.motivo || null);
		if (mudou) site.decisoes.push(d);
		return { ok: true, mudou, saque: { ...verSaqueNoSite(s).saque, ...site.forcarSaque } };
	},
};

/** As filas de entrega, pelo nome no site. As rotas são as da de Nitro, e cada chamada diz de qual fala (docs/fila-de-nitro-site.md e docs/fila-de-decoracoes-site.md). */
const DE_ENTREGA = new Map([['discord_nitro', 'nitro'], ['profile_decoration', 'decoracoes'], ['discord_boost', 'impulsos']]);
/** Os pedidos que o site já mandou em cada fila: só deles ele aceita uma mudança. */
const mandados: Record<string, Set<string>> = { nitro: new Set(), decoracoes: new Set(), impulsos: new Set() };
/** Sem dizer qual, é a de Nitro. O site antigo nem olha. */
function filaDaChamada(nome: unknown) {
	const fila = nome === undefined || site.semDecoracoes ? 'nitro' : site.semImpulsos && nome === 'discord_boost' ? null : DE_ENTREGA.get(String(nome));
	if (!fila) throw falha(400, 'fila_invalida', 'Não conheço esta fila.');
	if (fila === site.quebraCom) throw falha(500, 'interno', 'x');
	return fila;
}
const filasDeEntrega: Record<string, (d: any) => any> = {
	'nitro/eventos/pegar'({ limite, filas }) {
		const da = (nome?: string) => {
			const fila = filaDaChamada(nome);
			const vao = site.avisosDe[fila].slice(0, Math.min(10, limite));
			for (const e of vao) mandados[fila].add(e.pedido?.id);
			return vao;
		};
		if (filas === undefined || site.semDecoracoes) return { eventos: da() };
		if (!Array.isArray(filas)) throw falha(400, 'formato', '`filas` precisa ser uma lista.');
		const atendidas = filas.filter((x) => DE_ENTREGA.has(x) && !(site.semImpulsos && x === 'discord_boost'));
		return { filas: atendidas, eventos: atendidas.flatMap((fila) => da(fila).map((e) => ({ ...e, fila }))) };
	},
	'nitro/eventos/confirmar': (d) => confirmar([...DE_ENTREGA.values()], d),
	'nitro/saude': ({ fila }) => saudeDa(filaDaChamada(fila)),
	/** O que o bot conta de cada pedido */
	'nitro/status'(d) {
		if (site.recusarMudanca) throw falha(site.recusarMudanca.status, site.recusarMudanca.erro, 'Recusei esta mudança.');
		const fila = filaDaChamada(d.fila);
		if (!/^ntb_[\w-]{10,60}$/.test(d.id) || !d.pedido_id || !d.situacao || Number.isNaN(Date.parse(d.em))) throw falha(400, 'dados', 'Dados inválidos.');
		if (!mandados[fila].has(d.pedido_id)) throw falha(404, 'pedido_nao_encontrado', 'Este pedido não está nesta fila.');
		if (!site.mudancasDe[fila].some((x) => x.id === d.id)) site.mudancasDe[fila].push(d);
		return { ok: true };
	},
};

/** As rotas do site. Um teste pode acrescentar as dele. */
export const rotas: Record<string, (d: any) => any> = {
	'entrega/pegar'({ limite }) {
		const agora = Date.now();
		const lista = [...site.entregas.values()].filter((e) => (e.estado === 'pronto_para_entrega' && e.volta <= agora) || (e.estado === 'enviando_por_discord' && e.ate <= agora)).slice(0, Math.min(4, limite ?? 4));
		for (const e of lista) Object.assign(e, { estado: 'enviando_por_discord', ate: agora + RESERVA, tentativa: e.tentativa + 1 });
		return { entregas: lista.map((e) => ({ id: e.id, tipo: 'ORDER_DELIVERY', versao: 1, tentativa: e.tentativa, discord_id: e.discord_id, pedido: e.pedido, cliente: { nome: 'x' }, produto: e.produto, status: 'enviando_por_discord', entrega: e.entrega, reservada_ate: iso(e.ate) })) };
	},
	'entrega/resultado'({ resultados }) {
		if (resultados.length > 5) throw falha(400, 'limite', 'até 5 por vez');
		const recusados: any[] = [];
		let registrados = 0;
		for (const r of resultados) {
			const e = site.entregas.get(r.id);
			if (!e || (r.ok && (!r.mensagem_id || r.discord_id !== e.discord_id)) || (!r.ok && !['dm_fechada', 'fora_do_servidor', 'usuario_inexistente', 'temporario'].includes(r.motivo))) {
				recusados.push({ id: r.id, motivo: 'resultado inválido' });
				continue;
			}
			registrados++;
			if (e.estado === 'entregue_por_dm') continue;
			if (r.ok) {
				Object.assign(e, { estado: 'entregue_por_dm', mensagem_id: r.mensagem_id, canal_id: r.canal_id, entregue_em: iso(), confirmacoes: (e.confirmacoes ?? 0) + 1 });
				liberarFeedback(e);
			} else if (r.motivo === 'temporario' && e.tentativa < 12) Object.assign(e, { estado: 'pronto_para_entrega', volta: Date.now() + MINUTO, motivo: r.motivo });
			else Object.assign(e, { estado: 'falha_no_envio', motivo: r.motivo, codigo: r.codigo });
		}
		return { registrados, recusados };
	},
	'entrega/lista': ({ status, pedido, intervencao, limite }) => ({
		entregas: [...site.entregas.values()].filter((e) => (!status || e.estado === status) && (!pedido || [e.pedido.numero, e.pedido.id].includes(pedido)) && (!intervencao || ['aguardando_preparacao', 'falha_no_envio'].includes(e.estado))).slice(0, Number(limite ?? 20)).map(semConteudo),
	}),
	'entrega/detalhe'({ id }) {
		const e = site.entregas.get(id);
		if (!e) throw falha(404, 'nao_encontrado', 'Entrega não encontrada.');
		return { entrega: semConteudo(e), historico: e.historico };
	},
	'entrega/liberar'({ id, atendente, conteudo, instrucoes }) {
		const e = site.entregas.get(id)!;
		if (e.estado !== 'aguardando_preparacao') throw falha(409, 'estado', 'Esta entrega não está esperando preparação.');
		Object.assign(e, { estado: 'pronto_para_entrega', liberada_por: atendente, entrega: { ...e.entrega, conteudos: conteudo ? [conteudo] : e.entrega.conteudos, instrucoes: instrucoes ?? null } });
		return { entrega: semConteudo(e) };
	},
	'entrega/reenviar'({ id, atendente }) {
		const e = site.entregas.get(id)!;
		if (e.estado !== 'falha_no_envio') throw falha(409, 'estado', 'Só dá para reenviar depois de uma falha.');
		Object.assign(e, { estado: 'pronto_para_entrega', volta: 0, reenviada_por: atendente });
		return { entrega: semConteudo(e) };
	},
	'entrega/cancelar': ({ id, atendente, nota }) => ({ entrega: semConteudo(Object.assign(site.entregas.get(id)!, { estado: 'cancelado', cancelada_por: atendente, nota })) }),
	'entrega/formatos': () => ({ opcoes: ['auto', 'codigo', 'conta', 'link', 'instrucoes', 'confirmacao', 'assinatura'], regras: site.formatos }),
	'entrega/formato': (d) => (site.formatos.push(d), { ok: true }),
	'entrega/saude'() {
		const por: Reg = {};
		for (const e of site.entregas.values()) por[e.estado] = (por[e.estado] ?? 0) + 1;
		return { por_status: por, intervencao: (por.aguardando_preparacao ?? 0) + (por.falha_no_envio ?? 0) };
	},
	'feedback/pegar': ({ limite }) => ({ eventos: site.eventosDeFeedback.slice(0, limite), ...(site.aviso ? { aviso: site.aviso } : {}) }),
	'feedback/confirmar': ({ ids }) => ((site.eventosDeFeedback = site.eventosDeFeedback.filter((e) => !ids.includes(e.id))), { ok: true }),
	'feedback/lembrete'({ id }) {
		const f = site.feedbacks.get(id);
		if (!f) throw falha(404, 'nao_encontrado', 'Não encontrado.');
		if (f.status !== 'pendente') return { pode: false, porque: f.status === 'concluido' ? 'avaliado' : f.status, feedback: f };
		if (f.lembrado && Date.now() - f.lembrado < HORA) return { pode: false, porque: 'recente', feedback: f };
		f.lembrado = Date.now();
		return { pode: true, feedback: f };
	},
	'feedback/encerrar': ({ id, motivo }) => (Object.assign(site.feedbacks.get(id) ?? {}, { status: 'encerrado', motivo }), { ok: true }),
	'feedback/avaliacoes'({ avaliacoes }) {
		if (avaliacoes.length > 5) throw falha(400, 'limite', 'até 5 por vez');
		for (const a of avaliacoes) {
			site.avaliacoes.push(a);
			for (const f of site.feedbacks.values()) if (f.pedido.id === a.pedido_id && f.status === 'pendente') avaliou(f);
		}
		return { ok: true };
	},
	'feedback/saude': () => ({ pendentes: 0 }),
	'restock/pegar'({ limite }) {
		const agora = Date.now();
		let falta = limite;
		const eventos = site.reposicoes.flatMap((r) => {
			const avisos = r.avisos.filter((a: Reg) => ((a.estado === 'fila' && a.ate <= agora) || (a.estado === 'reservado' && a.ate <= agora)) && falta-- > 0);
			for (const a of avisos) Object.assign(a, { estado: 'reservado', ate: agora + RESERVA, tentativa: a.tentativa + 1 });
			return avisos.length ? [{ ...r, avisos: avisos.map(({ id, discord_id, link, tentativa }: Reg) => ({ id, discord_id, link, tentativa })) }] : [];
		});
		return { eventos };
	},
	'restock/resultado'({ resultados }) {
		for (const r of resultados) {
			const a = site.avisos.get(r.id);
			if (a) Object.assign(a, r.ok ? { estado: 'enviado' } : r.motivo === 'temporario' ? { estado: 'fila', ate: Date.now() + 3 * MINUTO } : { estado: 'falha', motivo: r.motivo });
		}
		return { ok: true };
	},
	'restock/inscricoes/pegar': ({ limite, whatsapp }) => ({ eventos: site.eventosDeInscricao.filter((e) => whatsapp === true || (e.tipo !== 'WHATSAPP_AVISAR' && e.inscricao?.canal !== 'whatsapp')).slice(0, limite) }),
	'restock/inscricoes/confirmar': ({ ids }) => ((site.eventosDeInscricao = site.eventosDeInscricao.filter((e) => !ids.includes(e.id))), { ok: true }),
	'restock/inscricoes/lista'({ produto_id, opcao_id, pagina, limite }) {
		const todas = naFila({ produto: { id: produto_id, opcao_id: opcao_id ?? null } });
		const [p, l] = [Number(pagina), Number(limite)];
		return { inscricoes: todas.slice((p - 1) * l, p * l).map(comNumeros), total: todas.length, pagina: p, paginas: Math.max(1, Math.ceil(todas.length / l)) };
	},
	'restock/inscricoes/detalhe'({ id }) {
		if (!site.inscricoes.has(id)) throw falha(404, 'nao_encontrada', 'Inscrição não encontrada.');
		return { inscricao: comNumeros(site.inscricoes.get(id)!) };
	},
	'restock/whatsapp/resultado'({ id, ok, motivo, atendente }) {
		if (typeof ok !== 'boolean' || !atendente?.id || (!ok && !['sem_whatsapp', 'nao_recebe'].includes(motivo))) throw falha(400, 'dados', 'Dados inválidos.');
		const x = site.inscricoes.get(id);
		if (!x?.whatsapp) throw falha(404, 'nao_encontrada', 'Inscrição não encontrada.');
		if (!x.ativa) throw falha(409, 'encerrada', 'Esta inscrição já foi encerrada.');
		if (site.esgotado) {
			Object.assign(x.whatsapp, { situacao: 'esperando', link_conversa: null });
			throw falha(409, 'esgotado', 'Esgotou de novo.');
		}
		Object.assign(x.whatsapp, { situacao: ok ? 'avisado' : 'falhou', link_conversa: null });
		x.avisada_por = atendente;
		saiuDaLista(id);
		return { ok: true };
	},
	'restock/inscricoes/remover'({ id, atendente }) {
		const x = site.inscricoes.get(id);
		if (!x?.ativa) throw falha(404, 'nao_encontrada', 'Inscrição não encontrada.');
		Object.assign(x, { ativa: false, removida_por: atendente });
		return { ok: true };
	},
	'clientes/eventos/pegar': ({ limite }) => ({ eventos: site.avisosDeCliente.slice(0, Math.min(10, Number(limite))).map((e) => ({ ...e, cliente: clienteDoSite(e.discord_id), elegibilidade: elegibilidade(e.discord_id), ...e.forcar })) }),
	'clientes/eventos/confirmar'({ ids }) {
		const antes = site.avisosDeCliente.length;
		site.avisosDeCliente = site.avisosDeCliente.filter((e) => !ids.includes(e.id));
		return { confirmados: antes - site.avisosDeCliente.length };
	},
	'clientes/consultar': ({ discord_id }) => ({ cliente: { ...clienteDoSite(discord_id), vinculado_em: iso() }, elegibilidade: elegibilidade(discord_id), ultima_compra: site.clientes.get(discord_id)?.compras.at(-1) ?? null, em_dia: site.emDia }),
	'clientes/elegiveis'({ limite, depois }) {
		const todos = [...site.clientes.keys()].filter((id) => elegibilidade(id).elegivel);
		const de = Number(depois ?? 0), ate = de + Math.min(Number(limite), site.porPagina);
		if (site.quebraNaPagina && de / site.porPagina + 1 >= site.quebraNaPagina) throw falha(500, 'interno', 'x');
		return { elegiveis: todos.slice(de, ate).map((id) => ({ discord_id: id, elegibilidade: elegibilidade(id) })), proximo: ate < todos.length ? String(ate) : null };
	},
	'clientes/perfil'({ discord_id }) {
		if (!site.comPerfil) throw falha(404, 'rota', 'Não encontrado.');
		if (site.contando) throw falha(404, 'carga', 'O site ainda está lendo as compras antigas.');
		return { perfil: perfilDeCliente(discord_id) };
	},
	'clientes/saude': () => ({ elegiveis: [...site.clientes.keys()].filter((id) => elegibilidade(id).elegivel).length, avisos_pendentes: site.avisosDeCliente.length, falhas: 0 }),
	...filaDeAvisos('streamings'),
	...filaDeAvisos('presentes'),
	...filaDeAvisos('olho'),
	...filaDeAvisos('afiliados'),
	...rotasDosSaques,
	'afiliados/perfil': ({ discord_id, afiliado_id }) => ({ perfil: perfilDeAfiliado(discord_id, afiliado_id), ...(site.niveisDeAfiliado && { niveis: site.niveisDeAfiliado }) }),
	...filasDeEntrega,
	'olho/saude': () => ({ pendentes: site.avisosDe.olho.length, recusados: site.recusadosDe.olho.length, ultima_auditoria_em: site.auditadoEm, vivo_em: iso() }),
	'restock/saude'() {
		const c = (e: string) => [...site.avisos.values()].filter((a) => a.estado === e).length;
		return { esperando: 12, na_fila: c('fila') + c('reservado'), enviados: c('enviado'), falhas: c('falha'), ...(site.saudeDoWhatsapp && { whatsapp: site.saudeDoWhatsapp }) };
	},
};

// ---------- Quem é cliente ----------
const aprovadas = (id: string) => (site.clientes.get(id)?.vinculado ? site.clientes.get(id)!.compras.filter((c) => ['pago', 'reembolso_parcial'].includes(c.pagamento) && c.valor_centavos > 0) : []);
function elegibilidade(id: string) {
	const n = aprovadas(id).length;
	return { elegivel: n > 0, motivo: n ? 'compra_aprovada' : site.clientes.get(id)?.vinculado ? 'sem_compra' : 'nao_vinculado', compras_aprovadas: n, desde: n ? iso() : null, sequencia: site.clientes.get(id)?.sequencia ?? 0 };
}
function clienteDoSite(id: string) {
	const v = !!site.clientes.get(id)?.vinculado;
	return { id_site: v ? 'cus_1' : null, discord_id: id, email: v ? 'cliente.do.site@exemplo.com' : null, vinculado: v };
}

function perfilDeCliente(id: string) {
	if (!site.clientes.get(id)?.vinculado) return null;
	const mes = comecoDoMes();
	const soma = (x: string, desde = 0) => aprovadas(x).filter((c) => Date.parse(c.aprovada_em) >= desde).reduce((s, c) => s + c.valor_centavos, 0);
	const posicao = (desde?: number) => (soma(id, desde) ? [...site.clientes.keys()].filter((x) => soma(x, desde) > soma(id, desde)).length + 1 : null);
	return {
		discord_id: id, nome: `Cliente ${id.slice(-3)}`, moeda: 'BRL', total_gasto_centavos: soma(id), compras_total: aprovadas(id).length, maior_compra_centavos: aprovadas(id).length ? Math.max(...aprovadas(id).map((c) => c.valor_centavos)) : null,
		posicao_geral: posicao(), posicao_mensal: posicao(mes), total_mes_centavos: soma(id, mes), mes: iso(mes).slice(0, 7), atualizado_em: iso(), ...site.forcarCliente,
	};
}

/** A resposta com a assinatura do site: HMAC do ID do pedido, do momento e do corpo. */
function assinada(corpo: string, id: string) {
	const como = site.assinarResposta;
	const momento = String(Math.floor(Date.now() / 1000) - (como === 'velha' ? 600 : 0));
	const doId = como === 'outra' ? 'bot_outro' : id;
	const assinatura = `v1,${crypto.createHmac('sha256', como === 'errada' ? 'x'.repeat(40) : SEGREDO).update(`${doId}.${momento}.${corpo}`).digest('base64')}`;
	return new Response(corpo, { status: 200, headers: { 'content-type': 'application/json', ...(como === 'sem' ? {} : { 'webhook-id': doId, 'webhook-timestamp': momento, 'webhook-signature': assinatura }) } });
}
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
async function noSite(url: URL, init: any) {
	if (site.fora) throw foraDoAr();
	const caminho = url.pathname + url.search;
	const metodo = init.method ?? 'GET';
	const h = init.headers;
	const certa = `v1,${crypto.createHmac('sha256', SEGREDO).update(`${h['webhook-id']}.${h['webhook-timestamp']}.${metodo} ${caminho}\n${init.body ?? ''}`).digest('base64')}`;
	if (site.segredoErrado || h['webhook-signature'] !== certa) return site.assinaturaRuim++, json({ erro: 'assinatura', mensagem: 'assinatura inválida' }, 401);
	const rota = url.pathname.replace('/v1/bot/', '');
	const f = rotas[rota];
	if (site.semInscricoes && rota.startsWith('restock/inscricoes/')) return json({ erro: 'rota', mensagem: 'Não encontrado.' }, 404);
	if (site.semClientes && rota.startsWith('clientes/')) return json({ erro: 'rota', mensagem: 'Não encontrado.' }, 404);
	if (site.semFila && rota.startsWith(`${site.semFila}/`)) return json({ erro: 'rota', mensagem: 'Não encontrado.' }, 404);
	if (!f) return json({ eventos: [], pedidos: [] });
	if (site.quebradas.has(rota)) return json({ erro: 'interno', mensagem: 'x' }, 500);
	// O mesmo webhook-id é a mesma chamada: devolve a mesma resposta
	const responder = (r: any) => (/^(?:nitro\/|afiliados\/|premios\/|clientes\/perfil$)/.test(rota) ? assinada(JSON.stringify(r), h['webhook-id']) : json(r));
	if (vistos.has(h['webhook-id'])) return responder(vistos.get(h['webhook-id']));
	const dados = metodo === 'GET' ? Object.fromEntries(url.searchParams) : JSON.parse(init.body);
	site.pedidas.push({ rota, dados });
	try {
		const r = structuredClone(f(dados));
		vistos.set(h['webhook-id'], r);
		if (site.perde.has(rota)) throw foraDoAr();
		return responder(r);
	} catch (e: any) {
		if (e.status) return json({ erro: e.erro, mensagem: e.message }, e.status);
		throw e;
	}
}

// ---------- A loja e a API do Kiro ----------
export const loja = { fora: false, pedidos: new Map<string, any>() };
export const kiro = { fora: false, fila: [] as any[] };
/** A Ereemby manda a avaliação para a API do Kiro. */
export const avaliarNaLoja = (pedido_id: string) => kiro.fila.push({ seq: (kiro.fila.at(-1)?.seq ?? 0) + 1, id: `av_${kiro.fila.length}`, nota: 5, criada_em: iso(), aprovada: false, pedido_id, produto_id: 'prod_nitro', variante_id: 'var_1' });

globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'pedidos.exemplo.workers.dev') return noSite(url, init);
	if (url.hostname === 'kiro.exemplo.workers.dev') {
		if (kiro.fora) throw foraDoAr();
		const ultimo_seq = kiro.fila.at(-1)?.seq ?? 0;
		if (url.searchParams.has('ultimas')) return json({ itens: kiro.fila.slice(-Number(url.searchParams.get('ultimas'))), ultimo_seq });
		return json({ itens: kiro.fila.filter((x) => x.seq > Number(url.searchParams.get('depois'))).slice(0, Number(url.searchParams.get('limite'))), ultimo_seq });
	}
	if (url.hostname !== 'api.ereemby.app') return new Response('', { status: 404 });
	if (loja.fora) throw foraDoAr();
	const p = url.pathname.replace('/api/v2', '');
	const um = /^\/orders\/([^/]+)$/.exec(p);
	if (um) return loja.pedidos.has(um[1]) ? json(loja.pedidos.get(um[1])) : json({ detail: 'x' }, 404);
	if (p === '/shop' || p === '/store') return json({ id: 'loja_1', name: 'Rei Dos Nitros', url: LOJA, icon: `${LOJA}/icone.png`, banner_url: null });
	if (p.includes('products')) return json({ items: [{ id: 'prod_nitro', name: 'Nitro Gaming', active: true, url: `${LOJA}/products/nitro`, category_id: null, has_variants: false, unit_amount: 1000, images: [], currency: 'BRL' }], next_cursor: null });
	return json({ items: [], next_cursor: null });
}) as any;

// ---------- Os clientes ----------
/** Quem está com a DM fechada, sem servidor em comum, sem conta ou com o Discord fora do ar (antes ou depois de a mensagem chegar). */
export const est = { fechada: new Set<string>(), semServidor: new Set<string>(), some: new Set<string>(), foraAntes: new Set<string>(), foraDepois: new Set<string>(), aoMandar: null as ((id: string) => void) | null };
/** Um cliente com a DM de verdade: guarda o que chegou, para o bot poder procurar. */
export function cliente(nome: string, guild: any = null) {
	const id = novoId();
	const chegou: any[] = [];
	const u = usuario(id, nome, {
		chegou,
		send: async (p: any) => {
			est.aoMandar?.(id);
			if (est.semServidor.has(id)) throw erroDoDiscord(50278, 403);
			if (est.fechada.has(id)) throw erroDoDiscord(50007, 403);
			if (est.foraAntes.has(id)) throw foraDoAr();
			const m = { id: novoId(), channelId: `9${id.slice(1)}`, author: { id: BOT_ID }, createdTimestamp: Date.now(), components: p.components, p };
			chegou.unshift(m);
			dms.push({ para: id, p });
			// O Discord entregou, mas a resposta não chegou
			if (est.foraDepois.delete(id)) throw foraDoAr();
			return m;
		},
		createDM: async () => ({ messages: { fetch: async () => new Collection(chegou.map((m) => [m.id, m])), edit: async (qual: string, p: any) => Object.assign(chegou.find((m) => m.id === qual).p, p) } }),
	});
	if (guild) membro(guild, id, []);
	return u;
}
client.users.fetch = async (id: string) => {
	if (est.some.has(id) || !usuarios.has(id)) throw erroDoDiscord(10013, 404);
	return usuarios.get(id);
};
/** Quem clica numa DM: sem permissão nenhuma. */
export const naDm = (u: any) => ({ user: u, id: u.id, permissions: new PermissionsBitField(0n) });
export const podeTudo = (c: any) => ((c.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n)), c);
/** Como o clicar, com tudo o que a pessoa leu, também as respostas só de texto. */
export const cl = async (...a: any[]) => {
	const r = await (clicar as any)(...a);
	r.texto = [r.texto, ...[...r.respostas, ...r.followUps, ...r.edicoes].map((p: any) => (typeof p?.content === 'string' ? p.content : comoJson(p)))].join('\n');
	return r;
};
export { ChannelType };
