/* A Loja de Robux nos testes: o Roblox de mentira (contas, skins e imagens), os pedidos que o site manda e um servidor pronto. */
import zlib from 'node:zlib';
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, canal, cargo, client, comoJson, criarServidor, esperar, foraDoAr, membro, novoId } from './discord';
import { andar, cliente, iso, podeTudo, rotas } from './site';

export const mod = (caminho: string) => require(`${SRC}/${caminho}`);
type Reg = Record<string, any>;

// ---------- O Roblox ----------
type Qual = 'Avatar' | 'AvatarHeadshot';
export const roblox = {
	/** A API não responde */
	fora: false,
	/** Nenhuma imagem carrega */
	cdnFora: false,
	/** Os endereços de imagem que dão erro */
	quebradas: new Set<string>(),
	contas: new Map<string, { nome: string; exibicao: string }>(),
	/** Contas sem o personagem inteiro, ou sem o rosto */
	sem: { Avatar: new Set<string>(), AvatarHeadshot: new Set<string>() },
	/** Quantas vezes ainda responde que está desenhando */
	desenhando: 0,
	/** Tudo o que o bot pediu fora do site e da loja */
	pedidas: [] as string[],
	aoPedir: null as ((url: string) => void) | null,
};
/** O endereço de uma imagem na CDN. O do site e o da API são diferentes. */
export const naCdn = (userId: string | number, qual: Qual, de: 'site' | 'api' = 'site') => `https://tr.rbxcdn.com/30DAY-${qual}-${userId}-${de}-Png/420/420/${qual}/Png/noFilter`;

const pedaco = (tipo: string, dados: Buffer) => {
	const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
	const [tamanho, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
	tamanho.writeUInt32BE(dados.length);
	crc.writeUInt32BE(zlib.crc32(corpo));
	return Buffer.concat([tamanho, corpo, crc]);
};
/** O que está nesse endereço da CDN: um personagem de uma cor só, num fundo transparente. Cada endereço tem a sua cor. */
export function png(url: string): Buffer {
	const n = [...url].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
	const [L, A] = [120, 160];
	const linhas = Buffer.alloc((L * 4 + 1) * A);
	for (let y = 15; y < 150; y++) for (let x = 35; x < 85; x++) linhas.set([n & 255, (n >> 8) & 255, (n >> 16) & 255, 255], y * (L * 4 + 1) + 1 + x * 4);
	const inicio = Buffer.alloc(13);
	inicio.writeUInt32BE(L, 0);
	inicio.writeUInt32BE(A, 4);
	inicio.set([8, 6], 8);
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pedaco('IHDR', inicio), pedaco('IDAT', zlib.deflateSync(linhas)), pedaco('IEND', Buffer.alloc(0))]);
}

const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const perfil = (id: string) => ({ id: Number(id), name: roblox.contas.get(id)!.nome, displayName: roblox.contas.get(id)!.exibicao });
function noRoblox(url: URL, init: any): Response {
	if (roblox.fora) throw foraDoAr();
	const um = /^\/v1\/users\/(\d+)$/.exec(url.pathname);
	if (um) return roblox.contas.has(um[1]) ? json(perfil(um[1])) : json({ errors: [{ code: 3, message: 'The user id is invalid.' }] }, 404);
	if (url.pathname === '/v1/usernames/users') {
		const [nome] = JSON.parse(init.body).usernames;
		const achado = [...roblox.contas].find(([, c]) => c.nome.toLowerCase() === nome.toLowerCase());
		return json({ data: achado ? [{ requestedUsername: nome, hasVerifiedBadge: false, ...perfil(achado[0]) }] : [] });
	}
	const qual: Qual = url.pathname.endsWith('/avatar-headshot') ? 'AvatarHeadshot' : 'Avatar';
	const id = url.searchParams.get('userIds')!;
	const state = roblox.desenhando > 0 ? (roblox.desenhando--, 'Pending') : roblox.sem[qual].has(id) || !roblox.contas.has(id) ? 'Blocked' : 'Completed';
	return json({ data: [{ targetId: Number(id), state, imageUrl: state === 'Completed' ? naCdn(id, qual, 'api') : '', version: 'x' }] });
}
/** As esperas do rdn-loja.mjs entre as tentativas (800 e 1600 ms): encurto. */
const esperaDeVerdade = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, ms: number, ...r: any[]) => esperaDeVerdade(f, ms === 800 || ms === 1600 ? 1 : ms, ...r);

const outroFetch = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (['pedidos.exemplo.workers.dev', 'api.ereemby.app', 'kiro.exemplo.workers.dev'].includes(url.hostname)) return outroFetch(u, init);
	roblox.pedidas.push(url.href);
	roblox.aoPedir?.(url.href);
	if (['users.roblox.com', 'thumbnails.roblox.com'].includes(url.hostname)) return noRoblox(url, init);
	if (!url.hostname.endsWith('.rbxcdn.com')) return outroFetch(u, init);
	return roblox.cdnFora || roblox.quebradas.has(url.href) ? new Response('erro', { status: 503 }) : new Response(new Uint8Array(png(url.href)), { headers: { 'content-type': 'image/png' } });
}) as any;
mod('robux/roblox').ritmo.desenhando = [1, 1];

