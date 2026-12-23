/* Validação offline do Enviar DM: o segundo bot (só pela API, de mentira aqui), o painel, a fila e o modo devagar.
 * Usa o roteador de verdade (tratarInteracao) com um servidor de mentira; nenhum pedido sai para a internet. */
import path from 'node:path';
import { lembrar, menuDe } from './apoio/menus';
import fs from 'node:fs';
import { AuditLogEvent, ChannelType, Collection, DiscordAPIError, MessageFlags, MessageFlagsBitField, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
const R = path.join(__dirname, '../src');
const banco = require(`${R}/armazenamento`);
const emojis = require(`${R}/emojis`);
const { tratarInteracao, funcaoQueFalta } = require(`${R}/comandos`);
const permissoes = require(`${R}/permissoes`);
const painelMod = require(`${R}/painel/painel`);
const tempoSrt = require(`${R}/sorteios/tempo`);
const sorteador = require(`${R}/sorteios/sorteador`);
const msgSrt = require(`${R}/sorteios/mensagem`);
const lock = require(`${R}/automacoes/lock`);
const feedbacks = require(`${R}/automacoes/feedbacks`);
const convites = require(`${R}/automacoes/convites`);
const moderacao = require(`${R}/protecao/moderacao`);
const antiraid = require(`${R}/protecao/antiraid`);
const customizar = require(`${R}/customizar/comando`);
const membros = require(`${R}/membros/eventos`);
const registros = require(`${R}/membros/registros`);
const dm = require(`${R}/dm/comando`);
const enviarDm = require(`${R}/automacoes/enviar-dm`);
const segundoBot = require(`${R}/automacoes/segundo-bot`);
const { estado } = require(`${R}/estado`);

let falhas = 0;
let checagens = 0;
const ok = (cond: unknown, msg: string) => {
	checagens++;
	if (!cond) {
		falhas++;
		console.log('  ❌', msg);
	}
};
const igual = (obtido: unknown, esperado: unknown, msg: string) =>
	ok(JSON.stringify(obtido) === JSON.stringify(esperado), `${msg}: obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);

// ---------- Limites dos componentes ----------
function percorrer(c: any, visitar: (c: any) => void) {
	visitar(c);
	for (const filho of c.components ?? []) percorrer(filho, visitar);
	if (c.accessory) percorrer(c.accessory, visitar);
	if (c.component) percorrer(c.component, visitar);
}
function medir(componentes: any[]) {
	let total = 0;
	let textoTotal = 0;
	const ids: string[] = [];
	const json = componentes.map((x) => (x.toJSON ? x.toJSON() : x));
	for (const c of json) {
		percorrer(c, (n) => {
			total++;
			if (n.type === 10) textoTotal += n.content.length;
			if (n.custom_id) ids.push(n.custom_id);
		});
	}
	return { total, textoTotal, ids, texto: JSON.stringify(json) };
}
/** Os componentes (em JSON) que passam no teste. */
function nos(p: any, f: (x: any) => boolean): any[] {
	const achados: any[] = [];
	for (const c of p?.components ?? []) percorrer(c.toJSON ? c.toJSON() : c, (n) => f(n) && achados.push(n));
	return achados;
}
const vistos = new Set<string>();
function checarPainel(nome: string, p: any) {
	lembrar(p);
	ok(p && Array.isArray(p.components), `${nome}: sem componentes`);
	if (!p?.components) return { total: 0, textoTotal: 0, ids: [] as string[], texto: '' };
	const r = medir(p.components);
	ok(r.total <= 40, `${nome}: ${r.total} componentes (máx. 40)`);
	ok(r.textoTotal <= 4000, `${nome}: ${r.textoTotal} caracteres de texto (máx. 4000)`);
	ok(new Set(r.ids).size === r.ids.length, `${nome}: customIds repetidos ${r.ids}`);
	ok(r.ids.every((id) => id.length <= 100), `${nome}: customId longo`);
	ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(r.texto.replace(/<a?:\w+:\d+>/g, '')) || nome.includes('(emoji livre)'), `${nome}: tem emoji comum (deveria ser ícone)`);
	ok(!p.allowedMentions || JSON.stringify(p.allowedMentions.parse) === '[]' || p.allowedMentions.users, `${nome}: menções liberadas`);
	if (!vistos.has(nome)) console.log(`  ✔ ${nome}: ${r.total} componentes, ${r.textoTotal} caracteres`);
	vistos.add(nome);
	return r;
}
function checarModal(nome: string, m: any) {
	ok(!!m, `${nome}: nenhum formulário aberto`);
	if (!m) return { components: [] as any[] };
	const json = m.toJSON();
	ok(json.components.length >= 1 && json.components.length <= 5, `${nome}: ${json.components.length} campos (1 a 5)`);
	ok(json.title.length <= 45, `${nome}: título longo`);
	ok(json.custom_id.length <= 100, `${nome}: customId longo`);
	for (const c of json.components) {
		ok([10, 18].includes(c.type), `${nome}: componente de tipo ${c.type} fora de rótulo`);
		if (c.type === 18) {
			ok(c.label.length <= 45, `${nome}: rótulo "${c.label}" passa de 45`);
			ok(!c.description || c.description.length <= 100, `${nome}: descrição "${c.description}" (${c.description?.length}) passa de 100`);
			const comp = c.component;
			if (comp.type === 3) {
				ok(comp.options.length >= 1 && comp.options.length <= 25, `${nome}: opções do menu`);
				ok(comp.options.filter((o: any) => o.default).length <= (comp.max_values ?? 1), `${nome}: opções marcadas demais`);
			}
			if (comp.type === 4) ok(!comp.value || comp.value.length <= (comp.max_length ?? 4000), `${nome}: valor maior que o máximo`);
		}
	}
	if (!vistos.has(nome)) console.log(`  ✔ ${nome}: ${json.components.length} campos`);
	vistos.add(nome);
	return json;
}

// ---------- Servidor de mentira ----------
const GID = '900000000000000001';
const BOT_ID = '900000000000000002';
const DONO = '900000000000000003';
let proximoId = 800000000000000000n;
const novoId = () => String(++proximoId);
const TODAS = new PermissionsBitField(PermissionsBitField.All);

const enviados: { canal: string; p: any; id: string }[] = [];
const dms: { para: string; p: any; id?: string }[] = [];
const apagadasRest: string[] = [];
const acoesFeitas: any[] = [];
const overwrites: any[] = [];
const presencas: any[] = [];
const editMes: any[] = [];
const patches: any[] = [];
const reacoes: string[] = [];
const convitesExternos: Record<string, any> = {};
let listaDeConvites = new Collection<string, any>();

function cargo(id: string, nome: string, posicao: number, bits: bigint = 0n, managed = false) {
	return { id, name: nome, position: posicao, managed, permissions: new PermissionsBitField(bits), toString: () => `<@&${id}>`, comparePositionTo(o: any) { return this.position - o.position; }, members: new Collection() };
}
const everyone = cargo(GID, '@everyone', 0, PermissionFlagsBits.SendMessages | PermissionFlagsBits.ViewChannel);
const cMembro = cargo('910000000000000001', 'Membro', 1);
const cStaff = cargo('910000000000000002', 'Staff', 5, PermissionFlagsBits.ManageMessages);
const cAdminBot = cargo('910000000000000003', 'Admin do Bot', 4);
const cBot = cargo('910000000000000004', 'Bot', 10, PermissionFlagsBits.Administrator, true);
const cIntegracao = cargo('910000000000000005', 'Outro Bot', 3, 0n, true);
const cAdmin = cargo('910000000000000006', 'Admin', 8, PermissionFlagsBits.Administrator);
const cVip = cargo('910000000000000007', 'VIP', 2);
const cTopo = cargo('910000000000000008', 'Topo', 12, PermissionFlagsBits.Administrator);
const cargos = new Collection<string, any>([everyone, cMembro, cStaff, cAdminBot, cBot, cIntegracao, cAdmin, cVip, cTopo].map((c) => [c.id, c]));

const canais = new Collection<string, any>();
const membrosCache = new Collection<string, any>();
const client: any = {
	user: { id: BOT_ID, username: 'BotTeste', tag: 'BotTeste#0000', setPresence: (p: any) => presencas.push(p), displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/1.png' },
	guilds: { cache: new Collection() },
	users: {
		fetch: async (id: string) => {
			const m = membrosCache.get(id);
			if (!m) throw new Error('Unknown User');
			return m.user;
		},
	},
	rest: {
		delete: async (rota: string) => apagadasRest.push(rota),
		post: async () => ({ id: novoId() }),
		patch: async (rota: string, o: any) => patches.push({ rota, o }),
	},
	fetchInvite: async (codigo: string) => {
		if (!convitesExternos[codigo]) throw new Error('Unknown Invite');
		return convitesExternos[codigo];
	},
	emojis: { cache: new Collection() },
	options: {},
	application: { owner: { id: DONO } },
};
const guild: any = {
	id: GID,
	name: 'Servidor Teste',
	ownerId: DONO,
	memberCount: 321,
	client,
	features: [],
	vanityURLCode: null,
	iconURL: () => 'https://cdn.discordapp.com/icons/1/a.png',
	channels: { cache: canais },
	voiceStates: { cache: new Collection() },
	roles: { cache: cargos, everyone },
	emojis: { cache: new Collection() },
	invites: { cache: new Collection(), fetch: async () => listaDeConvites },
	fetchVanityData: async () => ({ uses: 0 }),
	members: {
		cache: membrosCache,
		get me() {
			return membrosCache.get(BOT_ID);
		},
		fetch: async (id?: any) => {
			if (typeof id === 'string') {
				const m = membrosCache.get(id);
				if (!m) throw new DiscordAPIError({ code: 10007, message: 'Unknown Member' }, 10007, 404, 'GET', '/x', {});
				return m;
			}
			return membrosCache;
		},
		fetchMe: async () => membrosCache.get(BOT_ID),
		editMe: async (o: any) => {
			editMes.push(o);
			if ('nick' in o) membrosCache.get(BOT_ID).nickname = o.nick;
			return membrosCache.get(BOT_ID);
		},
	},
};
client.guilds.cache.set(GID, guild);

function canal(id: string, nome: string, tipo = ChannelType.GuildText) {
	const c: any = {
		id,
		name: nome,
		type: tipo,
		guild,
		guildId: GID,
		client,
		permissionsFor: () => TODAS,
		toString: () => `<#${id}>`,
		isTextBased: () => true,
		isThread: () => false,
		send: async (p: any) => {
			const msgId = novoId();
			enviados.push({ canal: id, p, id: msgId });
			return { id: msgId, channelId: id, channel: c, url: `https://discord.com/channels/${GID}/${id}/${msgId}`, delete: async () => apagadasRest.push(`msg ${msgId}`), edit: async () => {} };
		},
		messages: { edit: async (mid: string, p: any) => enviados.push({ canal: id, p, id: `editada:${mid}` }), delete: async (mid: string) => apagadasRest.push(`msg ${mid}`) },
		permissionOverwrites: { cache: new Collection(), edit: async (alvo: any, opcoes: any) => overwrites.push({ canal: id, alvo: alvo.id, opcoes }) },
	};
	canais.set(id, c);
	return c;
}
const cGeral = canal('920000000000000001', 'geral');
const cLogs = canal('920000000000000002', 'logs');
const cFeedbacks = canal('920000000000000003', 'feedbacks');
const cSorteios = canal('920000000000000004', 'sorteios', ChannelType.GuildAnnouncement);
const cArmadilha = canal('920000000000000005', 'nao-escreva-aqui');
const cConvites = canal('920000000000000006', 'convites');
const cEntradas = canal('920000000000000007', 'entradas');
const cSaidas = canal('920000000000000008', 'saidas');

