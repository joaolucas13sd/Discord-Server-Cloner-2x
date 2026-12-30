/**
 * Um Discord de mentira para as conferências: servidores, cargos, canais, pessoas, mensagens e cliques, com o
 * código de verdade do bot (o mesmo roteador que recebe os cliques do Discord). Nada sai para a internet, e os
 * dados ficam numa pasta só do teste (quem cria é testes/rodar.js).
 */
import path from 'node:path';
import { ChannelType, Collection, ComponentType, DiscordAPIError, Embed, MessageFlags, MessageFlagsBitField, Options, OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';

if (!process.env.DATA_DIR || process.env.DISCORD_TOKEN) {
	console.error('Rode pelo "npm test": as conferências precisam de uma pasta de dados só delas e nunca usam o token do bot.');
	process.exit(1);
}

/** Onde está o código do bot. */
export const SRC = path.join(__dirname, '..', '..', 'src');
/** O fetch do Node, para falar com um servidor deste computador. */
export const fetchDeVerdade = globalThis.fetch;
// Um pedido para a internet que o teste não previu falha aqui, em vez de sair de verdade
globalThis.fetch = (async (url: unknown) => {
	throw new Error(`o teste tentou acessar ${String(url).split('?')[0]}`);
}) as typeof fetch;

// Nenhuma pergunta ao DNS: todo nome conta como um endereço da internet
require(`${SRC}/util/baixar`)._paraTestar({ procurar: async () => [{ address: '203.0.113.7', family: 4 }] });

export const banco = require(`${SRC}/armazenamento`);
export const { tratarInteracao } = require(`${SRC}/comandos`);
export const { aoMensagemTickets } = require(`${SRC}/tickets/eventos`);
const { aoMensagemKiro } = require(`${SRC}/kiro/mencao`);

export let falhas = 0;
export let checagens = 0;
export const ok = (cond: unknown, msg: string, detalhe?: unknown) => {
	checagens++;
	if (!cond) {
		falhas++;
		console.log('  ❌', msg);
		if (detalhe !== undefined) console.log('     →', (typeof detalhe === 'string' ? detalhe : JSON.stringify(detalhe) ?? String(detalhe)).slice(0, 1500));
	}
};
export const igual = (obtido: unknown, esperado: unknown, msg: string) =>
	ok(JSON.stringify(obtido) === JSON.stringify(esperado), `${msg}: obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);
export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Limites dos componentes ----------
export function percorrer(c: any, visitar: (c: any) => void) {
	visitar(c);
	for (const filho of c.components ?? []) percorrer(filho, visitar);
	if (c.accessory) percorrer(c.accessory, visitar);
	if (c.component) percorrer(c.component, visitar);
}
export const comoJson = (p: any) => JSON.stringify((p?.components ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x)));
/** Os menus que já apareceram: o clique num deles sabe quais opções a pessoa via (como i.component no discord.js). */
const menusNaTela = new Map<string, any>();
const lembrarMenus = (p: any) => {
	for (const c of p?.components ?? []) {
		percorrer(c?.toJSON ? c.toJSON() : c, (n) => {
			if (n.type === ComponentType.StringSelect) menusNaTela.set(n.custom_id, n);
		});
	}
	return p;
};

export const vistos = new Set<string>();
export function checarPainel(nome: string, p: any, op: { emojiDoUsuario?: boolean } = {}) {
	ok(p && Array.isArray(p.components), `${nome}: sem componentes`);
	if (!p?.components) return;
	lembrarMenus(p);
	let total = 0;
	let textoTotal = 0;
	let maiorLinha = 0;
	const ids: string[] = [];
	const partes = p.components.map((x: any) => (x.toJSON ? x.toJSON() : x));
	for (const c of partes)
		percorrer(c, (n) => {
			total++;
			if (n.type === 10) textoTotal += n.content.length;
			if (n.type === 1) maiorLinha = Math.max(maiorLinha, n.components.length);
			if (n.custom_id) ids.push(n.custom_id);
		});
	ok(!partes.some((c: any) => c.accent_color === 0xffffff), `${nome}: tem uma linha branca do lado`);
	ok(total <= 40, `${nome}: ${total} componentes (máx. 40)`);
	ok(maiorLinha <= 5, `${nome}: ${maiorLinha} botões numa linha (máx. 5)`);
	ok(textoTotal <= 4000, `${nome}: ${textoTotal} caracteres (máx. 4000)`);
	ok(new Set(ids).size === ids.length, `${nome}: customIds repetidos ${ids}`);
	ok(ids.every((id) => id.length <= 100), `${nome}: customId longo`);
	const texto = comoJson(p);
	// O Discord recusa a mensagem inteira se ela cita um anexo que não foi junto
	const anexos = new Set((p.files ?? []).map((f: any) => f.name));
	const semArquivo = [...texto.matchAll(/attachment:\/\/([^"]+)/g)].map((m) => m[1]).filter((n) => !anexos.has(n));
	ok(!semArquivo.length, `${nome}: cita um anexo que não vai na mensagem: ${semArquivo}`);
	if (!op.emojiDoUsuario) ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(texto.replace(/<a?:\w+:\d+>/g, '')), `${nome}: tem emoji comum (deveria ser ícone)`);
	ok(!p.allowedMentions || JSON.stringify(p.allowedMentions.parse) === '[]', `${nome}: menções liberadas`);
	if (!vistos.has(nome)) console.log(`  ✔ ${nome}: ${total} componentes, ${textoTotal} caracteres`);
	vistos.add(nome);
}
export function checarModal(nome: string, m: any) {
	ok(!!m, `${nome}: nenhum formulário aberto`);
	if (!m) return { components: [] as any[] };
	const json = m.toJSON();
	ok(json.components.length >= 1 && json.components.length <= 5, `${nome}: ${json.components.length} campos (1 a 5)`);
	ok(json.title.length <= 45, `${nome}: título longo`);
	for (const c of json.components) {
		if (c.type === 18) {
			ok(c.label.length <= 45, `${nome}: rótulo "${c.label}" passa de 45`);
			ok(!c.description || c.description.length <= 100, `${nome}: descrição longa`);
		}
	}
	if (!vistos.has(nome)) console.log(`  ✔ ${nome}: ${json.components.length} campos`);
	vistos.add(nome);
	return json;
}

// ---------- Discord de mentira ----------
export let proximoId = 700000000000000000n;
export const novoId = () => String(++proximoId);
export const BOT_ID = '600000000000000001';
export const DONO = '600000000000000002';
export const OUTRO = '600000000000000003';

export const dms: { para: string; p: any }[] = [];
export const webhooksEnviados: { canal: string; o: any; id: string }[] = [];
export const registro: string[] = [];
export const usuarios = new Map<string, any>();
export function usuario(id: string, nome: string, extra: any = {}) {
	const u: any = {
		id,
		username: nome.toLowerCase(),
		globalName: nome,
		displayName: nome,
		tag: `${nome.toLowerCase()}#0`,
		bot: false,
		displayAvatarURL: () => `https://cdn.discordapp.com/avatars/${id}/novo.png`,
		toString: () => `<@${id}>`,
		send: async (p: any) => {
			dms.push({ para: id, p });
			return { id: novoId() };
		},
		...extra,
	};
	usuarios.set(id, u);
	return u;
}
usuario(DONO, 'Dono');
usuario(OUTRO, 'Outro');
usuario('600000000000000010', 'Cliente Discord Um');
usuario('600000000000000011', 'Cliente Dois');

