/* A Central de entregas nos testes: os pedidos das quatro categorias do site, o fórum das entregas e as pessoas. */
import fs from 'node:fs';
import { cargo, canal, checarPainel, client, comoJson, esperar, membro, novoId } from './discord';
import { ChannelType, cl, cliente, iso, rotas, site } from './site';
import { daLoja, lojaDeRobux, mod, naCdn, roblox } from './robux';

type Reg = Record<string, any>;
export const calma = async () => (await esperar(25), await mod('entregues/motor').rodadaDasEntregas(client), await mod('logs/registrar')._filasVazias());

/** Confere os limites do Discord. Com TELAS=<pasta>, guarda a tela para desenhar. */
export function tela(nome: string, p: any) {
	checarPainel(nome, p, { emojiDoUsuario: true });
	if (!process.env.TELAS) return;
	let json = comoJson(p);
	for (const f of p.files ?? []) json = json.replaceAll(`attachment://${f.name}`, `data:image/${/jpe?g$/.test(f.name) ? 'jpeg' : 'png'};base64,${(f.attachment as Buffer).toString('base64')}`);
	fs.writeFileSync(`${process.env.TELAS}/${nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}.json`, JSON.stringify({ components: JSON.parse(json) }));
}

// ---------- Os pedidos do site ----------
let n = 0;
const PASSOS: Reg = {
	robux: { status: 'aguardando_entrega', texto: 'Aguardando entrega' },
	gamepass: { status: 'aguardando_entrega', texto: 'Aguardando entrega' },
	roleta: { status: 'premio_pendente', texto: 'Prêmio pendente' },
	raspadinha: { status: 'premio_pendente', texto: 'Pagamento do prêmio pendente' },
};
const TEXTOS: Reg = { em_entrega: 'Em entrega', entregue: 'Entregue', premio_entregue: 'Prêmio entregue', aguardando_resultado: 'Aguardando resultado', pagamento_confirmado: 'Participação confirmada' };
/** Uma conta do Roblox com skin. */
export function contaDoRoblox(usuario: string) {
	const id = String(7_000_000 + ++n);
	roblox.contas.set(id, { nome: usuario, exibicao: `${usuario} ✨` });
	return { usuario, id, verificado: true, nome_exibicao: `${usuario} ✨`, avatar_url: naCdn(id, 'Avatar'), rosto_url: naCdn(id, 'AvatarHeadshot') };
}
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Um aviso do site sobre um pedido desta categoria, pronto para entregar. O pedido também fica na loja. */
export function pedido(categoria: 'robux' | 'gamepass' | 'roleta' | 'raspadinha', { tipo, premio, discord = null, centavos = 599, robux = 1000, conta, chave = 'maria@exemplo.com', ...doPedido }: Reg = {}): Reg {
	const numero = `${{ robux: 'ROBLOX', gamepass: 'GAMEPASS', roleta: 'ROLETA', raspadinha: 'RASPADINHA' }[categoria]}-${String(4000 + ++n)}`;
	const { status, texto } = PASSOS[categoria];
	const sorteio = { participacao: numero, codigo_final: '3333', codigo_id: 'abc123', resultado_em: premio === null ? null : iso() };
	const e: Reg = {
		id: `rdn_${novoId()}`, versao: 1, tipo: tipo ?? { robux: 'ROBUX_PAYMENT_APPROVED', gamepass: 'GAMEPASS_PAYMENT_APPROVED', roleta: 'ROULETTE_RESULT_GENERATED', raspadinha: 'SCRATCHCARD_RESULT_GENERATED' }[categoria], categoria, criado_em: iso(), teste: false, substitui: null,
		pedido: { numero, id_loja: `ord_e${n}`, sequencia: 1, status, status_texto: texto, pagamento: 'pago', criado_em: iso(), pago_em: iso(), entregue_em: null, ...doPedido },
		cliente: { nome: 'Maria da Silva', email_mascarado: 'ma***@exemplo.com', discord_id: discord },
		roblox: categoria === 'raspadinha' ? { usuario: null, id: null, verificado: false } : (conta ?? contaDoRoblox(`maria_${n}`)),
		produto: { nome: { robux: `${robux.toLocaleString('pt-BR')} Robux`, gamepass: 'Gamepass Roblox', roleta: 'Roleta Robux', raspadinha: 'Raspadinha Pix' }[categoria], quantidade: 1, metodo_entrega: categoria === 'raspadinha' ? 'pix' : categoria === 'gamepass' ? 'manual' : 'plus' },
		valor: { centavos, texto: reais(centavos), moeda: 'BRL' },
		gamepass: categoria === 'gamepass' ? { jogo: 'Blox Fruits', nome: '2x Dinheiro', link: 'https://www.roblox.com/game-pass/123/x', observacoes: null } : null,
		roleta: categoria === 'roleta' ? { ...sorteio, resultado_robux: premio === undefined ? 1000 : premio } : null,
		raspadinha: categoria === 'raspadinha' ? { ...sorteio, premio_centavos: premio === undefined ? 500 : premio, premio_texto: premio === null ? null : reais(premio ?? 500) } : null,
		pix: categoria === 'raspadinha' ? { chave, mascarada: 'ma***@exemplo.com', tipo: 'email' } : null,
		atendimento: { ticket_id: null, atendente_id: null, atendente_nome: null, comprovante: null },
		...(categoria === 'robux' ? { robux: { quantidade: robux, conta: 1, contas: 1, total_da_compra: robux } } : {}),
	};
	daLoja.pedidos.push(e);
	return e;
}
/** O site mudou este pedido: outro aviso, com o que ele diz agora. */
export const atualizado = (e: Reg, tipo: string): Reg => ({ ...structuredClone(e), id: `rdn_${novoId()}`, tipo, criado_em: iso() });