function membro(id: string, nome: string, roles: any[], extra: any = {}) {
	const cache = new Collection<string, any>([[everyone.id, everyone], ...roles.map((r) => [r.id, r] as [string, any])]);
	const bits = () => [...cache.values()].reduce((n, r) => n | r.permissions.bitfield, 0n);
	const m: any = {
		id,
		guild,
		client,
		user: {
			id,
			client,
			username: nome.toLowerCase(),
			tag: `${nome.toLowerCase()}#0`,
			bot: !!extra.bot,
			createdTimestamp: Date.now() - 400 * 86_400_000,
			displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
			toString: () => `<@${id}>`,
			send: async (p: any) => {
				if (extra.dmFechada) {
					const { DiscordAPIError } = require('discord.js');
					throw new DiscordAPIError({ code: 50007, message: 'Cannot send messages to this user' }, 50007, 403, 'POST', '/x', {});
				}
				const msgId = novoId();
				dms.push({ para: id, p, id: msgId });
				return { id: msgId, channelId: `dm-${id}` };
			},
		},
		displayName: nome,
		nickname: null,
		avatar: null,
		banner: null,
		pending: false,
		joinedTimestamp: Date.now() - 30 * 86_400_000,
		roles: {
			cache,
			get highest() {
				return [...cache.values()].sort((a, b) => b.position - a.position)[0];
			},
			add: async (r: any) => {
				acoesFeitas.push(['cargo+', id, r.id ?? r]);
				const role = cargos.get(r.id ?? r);
				if (role) cache.set(role.id, role);
			},
			remove: async (rs: any) => {
				const lista = rs instanceof Collection ? [...rs.values()] : Array.isArray(rs) ? rs : [rs];
				acoesFeitas.push(['cargo-', id, lista.map((r: any) => r.id ?? r)]);
				for (const r of lista) cache.delete(r.id ?? r);
			},
		},
		get permissions() {
			return new PermissionsBitField(bits());
		},
		kickable: true,
		bannable: true,
		moderatable: true,
		kick: async (motivo: string) => acoesFeitas.push(['expulsar', id, motivo]),
		ban: async (o: any) => acoesFeitas.push(['banir', id, o]),
		timeout: async (ms: number, motivo: string) => acoesFeitas.push(['castigo', id, ms, motivo]),
		toString: () => `<@${id}>`,
		displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/2.png',
		...extra,
	};
	for (const r of roles) r.members.set(id, m);
	membrosCache.set(id, m);
	return m;
}
const bot = membro(BOT_ID, 'BotTeste', [cBot], { bot: true });
const dono = membro(DONO, 'Dono', [cTopo]);
const admin = membro('930000000000000001', 'Admin', [cAdmin]);
const staff = membro('930000000000000002', 'Staff', [cStaff, cMembro]);
const adminDoBot = membro('930000000000000003', 'AdminBot', [cAdminBot, cMembro]);
const comum = membro('930000000000000004', 'Comum', [cMembro]);
const vip = membro('930000000000000005', 'Vip', [cMembro, cVip]);
const fechado = membro('930000000000000006', 'Fechado', [cMembro], { dmFechada: true });
const outroBot = membro('930000000000000007', 'OutroBot', [cIntegracao], { bot: true });