export const client: any = {
	user: { id: BOT_ID, username: 'BotTeste', tag: 'BotTeste#0' },
	application: { id: BOT_ID, owner: { id: DONO } },
	guilds: { cache: new Collection<string, any>() },
	users: {
		fetch: async (id: string) => {
			const u = usuarios.get(id);
			if (!u) throw new Error('Unknown User');
			return u;
		},
	},
	rest: {
		delete: async (rota = '') => {
			const [, canal, mensagem] = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(rota) ?? [];
			const lista = [...client.guilds.cache.values()].map((g) => g.channels.cache.get(canal)).find(Boolean)?.mensagens;
			const n = lista?.findIndex((m: any) => m.id === mensagem) ?? -1;
			if (n >= 0) lista.splice(n, 1);
		},
		post: async (rota = '', { body }: any = {}) => {
			const id = /^\/channels\/(\d+)\/messages$/.exec(rota)?.[1];
			const c = id && [...client.guilds.cache.values()].map((g) => g.channels.cache.get(id)).find(Boolean);
			if (!c || !(body instanceof FormData)) return {};
			// Como no Discord: os arquivos ganham um endereço, e a mensagem passa a mostrar ele
			const { attachments = [], ...p } = JSON.parse(String(body.get('payload_json')));
			const files = await Promise.all(attachments.map(async (a: any) => ({ name: a.filename, conteudo: Buffer.from(await (body.get(`files[${a.id}]`) as Blob).arrayBuffer()) })));
			const pronto = JSON.parse(JSON.stringify(p).replace(/attachment:\/\/([^"]+)/g, (_t, nome) => `https://cdn.discordapp.com/attachments/1/2/${nome}`));
			return c.send({ ...pronto, files });
		},
		patch: async (rota: string, { body }: any = {}) => {
			const id = /^\/channels\/(\d+)$/.exec(rota)?.[1];
			if (id) await [...client.guilds.cache.values()].map((g) => g.channels.cache.get(id)).find(Boolean).pelaApi(body);
		},
	},
	emojis: { cache: new Collection() },
	options: Options.createDefault(),
	ws: { ping: 42 },
};

/** Uma falha combinada no teste: um erro (sempre) ou uma função que decide a cada vez (ela recebe a mensagem). */
type Falha = Error | ((p?: any) => Error | undefined | void) | undefined;
const talvezFalhar = (f: Falha, p?: any) => {
	const erro = typeof f === 'function' ? f(p) : f;
	if (erro) throw erro;
};
/** Falha nas primeiras `vezes` e depois funciona. */
export const falharVezes = (vezes: number, erro: () => Error) => () => (vezes-- > 0 ? erro() : undefined);

const DE_TOPICO = new Set([ChannelType.PublicThread, ChannelType.AnnouncementThread]);
export const TIPOS_DE_TEXTO = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ...DE_TOPICO]);

/**
 * O que a pessoa (ou o cargo) pode num canal, pelas regras do Discord: quem administra pode tudo; senão, as permissões dos
 * cargos, as mudanças do canal para @everyone, as dos cargos dela e, por último, as dela. Sem ver o canal, não pode nada.
 */
export function permissoesNoCanal(c: any, quem: any): PermissionsBitField {
	// Um tópico tem as permissões do canal dele
	if (DE_TOPICO.has(c.type)) return c.parent ? permissoesNoCanal(c.parent, quem) : new PermissionsBitField(0n);
	const g = c.guild;
	const alvo = typeof quem === 'string' ? (g.members.cache.get(quem) ?? g.roles.cache.get(quem)) : quem;
	if (!alvo) return new PermissionsBitField(0n);
	const cargos: any[] = alvo.roles ? [...alvo.roles.cache.values()] : [alvo];
	const todos = g.roles.cache.get(g.id);
	let bits: bigint = [todos, ...cargos].reduce((n, r) => n | r.permissions.bitfield, 0n);
	if (alvo.id === g.ownerId || bits & PermissionFlagsBits.Administrator) return new PermissionsBitField(PermissionsBitField.All);
	const mudar = (tirar: bigint, dar: bigint) => (bits = (bits & ~tirar) | dar);
	const do_ = (id: string) => c.permissionOverwrites.cache.get(id);
	const aplicar = (lista: any[]) => mudar(lista.reduce((n, o) => n | o.deny.bitfield, 0n), lista.reduce((n, o) => n | o.allow.bitfield, 0n));
	aplicar([do_(g.id)].filter(Boolean));
	aplicar(cargos.filter((r) => r.id !== g.id).map((r) => do_(r.id)).filter(Boolean));
	if (alvo.roles) aplicar([do_(alvo.id)].filter(Boolean));
	return new PermissionsBitField(bits & PermissionFlagsBits.ViewChannel ? bits : 0n);
}

/** Com `permissoesReais`, o Discord recusa (50013) o que o bot não pode fazer, e também dar ou tirar num canal uma permissão que ele mesmo não tem. */
function exigirDoBot(g: any, precisa: bigint, mudancas: any[] = []) {
	if (!g.permissoesReais) return;
	const tenho: PermissionsBitField = g.members.me.permissions;
	const dosCanais = mudancas.map((ow) => new PermissionsBitField(ow.allow ?? 0n).bitfield | new PermissionsBitField(ow.deny ?? 0n).bitfield);
	if (![precisa, ...dosCanais].every((bits) => tenho.has(bits))) throw new DiscordAPIError({ code: 50013, message: 'Missing Permissions' }, 50013, 403, 'POST', '/x', {});
}

/** O Discord não deixa uma categoria passar de 50 canais. */
function exigirVaga(g: any, pai: string | null | undefined) {
	const nela = g.channels.cache.filter((x: any) => (x.mudando !== undefined ? x.mudando : x.parentId) === pai).size;
	if (pai && nela >= 50) throw new DiscordAPIError({ code: 50035, message: 'Maximum number of channels in category reached (50)' }, 50035, 400, 'PATCH', '/channels', {});
}

/** `permissoesReais`: os canais calculam o que cada pessoa e cargo pode (sem isto, todos podem tudo), e o dono pode tudo no servidor. */
export function criarServidor(id: string, nome: string, donoId: string, op: { features?: string[]; criadoHa?: number; botAdmin?: boolean; permissoesReais?: boolean } = {}) {
	const roles = new Collection<string, any>();
	const canais = new Collection<string, any>();
	const membros = new Collection<string, any>();
	const g: any = {
		id,
		name: nome,
		ownerId: donoId,
		client,
		available: true,
		features: op.features ?? [],
		createdTimestamp: Date.now() - (op.criadoHa ?? 400 * 86_400_000),
		maximumBitrate: 96_000,
		verificationLevel: 2,
		defaultMessageNotifications: 1,
		explicitContentFilter: 2,
		afkChannelId: null,
		afkTimeout: 300,
		systemChannelId: null,
		rulesChannelId: null,
		description: null,
		premiumSubscriptionCount: 0,
		memberCount: 10,
		permissoesReais: !!op.permissoesReais,
		emojis: { cache: new Collection<string, any>(), fetch: async () => new Collection<string, any>() },
		invites: { cache: new Collection<string, any>(), fetch: async () => new Collection<string, any>() },
		icone: null as string | null,
		edicoes: [] as any[],
		posicoes: [] as any[],
		auditoria: [] as any[],
		iconURL: () => (g.icone ? `https://cdn.discordapp.com/icons/${id}/${g.icone}.png` : null),
		setName: async (n: string) => {
			g.name = n;
			registro.push(`${id}: nome ${n}`);
		},
		setIcon: async (arquivo: string) => {
			g.icone = 'restaurado';
			registro.push(`${id}: ícone ${path.basename(arquivo)}`);
		},
		edit: async (o: any) => {
			g.edicoes.push(o);
		},
		fetchAuditLogs: async (o: any) => ({ entries: new Collection(g.auditoria.filter((e: any) => e.action === o.type).map((e: any, k: number) => [String(k), e])) }),
		roles: {
			cache: roles,
			get everyone() {
				return roles.get(id);
			},
			fetch: async () => roles,
			create: async (o: any) => {
				for (const r of roles.values()) if (r.id !== id) r.position++;
				const r = cargo(g, novoId(), o.name, 1, BigInt(o.permissions ?? 0n), false, o);
				registro.push(`${id}: cargo ${o.name}`);
				return r;
			},
			setPositions: async (lista: any[]) => {
				g.posicoes.push(lista);
				if (lista.some((p) => !roles.has(p.role))) throw new DiscordAPIError({ code: 10011, message: 'Unknown Role' }, 10011, 404, 'PATCH', '/roles', {});
				for (const p of lista) {
					const r = roles.get(p.role);
					if (r) r.position = p.position;
				}
			},
		},
		channels: {
			cache: canais,
			fetch: async (cid?: string) => {
				if (typeof cid !== 'string') return canais;
				const c = canais.get(cid);
				if (!c) throw new DiscordAPIError({ code: 10003, message: 'Unknown Channel' }, 10003, 404, 'GET', '/x', {});
				return c;
			},
			create: async (o: any) => {
				if (g.demorarCriacao) await esperar(g.demorarCriacao);
				talvezFalhar(g.falharCriacao, o);
				exigirDoBot(g, PermissionFlagsBits.ManageChannels, o.permissionOverwrites);
				exigirVaga(g, o.parent);
				const comunidade = g.features.includes('COMMUNITY');
				if (!comunidade && [ChannelType.GuildAnnouncement, ChannelType.GuildStageVoice].includes(o.type)) {
					throw new DiscordAPIError({ code: 50035, message: 'Invalid Form Body' }, 50035, 400, 'POST', '/channels', {});
				}
				if (o.permissionOverwrites?.some((x: any) => x.type === OverwriteType.Member && !membros.has(x.id))) {
					throw new DiscordAPIError({ code: 50035, message: 'Invalid Form Body (member)' }, 50035, 400, 'POST', '/channels', {});
				}
				const c = canal(g, novoId(), o.name, o.type ?? ChannelType.GuildText, { parentId: o.parent ?? null, opcoes: o });
				for (const ow of o.permissionOverwrites ?? []) c.permissionOverwrites.cache.set(ow.id, { id: ow.id, type: ow.type, allow: new PermissionsBitField(ow.allow), deny: new PermissionsBitField(ow.deny) });
				registro.push(`${id}: canal ${o.name} (${o.type})`);
				return c;
			},
			setPositions: async (lista: any[]) => {
				for (const p of lista) canais.get(p.channel).rawPosition = p.position;
			},
		},
		webhooks: [] as any[],
		fetchWebhooks: async () => new Collection(g.webhooks.map((w: any) => [w.id, w])),
		members: {
			cache: membros,
			get me() {
				return membros.get(BOT_ID);
			},
			fetch: async (mid?: any) => {
				if (typeof mid === 'string') return membros.get(mid);
				const quais = mid?.user;
				if (Array.isArray(quais)) return membros.filter((m: any) => quais.includes(m.id));
				if (typeof quais !== 'string') return membros;
				talvezFalhar(g.falharMembro, quais);
				const m = membros.get(quais);
				if (!m) throw new DiscordAPIError({ code: 10007, message: 'Unknown Member' }, 10007, 404, 'GET', '/x', {});
				return m;
			},
			/** Como no Discord: pelo começo do nome de usuário ou do apelido. */
			search: async ({ query, limit = 1 }: { query: string; limit?: number }) => {
				const comeca = (n: string | null | undefined) => !!n?.toLowerCase().startsWith(query.toLowerCase());
				const achados = [...membros.values()].filter((m: any) => comeca(m.user.username) || comeca(m.user.globalName) || comeca(m.displayName));
				return new Collection(achados.slice(0, limit).map((m: any) => [m.id, m]));
			},
		},
	};
	cargo(g, id, '@everyone', 0, PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages);
	const cargoBot = cargo(g, novoId(), 'BotTeste', 50, op.botAdmin === false ? PermissionFlagsBits.ManageChannels | PermissionFlagsBits.ManageRoles : PermissionFlagsBits.Administrator, true, { tags: { botId: BOT_ID } });
	membro(g, BOT_ID, [cargoBot], { bot: true, botRole: cargoBot });
	membro(g, donoId, []);
	client.guilds.cache.set(id, g);
	return g;
}

export function cargo(g: any, id: string, nome: string, posicao: number, bits: bigint, managed = false, extra: any = {}) {
	const r: any = {
		id,
		name: nome,
		position: posicao,
		managed,
		hoist: !!extra.hoist,
		mentionable: !!extra.mentionable,
		unicodeEmoji: extra.unicodeEmoji ?? null,
		color: extra.colors?.primaryColor ?? extra.color ?? 0,
		colors: { primaryColor: extra.colors?.primaryColor ?? extra.color ?? 0, secondaryColor: extra.colors?.secondaryColor ?? null, tertiaryColor: extra.colors?.tertiaryColor ?? null },
		permissions: new PermissionsBitField(bits),
		members: new Collection(),
		criadoCom: extra,
		tags: extra.tags ?? null,
		toString: () => `<@&${id}>`,
		comparePositionTo(o: any) {
			return this.position - o.position;
		},
		createdTimestamp: Date.now(),
		setPermissions: async (b: bigint) => {
			r.permissions = new PermissionsBitField(b);
		},
		edit: async (o: any) => {
			if (o.name !== undefined) r.name = o.name;
			if (o.permissions !== undefined) r.permissions = new PermissionsBitField(o.permissions);
			if (o.hoist !== undefined) r.hoist = o.hoist;
			if (o.mentionable !== undefined) r.mentionable = o.mentionable;
			if (o.colors) [r.color, r.colors] = [o.colors.primaryColor, { primaryColor: o.colors.primaryColor, secondaryColor: o.colors.secondaryColor ?? null, tertiaryColor: o.colors.tertiaryColor ?? null }];
			return r;
		},
		/** Como no Discord: as permissões do cargo saem de todos os canais. */
		delete: async () => {
			g.roles.cache.delete(id);
			for (const c of g.channels.cache.values()) c.permissionOverwrites?.cache.delete(id);
		},
	};
	g.roles.cache.set(id, r);
	return r;
}

export function membro(g: any, id: string, roles: any[], extra: any = {}) {
	const u = usuarios.get(id) ?? usuario(id, `Pessoa${id.slice(-3)}`, extra.bot ? { bot: true } : {});
	const cache = new Collection<string, any>([[g.id, g.roles.cache.get(g.id)], ...roles.map((r) => [r.id, r] as [string, any])]);
	const m: any = {
		id,
		guild: g,
		client,
		user: u,
		displayName: u.displayName,
		displayAvatarURL: () => u.displayAvatarURL(),
		roles: {
			cache,
			botRole: extra.botRole ?? null,
			add: async (r: any) => {
				const novo = g.roles.cache.get(r.id ?? r);
				cache.set(novo.id, novo);
				novo.members.set(id, m);
				return m;
			},
			remove: async (r: any) => {
				g.roles.cache.get(r.id ?? r)?.members.delete(id);
				cache.delete(r.id ?? r);
				return m;
			},
			get highest() {
				return [...cache.values()].sort((a, b) => b.position - a.position)[0];
			},
		},
		get permissions() {
			if (g.permissoesReais && id === g.ownerId) return new PermissionsBitField(PermissionsBitField.All);
			return new PermissionsBitField([...cache.values()].reduce((n, r) => n | r.permissions.bitfield, 0n));
		},
		toString: () => `<@${id}>`,
	};
	for (const r of roles) r.members.set(id, m);
	g.members.cache.set(id, m);
	return m;
}

export function mensagem(c: any, autor: any, texto: string, op: { imagens?: { nome: string; url: string; tamanho?: number }[]; webhook?: boolean; bot?: boolean; em?: number } = {}) {
	const m: any = {
		id: novoId(),
		channelId: c.id,
		content: texto,
		system: false,
		webhookId: op.webhook ? '500000000000000001' : null,
		createdTimestamp: op.em ?? Date.now(),
		author: {
			id: op.webhook ? '500000000000000001' : autor.id,
			bot: !!op.bot || !!op.webhook,
			username: autor.username ?? autor.displayName,
			displayName: autor.displayName,
			displayAvatarURL: () => (op.webhook ? `https://cdn.discordapp.com/avatars/500000000000000001/hook.png` : `https://cdn.discordapp.com/avatars/${autor.id}/velho.png`),
		},
		member: null,
		attachments: new Collection((op.imagens ?? []).map((a, k) => [String(k), { name: a.nome, url: a.url, size: a.tamanho ?? 100, contentType: a.nome.endsWith('.png') ? 'image/png' : 'image/jpeg' }])),
	};
	return m;
}

export function canal(g: any, id: string, nome: string, tipo: number, op: { parentId?: string | null; opcoes?: any; posicao?: number } = {}) {
	const o = op.opcoes ?? {};
	const mensagens: any[] = [];
	/** Como no discord.js: enquanto o Discord segura uma troca de nome (`travarNome`), as outras edições do canal feitas por ele esperam junto. */
	const presas: (() => void)[] = [];
	let travado = false;
	const vez = async (nome = false) => {
		if (presas.length || (nome && travado)) await new Promise<void>((r) => presas.push(r));
	};
	const podeMover = (pai: string | null) => {
		exigirDoBot(g, PermissionFlagsBits.ManageChannels);
		exigirVaga(g, pai);
	};
	const mover = (pai: string | null, travar: boolean) => {
		c.parentId = pai;
		if (!travar || !c.parent) return;
		c.permissionOverwrites.cache.clear();
		for (const [quem, ow] of c.parent.permissionOverwrites.cache) c.permissionOverwrites.cache.set(quem, { ...ow });
	};
	const c: any = {
		get travarNome() {
			return travado;
		},
		set travarNome(v: boolean) {
			travado = v;
			if (!v) for (const seguir of presas.splice(0)) seguir();
		},
		/** Uma edição mandada direto para a API do Discord: o aviso que muda o canal no discord.js chega um instante depois da resposta. */
		pelaApi: async ({ name, parent_id: pai, lock_permissions }: any) => {
			if (name !== undefined || pai === undefined) throw new Error('por aqui, o Discord de mentira só muda a categoria');
			await esperar(2);
			podeMover(pai);
			c.mudando = pai;
			setTimeout(() => {
				if (c.mudando === pai) delete c.mudando;
				mover(pai, lock_permissions !== false);
			}, 5).unref();
		},
		id,
		name: nome,
		type: tipo,
		guild: g,
		guildId: g.id,
		client,
		rawPosition: op.posicao ?? g.channels.cache.filter((x: any) => x.type === tipo).size,
		parentId: op.parentId ?? null,
		get parent() {
			return (c.parentId && g.channels.cache.get(c.parentId)) || null;
		},
		topic: o.topic ?? null,
		nsfw: !!o.nsfw,
		rateLimitPerUser: o.rateLimitPerUser ?? 0,
		bitrate: o.bitrate ?? (tipo === ChannelType.GuildVoice ? 64000 : undefined),
		userLimit: o.userLimit ?? (tipo === ChannelType.GuildVoice ? 0 : undefined),
		rtcRegion: o.rtcRegion ?? null,
		availableTags: (o.availableTags ?? []).map((t: any) => ({ name: t.name, moderated: !!t.moderated, emoji: t.emoji ?? null })),
		defaultReactionEmoji: o.defaultReactionEmoji ?? null,
		defaultSortOrder: o.defaultSortOrder ?? null,
		defaultForumLayout: o.defaultForumLayout ?? 0,
		opcoesDeCriacao: o,
		mensagens,
		posts: [] as any[],
		permissionOverwrites: {
			cache: new Collection<string, any>(),
			edit: async (alvo: any, mudar: Record<string, boolean | null>, o: any = {}) => {
				talvezFalhar(c.falharPermissao);
				const quem = alvo.id ?? alvo;
				const antes = c.permissionOverwrites.cache.get(quem);
				const allow = new PermissionsBitField(antes?.allow ?? 0n);
				const deny = new PermissionsBitField(antes?.deny ?? 0n);
				for (const [nome, valor] of Object.entries(mudar) as [any, boolean | null][]) {
					allow.remove(nome);
					deny.remove(nome);
					if (valor !== null) (valor ? allow : deny).add(nome);
				}
				exigirDoBot(g, PermissionFlagsBits.ManageRoles, [{ allow: Object.keys(mudar) as any }]);
				c.permissionOverwrites.cache.set(quem, { id: quem, type: o.type ?? antes?.type, allow, deny });
			},
			delete: async (alvo: string) => {
				exigirDoBot(g, PermissionFlagsBits.ManageRoles);
				if (!c.permissionOverwrites.cache.delete(alvo)) throw new DiscordAPIError({ code: 10009, message: 'Unknown Overwrite' }, 10009, 404, 'DELETE', '/x', {});
			},
		},
		setName: async (n: string) => {
			await vez(true);
			exigirDoBot(g, PermissionFlagsBits.ManageChannels);
			c.name = n;
			return c;
		},
		/** Como no Discord: sem `lockPermissions: false`, o canal fica com as permissões da categoria. */
		setParent: async (pid: string | null, { lockPermissions = true }: { lockPermissions?: boolean } = {}) => {
			await vez();
			podeMover(pid);
			mover(pid, lockPermissions);
			return c;
		},
		createdTimestamp: Date.now(),
		edit: async (o: any) => {
			await vez(o.name !== undefined);
			for (const k of ['name', 'topic', 'nsfw', 'rateLimitPerUser', 'bitrate', 'userLimit', 'rtcRegion', 'availableTags', 'defaultReactionEmoji', 'defaultSortOrder', 'defaultForumLayout']) if (o[k] !== undefined) c[k] = o[k];
			if (o.permissionOverwrites) {
				c.permissionOverwrites.cache.clear();
				for (const ow of o.permissionOverwrites) c.permissionOverwrites.cache.set(ow.id, { id: ow.id, type: ow.type, allow: new PermissionsBitField(ow.allow), deny: new PermissionsBitField(ow.deny) });
			}
			return c;
		},
		sendTyping: async () => {
			c.digitando = (c.digitando ?? 0) + 1;
		},
		get children() {
			return { cache: g.channels.cache.filter((x: any) => x.parentId === id) };
		},
		isThread: () => DE_TOPICO.has(tipo),
		isVoiceBased: () => tipo === ChannelType.GuildVoice,
		archived: false,
		locked: false,
		setArchived: async (v: boolean) => {
			c.archived = v;
			return c;
		},
		isDMBased: () => false,
		isTextBased: () => TIPOS_DE_TEXTO.has(tipo),
		toString: () => `<#${id}>`,
		permissionsFor: (quem: any) => (g.permissoesReais ? permissoesNoCanal(c, quem) : new PermissionsBitField(PermissionsBitField.All)),
		delete: async () => {
			talvezFalhar(c.falharApagar);
			exigirDoBot(g, PermissionFlagsBits.ManageChannels);
			g.channels.cache.delete(id);
			// Como no Discord: os canais de uma categoria apagada ficam soltos
			for (const x of g.channels.cache.values()) if (x.parentId === id) x.parentId = null;
			registro.push(`${g.id}: apagou ${nome}`);
		},
		lastMessageId: null as string | null,
		send: async (p: any) => {
			if (c.demorarEnvio) await esperar(c.demorarEnvio);
			talvezFalhar(c.falharEnvio, p);
			const m: any = mensagemDoBot(c, p);
			m.delete = async () => c.messages.delete(m.id);
			m.startThread = async (o: any) => {
				if (c.falharTopico) throw c.falharTopico;
				const t = topico(g, c, m, o);
				m.topico = t;
				return t;
			};
			mensagens.push(m);
			c.lastMessageId = m.id;
			return m;
		},
		messages: {
			fetch: async (q: any) => {
				talvezFalhar(c.falharLeitura);
				if (typeof q === 'string') {
					const m = mensagens.find((x) => x.id === q);
					if (!m) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'GET', '/x', {});
					return m;
				}
				if (q?.message) {
					const m = mensagens.find((x) => x.id === q.message);
					if (!m) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'GET', '/x', {});
					return m;
				}
				const ordenadas = [...mensagens].filter((m) => m.author).sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
				const depois = q?.before ? ordenadas.filter((m) => BigInt(m.id) < BigInt(q.before)) : ordenadas;
				return new Collection(depois.slice(0, q?.limit ?? 50).map((m) => [m.id, m]));
			},
			edit: async (mid: string, p: any) => {
				talvezFalhar(c.falharEdicao, p);
				if (c.archived) throw new DiscordAPIError({ code: 50083, message: 'Thread is archived' }, 50083, 400, 'PATCH', '/x', {});
				const m = mensagens.find((x) => x.id === mid);
				if (!m) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'PATCH', '/x', {});
				if (c.falharEdicaoSemArquivo && !p.files) {
					c.falharEdicaoSemArquivo--;
					throw new DiscordAPIError({ code: 50035, message: 'Invalid Form Body' }, 50035, 400, 'PATCH', '/x', {});
				}
				m.p = { ...m.p, ...p };
				if (p.components) m.components = recebidos(p.components);
				if (p.content !== undefined) m.content = p.content;
				m.editada = (m.editada ?? 0) + 1;
				m.editedTimestamp = Date.now();
				return m;
			},
			delete: async (mid: string) => {
				const k = mensagens.findIndex((x) => x.id === mid);
				if (k < 0) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'DELETE', '/x', {});
				mensagens.splice(k, 1);
			},
		},
		createWebhook: async (wo: any) => {
			const hook = {
				id: novoId(),
				name: wo.name,
				channelId: id,
				applicationId: BOT_ID,
				isIncoming: () => true,
				send: async (so: any) => {
					// A mensagem aparece no canal como as de webhook (ou como um post novo, no fórum)
					const m = mensagem(c, { id: '500000000000000001', displayName: so.username }, so.content ?? '', { webhook: true });
					if (so.threadName) c.posts.push({ id: m.id, name: so.threadName, arquivado: false, fetchStarterMessage: async () => m });
					else c.mensagens.push(m);
					webhooksEnviados.push({ canal: id, o: so, id: m.id });
					return { id: m.id };
				},
				delete: async () => {
					g.webhooks = g.webhooks.filter((w: any) => w !== hook);
					registro.push(`${g.id}: webhook apagado em ${nome}`);
				},
			};
			g.webhooks.push(hook);
			return hook;
		},
		threads: {
			fetchActive: async () => ({ threads: new Collection(c.posts.filter((p: any) => !p.arquivado).map((p: any) => [p.id, p])) }),
			fetchArchived: async () => ({ threads: new Collection(c.posts.filter((p: any) => p.arquivado).map((p: any) => [p.id, p])), hasMore: false }),
			/** Um tópico novo. No fórum, ele nasce com a primeira mensagem. */
			create: async (o: any) => {
				talvezFalhar(c.falharTopico, o);
				if ((tipo === ChannelType.GuildForum) !== !!o.message) throw new DiscordAPIError({ code: 50035, message: 'Invalid Form Body' }, 50035, 400, 'POST', '/threads', {});
				const t = canal(g, novoId(), o.name, o.type ?? ChannelType.PublicThread, { parentId: id });
				Object.defineProperty(t, 'arquivado', { get: () => t.archived });
				c.posts.push(t);
				if (o.message) await t.send(o.message);
				return t;
			},
		},
	};
	g.channels.cache.set(id, c);
	return c;
}