/** Os bytes que a mensagem precisa mostrar para esta imagem. */
export const skinDe = async (url: string, formato = 'lado'): Promise<Buffer> => (await mod('robux/skin').skinDa({ userId: null, avatar: url, rosto: url }, formato, AbortSignal.timeout(10_000))).bytes;

// ---------- A Loja de Robux do site (docs/robux-site.md) ----------
let n = 0;
/** Uma conta do Roblox que existe, como o site manda, com quantos Robux ela recebe e quanto custou. */
export function conta(mais: Reg = {}): Reg {
	const id = String(5_000_000 + ++n);
	roblox.contas.set(id, { nome: `lorena_${n}`, exibicao: `Lorena ${n}` });
	return { usuario: `lorena_${n}`, id, nome_exibicao: `Lorena ${n}`, avatar_url: naCdn(id, 'Avatar'), rosto_url: naCdn(id, 'AvatarHeadshot'), perfil_url: `https://www.roblox.com/users/${id}/profile`, robux: 1000, centavos: 4150, ...mais };
}
/** Uma compra paga sem dizer a conta. */
export const semConta = { usuario: null, id: null, verificado: false, nome_exibicao: null, avatar_url: null, rosto_url: null, perfil_url: null };

export interface CompraDoSite {
	numero: string;
	/** O ID dela na loja. */
	id: string;
	contas: Reg[];
	/** Os avisos do pagamento: um por conta. */
	eventos: Reg[];
}
/** Um aviso sobre a conta `k` de uma compra. O que vem em `mais` troca o que eu poria. */
export function evento({ numero, id, contas }: Omit<CompraDoSite, 'eventos'>, k: number, tipo: string, { pedido, cliente: quem, roblox: dele, robux, produto, valor, compra: inteira, ...mais }: Reg = {}): Reg {
	const { robux: quantidade, centavos, ...doRoblox } = contas[k];
	const pago = tipo !== 'ROBUX_PURCHASE_CREATED';
	const soma = (campo: string) => contas.reduce((s, x) => s + (Number(x[campo]) || 0), 0);
	const doPedido = (i: number) => (contas.length > 1 ? `${numero}-${i + 1}` : numero);
	const comprador = { nome: 'Lorena', discord_id: null, ...quem };
	return {
		id: `rdn_${novoId()}`, versao: 1, tipo, categoria: 'robux', criado_em: iso(), teste: false, substitui: null,
		pedido: { numero: doPedido(k), id_loja: id, sequencia: 1, status: pago ? 'aguardando_entrega' : 'aguardando_pagamento', status_texto: pago ? 'Aguardando entrega' : 'Aguardando pagamento', pagamento: pago ? 'pago' : 'pendente', criado_em: iso(), pago_em: pago ? iso() : null, entregue_em: null, ...pedido },
		cliente: { email_mascarado: 'lo***@exemplo.com', ...comprador },
		roblox: { verificado: true, ...doRoblox, ...dele },
		produto: { nome: `${Number(quantidade).toLocaleString('pt-BR')} Robux${contas.length > 1 ? ` (conta ${k + 1} de ${contas.length})` : ''}`, quantidade: 1, metodo_entrega: 'plus', ...produto },
		valor: { centavos, texto: centavos === null ? null : (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), moeda: 'BRL', ...valor },
		robux: { quantidade, conta: k + 1, contas: contas.length, total_da_compra: soma('robux'), ...robux },
		...(tipo === 'ROBUX_PAYMENT_APPROVED' && {
			compra: {
				event: 'robux.purchase.approved', order_id: numero, store_order_id: id, customer: { name: comprador.nome, discord_id: comprador.discord_id },
				accounts: contas.map((x, i) => ({ roblox_user_id: x.id && Number(x.id), username: x.usuario, display_name: x.nome_exibicao, avatar_url: x.avatar_url, profile_url: x.perfil_url, robux_amount: x.robux, order_number: doPedido(i) })),
				total_robux: soma('robux'), total_price: soma('centavos') / 100, payment_method: 'PIX', purchase_date: iso(), ...inteira,
			},
		}),
		...mais,
	};
}
/** Uma compra paga, com o aviso de cada conta. `mais` vale para todos eles. */
export function compra(contas: Reg[] = [conta()], { numero, id, ...mais }: Reg = {}): CompraDoSite {
	const k = ++n;
	const c = { numero: numero ?? `ROBLOX-${String(k).padStart(4, '0')}`, id: id ?? `ord_T${k}`, contas };
	return { ...c, eventos: contas.map((_, i) => evento(c, i, 'ROBUX_PAYMENT_APPROVED', mais)) };
}
/** O mesmo aviso como ele vinha antes da Loja de Robux, sem os campos novos. */
export function deAntes({ robux, compra: inteira, roblox: { usuario, id, verificado }, ...resto }: Reg): Reg {
	return { ...resto, roblox: { usuario, id, verificado } };
}

