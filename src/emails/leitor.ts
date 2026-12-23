import { decodificarEntidades } from '../loja/descricao';
import { doDominio, type Servico } from './servicos';

/**
 * Lê uma mensagem e decide: tem um código de verificação? Qual? Nada aqui guarda nem mostra nada.
 *
 * Na dúvida, não envia: um código errado trava a conta do cliente, e um pedido de troca de senha é
 * assunto do dono da conta. Esses casos vão para a equipe.
 */

export type Leitura =
	| { tipo: 'codigo'; codigo: string; /** Por quantos minutos vale (o que a mensagem diz, ou 15). */ minutos: number }
	| { tipo: 'sem_codigo' }
	/** Dois números parecem o código. */
	| { tipo: 'duvida' }
	/** Troca de senha ou de e-mail, compra... */
	| { tipo: 'bloqueada' };

const MAX_TEXTO = 60_000;
const VALIDADE_PADRAO = 15;

/** Minúsculas e sem acentos, letra por letra (as posições não mudam). */
export const simples = (t: string) =>
	[...t]
		.map((c) => {
			const s = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
			return s.length === c.length ? s : c;
		})
		.join('');

/** Tira cada trecho que começa em `abre` e vai até `fecha` (sem fechar, vai até o fim). Uma passada só: uma mensagem feita para travar não trava. */
function semBlocos(t: string, abre: RegExp, fecha: (abertura: string) => string): string {
	const minusculo = t.toLowerCase();
	let limpo = '';
	let i = 0;
	abre.lastIndex = 0;
	for (let m = abre.exec(minusculo); m; m = abre.exec(minusculo)) {
		limpo += t.slice(i, m.index);
		const fim = fecha(m[0]);
		const onde = minusculo.indexOf(fim, m.index + m[0].length);
		if (onde < 0) return limpo;
		i = abre.lastIndex = onde + fim.length;
	}
	return limpo + t.slice(i);
}

/** O HTML do e-mail como texto, uma ideia por linha. */
export function htmlParaTexto(html: string): string {
	const semComentarios = semBlocos(html.slice(0, 400_000), /<!--/g, () => '-->');
	return semBlocos(semComentarios, /<(?:style|script|head|title)\b/g, (a) => `</${a.slice(1)}>`)
		.replace(/<br\b[^<>]*>/gi, '\n')
		.replace(/<\/(p|div|li|h\d|tr|table|section|article|td|th)>/gi, (_, t: string) => (/^t[dh]$/i.test(t) ? ' ' : '\n'))
		.replace(/<[^<>]*>/g, '')
		.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m) => decodificarEntidades(m));
}

const arrumar = (t: string) =>
	t
		.slice(0, MAX_TEXTO)
		// Espaços invisíveis que os e-mails de propaganda usam
		.replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g, '')
		.replace(/\r/g, '')
		.replace(/[ \t\u00a0\u2000-\u200a\u202f]+/g, ' ')
		// Links e endereços têm números que não são o código
		.replace(/\bhttps?:\/\/\S+/gi, ' ')
		.replace(/\bwww\.\S+/gi, ' ')
		.replace(/[^\s@<>]{1,64}@[^\s@<>]{1,255}/g, ' ')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.join('\n');

const PERTO = ['codigo', 'code', 'passcode', 'otp', 'uso unico', 'acesso unico', 'one-time', 'one time', 'pin', 'verificacao', 'verification', 'verificar', 'verify', 'clave'];

/** Assuntos que não são login: quem decide é o dono da conta. */
const SENSIVEIS = [
	/(redefin|troc|alter|mud|recuper)\w* (de |da |do |a |o |sua |seu |minha |meu )*(e-?mail|telefone|celular)/,
	/(reset|change|update|recover)\w* (your |the |account |my )*(e-?mail|phone)/,
	/(restablec|cambi)\w* (de |tu |su |la |el )*correo/,
	/(exclu|encerr|cancel)\w* (a |de |da |sua )*conta/,
	/(delete|close) (your |the )*account/,
	/(aprov|autoriz|confirm)\w* (a |o |sua |seu |uma |um |de )*(compra|pagamento)/,
	/(approve|authorize|confirm) (your |a |the |this )*(purchase|payment)/,
];
/** Troca de senha: também é do dono da conta, a não ser que a loja ligue os códigos de recuperação. */
const DE_SENHA = [
	/(redefin|troc|alter|mud|recuper)\w* (de |da |do |a |o |sua |seu |minha |meu )*senha/,
	/(reset|change|update|recover)\w* (your |the |account |my )*password/,
	/password (reset|change)/,
	/(restablec|cambi)\w* (de |tu |su |la |el )*contrasena/,
];
/** "Se você não pediu, troque a senha": é o aviso de rodapé, e não o assunto da mensagem. */
const AVISO_COMUM = /\b(se (voce |vc |isso |isto )?nao|caso (voce |nao )|if (you|this|it) (did|didn|was|wasn|do|don|have|haven)|didn.?t (request|make|try)|nao (foi voce|solicitou|pediu)|si no|nunca|never|nao compartilhe|do not share)/;

