import { htmlParaTexto } from '../leitor';
import { ErroDoEmail, destinosDe, formulario, lerTokens, pedirCru, textoDe, type Aplicativo, type MensagemLida, type Provedor, type Tokens } from './comum';

/**
 * Outlook, Hotmail e Microsoft 365 pelo Microsoft Graph, só leitura.
 *
 * O login é por código: o painel mostra um código curto, a pessoa abre a página da Microsoft, digita
 * e autoriza. O registro no Azure é um cliente público (sem segredo) e aceita contas pessoais.
 */

const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const API = 'https://graph.microsoft.com/v1.0/me';
export const ESCOPO_DO_OUTLOOK = 'openid profile email offline_access https://graph.microsoft.com/Mail.Read';

export interface CodigoDeLogin {
	/** O segredo da conversa com a Microsoft (não aparece para ninguém). */
	dispositivo: string;
	/** O que a pessoa digita. */
	codigo: string;
	pagina: string;
	venceEm: number;
}

export async function pedirCodigoDaMicrosoft(app: Aplicativo): Promise<CodigoDeLogin> {
	const r = await pedirCru(`${LOGIN}/devicecode`, formulario({ client_id: app.clientId, scope: ESCOPO_DO_OUTLOOK }));
	const dispositivo = textoDe(r.corpo.device_code);
	const codigo = textoDe(r.corpo.user_code);
	const pagina = textoDe(r.corpo.verification_uri);
	if (r.status !== 200 || !dispositivo || !codigo || !pagina) {
		if (r.status >= 500) throw new ErroDoEmail(`a Microsoft está fora do ar (erro ${r.status})`, 'rede', 0, r.status);
		throw new ErroDoEmail('a Microsoft recusou o aplicativo: confira o ID do aplicativo, se ele aceita contas pessoais e se "Permitir fluxos de clientes públicos" está em Sim', 'aplicativo', 0, r.status);
	}
	const dura = typeof r.corpo.expires_in === 'number' ? r.corpo.expires_in : 900;
	return { dispositivo, codigo, pagina: pagina.startsWith('https://') ? pagina : 'https://microsoft.com/devicelogin', venceEm: Date.now() + dura * 1000 };
}