// ---------- Interações de mentira ----------
type Tipo = 'botao' | 'lista' | 'canal' | 'cargo' | 'usuario' | 'modal' | 'comando';
function campos(valores: Record<string, any>) {
	const colecao = (lista: any[] | undefined) => (lista ? new Collection(lista.map((x: any) => [x.id, x])) : null);
	return {
		getTextInputValue: (id: string) => valores[id] ?? '',
		getStringSelectValues: (id: string) => valores[id] ?? [],
		getSelectedChannels: (id: string) => colecao(valores[id]),
		getSelectedRoles: (id: string) => colecao(valores[id]),
		getSelectedUsers: (id: string, obrigatorio?: boolean) => colecao(valores[id]) ?? (obrigatorio ? (() => { throw new Error('obrigatório'); })() : null),
		getCheckbox: (id: string) => {
			if (!(id in valores)) throw new Error(`sem o campo ${id}`);
			return !!valores[id];
		},
		getUploadedFiles: (id: string) => colecao(valores[id]),
	};
}
async function clicar(tipo: Tipo, customId: string, quem: any = dono, op: { values?: string[]; campos?: Record<string, any>; efemera?: boolean; commandName?: string; usuario?: any } = {}) {
	const r: any = { atualizacoes: [], modais: [], respostas: [], edicoes: [], followUps: [] };
	const i: any = {
		customId,
		commandName: op.commandName,
		guild,
		guildId: GID,
		member: quem,
		memberPermissions: quem.permissions,
		user: quem.user,
		client,
		values: op.values ?? [],
		component: menuDe(customId, op.values),
		deferred: false,
		replied: false,
		message: { flags: new MessageFlagsBitField(op.efemera ? MessageFlags.Ephemeral : 0) },
		inCachedGuild: () => true,
		isAutocomplete: () => false,
		isChatInputCommand: () => tipo === 'comando',
		isButton: () => tipo === 'botao',
		isStringSelectMenu: () => tipo === 'lista',
		isChannelSelectMenu: () => tipo === 'canal',
		isRoleSelectMenu: () => tipo === 'cargo',
		isUserSelectMenu: () => tipo === 'usuario',
		isModalSubmit: () => tipo === 'modal',
		isFromMessage: () => tipo === 'modal',
		isRepliable: () => true,
		update: async (p: any) => {
			r.atualizacoes.push(lembrar(p));
			i.replied = true;
		},
		showModal: async (m: any) => r.modais.push(m),
		reply: async (p: any) => {
			r.respostas.push(lembrar(p));
			i.replied = true;
		},
		deferUpdate: async () => {
			i.deferred = true;
		},
		deferReply: async () => {
			i.deferred = true;
		},
		editReply: async (p: any) => r.edicoes.push(lembrar(p)),
		followUp: async (p: any) => r.followUps.push(lembrar(p)),
		fields: campos(op.campos ?? {}),
		options: { getUser: () => op.usuario },
	};
	const errosAntes = errosNoConsole.length;
	await tratarInteracao(i);
	r.erro = errosNoConsole.slice(errosAntes).join(' | ');
	ok(!r.erro, `${customId}: erro no console: ${r.erro}`);
	r.ultimo = r.edicoes.at(-1) ?? r.atualizacoes.at(-1) ?? r.respostas.at(-1);
	r.modal = r.modais.at(-1);
	r.texto = r.ultimo ? JSON.stringify(r.ultimo.components?.map((c: any) => (c.toJSON ? c.toJSON() : c))) : '';
	return r;
}
const errosNoConsole: string[] = [];
const erroOriginal = console.error;
console.error = (...a: any[]) => {
	errosNoConsole.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));
	erroOriginal(...a);
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

