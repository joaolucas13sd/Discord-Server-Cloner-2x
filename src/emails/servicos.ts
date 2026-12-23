/**
 * Os serviços que mandam códigos. Cada um é só uma ficha (de que domínios ele escreve, como é o
 * código, que palavras aparecem perto dele): serviço novo, ou um que mudou o e-mail, é resolvido em
 * /painel → Configurações → E-mails → Serviços, sem mexer no código.
 */

export interface Servico {
	id: string;
	nome: string;
	/** Domínios de onde ele escreve (os subdomínios valem: "netflix.com" aceita account.netflix.com). */
	dominios: string[];
	/** Tamanhos aceitos do código. */
	tamanhos: number[];
	/** O código também pode ter letras maiúsculas (ABC123). */
	letras: boolean;
	/** Palavras a mais que aparecem perto do código. */
	palavras: string[];
	/** Palavras a mais que bloqueiam a mensagem (só a equipe vê). */
	bloqueios: string[];
}

const servico = (id: string, nome: string, dominios: string[], tamanhos: number[], extra: Partial<Servico> = {}): Servico => ({ id, nome, dominios, tamanhos, letras: false, palavras: [], bloqueios: [], ...extra });

/** Os que já vêm prontos. Só domínios dos próprios serviços: a mensagem ainda precisa ter a assinatura deles. */
export const SERVICOS_PRONTOS: readonly Servico[] = [
	servico('disney', 'Disney+', ['disneyplus.com', 'disney.com', 'disneyaccount.com'], [6]),
	servico('netflix', 'Netflix', ['netflix.com'], [4, 6, 8]),
	servico('hbomax', 'HBO Max', ['hbomax.com', 'max.com'], [6]),
	servico('prime', 'Prime Video', ['primevideo.com', 'amazon.com', 'amazon.com.br'], [6], { bloqueios: ['pagamento', 'payment', 'compra', 'purchase'] }),
	servico('spotify', 'Spotify', ['spotify.com'], [6]),
	servico('crunchyroll', 'Crunchyroll', ['crunchyroll.com'], [4, 5, 6]),
];

export const MAX_SERVICOS = 25;
export const ehPronto = (id: string) => SERVICOS_PRONTOS.some((s) => s.id === id);

const DOMINIO = /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
/** Provedores de e-mail comuns: qualquer pessoa cria um endereço neles, então não provam quem escreveu. */
const DE_QUALQUER_UM = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.br', 'icloud.com', 'proton.me', 'protonmail.com', 'uol.com.br', 'bol.com.br', 'terra.com.br']);

/** Lê os domínios digitados (um por linha ou separados por vírgula). */
export function lerDominios(texto: string): { dominios: string[] } | { erro: string } {
	const partes = texto
		.toLowerCase()
		.split(/[\s,;]+/)
		.map((p) => p.replace(/^.*@/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
		.filter(Boolean);
	const dominios = [...new Set(partes)];
	if (!dominios.length) return { erro: 'escreva pelo menos um domínio (ex.: netflix.com)' };
	if (dominios.length > 10) return { erro: 'são até 10 domínios por serviço' };
	for (const d of dominios) {
		if (!DOMINIO.test(d)) return { erro: `“${d.slice(0, 40)}” não parece um domínio (ex.: netflix.com)` };
		if (DE_QUALQUER_UM.has(d)) return { erro: `“${d}” é de e-mails comuns: qualquer pessoa poderia mandar um código falso. Use o domínio do próprio serviço` };
	}
	return { dominios };
}

/** "6", "4, 6", "4 a 8", "6 letras e números". */
export function lerTamanhos(texto: string): { tamanhos: number[]; letras: boolean } | null {
	const letras = /letra/i.test(texto);
	const faixa = /(\d+)\s*(?:a|até|-)\s*(\d+)/i.exec(texto);
	const numeros = faixa ? Array.from({ length: Math.max(0, Math.min(12, Number(faixa[2])) - Number(faixa[1]) + 1) }, (_, k) => Number(faixa[1]) + k) : (texto.match(/\d+/g) ?? []).map(Number);
	const tamanhos = [...new Set(numeros)].sort((a, b) => a - b);
	return tamanhos.length && tamanhos.every((n) => n >= 4 && n <= 10) ? { tamanhos, letras } : null;
}

export const descreverTamanhos = (s: Pick<Servico, 'tamanhos' | 'letras'>) => {
	const t = s.tamanhos;
	const seguidos = t.length > 2 && t.every((n, i) => !i || n === t[i - 1] + 1);
	const n = seguidos ? `${t[0]} a ${t.at(-1)}` : t.join(' ou ');
	return `${n} ${s.letras ? 'letras e números' : 'números'}`;
};

/** Palavras separadas por vírgula ou linha. */
export const lerPalavras = (texto: string) =>
	[
		...new Set(
			texto
				.split(/[,;\n]+/)
				.map((p) => p.replace(/\s+/g, ' ').trim().slice(0, 40))
				.filter((p) => p.length >= 3),
		),
	].slice(0, 15);

/** O domínio (ou um subdomínio dele) está na lista? */
export const doDominio = (dominio: string, lista: readonly string[]) => lista.some((d) => dominio === d || dominio.endsWith(`.${d}`));

/** "Disney+ <Não-Responda@Mail.disneyplus.com>" → "não-responda@mail.disneyplus.com" */
export function enderecoDe(campo: string): string {
	const m = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(campo.trim());
	const e = (m ? m[1] : campo).trim().toLowerCase();
	return /^[^\s@<>",]+@[^\s@<>",]+$/.test(e) ? e : '';
}

export const dominioDe = (endereco: string) => endereco.slice(endereco.lastIndexOf('@') + 1);

/** De qual serviço é a mensagem, pelo endereço de quem mandou. */
export const servicoDoRemetente = (servicos: readonly Servico[], de: string): Servico | undefined => {
	const e = enderecoDe(de);
	return e ? servicos.find((s) => doDominio(dominioDe(e), s.dominios)) : undefined;
};
