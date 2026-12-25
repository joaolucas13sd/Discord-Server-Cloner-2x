/* O mundo das conferências do Auth: dois servidores, a equipe, os clientes, o login do Discord e o Worker ligados ao bot. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { BOT_ID, DONO, SRC, botoesDe, canal, cargo, checarPainel, clicar, client, criarServidor, erroDoDiscord, membro, textos, usuario, usuarios } from './discord';
import { Navegador, SEGREDO_BOT, WORKER, fetchDoAuth, lerPagina, ligarWorker, oauth, portal } from './auth';

export const mod = (nome: string) => require(`${SRC}/${nome}`);

// ---------- O relógio ----------
let desvio = 0;
const relogioDeVerdade = Date.now;
Date.now = () => relogioDeVerdade() + desvio;
export const MINUTO = 60_000, HORA = 60 * MINUTO, DIA = 24 * HORA;
export const andar = (ms: number) => void (desvio += ms);

// ---------- Servidores e pessoas ----------
export const DONA = '600000000000000020', ADM = '600000000000000021', LIBERADO = '600000000000000022', SUPORTE = '600000000000000023';
usuario(DONA, 'Dona'), usuario(ADM, 'Adm'), usuario(LIBERADO, 'Liberado'), usuario(SUPORTE, 'Suporte');
/** O servidor da loja: a dona não é a dona do bot. */
export const g = criarServidor('900000000000000001', 'Rei Dos Nitros', DONA, { permissoesReais: true });
export const outro = criarServidor('900000000000000002', 'Outro Servidor', DONA, { permissoesReais: true });
export const cargos = {
	adm: cargo(g, '800000000000000001', 'ADM', 40, P.Administrator),
	liberado: cargo(g, '800000000000000002', 'Cuida do Auth', 20, 0n),
	suporte: cargo(g, '800000000000000003', 'Suporte', 21, 0n),
	verificado: cargo(g, '800000000000000004', 'Verificado', 5, 0n),
	naoVerificado: cargo(g, '800000000000000005', 'Não verificado', 4, 0n),
	vip: cargo(g, '800000000000000006', 'VIP', 6, 0n),
	acima: cargo(g, '800000000000000007', 'Acima do bot', 60, 0n),
	perigoso: cargo(g, '800000000000000008', 'Moderador', 10, P.BanMembers),
	deBot: cargo(g, '800000000000000009', 'Integração', 7, 0n, true),
};
export const canais = {
	verificar: canal(g, '810000000000000001', 'verifique-se', ChannelType.GuildText),
	geral: canal(g, '810000000000000002', 'geral', ChannelType.GuildText),
	logs: canal(g, '810000000000000003', 'logs-bot', ChannelType.GuildText),
	outro: canal(outro, '810000000000000004', 'verificar', ChannelType.GuildText),
};
export const equipe = {
	dono: membro(g, DONO, [cargos.adm]),
	dona: g.members.cache.get(DONA),
	adm: membro(g, ADM, [cargos.adm]),
	liberado: membro(g, LIBERADO, [cargos.liberado]),
	suporte: membro(g, SUPORTE, [cargos.suporte]),
};
let proximo = 0;
/** Alguém novo no servidor, com um navegador. */
export function cliente(nome: string, servidor: any = g, roles: any[] = []) {
	const id = `6100000000000${String(++proximo).padStart(5, '0')}`;
	usuario(id, nome, { username: nome.toLowerCase().replace(/[^a-z0-9]/g, '') });
	const m = membro(servidor, id, roles);
	return Object.assign(m, { nav: new Navegador({ id, username: usuarios.get(id).username, global_name: nome }) });
}