// ---------- Interações de mentira ----------
export type Tipo = 'botao' | 'lista' | 'modal' | 'comando' | 'canais' | 'cargos' | 'usuarios';
export function campos(valores: Record<string, any>) {
	const colecao = (lista: any[] | undefined) => (lista ? new Collection(lista.map((x: any) => [x.id, x])) : null);
	return {
		fields: new Map(Object.entries(valores)),
		getTextInputValue: (id: string) => valores[id] ?? '',
		getStringSelectValues: (id: string) => valores[id] ?? [],
		getSelectedChannels: (id: string) => colecao(valores[id]),
		getSelectedRoles: (id: string) => colecao(valores[id]),
		getSelectedUsers: (id: string) => colecao(valores[id]),
		getUploadedFiles: (id: string) => colecao(valores[id]),
		getCheckbox: (id: string) => {
			if (!(id in valores)) throw new Error(`sem o campo ${id}`);
			return !!valores[id];
		},
	};
}
export const errosNoConsole: string[] = [];
const erroOriginal = console.error;
console.error = (...a: any[]) => {
	errosNoConsole.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));
	erroOriginal(...a);
};
export async function clicar(
	g: any,
	tipo: Tipo,
	customId: string,
	quem: any,
	op: {
		values?: string[];
		campos?: Record<string, any>;
		channelId?: string;
		commandName?: string;
		/** As opções do comando, pelo nome (uma pessoa é o membro dela). */
		opcoes?: Record<string, any>;
		usuarios?: any[];
		efemera?: boolean;
		mensagem?: any;
		/** O ID da mensagem do clique (com `efemera`, a que só a pessoa vê). */
		mensagemId?: string;
		dm?: boolean;
		/** As permissões da pessoa no canal do clique (sem isto, as mesmas do servidor). */
		permissoes?: any;
		/** O que o Discord responde quando o bot tenta responder. */
		recusa?: Error;
		/** Este clique pode deixar um erro no console. */
		comErro?: boolean;
	} = {},
) {
	const responder = () => {
		if (op.recusa) throw op.recusa;
	};
	const r: any = { atualizacoes: [], modais: [], respostas: [], edicoes: [], followUps: [], edicoesDaMensagem: [] };
	const i: any = {
		customId,
		...(op.commandName ? { commandName: op.commandName } : {}),
		options: { getString: (n: string) => op.opcoes?.[n] ?? null, getAttachment: (n: string) => op.opcoes?.[n] ?? null, getUser: (n: string) => op.opcoes?.[n]?.user ?? null, getInteger: (n: string) => op.opcoes?.[n] ?? null, getBoolean: (n: string) => op.opcoes?.[n] ?? null, getSubcommand: () => op.opcoes?.sub ?? null, getFocused: () => op.opcoes?.foco ?? '' },
		guild: op.dm ? null : g,
		guildId: op.dm ? null : g.id,
		channelId: op.channelId ?? null,
		member: op.dm ? null : quem,
		memberPermissions: op.dm ? null : (op.permissoes ?? quem.permissions),
		applicationId: BOT_ID,
		user: quem.user,
		client,
		values: op.values ?? [],
		component: menusNaTela.get(customId) ?? { options: (op.values ?? []).map((value) => ({ value })) },
		deferred: false,
		replied: false,
		message: op.mensagem ?? { id: op.mensagemId ?? novoId(), flags: new MessageFlagsBitField(op.efemera ? MessageFlags.Ephemeral : 0), edit: async (p: any) => r.edicoesDaMensagem.push(p) },
		inCachedGuild: () => !op.dm,
		inGuild: () => !op.dm,
		isAutocomplete: () => false,
		isChatInputCommand: () => tipo === 'comando',
		isButton: () => tipo === 'botao',
		isStringSelectMenu: () => tipo === 'lista',
		isChannelSelectMenu: () => tipo === 'canais',
		isRoleSelectMenu: () => tipo === 'cargos',
		isUserSelectMenu: () => tipo === 'usuarios',
		users: new Collection((op.usuarios ?? []).map((u: any) => [u.id, u.user ?? u])),
		members: new Collection((op.usuarios ?? []).filter((u: any) => u.user).map((u: any) => [u.id, u])),
		isModalSubmit: () => tipo === 'modal',
		isMessageComponent: () => tipo !== 'modal' && tipo !== 'comando',
		isAnySelectMenu: () => ['lista', 'canais', 'cargos', 'usuarios'].includes(tipo),
		isCommand: () => tipo === 'comando',
		isFromMessage: () => tipo === 'modal',
		isRepliable: () => true,
		update: async (p: any) => {
			responder();
			r.atualizacoes.push(lembrarMenus(p));
			i.replied = true;
		},
		showModal: async (m: any) => r.modais.push(m),
		reply: async (p: any) => {
			responder();
			r.respostas.push(lembrarMenus(p));
			i.replied = true;
		},
		deferUpdate: async () => {
			responder();
			i.deferred = true;
		},
		deferReply: async (o?: any) => {
			i.deferred = true;
			r.adiado = o ?? {};
		},
		// A resposta: a própria mensagem do clique, se ela já era só da pessoa, ou a que o bot mandou agora
		editReply: async (p: any) => {
			r.edicoes.push(lembrarMenus(p));
			return { id: r.respostaId };
		},
		followUp: async (p: any) => r.followUps.push(lembrarMenus(p)),
		fields: campos(op.campos ?? {}),
	};
	r.respostaId = i.message.flags.has(MessageFlags.Ephemeral) ? i.message.id : novoId();
	const antes = errosNoConsole.length;
	await tratarInteracao(i);
	r.erro = errosNoConsole.slice(antes).join(' | ');
	if (op.comErro) errosNoConsole.length = antes;
	else ok(!r.erro, `${customId}: erro no console: ${r.erro}`);
	r.ultimo = r.edicoes.at(-1) ?? r.atualizacoes.at(-1) ?? r.respostas.at(-1) ?? r.followUps.at(-1);
	r.modal = r.modais.at(-1);
	r.texto = comoJson(r.ultimo);
	return r;
}