/** O endereço que está no id_token (veio direto da Microsoft, por https). */
function enderecoDoIdToken(token: string | null): string | null {
	try {
		const dados = JSON.parse(Buffer.from((token ?? '').split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
		const e = textoDe(dados.email) ?? textoDe(dados.preferred_username);
		return e && e.includes('@') ? e.toLowerCase() : null;
	} catch {
		return null;
	}
}

export type RespostaDoLogin = { situacao: 'esperando' } | { situacao: 'recusado' | 'vencido' } | { situacao: 'pronto'; tokens: Tokens & { renovacao: string }; endereco: string };

/** A pessoa já autorizou? */
export async function conferirLoginDaMicrosoft(app: Aplicativo, dispositivo: string): Promise<RespostaDoLogin> {
	const r = await pedirCru(`${LOGIN}/token`, formulario({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: app.clientId, device_code: dispositivo }));
	const erro = textoDe(r.corpo.error);
	if (erro === 'authorization_pending' || erro === 'slow_down') return { situacao: 'esperando' };
	if (erro === 'authorization_declined' || erro === 'access_denied') return { situacao: 'recusado' };
	if (erro === 'expired_token' || erro === 'bad_verification_code' || erro === 'invalid_grant') return { situacao: 'vencido' };
	const t = lerTokens(r, 'a Microsoft');
	const endereco = enderecoDoIdToken(textoDe(r.corpo.id_token));
	if (!t.renovacao || !endereco) throw new ErroDoEmail('a Microsoft não mandou tudo o que preciso: tente conectar de novo', 'outro');
	return { situacao: 'pronto', tokens: { ...t, renovacao: t.renovacao }, endereco };
}

async function pedir(acesso: string, rota: string): Promise<Record<string, unknown> | null> {
	const r = await pedirCru(`${API}${rota}`, {
		headers: {
			Authorization: `Bearer ${acesso}`,
			Accept: 'application/json',
			// O ID imutável não muda quando a mensagem troca de pasta (senão ela seria tratada de novo)
			Prefer: 'outlook.body-content-type="text", IdType="ImmutableId"',
		},
	});
	if (r.status === 200) return r.corpo;
	if (r.status === 404) return null;
	if (r.status === 401) throw new ErroDoEmail('o Outlook recusou o acesso', 'reconectar', 0, 401);
	if (r.status === 429) throw new ErroDoEmail('o Outlook pediu para esperar (muitos pedidos)', 'limite', r.esperar, 429);
	if (r.status === 403) throw new ErroDoEmail('o Outlook negou o acesso às mensagens (falta a permissão Mail.Read)', 'aplicativo', 0, 403);
	throw new ErroDoEmail(`o Outlook respondeu com o erro ${r.status}`, r.status >= 500 ? 'rede' : 'outro', r.esperar, r.status);
}

const enderecoDo = (v: unknown) => textoDe((v as { emailAddress?: { address?: unknown } } | null)?.emailAddress?.address);

export function lerDoOutlook(m: Record<string, unknown>): MensagemLida | null {
	const id = textoDe(m.id);
	const recebidaEm = Date.parse(textoDe(m.receivedDateTime) ?? '');
	if (!id || !Number.isFinite(recebidaEm)) return null;
	const cabecalhos = (Array.isArray(m.internetMessageHeaders) ? m.internetMessageHeaders : [])
		.map((h) => h as { name?: unknown; value?: unknown })
		.filter((h): h is { name: string; value: string } => typeof h?.name === 'string' && typeof h.value === 'string')
		.map((h) => ({ nome: h.name.toLowerCase(), valor: h.value }));
	const corpo = (m.body ?? {}) as { content?: unknown; contentType?: unknown };
	const conteudo = (textoDe(corpo.content) ?? '').slice(0, 500_000);
	const listados = [m.toRecipients, m.ccRecipients].flatMap((l) => (Array.isArray(l) ? l : [])).map(enderecoDo).filter((e): e is string => !!e);
	return {
		id,
		de: enderecoDo(m.from) ?? '',
		para: destinosDe(cabecalhos, listados),
		assunto: textoDe(m.subject) ?? '',
		recebidaEm,
		corpos: [corpo.contentType === 'html' ? htmlParaTexto(conteudo) : conteudo].filter((c) => c.trim()),
		// O de cima é o que o Outlook escreveu ao receber; os outros vieram com a mensagem
		autenticacao: cabecalhos.find((h) => h.nome === 'authentication-results')?.valor ?? null,
	};
}

export const microsoft: Provedor = {
	id: 'microsoft',
	nome: 'Outlook',
	async listar(acesso, desde) {
		const params = new URLSearchParams({
			$filter: `receivedDateTime ge ${new Date(desde).toISOString()}`,
			$orderby: 'receivedDateTime desc',
			$select: 'id,from,receivedDateTime',
			$top: '50',
		});
		const r = await pedir(acesso, `/messages?${params}`);
		return (Array.isArray(r?.value) ? r.value : []).flatMap((m) => {
			const id = textoDe((m as { id?: unknown })?.id);
			return id ? [{ id, de: enderecoDo((m as { from?: unknown }).from) ?? '' }] : [];
		});
	},
	async ler(acesso, id) {
		const r = await pedir(acesso, `/messages/${encodeURIComponent(id)}?$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,internetMessageHeaders`);
		return r && lerDoOutlook(r);
	},
	async renovar(app, renovacao) {
		return lerTokens(await pedirCru(`${LOGIN}/token`, formulario({ client_id: app.clientId, grant_type: 'refresh_token', refresh_token: renovacao, scope: ESCOPO_DO_OUTLOOK })), 'a Microsoft');
	},
};