/** O que o site tem: os avisos que esperam até o bot confirmar, e os pedidos. `sabeACompra` = acha também pelo número da compra. */
export const daLoja = { eventos: [] as Reg[], pedidos: [] as Reg[], sabeACompra: false };
/** Os avisos destas compras esperam no site. */
export const chegam = (...compras: CompraDoSite[]) => void daLoja.eventos.push(...compras.flatMap((c) => c.eventos));
Object.assign(rotas, {
	eventos: ({ limite }: any) => ({ eventos: daLoja.eventos.slice(0, Number(limite)) }),
	'eventos/confirmar'({ ids }: any) {
		daLoja.eventos = daLoja.eventos.filter((e) => !ids.includes(e.id));
		return { ok: true };
	},
	pedidos: ({ categoria }: any) => ({ pedidos: daLoja.pedidos.filter((p) => !categoria || p.categoria === categoria) }),
	pedido({ numero }: any) {
		const achados = daLoja.pedidos.filter(({ pedido: p }) => p.numero === numero || p.id_loja === numero || (daLoja.sabeACompra && p.numero.replace(/^(\w+-\d+)-\d+$/, '$1') === numero));
		if (!achados.length) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404, erro: 'nao_encontrado' });
		return { pedidos: achados };
	},
});

// ---------- O servidor ----------
/** Os ícones do bot, como ele cadastra ao ligar: sem eles, as mensagens usam emojis comuns. */
let icones = 300000000000000000n;
const cadastrarIcones = () => mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icones++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);

/** Um servidor que recebe os pedidos do site, com o canal de registros e quem pode cuidar das compras de Robux. */
export async function lojaDeRobux(id: string, { ligar = true } = {}) {
	if (icones === 300000000000000000n) await cadastrarIcones();
	const g = criarServidor(id, 'Rei dos Nitros', DONO);
	const cAdm = cargo(g, novoId(), 'Administração', 4, 0n);
	const cRobux = cargo(g, novoId(), 'Cuida dos Robux', 3, 0n);
	const pessoas = { chefe: membro(g, novoId(), [cAdm]), cuida: membro(g, novoId(), [cRobux]), comum: membro(g, novoId(), []), lorena: membro(g, cliente('Lorena').id, []) };
	mod('permissoes').salvarCargosDoTipo(id, 'admin', [cAdm.id]);
	mod('permissoes').salvarCargosDaFuncao(id, 'robux', [cRobux.id]);
	mod('registro/registro').carregarRegistro();
	const logs = podeTudo(canal(g, novoId(), 'registros', ChannelType.GuildText));
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	mod('pedidos/dados').receberNesteServidor(id);
	const compras = podeTudo(canal(g, novoId(), 'compras', ChannelType.GuildText));
	if (ligar) mod('robux/dados').mudarConfig(id, (c: any) => Object.assign(c, { ativo: true, desde: Date.now(), canalId: compras.id }));
	const [{ rodadaDosPedidos }, { rodadaDoRobux }] = [mod('pedidos/leitura'), mod('robux/canal')];
	return {
		g, cAdm, cRobux, logs, compras, ...pessoas,
		/** O tempo passa, e os dois relógios (o dos pedidos do site e o das compras) dão uma volta. */
		rodar: async (ms = 16_000) => (andar(ms), await rodadaDosPedidos(client), await rodadaDoRobux(client)),
		/** O que ficou no canal de registros. */
		registrado: async (): Promise<string> => (await esperar(20), await mod('logs/registrar')._filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p)).join('\n')),
		config: () => mod('robux/dados').lerConfig(id),
	};
}
/** Todo mundo vê o canal. */
export const abrirATodos = (c: any) => ((c.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All)), c);
/** Só o bot vê o canal, e sem uma das permissões. */
export const semPermissao = (c: any, qual: keyof typeof PermissionFlagsBits) => ((c.permissionsFor = (x: any) => new PermissionsBitField(x?.id === client.user.id ? PermissionsBitField.All & ~PermissionFlagsBits.Administrator & ~PermissionFlagsBits[qual] : 0n)), c);

/** O que uma mensagem de compra mostra. */
export function lida(m: any) {
	const c = m.p.components[0].toJSON();
	const partes: any[] = c.components;
	const secao = partes.find((x) => x.type === 9);
	const galeria = partes.find((x) => x.type === 12);
	const botoes = partes.filter((x) => x.type === 1).flatMap((x) => x.components);
	return {
		cor: c.accent_color as number | undefined, marca: c.id as number,
		texto: [...(secao?.components ?? []), ...partes.filter((x) => x.type === 10)].map((x) => x.content).join('\n') as string,
		imagem: (secao?.accessory?.media.url ?? galeria?.items[0].media.url ?? null) as string | null, onde: secao ? 'lado' : galeria ? 'grande' : null,
		botoes: botoes.map((b) => [b.label, b.url, b.style]),
		arquivo: (m.p.files?.[0]?.attachment ?? null) as Buffer | null, nome: (m.p.files?.[0]?.name ?? null) as string | null,
	};
}
