import { conexao as conexaoDosClientes } from '../clientes/dados';
import { conexaoDosPedidos } from '../pedidos/dados';
import { apiDoSite } from '../pontos/vinculos';
import { conexaoDoSite } from '../site/fila';
import { enderecosUsados, type Endereco } from './sinais';

/** Os serviços de fora que o bot usa, pelo endereço, e os módulos que param quando um deles cai. */
export interface Integracao {
	nome: string;
	modulos: readonly string[];
	/** Tudo depende dele: fora do ar é crítico. */
	essencial?: true;
}

const DO_SITE = ['pedidos', 'restock', 'entregas_dm', 'feedback_dm', 'streamings', 'presentes', 'robux', 'afiliados', 'niveis', 'nitro', 'decoracoes', 'impulsos', 'vendas'] as const;
const CONHECIDAS: Record<string, Integracao> = {
	'discord.com': { nome: 'API do Discord', modulos: [], essencial: true },
	'api.ereemby.app': { nome: 'Ereemby (loja)', modulos: ['posts', 'divulgacao', 'compras', 'avaliacoes', 'vendas', 'premios', 'pontos', 'entregas', 'identificacao', 'esgotados'] },
	'api.groq.com': { nome: 'Groq (IA)', modulos: ['ia'] },
	'api.anthropic.com': { nome: 'Claude (IA)', modulos: ['ia'] },
	'graph.microsoft.com': { nome: 'Outlook', modulos: ['emails'] },
	'login.microsoftonline.com': { nome: 'Outlook (entrada)', modulos: ['emails'] },
	'gmail.googleapis.com': { nome: 'Gmail', modulos: ['emails'] },
	'oauth2.googleapis.com': { nome: 'Gmail (entrada)', modulos: ['emails'] },
	'api.brevo.com': { nome: 'Brevo (envio de e-mails)', modulos: ['identificacao'] },
	'api.resend.com': { nome: 'Resend (envio de e-mails)', modulos: ['identificacao'] },
	'api.steampowered.com': { nome: 'Steam', modulos: [] },
	'bsproxy.royaleapi.dev': { nome: 'Brawl Stars', modulos: [] },
	'fortnite-api.com': { nome: 'Fortnite', modulos: [] },
	'api.mojang.com': { nome: 'Minecraft', modulos: [] },
	'sessionserver.mojang.com': { nome: 'Minecraft (skins)', modulos: [] },
	'users.roblox.com': { nome: 'Roblox (contas)', modulos: [] },
	'thumbnails.roblox.com': { nome: 'Roblox (skins)', modulos: [] },
};

/** As conhecidas e as que o dono do bot conectou (o endereço delas muda de loja para loja). */
export function integracoes(): Map<string, Integracao> {
	const todas = new Map(Object.entries(CONHECIDAS));
	const conectadas: [string | undefined, Integracao][] = [
		[conexaoDosClientes()?.url, { nome: 'Site: cadastro dos clientes', modulos: ['clientes', 'niveis'] }],
		[apiDoSite()?.url, { nome: 'Site: Kiro Points', modulos: ['pontos'] }],
		[conexaoDoSite()?.url, { nome: 'Site: fila das encomendas e login do Auth', modulos: ['encomendas', 'auth'] }],
		[conexaoDosPedidos()?.url, { nome: 'Site: pedidos e avisos', modulos: DO_SITE }],
	];
	for (const [url, i] of conectadas) {
		if (!url || !URL.canParse(url)) continue;
		const host = new URL(url).hostname;
		const outra = todas.get(host);
		// Duas conexões no mesmo endereço: caem juntas
		todas.set(host, outra ? { ...i, modulos: [...new Set([...outra.modulos, ...i.modulos])] } : i);
	}
	return todas;
}

export const integracoesUsadas = (): { i: Integracao; e: Readonly<Endereco> }[] => {
	const todas = integracoes();
	return enderecosUsados().flatMap((e) => (todas.has(e.host) ? [{ i: todas.get(e.host)!, e }] : []));
};