/** "Identificamos um novo login": só avisa, nunca traz código. O conselho de trocar a senha não faz dela um pedido de troca. */
const AVISO_DE_LOGIN = /\b(nov[oa] (login|acesso|dispositivo|conexao)|new (login|sign-?in|device)|nuevo (inicio de sesion|dispositivo))\b/;

const temFrase = (texto: string, frases: readonly string[]) => frases.some((f) => new RegExp(`(^|[^a-z0-9])${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(texto));

function ehSensivel(s: Servico, assunto: string, corpo: string, recuperacao: boolean): boolean {
	const extras = s.bloqueios.map(simples);
	const padroes = recuperacao ? SENSIVEIS : [...SENSIVEIS, ...DE_SENHA];
	const avaliar = (frase: string) => padroes.some((r) => r.test(frase)) || temFrase(frase, extras);
	if (avaliar(assunto)) return true;
	return corpo.split(/\n|(?<=[.!?]) /).some((f) => f.length > 3 && !AVISO_COMUM.test(f) && avaliar(f));
}

interface Candidato {
	valor: string;
	inicio: number;
	fim: number;
}

function candidatos(texto: string, s: Servico): Candidato[] {
	const achados: Candidato[] = [];
	const por = (r: RegExp) => {
		for (const m of texto.matchAll(r)) {
			const valor = m[0].replace(/[\s-]/g, '');
			if (s.tamanhos.includes(valor.length)) achados.push({ valor, inicio: m.index, fim: m.index + m[0].length });
		}
	};
	// 123456
	por(/(?<![\w.,:/#$€£+@&-])\d{4,10}(?![\w@/]|[.,:-]\d)/g);
	// 123 456 e 123-456
	por(/(?<![\w.,:/#$€£+@&-]|\d )\d{3}[ -]\d{3}(?![\w@/-]| \d|[.,:]\d)/g);
	// 1 2 3 4 5 6 (um número em cada quadradinho)
	por(/(?<![^\s]|\d\s)\d(?:\s\d){3,9}(?!\S|\s\d)/g);
	if (s.letras) for (const m of texto.matchAll(/(?<![\w.,:/#$€£+@&-])(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{4,10}(?![\w@/])/g)) if (s.tamanhos.includes(m[0].length)) achados.push({ valor: m[0], inicio: m.index, fim: m.index + m[0].length });
	return achados;
}

/** Quanto o número parece o código (null = não é). */
function pontuar(c: Candidato, texto: string, normal: string, s: Servico): number | null {
	const antes = normal.slice(Math.max(0, c.inicio - 140), c.inicio);
	const depois = normal.slice(c.fim, c.fim + 70);
	const linhaAntes = antes.slice(antes.lastIndexOf('\n') + 1);
	const linhaDepois = depois.split('\n')[0];
	// "vence em 1500 minutos", "R$ 1500", "ligue 0800"
	if (/^\s*(minuto|minute|min\b|hora|hour|dia|day|segundo|second|%|px|reais|brl|usd)/.test(linhaDepois)) return null;
	if (/(r\$|us\$|brl|usd|€|£)\s*$/.test(linhaAntes)) return null;
	if (/(pedido|order|protocolo|cep|zip|cnpj|cpf|telefone|phone|tel|ligue|fax|suite|caixa postal|po box|p\.o\. box|ticket|caso|case|referencia|reference)\W*(n[ºo.]*|number|id|#|:)?\W*$/.test(linhaAntes.slice(-32))) return null;
	// "Ligue 0800 123456": o número todo é o telefone
	if (/(ligue|call|telefone|phone|tel|fax|whatsapp|sac)\W{0,3}[\d\s().+-]*$/.test(linhaAntes.slice(-40)) || /\b0[389]00[\s-]*$/.test(linhaAntes)) return null;
	const palavras = [...PERTO, ...s.palavras.map(simples)];
	const sozinho = !linhaAntes.trim() && !linhaDepois.trim();
	const pertoAntes = temFrase(antes, palavras);
	const pertoDepois = temFrase(depois, palavras);
	let n = 0;
	if (pertoAntes) n += 3;
	else if (pertoDepois) n += 2;
	if (temFrase(linhaAntes, palavras)) n += 2;
	if (sozinho) n += 3;
	if (/[:：]\s*$/.test(antes)) n += 1;
	// Anos e endereços: "© 2026 Netflix", "Los Gatos, CA 95032"
	if (/^(19|20)\d\d$/.test(c.valor)) n -= /(©|\(c\)|copyright|de|,|\/)\s*$/.test(linhaAntes) || !sozinho ? 5 : 2;
	if (/\b[A-Z]{2},? $/.test(texto.slice(Math.max(0, c.inicio - 5), c.inicio))) n -= 5;
	return n;
}

const MINIMO = 4;

function validade(normal: string): number {
	for (const m of normal.matchAll(/(\d{1,3})\s*(minuto|minute|min\b|hora|hour)/g)) {
		const perto = normal.slice(Math.max(0, m.index - 80), m.index + m[0].length + 50);
		if (!/(expir|venc|valid|vale|val[ei]do|proximos|next|within|dentro de)/.test(perto)) continue;
		const minutos = Number(m[1]) * (m[2].startsWith('h') ? 60 : 1);
		if (minutos >= 1) return Math.min(30, minutos);
	}
	return VALIDADE_PADRAO;
}

/** O que a mensagem deste serviço traz. `recuperacao`: aceita o código de uma troca de senha. */
export function lerMensagem(s: Servico, assunto: string, corpo: string, recuperacao = false): Leitura {
	const a = arrumar(assunto);
	const c = arrumar(corpo);
	if (ehSensivel(s, simples(a), simples(c), recuperacao)) return { tipo: AVISO_DE_LOGIN.test(simples(a)) && !ehSensivel(s, simples(a), '', recuperacao) ? 'sem_codigo' : 'bloqueada' };
	const pontos = new Map<string, number>();
	for (const [texto, extra] of [
		[a, 1],
		[c, 0],
	] as const) {
		const normal = simples(texto);
		for (const x of candidatos(texto, s)) {
			const n = pontuar(x, texto, normal, s);
			if (n !== null) pontos.set(x.valor, Math.max(pontos.get(x.valor) ?? -99, n + extra));
		}
	}
	const [primeiro, segundo] = [...pontos].sort((x, y) => y[1] - x[1]);
	if (!primeiro || primeiro[1] < MINIMO) return { tipo: 'sem_codigo' };
	if (segundo && segundo[1] >= MINIMO && segundo[1] >= primeiro[1] - 1) return { tipo: 'duvida' };
	return { tipo: 'codigo', codigo: primeiro[0], minutos: validade(simples(c)) };
}

/**
 * A mensagem veio mesmo do serviço? Vale o que o Gmail ou o Outlook conferiu ao receber
 * (Authentication-Results): DMARC, ou a assinatura DKIM, de um domínio do serviço. O remetente
 * sozinho não prova nada: qualquer um escreve "netflix.com" ali.
 */
export function mensagemAutentica(resultados: string | null, s: Pick<Servico, 'dominios'>): boolean {
	// Entre aspas e entre parênteses pode haver texto escolhido por quem mandou: nada dali conta
	const t = (resultados ?? '')
		.slice(0, 10_000)
		.toLowerCase()
		.replace(/"(?:\\.|[^"\\])*"/g, ' ')
		.replace(/\([^()]*\)/g, ' ');
	if (/["()]/.test(t) || /\bdmarc\s*=\s*(fail|temperror|permerror)/.test(t)) return false;
	for (const parte of t.split(';')) {
		const m = /^\s*(dmarc|dkim)\s*=\s*pass\b/.exec(parte);
		if (!m) continue;
		const campos = m[1] === 'dmarc' ? /\bheader\.from\s*=\s*@?([a-z0-9.-]+)/ : /\bheader\.(?:d|i)\s*=\s*(?:[^\s@]*@)?([a-z0-9.-]+)/;
		const dominio = campos.exec(parte)?.[1]?.replace(/\.$/, '');
		if (dominio && doDominio(dominio, s.dominios)) return true;
	}
	return false;
}

/** Lê as versões do corpo (texto puro e HTML): elas dizem a mesma coisa, mas às vezes só uma traz o código. */
export function lerVersoes(s: Servico, assunto: string, corpos: readonly string[], recuperacao = false): Leitura {
	const lidas = (corpos.length ? corpos : ['']).map((c) => lerMensagem(s, assunto, c, recuperacao));
	const travada = lidas.find((l) => l.tipo === 'bloqueada') ?? lidas.find((l) => l.tipo === 'duvida');
	if (travada) return travada;
	const codigos = lidas.filter((l) => l.tipo === 'codigo');
	if (!codigos.length) return { tipo: 'sem_codigo' };
	return codigos.every((l) => l.codigo === codigos[0].codigo) ? { ...codigos[0], minutos: Math.min(...codigos.map((l) => l.minutos)) } : { tipo: 'duvida' };
}
