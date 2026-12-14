/**
 * Antes de a IA estudar um atendimento (e de guardar o que aprendeu), tira do texto o que é do
 * cliente ou é segredo: e-mails, CPF/CNPJ, telefones, códigos Pix, cartões, logins e senhas,
 * chaves de produto, tokens e links com dados. O que sobra é o jeito de atender, não o cliente.
 */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}[-.\s]?\d{2}\b/g;
const CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}[-.\s]?\d{2}\b/g;
const TELEFONE = /(?:\+?\d{2}\s?)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/g;
const PIX = /\b0002\d{2}\S{16,}/g;
const CARTAO = /\b(?:\d[ -]?){13,19}\b/g;
/** "senha: abc", "login = fulano", "email: x", "código: 1234"... */
const CAMPO_SECRETO =
	/\b(senha|password|pass|pwd|login|usu[aá]rio|user(?:name)?|e-?mail|c[oó]digo|code|chave|key|token|pin|cpf|rg|cart[aã]o|conta|account|nick|id)(\s*[:=]\s*)(\S+)/gi;
/** Chaves de produto: XXXXX-XXXXX-XXXXX */
const CHAVE_DE_PRODUTO = /\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,}\b/gi;
/** Sequências longas de letras e números (tokens, códigos, hashes). */
const TOKEN = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{20,}\b/g;
const NUMERO_LONGO = /\b\d{7,}\b/g;
const MENCAO = /<@[!&]?\d{5,25}>/g;
const CANAL = /<#\d{5,25}>/g;
const LINK = /https?:\/\/[^\s<>()]+/gi;

/** Só a parte do link que não tem dados (o endereço, sem o que vem depois do "?"). */
function linkSemDados(url: string): string {
	try {
		const u = new URL(url);
		if (/discord(?:app)?\.(?:gg|com)$/i.test(u.hostname) && /invite|^\/[\w-]+$/i.test(u.pathname)) return '[convite]';
		if (/cdn\.discordapp\.com|media\.discordapp\.net/i.test(u.hostname)) return '[anexo]';
		const caminho = u.pathname
			.split('/')
			.map((p) => (/[A-Za-z0-9_-]{20,}/.test(p) || /\d{6,}/.test(p) ? '…' : p))
			.join('/');
		return `${u.protocol}//${u.hostname}${caminho === '/' ? '' : caminho}`;
	} catch {
		return '[link]';
	}
}

export function anonimizar(texto: string): string {
	return texto
		.replace(LINK, (u) => linkSemDados(u))
		.replace(EMAIL, '[e-mail]')
		.replace(CAMPO_SECRETO, (_, campo: string, sep: string) => `${campo}${sep}[oculto]`)
		.replace(PIX, '[pix]')
		.replace(CNPJ, '[cnpj]')
		.replace(CPF, '[cpf]')
		.replace(CARTAO, (m) => (m.replace(/\D/g, '').length >= 13 ? '[cartão]' : m))
		.replace(TELEFONE, (m) => (m.replace(/\D/g, '').length >= 10 ? '[telefone]' : m))
		.replace(CHAVE_DE_PRODUTO, '[chave]')
		.replace(TOKEN, '[código]')
		.replace(NUMERO_LONGO, '[número]')
		.replace(MENCAO, '@alguém')
		.replace(CANAL, '#canal');
}