(async () => {
	// Ícones "enviados" a uma API de mentira: os painéis passam a usar <:nome:id>
	let idIcone = 200000000000000000n;
	const sync = await emojis.sincronizarIcones({ get: async () => ({ items: [] }), post: async (_r: string, { body }: any) => ({ id: String(idIcone++), name: body.name, animated: false }), delete: async () => {} }, 'app');
	ok(sync.prontos === Object.keys(emojis.ICONES).length, `ícones prontos: ${JSON.stringify(sync)}`);

	// ---------- Enviar DM (o segundo bot) ----------
	console.log('Enviar DM');
	estado.intentMembros = true;
	const SEGUNDO_ID = '930000000000000099';
	const tokenDe = (id: string, letra: string) => `${Buffer.from(id).toString('base64').replace(/=+$/, '')}.GaBcDe.${letra.repeat(27)}`;
	const TOKEN = tokenDe(SEGUNDO_ID, 'k');
	const TOKEN_RUIM = tokenDe(SEGUNDO_ID, 'r');
	const SEGUNDO_B = '930000000000000098';
	const TOKEN_B = tokenDe(SEGUNDO_B, 'b');
	const TOKEN_B_RUIM = tokenDe(SEGUNDO_B, 'z');
	const ACEITOS = new Map([
		[TOKEN, { id: SEGUNDO_ID, username: 'Mensageiro' }],
		[TOKEN_B, { id: SEGUNDO_B, username: 'Carteiro' }],
	]);
	igual(
		[{ ...enviarDm.RITMO_PADRAO_DA_DM }, enviarDm.ENTRADAS_PARA_DEVAGAR],
		[{ normal: 1000, devagar: 15000, janela: 180000, maxNaFila: 500 }, 30],
		'o ritmo de verdade: 1 s; depois de 30 entradas em 3 minutos, 15 s; fila de até 500',
	);
	igual(
		[segundoBot.idDoToken(TOKEN), segundoBot.idDoToken('abc'), segundoBot.idDoToken('a.b.c'), segundoBot.idDoToken(`${Buffer.from('nao-e-id').toString('base64')}.GaBcDe.${'x'.repeat(27)}`)],
		[SEGUNDO_ID, null, null, null],
		'o id do bot vem no token',
	);
	igual(segundoBot.lerTokenColado(`  Bot "${TOKEN}" `), TOKEN, 'token colado com "Bot" e aspas');

	// A API do Discord de mentira: nenhum pedido sai para a internet
	const pedidos: { metodo: string; rota: string; token: string; corpo: any; em: number; status?: number }[] = [];
	const fechadas = new Set<string>();
	let recusarToken = false;
	let rapidoDemais = 0;
	const instaveis = new Set<string>();
	const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
	const apresentacoes: string[] = [];
	segundoBot.definirTesteDoSegundoBot({
		apresentar: async (token: string) => {
			apresentacoes.push(token);
		},
		rest: {
			makeRequest: async (url: string, init: any) => {
				const resposta = responder(url, init);
				pedidos.at(-1)!.status = resposta.status;
				return resposta;
			},
		},
	});
	function responder(url: string, init: any): Response {
				const rota = url.replace(/^https:\/\/discord\.com\/api\/v10/, '');
				const token = String(init.headers?.Authorization ?? '').replace(/^Bot /, '');
				const corpo = init.body ? JSON.parse(String(init.body)) : null;
				pedidos.push({ metodo: init.method, rota, token, corpo, em: Date.now() });
				if (!ACEITOS.has(token) || recusarToken) return json({ message: '401: Unauthorized', code: 0 }, 401);
				if (rota === '/users/@me' && init.method === 'GET') return json({ ...ACEITOS.get(token), discriminator: '0', bot: true });
				if (rota === '/users/@me/channels' && init.method === 'POST') {
					if (rapidoDemais > 0) {
						rapidoDemais--;
						return json({ message: 'You are opening direct messages too fast.', code: 40003 }, 400);
					}
					return json({ id: `dm-${corpo.recipient_id}`, type: 1 });
				}
				const m = /^\/channels\/dm-(\d+)\/messages$/.exec(rota);
				if (m && init.method === 'POST') {
					if (fechadas.has(m[1])) return json({ message: 'Cannot send messages to this user', code: 50007 }, 403);
					if (instaveis.has(m[1])) return json({ message: 'Internal Server Error', code: 0 }, 500);
					return json({ id: novoId(), channel_id: `dm-${m[1]}` });
				}
				return json({ message: '404: Not Found', code: 0 }, 404);
	}
	const dmsDoSegundo = () => pedidos.filter((p) => p.status === 200 && /^\/channels\/dm-\d+\/messages$/.test(p.rota)).map((p) => ({ para: p.rota.split('-')[1].split('/')[0], corpo: p.corpo, em: p.em }));
	const textoDaDm = (corpo: any) => JSON.stringify(corpo?.components ?? []);
	const cfgDm = () => enviarDm.lerEnviarDm(GID);
	const logs: string[] = [];
	const [logAntes, warnAntes] = [console.log, console.warn];
	console.log = (...a: any[]) => {
		logs.push(a.join(' '));
		logAntes(...a);
	};
	console.warn = (...a: any[]) => {
		logs.push(a.join(' '));
		warnAntes(...a);
	};

	// Permissão e o menu de Automações
	const faltaDm = (id: string, m: any) => funcaoQueFalta({ customId: id, member: m, memberPermissions: m.permissions });
	igual([faltaDm('edm:inicio', staff), faltaDm('edm:m:token', comum), faltaDm('edm:ligar', admin)], ['automacoes', 'automacoes', null], 'Enviar DM: a permissão das Automações');
	const hub = await clicar('botao', 'auto:inicio');
	ok(hub.texto.includes('**Enviar DM** · desligado') && hub.texto.includes('"value":"enviar-dm"'), 'Automações: Enviar DM no menu, desligado');
	const p0 = await clicar('lista', 'auto:escolher', dono, { values: ['enviar-dm'] });
	checarPainel('Enviar DM: painel', p0.ultimo);
	ok(p0.texto.includes('Enviar DM') && p0.texto.includes('**Desligado**') && p0.texto.includes('não conectado') && p0.texto.includes('"custom_id":"edm:token"'), 'painel: desligado e sem o segundo bot');
	const ligar0 = nos(p0.ultimo, (x: any) => x.custom_id === 'edm:ligar')[0];
	ok(ligar0?.disabled === true && p0.texto.includes('conectar o segundo bot'), 'sem o segundo bot: Ligar escuro e o painel diz o que falta');
	ok(nos(p0.ultimo, (x: any) => x.custom_id === 'edm:testar')[0]?.disabled === true, 'sem o segundo bot: Testar escuro');

	// Só o dono do bot conecta
	const naoDono = await clicar('botao', 'edm:token', admin);
	ok(naoDono.texto.includes('Só o dono do bot') && !naoDono.modal, 'quem não é o dono do bot: não abre o formulário do token');
	const mt = checarModal('Enviar DM: token', (await clicar('botao', 'edm:token')).modal);
	const campoToken = JSON.stringify(mt);
	ok(campoToken.includes('"custom_id":"token"') && campoToken.includes('"required":true') && !campoToken.includes('"value"'), 'formulário do token: obrigatório e vazio');
	const tk1 = await clicar('modal', 'edm:m:token', dono, { campos: { token: 'isso nao e token' } });
	ok(tk1.texto.includes('não parece um token de bot') && !segundoBot.segundoBotConectado(), 'texto qualquer: não parece token');
	const tk2 = await clicar('modal', 'edm:m:token', dono, { campos: { token: tokenDe(BOT_ID, 'p') } });
	ok(tk2.texto.includes('é o token deste bot') && !segundoBot.segundoBotConectado(), 'o token do próprio bot: recusa');
	const tk3 = await clicar('modal', 'edm:m:token', dono, { campos: { token: TOKEN_RUIM } });
	ok(tk3.texto.includes('o Discord recusou esse token') && !segundoBot.segundoBotConectado() && !apresentacoes.length, 'token que o Discord recusa: avisa e não guarda');
	const tk4 = await clicar('modal', 'edm:m:token', admin, { campos: { token: TOKEN } });
	ok(tk4.texto.includes('Só o dono do bot') && !segundoBot.segundoBotConectado(), 'formulário enviado por quem não é o dono: não guarda');
	const tk5 = await clicar('modal', 'edm:m:token', dono, { campos: { token: `Bot ${TOKEN}` } });
	ok(segundoBot.segundoBotConectado() && tk5.texto.includes('Segundo bot conectado: **Mensageiro**') && tk5.texto.includes('toque em **Convidar**'), 'token certo: conecta e pede para convidar');
	igual(apresentacoes, [TOKEN], 'ao conectar: entra no gateway uma vez (o Discord pede isso antes da primeira DM)');
	checarPainel('Enviar DM: painel (conectado, fora do servidor)', tk5.ultimo);
	const convidar = nos(tk5.ultimo, (x: any) => x.type === 2 && x.url)[0];
	ok(convidar?.url === `https://discord.com/oauth2/authorize?client_id=${SEGUNDO_ID}&scope=bot&permissions=0` && convidar.label === 'Convidar', 'fora do servidor: o botão Convidar com o link do segundo bot (sem permissões)');
	ok(nos(tk5.ultimo, (x: any) => x.custom_id === 'edm:ligar')[0]?.disabled === true, 'fora do servidor: Ligar escuro');
	const forcado = await clicar('botao', 'edm:ligar');
	ok(!cfgDm().ativo && forcado.texto.includes('Para ligar falta') && forcado.texto.includes('convidar o segundo bot'), 'Ligar à força fora do servidor: não liga e diz o que falta');

	// O segundo bot entra no servidor
	const segundo = membro(SEGUNDO_ID, 'Mensageiro', [], { bot: true });
	await membros.aoEntrar(segundo);
	const p1 = await clicar('botao', 'edm:inicio');
	ok(p1.texto.includes('Está no servidor') && nos(p1.ultimo, (x: any) => x.custom_id === 'edm:ligar')[0]?.disabled === false && !nos(p1.ultimo, (x: any) => x.url).length, 'no servidor: Ligar aceso e sem Convidar');
	ok(!pedidos.some((p) => p.rota.startsWith('/channels/')), 'o segundo bot entrar não manda DM para ele');
	estado.intentMembros = false;
	const pi = await clicar('botao', 'edm:inicio');
	ok(pi.texto.includes('Server Members Intent') && nos(pi.ultimo, (x: any) => x.custom_id === 'edm:ligar')[0]?.disabled === true, 'sem a Server Members Intent: Ligar escuro e o painel diz o que falta');
	estado.intentMembros = true;

	// A mensagem
	const mm = checarModal('Enviar DM: mensagem', (await clicar('botao', 'edm:mensagem')).modal);
	ok(JSON.stringify(mm).includes('"value":"Bem-vindo(a) ao {servidor}!"'), 'formulário da mensagem: com o texto atual');
	const msg1 = await clicar('modal', 'edm:m:mensagem', dono, { campos: { titulo: 'Oi,   {nome}!', mensagem: 'Bem-vindo ao {SERVIDOR}, {usuario}! :sino: Somos {membros}. {xyz} {Servidor}\n---\nLeia as regras.' } });
	igual([cfgDm().titulo, cfgDm().mensagem], ['Oi, {nome}!', 'Bem-vindo ao {SERVIDOR}, {usuario}! :sino: Somos {membros}. {xyz} {Servidor}\n---\nLeia as regras.'], 'mensagem salva');
	ok(msg1.texto.includes('Mensagem salva') && msg1.texto.includes('Não conheço `{xyz}`, `{Servidor}` (use `{servidor}`)'), 'avisa as palavras que não conheço');
	const enorme = '{usuario}'.repeat(333);
	const msg2 = await clicar('modal', 'edm:m:mensagem', dono, { campos: { titulo: 'Grande', mensagem: enorme } });
	ok(msg2.texto.includes('grande demais') && cfgDm().titulo === 'Oi, {nome}!', 'mensagem que passa do limite depois de trocar as palavras: não salva');
	ok(JSON.stringify((await clicar('botao', 'edm:mensagem')).modal.toJSON()).includes('"value":"Grande"'), 'o formulário volta com o que não salvou');
	ok(!JSON.stringify((await clicar('botao', 'edm:mensagem')).modal.toJSON()).includes('"value":"Grande"'), 'e depois volta ao que está salvo');

	// Como a DM chega (montada para o membro)
	const corpoTeste = enviarDm.montarDmDeEntrada(cfgDm(), comum);
	const tdm = textoDaDm(corpoTeste);
	ok(tdm.includes('## Oi, Comum!') && tdm.includes('Bem-vindo ao SERVIDOR TESTE, <@930000000000000004>! 🔔 Somos 321. {xyz} {Servidor}'), 'a DM: palavras trocadas e o ícone vira o emoji padrão (o segundo bot não usa os ícones deste)');
	ok(tdm.includes('Leia as regras.') && tdm.includes('Mensagem automática de **Servidor Teste**') && tdm.includes('"type":14') && tdm.includes('icons/1/a.png'), 'a DM: a linha divisória, o rodapé com o servidor e o ícone dele');
	igual([corpoTeste.flags, corpoTeste.allowed_mentions], [MessageFlags.IsComponentsV2, { parse: [] }], 'a DM: Components V2 e sem marcar ninguém');
	guild.emojis.cache.set('950000000000000001', { id: '950000000000000001', name: 'festa', available: true, toString: () => '<:festa:950000000000000001>' });
	ok(textoDaDm(enviarDm.montarDmDeEntrada({ titulo: '', mensagem: ':festa: :nao_existe:' }, comum)).includes('<:festa:950000000000000001> :nao_existe:'), 'emojis do servidor valem (o segundo bot está nele); os que não existem ficam como estão');
	guild.emojis.cache.delete('950000000000000001');

	// Testar: chega no privado de quem tocou
	const te1 = await clicar('botao', 'edm:testar');
	const dmTeste = dmsDoSegundo().at(-1);
	ok(dmTeste?.para === DONO && textoDaDm(dmTeste.corpo).includes('## Oi, Dono!') && te1.texto.includes('Mandei a mensagem no seu privado, pelo **Mensageiro**'), 'Testar: manda no privado de quem tocou, pelo segundo bot');
	igual(cfgDm().enviadas, 0, 'o teste não conta nas enviadas');
	fechadas.add(admin.id);
	const te2 = await clicar('botao', 'edm:testar', admin);
	ok(te2.texto.includes('não conseguiu te mandar DM') && te2.texto.includes('Mensagens diretas'), 'Testar com a DM fechada: explica como liberar');
	fechadas.delete(admin.id);

	// Ligar e as entradas
	const lg = await clicar('botao', 'edm:ligar');
	ok(cfgDm().ativo && lg.texto.includes('Enviar DM ligado'), 'Ligar');
	checarPainel('Enviar DM: painel (ligado)', lg.ultimo);
	enviarDm.ajustarRitmoDaDm({ normal: 5, devagar: 60, janela: 400 });
	const antes = dmsDoSegundo().length;
	const novo1 = membro('940000000000000001', 'Novato', [cMembro]);
	await membros.aoEntrar(novo1);
	await esperar(30);
	const dm1 = dmsDoSegundo().at(-1);
	ok(dmsDoSegundo().length === antes + 1 && dm1?.para === novo1.id && textoDaDm(dm1.corpo).includes('## Oi, Novato!'), 'quem entra recebe a DM na hora');
	ok(cfgDm().enviadas === 1 && cfgDm().ultimoEnvio, 'conta as enviadas');
	await membros.aoEntrar(membro('940000000000000002', 'RoboNovo', [cIntegracao], { bot: true }));
	const fechada1 = membro('940000000000000003', 'Fechadinho', [cMembro]);
	fechadas.add(fechada1.id);
	await membros.aoEntrar(fechada1);
	await esperar(40);
	ok(dmsDoSegundo().length === antes + 1 && !dmsDoSegundo().some((d) => d.para === '940000000000000002'), 'bot que entra não recebe');
	igual([cfgDm().enviadas, cfgDm().fechadas], [1, 1], 'DM fechada: conta à parte (não é erro)');
	ok(!cfgDm().ultimoErro, 'DM fechada não vira problema no painel');

	// 30 entradas em pouco tempo: passa a mandar devagar (uma a cada 15 s; aqui, 60 ms)
	await esperar(420); // a janela (aqui, 400 ms) fica sem ninguém
	const enxurrada = Array.from({ length: 31 }, (_, k) => membro(`94100000000000${String(k).padStart(4, '0')}`, `Raid${k}`, [cMembro]));
	const inicioDm = dmsDoSegundo().length;
	for (const m of enxurrada.slice(0, 29)) await membros.aoEntrar(m);
	ok(!enviarDm.estadoDaFilaDaDm().devagar, '29 entradas na janela: ainda no ritmo normal');
	await membros.aoEntrar(enxurrada[29]);
	ok(enviarDm.estadoDaFilaDaDm().devagar, '30 entradas na janela: passa a mandar devagar');
	await membros.aoEntrar(enxurrada[30]);
	const saiu = enxurrada[30];
	await membros.aoSair(saiu);
	membrosCache.delete(saiu.id);
	await esperar(20);
	const pf = await clicar('botao', 'edm:inicio');
	ok(/\d+ pessoas na fila · uma DM a cada 15 segundos/.test(pf.texto), 'painel: a fila e o modo devagar');
	for (let k = 0; k < 80 && dmsDoSegundo().length - inicioDm < 30; k++) await esperar(50);
	const daEnxurrada = dmsDoSegundo().slice(inicioDm);
	igual(daEnxurrada.length, 30, 'todos da enxurrada recebem (menos quem saiu antes da vez)');
	ok(!daEnxurrada.some((d) => d.para === saiu.id), 'quem saiu antes da vez não recebe');
	const intervalos = daEnxurrada.slice(1).map((d, k) => d.em - daEnxurrada[k].em);
	ok(intervalos.slice(-10).every((ms) => ms >= 55), `depois de 30 entradas: uma DM por intervalo do modo devagar (${intervalos.slice(-10).join(', ')} ms)`);
	// Passada a janela, volta ao normal
	await esperar(450);
	const tNormal = Date.now();
	const calmo = membro('942000000000000001', 'Calmo', [cMembro]);
	await membros.aoEntrar(calmo);
	await esperar(30);
	ok(dmsDoSegundo().at(-1)?.para === calmo.id && dmsDoSegundo().at(-1)!.em - tNormal < 40, 'depois da janela sem enxurrada: volta a mandar na hora');

	// O Discord pede calma (abrindo DMs rápido demais): volta para a fila e tenta de novo
	rapidoDemais = 1;
	const apressado = membro('942000000000000002', 'Apressado', [cMembro]);
	await membros.aoEntrar(apressado);
	for (let k = 0; k < 20 && dmsDoSegundo().at(-1)?.para !== apressado.id; k++) await esperar(30);
	ok(dmsDoSegundo().at(-1)?.para === apressado.id && !cfgDm().ultimoErro, 'DMs rápido demais: espera e manda depois');

	// O bot reinicia com gente na fila: quem esperava recebe quando ele volta
	{
		const naFilaSalva = () => (banco.verModulo('*', 'enviar_dm_fila') ?? []).map((x: any) => x[1]);
		enviarDm.ajustarRitmoDaDm({ normal: 100_000, devagar: 100_000, janela: 400 });
		const primeiro = membro('942000000000000010', 'Primeiro', [cMembro]);
		const espera = membro('942000000000000011', 'NaEspera', [cMembro]);
		await membros.aoEntrar(primeiro);
		for (let k = 0; k < 40 && dmsDoSegundo().at(-1)?.para !== primeiro.id; k++) await esperar(20);
		await esperar(30);
		await membros.aoEntrar(espera);
		igual(naFilaSalva(), [espera.id], 'fila da DM: quem espera a vez fica salvo');
		enviarDm.zerarFilaDaDm();
		enviarDm.ajustarRitmoDaDm({ normal: 5, devagar: 60, janela: 400 });
		enviarDm.retomarFilaDaDm(client);
		for (let k = 0; k < 40 && dmsDoSegundo().at(-1)?.para !== espera.id; k++) await esperar(20);
		await esperar(30);
		ok(dmsDoSegundo().filter((d) => d.para === espera.id).length === 1 && naFilaSalva().length === 0, 'depois de reiniciar: a DM que faltava sai uma vez');
		// Ficou desligado por mais de 1 hora: boas-vindas velha não sai
		banco.salvarModulo('*', 'enviar_dm_fila', [[GID, espera.id, Date.now() - 2 * 3_600_000]]);
		enviarDm.retomarFilaDaDm(client);
		await esperar(40);
		ok(dmsDoSegundo().filter((d) => d.para === espera.id).length === 1 && naFilaSalva().length === 0, 'fila de mais de 1 hora: descartada');
	}

	// Fila cheia: quem passa do limite fica sem DM (e o painel conta)
	enviarDm.ajustarRitmoDaDm({ normal: 200, devagar: 200, janela: 400, maxNaFila: 2 });
	for (let k = 0; k < 5; k++) await membros.aoEntrar(membro(`94300000000000000${k}`, `Cheio${k}`, [cMembro]));
	ok(cfgDm().semVez >= 2, `fila cheia: conta quem ficou sem DM (${cfgDm().semVez})`);
	const pc = await clicar('botao', 'edm:inicio');
	ok(pc.texto.includes('sem DM (fila cheia)'), 'painel: quem ficou sem DM por causa da fila');
	const dl = await clicar('botao', 'edm:ligar');
	ok(!cfgDm().ativo && dl.texto.includes('desligado') && enviarDm.estadoDaFilaDaDm().naFila === 0, 'Desligar: para e esvazia a fila do servidor');
	const desligado = membro('943100000000000001', 'Desligado', [cMembro]);
	await membros.aoEntrar(desligado);
	ok(enviarDm.estadoDaFilaDaDm().naFila === 0, 'desligado: quem entra não vai para a fila');
	enviarDm.ajustarRitmoDaDm({ normal: 5, devagar: 60, janela: 400 });
	await esperar(250);
	ok(!dmsDoSegundo().some((d) => d.para === desligado.id), 'desligado: quem entra não recebe');
	await clicar('botao', 'edm:ligar');

	// O segundo bot sai do servidor
	await membros.aoSair(segundo);
	membrosCache.delete(SEGUNDO_ID);
	const semEle = membro('944000000000000001', 'SemEle', [cMembro]);
	const qtdAntes = dmsDoSegundo().length;
	await membros.aoEntrar(semEle);
	await esperar(40);
	ok(dmsDoSegundo().length === qtdAntes && cfgDm().ultimoErro?.motivo.includes('não está no servidor'), 'o segundo bot fora do servidor: não manda e o painel mostra o problema');
	const ps = await clicar('botao', 'edm:inicio');
	ok(ps.texto.includes('Problema') && !ps.texto.includes('\\*') && nos(ps.ultimo, (x: any) => x.label === 'Convidar').length === 1, 'painel: o problema (sem asteriscos escapados) e o Convidar de volta');
	membrosCache.set(SEGUNDO_ID, segundo);
	await membros.aoEntrar(segundo);
	const volta = membro('944000000000000009', 'Volta', [cMembro]);
	await membros.aoEntrar(volta);
	await esperar(40);
	ok(dmsDoSegundo().at(-1)?.para === volta.id && !cfgDm().ultimoErro, 'o segundo bot de volta: a DM sai e o problema some do painel');

	// O token deixa de valer (trocado no Developer Portal)
	recusarToken = true;
	const depois = membro('944000000000000002', 'Depois', [cMembro]);
	await membros.aoEntrar(depois);
	await esperar(40);
	ok(segundoBot.tokenDoSegundoBotRecusado() && cfgDm().ultimoErro?.motivo.includes('recusou o token'), 'token recusado no meio: para e avisa');
	const pr = await clicar('botao', 'edm:inicio');
	ok(pr.texto.includes('o Discord recusou o token') && nos(pr.ultimo, (x: any) => x.custom_id === 'edm:testar')[0]?.disabled === true, 'painel: token recusado e Testar escuro');
	const qtdRecusado = pedidos.length;
	await membros.aoEntrar(membro('944000000000000003', 'NemTenta', [cMembro]));
	await esperar(30);
	ok(pedidos.length === qtdRecusado, 'com o token recusado: nem tenta (não insiste com o Discord)');
	recusarToken = false;
	const tk6 = await clicar('modal', 'edm:m:token', dono, { campos: { token: TOKEN } });
	ok(segundoBot.segundoBotConectado() && tk6.texto.includes('Segundo bot conectado') && tk6.texto.includes('já está no servidor'), 'conectar de novo: volta a funcionar');
	igual(apresentacoes.length, 2, 'conectar de novo: entra no gateway de novo');

	// O token nunca aparece
	const tudo = JSON.stringify([p0, tk1, tk3, tk5, p1, lg, pf, ps, pr, tk6].map((r) => r.texto)) + logs.join('\n') + JSON.stringify(banco.dadosDoServidor(GID));
	ok(!tudo.includes(TOKEN) && !tudo.includes(TOKEN.split('.')[2]), 'o token não aparece em painel, log nem no backup do servidor');

	// Token no .env: vale mais que o do painel e não troca por aqui
	process.env.DM_BOT_TOKEN = TOKEN;
	await segundoBot.conferirSegundoBotDoEnv();
	igual(apresentacoes.length, 2, '.env: o mesmo bot já entrou no gateway (não entra de novo)');
	const pe = await clicar('botao', 'edm:inicio');
	ok(pe.texto.includes('(token no .env)') && !pe.texto.includes('"custom_id":"edm:token"'), '.env: o painel mostra e não oferece trocar');
	const te = await clicar('botao', 'edm:token');
	ok(te.texto.includes('está no .env') && !te.modal, '.env: o botão antigo só explica');
	const tke = await clicar('modal', 'edm:m:token', dono, { campos: { token: '' } });
	ok(tke.texto.includes('está no .env') && segundoBot.origemDoSegundoBot() === 'env' && !!banco.verModulo('*', 'dm-bot')?.token, '.env: o formulário não desconecta o do painel');
	process.env.DM_BOT_TOKEN = TOKEN_B;
	await segundoBot.conferirSegundoBotDoEnv();
	ok(segundoBot.idDoSegundoBot() === SEGUNDO_B && segundoBot.nomeDoSegundoBot() === 'Carteiro' && segundoBot.segundoBotConectado(), '.env com outro bot: vale mais que o do painel');
	igual(apresentacoes.slice(2), [TOKEN_B], '.env com outro bot: entra no gateway uma vez');
	process.env.DM_BOT_TOKEN = TOKEN_B_RUIM;
	await segundoBot.conferirSegundoBotDoEnv();
	const per = await clicar('botao', 'edm:inicio');
	ok(segundoBot.tokenDoSegundoBotRecusado() && per.texto.includes('Troque o DM_BOT_TOKEN'), '.env com token recusado: o painel diz para trocar no .env');
	const logsEnv = logs.join('\n');
	ok(!logsEnv.includes(TOKEN_B.split('.')[2]) && !logsEnv.includes(TOKEN_B_RUIM.split('.')[2]) && logsEnv.includes('DM_BOT_TOKEN'), 'o token do .env não aparece no log (só o aviso)');
	process.env.DM_BOT_TOKEN = TOKEN;
	await segundoBot.conferirSegundoBotDoEnv();
	ok(segundoBot.segundoBotConectado() && segundoBot.idDoSegundoBot() === SEGUNDO_ID, '.env de volta ao primeiro bot');
	delete process.env.DM_BOT_TOKEN;

	// Desconectar
	const pergDc = await clicar('modal', 'edm:m:token', dono, { campos: { token: '' } });
	checarPainel('Enviar DM: confirmar desconectar', pergDc.ultimo);
	ok(segundoBot.segundoBotConectado() && pergDc.texto.includes('edm:tokentirar') && !pergDc.texto.includes(TOKEN), 'vazio: primeiro pergunta, sem mostrar o token');
	const dcOutro = await clicar('botao', 'edm:tokentirar', admin);
	ok(segundoBot.segundoBotConectado() && dcOutro.texto.includes('Só o dono do bot'), 'desconectar o segundo bot: só o dono do bot');
	const dc = await clicar('botao', 'edm:tokentirar', dono);
	ok(!segundoBot.segundoBotConectado() && dc.texto.includes('Segundo bot desconectado'), 'vazio: desconecta');
	const qtdDesc = pedidos.length;
	await membros.aoEntrar(membro('944000000000000004', 'SemSegundo', [cMembro]));
	await esperar(30);
	ok(pedidos.length === qtdDesc, 'desconectado: ninguém recebe');
	const hub2 = await clicar('botao', 'auto:inicio');
	ok(hub2.texto.includes('**Enviar DM** · ligado, mas falta o segundo bot'), 'Automações: o resumo do Enviar DM (ligado, mas sem o segundo bot)');

	// O /dm continua igual (pelo bot principal)
	const dmAntes = dms.length;
	const viaDm = await clicar('modal', 'dm:m:enviar', staff, { campos: { para: [comum.user], titulo: 'Aviso', mensagem: 'Oi', assinar: false } });
	ok(dms.length === dmAntes + 1 && dms.at(-1)?.para === comum.id && viaDm.texto.includes('Mensagem enviada'), 'o /dm continua mandando pelo bot principal');

	console.log = logAntes;
	console.warn = warnAntes;
	enviarDm.ajustarRitmoDaDm();
	segundoBot.definirTesteDoSegundoBot();
	enviarDm.zerarFilaDaDm();

	banco.salvarPendencias();
	console.log(falhas ? `\n${falhas} FALHA(S)` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log(e);
	process.exit(1);
});
