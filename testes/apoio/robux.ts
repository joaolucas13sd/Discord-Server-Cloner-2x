/* As compras de Robux nos testes: o Roblox de mentira (contas, skins e imagens), os avisos do site e um servidor pronto. */
import zlib from 'node:zlib';
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, canal, cargo, client, comoJson, criarServidor, esperar, foraDoAr, membro, novoId } from './discord';
import { andar, cliente, iso, podeTudo, rotas, site } from './site';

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
/** Um personagem de uma cor só, num fundo transparente. Cada endereço tem a sua cor. */
function png(url: string): Buffer {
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

// ---------- Os avisos do site ----------
let n = 0;
/** Uma conta do Roblox que existe, como o site manda. */
export function conta(mais: Reg = {}): Reg {
	const id = 5_000_000 + ++n;
	roblox.contas.set(String(id), { nome: `lorena_${n}`, exibicao: `Lorena ${n}` });
	return { user_id: id, usuario: `lorena_${n}`, nome_de_exibicao: `Lorena ${n}`, avatar_url: naCdn(id, 'Avatar'), headshot_url: naCdn(id, 'AvatarHeadshot'), perfil_url: `https://www.roblox.com/users/${id}/profile`, robux: 1000, valor_centavos: 4150, ...mais };
}
/** O aviso robux.purchase.approved de uma compra. */
export function aviso(contas: Reg[] = [conta()], { pedido, ...mais }: Reg = {}): Reg {
	const k = ++n;
	return { id: `rbx_${k}`, versao: 1, tipo: 'robux.purchase.approved', criado_em: iso(), teste: false, pedido: { id: `ord_T${k}`, numero: `ROBLOX-${String(k).padStart(4, '0')}`, pagamento: 'pago', metodo: 'pix', metodo_entrega: 'plus', total_centavos: contas.reduce((s, c) => s + (Number(c.valor_centavos) || 0), 0), moeda: 'BRL', aprovado_em: iso(), ...pedido }, cliente: { nome: 'Lorena', discord_id: null }, contas, ...mais };
}
/** Os avisos que esperam no site. */
export const fila = () => site.avisosDe.robux;

/** Os eventos dos Pedidos do site (os de hoje), uma conta por pedido: esperam aqui até o bot confirmar. */
export const daLoja = { eventos: [] as Reg[], pedidos: [] as Reg[] };
Object.assign(rotas, {
	eventos: ({ limite }: any) => ({ eventos: daLoja.eventos.slice(0, Number(limite)) }),
	'eventos/confirmar'({ ids }: any) {
		daLoja.eventos = daLoja.eventos.filter((e) => !ids.includes(e.id));
		return { ok: true };
	},
	pedidos: ({ categoria }: any) => ({ pedidos: daLoja.pedidos.filter((p) => !categoria || p.categoria === categoria) }),
});
export function daLojaNovo(tipo: string, { pedido, cliente: quem, roblox: dele, ...mais }: Reg = {}): Reg {
	const k = ++n;
	const pago = !tipo.endsWith('_CREATED');
	return {
		id: `rdn_${novoId()}`, versao: 1, tipo, categoria: 'robux', criado_em: iso(), teste: false,
		pedido: { numero: `ROBLOX-${String(k).padStart(4, '0')}`, id_loja: `ord_L${k}`, sequencia: 1, status: pago ? 'aguardando_entrega' : 'aguardando_pagamento', status_texto: 'x', pagamento: pago ? 'pago' : 'pendente', criado_em: iso(), pago_em: pago ? iso() : null, entregue_em: null, ...pedido },
		cliente: { nome: 'Lorena', email_mascarado: 'lo***@exemplo.com', discord_id: null, ...quem },
		roblox: { usuario: 'lorena_rbx', id: null, verificado: true, ...dele },
		produto: { nome: '1.000 Robux', quantidade: 1, metodo_entrega: 'plus' }, valor: { centavos: 4150, texto: 'R$ 41,50', moeda: 'BRL' }, ...mais,
	};
}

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
	const { rodadaDoRobux } = mod('robux/canal');
	return {
		g, cAdm, cRobux, logs, compras, ...pessoas,
		/** Passa o tempo e deixa o relógio do bot dar uma volta. */
		rodar: async (ms = 16_000) => (andar(ms), await rodadaDoRobux(client)),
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