// ---------- O bot ----------
export const sessoes = mod('auth/sessoes'), dados = mod('auth/dados'), contas = mod('auth/contas'), eventos = mod('auth/eventos'), acoes = mod('auth/acoes'), bancoDoAuth = mod('auth/banco'), cargosDoAuth = mod('auth/cargos');
/** Liga tudo com as esperas curtas. `pronto`: já com o login do Discord e a verificação ligada. */
export async function montar({ pronto = true } = {}) {
	await ligarWorker();
	globalThis.fetch = fetchDoAuth;
	client.rest.get = async () => ({ id: portal.clientId, redirect_uris: portal.retornos });
	client.rest.delete = async (rota: string) => {
		const [, canalId, mensagemId] = /channels\/(\d+)\/messages\/(\d+)/.exec(rota) ?? [];
		const c = [...client.guilds.cache.values()].map((s: any) => s.channels.cache.get(canalId)).find(Boolean);
		if (!c) throw erroDoDiscord(10003, 404);
		if (c.falharApagar) throw c.falharApagar;
		await c.messages.delete(mensagemId);
	};
	client.users.cache = usuarios;
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	// Os ícones do bot, como em produção
	let icone = 300000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icone++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);
	mod('site/fila').salvarConexaoDoSite({ url: WORKER, segredo: SEGREDO_BOT }, g.id);
	Object.assign(sessoes.ritmoDosRetornos, { rapido: 1, lento: 1, maior: 1 });
	Object.assign(mod('auth/oauth').ritmoDoLogin, { entre: 1, maiorEspera: 50 });
	mod('logs/dados').definirCanalPadrao(g, canais.logs.id);
	mod('permissoes').salvarCargosDaFuncao(g.id, 'auth', [cargos.liberado.id]);
	if (!bancoDoAuth.abrirBanco()) throw new Error(`o banco não abriu: ${bancoDoAuth.problemaDoBanco()}`);
	if (!pronto) return;
	dados.guardarSegredo(portal.clientSecret);
	dados.mudarConfig(g.id, (c: any) => Object.assign(c, { ativo: true, dar: [cargos.verificado.id], tirar: [cargos.naoVerificado.id] }));
}
/** O bot busca no site quem voltou do Discord e termina os logins. */
export async function rodar() {
	await new Promise((r) => setTimeout(r, 3));
	await sessoes.rodadaDosRetornos(client);
	await sessoes._loginsEmAndamento();
}

// ---------- O que a pessoa faz ----------
export const linkDoLogin = (p: any): string | undefined => botoesDe(p).find((b) => b.url?.startsWith('https://discord.com/oauth2/authorize'))?.url;
/** Toca no botão do painel. */
export async function tocar(m: any, id = 'verif:comecar', op: any = {}) {
	const r = await clicar(m.guild, 'botao', id, m, { channelId: m.guild === g ? canais.verificar.id : canais.outro.id, ...op });
	checarPainel(`${id} (${m.displayName})`, r.ultimo);
	return { ...r, r, link: linkDoLogin(r.ultimo) };
}
/** Do botão até o fim. Devolve a tela no Discord e a página do navegador. */
export async function verificar(m: any, op: { cancelar?: boolean; escopo?: string; nav?: Navegador; id?: string } = {}) {
	const t = await tocar(m, op.id);
	if (!t.link) return { t, tela: textos(t.r.ultimo), pagina: null as any };
	const nav = op.nav ?? m.nav;
	const volta = nav.autorizar(t.link, op);
	const primeira = lerPagina((await nav.abrir(volta)).html);
	await rodar();
	return { t, volta, primeira, tela: textos(t.r.edicoes.at(-1) ?? t.r.ultimo), final: t.r.edicoes.at(-1), pagina: lerPagina((await nav.abrir(volta)).html) };
}

// ---------- O que ficou registrado ----------
export const filas = () => mod('logs/registrar')._filasVazias();
/** Os títulos dos registros do canal, na ordem. */
export async function registros(c: any = canais.logs): Promise<string[]> {
	await filas();
	return c.mensagens.map((m: any) => textos(m.p));
}
export const tiposDe = (pessoa: string | null, servidor = g.id): string[] => eventos.listarEventos(servidor, { ...(pessoa ? { pessoa } : {}), porPagina: 100 }).eventos.map((e: any) => e.tipo).reverse();

/** Tudo o que está gravado no disco do bot, junto. */
export function noDisco(): string {
	mod('armazenamento').salvarPendencias();
	const partes: string[] = [];
	const ler = (pasta: string) => {
		for (const f of fs.readdirSync(pasta, { withFileTypes: true })) {
			const c = path.join(pasta, f.name);
			if (f.isDirectory()) ler(c);
			else partes.push(fs.readFileSync(c, 'latin1'));
		}
	};
	ler(process.env.DATA_DIR!);
	return partes.join('\n');
}
/** Os segredos que já passaram pelo login: nenhum pode aparecer em lugar nenhum. */
export const segredosDoLogin = (): string[] => [portal.clientSecret, SEGREDO_BOT, ...oauth.tokens.keys(), ...oauth.codigos.keys()];