/** Um tópico aberto numa mensagem (fica no cache do servidor, como no discord.js). */
export function topico(g: any, pai: any, inicial: any, o: any) {
	const t: any = {
		id: novoId(),
		name: o.name,
		autoArchiveDuration: o.autoArchiveDuration,
		parentId: pai.id,
		inicial: inicial.id,
		guild: g,
		mensagens: [] as any[],
		isThread: () => true,
		toString: () => `<#${t.id}>`,
		send: async (p: any) => {
			if (t.falharEnvio) throw t.falharEnvio;
			const m = { id: novoId(), p };
			t.mensagens.push(m);
			return m;
		},
	};
	g.channels.cache.set(t.id, t);
	return t;
}


/** A mensagem que o bot mandou (como o discord.js devolve). */
// Não vem no índice do discord.js, mas é como ele lê cada mensagem
const { createComponent } = require(path.join(path.dirname(require.resolve('discord.js')), 'util/Components.js'));
/** Os componentes como o Discord devolve numa mensagem (e não como o bot monta). */
const recebidos = (componentes: any[] = []): any[] => componentes.map((x) => createComponent(typeof x.toJSON === 'function' ? x.toJSON() : x));

export function mensagemDoBot(c: any, p: any) {
	const id = novoId();
	const m: any = {
		id,
		p,
		url: `https://discord.com/channels/${c.guild.id}/${c.id}/${id}`,
		channelId: c.id,
		guildId: c.guild.id,
		content: p.content ?? '',
		flags: new MessageFlagsBitField(p.flags ?? 0),
		components: recebidos(p.components),
		embeds: (p.embeds ?? []).map((e: any) => new (Embed as any)(typeof e.toJSON === 'function' ? e.toJSON() : e)),
		attachments: new Collection((p.files ?? []).map((f: any, k: number) => [String(k), { name: f.name, url: `https://cdn.discordapp.com/attachments/1/2/${f.name}`, size: 100, contentType: 'text/html' }])),
		author: { id: BOT_ID, bot: true, username: 'botteste', displayName: 'BotTeste', displayAvatarURL: () => `https://cdn.discordapp.com/avatars/${BOT_ID}/bot.png` },
		get member() {
			return c.guild.members.cache.get(BOT_ID) ?? null;
		},
		system: false,
		webhookId: null,
		createdTimestamp: Date.now(),
		editedTimestamp: null,
		mentions: { users: new Collection(), members: new Collection() },
		reference: p.reply?.messageReference ? { messageId: typeof p.reply.messageReference === 'string' ? p.reply.messageReference : p.reply.messageReference.id } : null,
		fetchReference: async () => {
			const ref = c.mensagens.find((x: any) => x.id === m.reference?.messageId);
			if (!ref) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'GET', '/x', {});
			return ref;
		},
		edit: async (q: any) => {
			m.p = { ...m.p, ...q };
			if (q.components) m.components = recebidos(q.components);
			m.editada = (m.editada ?? 0) + 1;
			m.editedTimestamp = Date.now();
			return m;
		},
	};
	return m;
}