/** O que o site faz com o status, e as marcações que recebeu. `recusar` = responde este erro. */
export const loja = { marcadas: [] as Reg[], recusar: null as null | number, aoMarcar: null as null | (() => void) };
Object.assign(rotas, {
	status({ numero, status, atendente, nota, comprovante }: any) {
		loja.aoMarcar?.();
		if (loja.recusar) throw Object.assign(new Error('O pedido não pode mudar agora.'), { status: loja.recusar, erro: 'recusado' });
		const e = daLoja.pedidos.find((p) => p.pedido.numero === numero)!;
		const fim = status === 'entregue' || status === 'premio_entregue';
		Object.assign(e.pedido, { status, status_texto: TEXTOS[status] ?? status, sequencia: e.pedido.sequencia + 1, ...(fim ? { entregue_em: iso() } : {}) });
		Object.assign(e.atendimento, { atendente_id: atendente.id, atendente_nome: atendente.nome, comprovante: comprovante ?? null });
		loja.marcadas.push({ numero, status, atendente, nota, comprovante });
		return { pedido: e };
	},
});

/** Apagar pela API tira a mensagem do canal de verdade. */
export function apagarDeVerdade() {
	client.rest.delete = async (rota: string) => {
		const [, canalId, mensagem] = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(rota) ?? [];
		const c: any = [...client.guilds.cache.values()].map((g: any) => g.channels.cache.get(canalId)).find(Boolean);
		await c?.messages.delete(mensagem);
	};
}

// ---------- O servidor ----------
export async function servidor(id: string) {
	const s = await lojaDeRobux(id, { ligar: false });
	const { g } = s;
	apagarDeVerdade();
	const cEntregador = cargo(g, novoId(), 'Entregador', 2, 0n);
	const entregador = membro(g, cliente('edu').id, [cEntregador]);
	const maria = membro(g, cliente('maria').id, []);
	const forum = canal(g, novoId(), '✅・pedidos-entregues', ChannelType.GuildForum);
	const abrir = mod('entregues/banco').abrir;
	abrir();
	return {
		...s, cEntregador, entregador, maria, forum,
		centralLigada: async () => await cl(g, 'botao', 'ent:sozinho', s.chefe, { efemera: true }),
		topico: (c: string) => g.channels.cache.get(mod('entregues/dados').lerConfig(g.id).destinos[c]),
		/** O que saiu no tópico, sem a mensagem de abertura. */
		publicadas: (c: string): any[] => g.channels.cache.get(mod('entregues/dados').lerConfig(g.id).destinos[c]).mensagens.slice(1),
		entrega: (c: string, numero: string) => mod('entregues/registro').entregaSalva(g.id, c, numero),
	};
}
export { cl, client, daLoja, mod, roblox, site };