/** Alguém escreve no canal: a mensagem entra no canal e o evento MessageCreate roda, na ordem do bot (tickets e Kiro). */
export async function escrever(c: any, quem: any, texto: string, op: { imagens?: { nome: string; url: string; tamanho?: number }[]; responde?: any; semEvento?: boolean } = {}) {
	const id = novoId();
	const m: any = {
		id,
		channelId: c.id,
		guildId: c.guild.id,
		guild: c.guild,
		channel: c,
		client,
		content: texto,
		system: false,
		webhookId: null,
		createdTimestamp: Date.now(),
		flags: new MessageFlagsBitField(0),
		components: [],
		embeds: [],
		author: quem.user,
		member: quem,
		mentions: { users: new Collection(), members: new Collection() },
		attachments: new Collection((op.imagens ?? []).map((a, k) => [String(k), { name: a.nome, url: a.url, size: a.tamanho ?? 100, contentType: a.nome.endsWith('.png') ? 'image/png' : a.nome.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' }])),
		reference: op.responde ? { messageId: op.responde.id } : null,
		inGuild: () => true,
		fetchReference: async () => {
			const ref = c.mensagens.find((x: any) => x.id === m.reference?.messageId);
			if (!ref) throw new DiscordAPIError({ code: 10008, message: 'Unknown Message' }, 10008, 404, 'GET', '/x', {});
			return ref;
		},
		reply: async (p: any) => c.send({ ...p, reply: { messageReference: id } }),
		delete: async () => void c.mensagens.splice(c.mensagens.indexOf(m), 1),
	};
	c.mensagens.push(m);
	if (op.semEvento) return m;
	const antes = errosNoConsole.length;
	await aoMensagemTickets(m);
	await aoMensagemKiro(m);
	ok(errosNoConsole.length === antes, `mensagem "${texto.slice(0, 30)}": erro no console: ${errosNoConsole.slice(antes).join(' | ')}`);
	return m;
}
// ---------- Ajudas ----------
export function textos(p: any): string {
	const partes: string[] = [];
	for (const c of (p?.components ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x))) percorrer(c, (n) => n.type === 10 && partes.push(n.content));
	return partes.join('\n');
}
export function botoesDe(p: any): any[] {
	const lista: any[] = [];
	for (const c of (p?.components ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x))) percorrer(c, (n) => n.type === 2 && lista.push(n));
	return lista;
}
export function menusDe(p: any): any[] {
	const lista: any[] = [];
	for (const c of (p?.components ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x))) percorrer(c, (n) => [3, 5, 6, 7, 8].includes(n.type) && lista.push(n));
	return lista;
}
export const idsDe = (p: any) => botoesDe(p).map((b) => b.custom_id ?? b.url);
export const botaoDe = (p: any, id: string) => botoesDe(p).find((b) => b.custom_id === id);
export function campoDoModal(m: any, id: string) {
	for (const c of m?.toJSON().components ?? []) {
		const comp = c.component ?? c.components?.[0];
		if (comp?.custom_id === id) return comp.value ?? comp.default;
	}
	return undefined;
}
export const camposDoModal = (m: any) => (m?.toJSON().components ?? []).map((c: any) => (c.component ?? c.components?.[0])?.custom_id).filter(Boolean);
export const efemera = (p: any) => !!p && (Number(p.flags) & MessageFlags.Ephemeral) !== 0;

// ---------- Rodar ----------

/** Um erro do Discord, com o código dele. */
export const erroDoDiscord = (codigo: number, status = 400, url = '/x') => new DiscordAPIError({ code: codigo, message: `erro ${codigo}` }, codigo, status, 'POST', url, {});

/** O Discord recusa o conteúdo das mensagens que têm este texto. */
export const recusarSeTiver = (trecho: string) => (p: any) => (comoJson(p).includes(trecho) ? erroDoDiscord(50035, 400) : undefined);

/** Só a equipe vê este canal (os avisos com dados de clientes exigem). */
export const privado = (c: any) => {
	c.permissionsFor = (quem: any) => new PermissionsBitField(quem?.id === c.guild.id ? 0n : PermissionsBitField.All);
	return c;
};

/** O Discord fora do ar. */
export const foraDoAr = () => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });

/** Espera até a condição valer (ou desiste depois do prazo). */
export async function ate(cond: () => unknown, prazo = 5000): Promise<boolean> {
	const fim = Date.now() + prazo;
	while (!cond()) {
		if (Date.now() > fim) return false;
		await esperar(5);
	}
	return true;
}

/** Roda a conferência e termina o processo com o resultado (1 = algo falhou). */
export function conferir(nome: string, fazer: () => Promise<void>, { errosEsperados }: { errosEsperados?: RegExp } = {}) {
	// Os relógios do bot não seguram o processo: sem isto o Node sairia no meio, com o código de "deu certo"
	setInterval(() => {}, 1000);
	process.exitCode = 1;
	fazer()
		.then(() => {
			const inesperados = errosNoConsole.filter((e) => !errosEsperados?.test(e));
			ok(!inesperados.length, 'apareceu um erro no console', inesperados.slice(0, 3));
			banco.salvarPendencias();
		})
		.catch((e) => {
			falhas++;
			console.log('  ❌ parou no meio:', e);
		})
		.finally(() => {
			console.log(`${nome}: ${falhas ? `${falhas} falha(s) em ` : ''}${checagens} conferências${falhas ? ' ❌' : ' certas ✅'}`);
			process.exit(falhas ? 1 : 0);
		});
}
