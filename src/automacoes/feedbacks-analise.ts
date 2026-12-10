/**
 * Análise do texto dos feedbacks: se parece negativo, por quê, e o que dá para tirar dele
 * (a nota, o tempo de espera e o assunto).
 */

export interface AnaliseFeedback {
	negativo: boolean;
	/** Palavras e trechos que pesaram para negativo, do jeito que a pessoa escreveu. */
	motivos: string[];
	/** A nota que a pessoa deu ("0/10", "Nota 3", "1 estrela"), se deu uma. */
	avaliacao: string | null;
	/** Quanto tempo a pessoa diz que esperou ("2 dias", "demorou muito"), se disse. */
	espera: string | null;
	/** Assuntos do feedback (Atendimento, Entrega...). */
	categorias: string[];
}

const MAX_MOTIVOS = 6;

/**
 * O texto em minúsculas e sem acentos, e de onde veio cada letra no original
 * (para mostrar os trechos encontrados como a pessoa escreveu, com acentos).
 */
function normalizar(original: string): { t: string; origem: number[] } {
	let t = '';
	const origem: number[] = [];
	let pos = 0;
	for (const ch of original) {
		const n = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
		for (let k = 0; k < n.length; k++) origem.push(pos);
		t += n;
		pos += ch.length;
	}
	origem.push(pos);
	return { t, origem };
}

/** O trecho [inicio, fim) do texto normalizado, como estava no original. */
function noOriginal(original: string, origem: number[], inicio: number, fim: number): string {
	let ate = origem[fim];
	// Acentos digitados separados da letra ficam junto com ela
	while (ate < original.length && /\p{M}/u.test(original[ate])) ate++;
	return original.slice(origem[inicio], ate).replace(/\s+/g, ' ').trim();
}

/** Troca o que a expressão achar por espaços do mesmo tamanho (as posições continuam batendo com o original). */
const apagar = (t: string, r: RegExp) => t.replace(r, (s) => ' '.repeat(s.length));

/** Frases que parecem negativas, mas não são ("não demorou", "nada ruim"...). */
const NEUTRAS = [
	/\bnao (e|eh|foi|era|achei|ficou|esta|ta) (nada )?(ruim|pessim\w*|demorad\w*|lent\w*|golpe|fake|car\w*|dificil)\b/g,
	/\bnada (ruim|demorad\w*|de errado|a reclamar)\b/g,
	/\b(sem|nenhum|nenhuma|zero) (problemas?|defeitos?|reclamac\w*|demora|atraso)\b/g,
	/\bnao (demorou|demora|travou|trava|atrasou|deu problema)\b/g,
	/\bnao tenho (do que|nada a|nada pra|nada para) reclamar\b/g,
	/\bnunca (tive|deu|teve) problema\w*\b/g,
];

const NEGATIVAS: [RegExp, number][] = [
	[/\bnao (recomendo|indico|comprem|compre|confiem|confio|voltarei|volto|gostei|curti)\b/g, 3],
	[/\b(golpe\w*|golpista\w*|scam|fraude\w*|estelionat\w*|ladra\w*|roub\w*|engan\w*|mentir\w*|falsificad\w*)\b/g, 3],
	[/\b(pessim\w*|horrivel|horriveis|horroros\w*|lixo|porcaria|merda|bosta|nojent\w*|odiei|detestei|ridicul\w*|vergonh\w*|decepc\w*|decepcion\w*|arrepend\w*|ruim|ruins|pior|piores)\b/g, 2],
	[/\b(nao|nunca) (chegou|recebi|entregaram|entregou|funciona\w*|resolve\w*|resolveram|responde\w*|respondeu|atende\w*|atendeu)\b/g, 2],
	[/\b(reembolso|estorno|procon|reclame aqui|chargeback|devolucao)\b/g, 2],
	[/\bnunca mais\b/g, 2],
	[/\b(demorou|demora|demorando|atrasou) (muito|demais|horas|dias|semanas)\b/g, 2],
	[/(?:^|\s)(?:nota\s*)?[0-4]\s*\/\s*10\b/g, 3],
	[/(?:^|\s)(?:nota\s*)?[0-2]\s*\/\s*5\b/g, 3],
	[/\bnota\s*[0-4]\b/g, 3],
	[/\b(0|zero|1|uma|2|duas) estrelas?\b/g, 3],
	[/\b(fraco|fraca|lento|lenta|caro|cara|demorad\w*|atrasad\w*|descaso|desrespeit\w*|furada|bugad\w*|travand\w*|quebrad\w*|defeito\w*|problema\w*|reclama\w*)\b/g, 1],
];

const POSITIVAS: [RegExp, number][] = [
	[/\b(otim\w*|excelente\w*|perfeit\w*|maravilh\w*|incrive\w*|sensaciona\w*|espetacula\w*|impecave\w*|top|show|amei|adorei|recomendo|indico|confiave\w*|satisfeit\w*|parabens|agradec\w*|obrigad\w*|rapid\w*|eficiente\w*|atencios\w*|honest\w*)\b/g, 2],
	[/\b(muito|super|bem|mt) (bom|boa|rapido|rapida|atencioso|atenciosa|facil|legal)\b/g, 2],
	[/\b(bom|boa|gostei|legal|tranquilo|certinho|chegou|funcionou|recebi)\b/g, 1],
	[/(?:^|\s)(?:nota\s*)?(10|[7-9])\s*\/\s*10\b/g, 3],
	[/(?:^|\s)(?:nota\s*)?[45]\s*\/\s*5\b/g, 3],
	[/\bnota\s*(10|[7-9])\b/g, 3],
	[/\b(4|quatro|5|cinco) estrelas\b/g, 3],
];

const EMOJIS_NEGATIVOS = /😡|🤬|😠|👎|💩|😤|😞|😒|🙄|😢|😭|🤮|🤡|😑|😖|😩|💔/gu;
const EMOJIS_POSITIVOS = /❤|😍|🥰|👍|🔥|😁|😊|🤩|💯|🙏|👏|💖|💜|💙|💚|😎|✅|🥳|😄|😃/gu;
const ESTRELAS_CHEIAS = /⭐|★|🌟/gu;

// ---------- Nota ----------

const NUMEROS: Record<string, number> = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const NUMERO = String.raw`\d{1,2}(?:[.,]\d)?|zero|uma?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez`;

function valor(numero: string): number | null {
	const v = NUMEROS[numero] ?? Number(numero.replace(',', '.'));
	return Number.isFinite(v) ? v : null;
}
const mostrarNumero = (v: number) => String(v).replace('.', ',');
const estrelas = (n: number) => `${mostrarNumero(n)} ${n === 1 ? 'estrela' : 'estrelas'}`;

/** "0/10", "3/5", "Nota 3", "1 estrela" ou "2/5 estrelas" (de ★★☆☆☆). */
function lerAvaliacao(original: string, t: string): string | null {
	// Datas como 12/10 não contam: a nota não pode passar do total
	for (const m of t.matchAll(/(?<![\d/.,])(\d{1,2}(?:[.,]\d)?)\s*\/\s*(10|5)(?![\d/])/g)) {
		const v = valor(m[1]);
		if (v !== null && v <= Number(m[2])) return `${mostrarNumero(v)}/${m[2]}`;
	}
	const nota = new RegExp(String.raw`\bnota\s*[:=]?\s*(${NUMERO})\b`).exec(t);
	const vNota = nota ? valor(nota[1]) : null;
	if (vNota !== null && vNota <= 10) return `Nota ${mostrarNumero(vNota)}`;
	const est = new RegExp(String.raw`\b(${NUMERO})\s*estrelas?\b`).exec(t);
	const vEst = est ? valor(est[1]) : null;
	if (vEst !== null && vEst <= 5) return estrelas(vEst);
	const cheias = original.match(ESTRELAS_CHEIAS)?.length ?? 0;
	const vazias = original.match(/☆/gu)?.length ?? 0;
	if (vazias && cheias + vazias <= 10) return `${cheias}/${cheias + vazias} estrelas`;
	if (cheias >= 1 && cheias <= 5) return estrelas(cheias);
	return null;
}

// ---------- Tempo de espera ----------

const QUANTIDADE = String.raw`\d+(?:[.,]\d+)?|uma?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|meia`;
const UNIDADE = String.raw`min(?:uto)?s?|h(?:ora)?s?|hrs?|dias?|semanas?|mes(?:es)?`;
const ESPERA = new RegExp(String.raw`\b(?:(?:mais de|quase|uns|umas|cerca de|tipo|por|durante)\s+)?(?:${QUANTIDADE})\s*(?:${UNIDADE})\b`);
const DEMORA = /\b(?:demor\w*|esper\w*|aguard\w*)\s+(?:muito|demais|bastante|horrores|uma eternidade|uma vida|seculos)\b/;

/** "2 dias", "mais de 3 horas", "meia hora", "demorou muito"... */
function lerEspera(original: string, t: string, origem: number[]): string | null {
	const m = ESPERA.exec(t) ?? DEMORA.exec(t);
	return m ? noOriginal(original, origem, m.index, m.index + m[0].length) : null;
}

// ---------- Assuntos ----------

const CATEGORIAS: [string, RegExp][] = [
	['Atendimento', /\b(atend\w*|suporte|respond\w*|respost\w*|vendedor\w*|staff|moderador\w*|educad\w*|grosseir\w*|grosso|grossa|ignor\w*|vacuo|ticket)\b/],
	['Entrega', /\b(entreg\w*|cheg\w*|receb\w*|demor\w*|atras\w*|esper\w*|aguard\w*|prazo\w*)\b/],
	['Produto', /\b(produto\w*|conta|contas|key|keys|chave\w*|codigo\w*|gift\w*|nitro|funciona\w*|bug\w*|defeit\w*|quebrad\w*|banid\w*|ban|travand\w*|login|senha\w*|acesso\w*|qualidade)\b/],
	['Preço / Pagamento', /\b(caro|caros|carissim\w*|preco\w*|valor\w*|taxa\w*|cobr\w*|pagamento\w*|pague\w*|paguei|pagar|pix)\b/],
	['Golpe / Fraude', /\b(golpe\w*|golpista\w*|scam\w*|fraude\w*|roub\w*|engan\w*|fake|falso|falsa|mentir\w*|estelion\w*|ladr\w*)\b/],
	['Reembolso', /\b(reembols\w*|estorn\w*|devolu\w*|devolv\w*|chargeback|procon|reclame aqui|dinheiro de volta)\b/],
];

// ---------- Tudo junto ----------

/**
 * Dá pontos para o que parece negativo e para o que parece positivo. Negativo = mais pontos
 * negativos (e pelo menos 2). Também tira a nota, o tempo de espera e os assuntos do texto.
 */
export function analisarFeedback(original: string): AnaliseFeedback {
	const { t: base, origem } = normalizar(original);
	let t = base;
	for (const r of NEUTRAS) t = apagar(t, r);
	const semNeutras = t;

	let negativos = 0;
	let positivos = 0;
	/** Os trechos encontrados e onde estão no original (para mostrar na ordem do texto). */
	const motivos: { texto: string; pos: number }[] = [];
	for (const [r, peso] of NEGATIVAS) {
		const achados = [...t.matchAll(r)];
		if (!achados.length) continue;
		negativos += peso * Math.min(achados.length, 2);
		for (const a of achados.slice(0, 2)) motivos.push({ texto: noOriginal(original, origem, a.index, a.index + a[0].length), pos: origem[a.index] });
		// Tira o trecho para "não recomendo" não contar também como "recomendo"
		t = apagar(t, r);
	}
	for (const [r, peso] of POSITIVAS) positivos += peso * Math.min(t.match(r)?.length ?? 0, 2);

	const cheias = [...original.matchAll(ESTRELAS_CHEIAS)];
	if (cheias.length >= 1 && cheias.length <= 2) {
		negativos += 3;
		motivos.push({ texto: estrelas(cheias.length), pos: cheias[0].index });
	} else if (cheias.length >= 4) positivos += 3;
	const emojisRuins = [...original.matchAll(EMOJIS_NEGATIVOS)];
	negativos += Math.min(emojisRuins.length, 3);
	for (const e of emojisRuins) motivos.push({ texto: e[0], pos: e.index });
	positivos += Math.min(original.match(EMOJIS_POSITIVOS)?.length ?? 0, 3);

	const vistos = new Set<string>();
	const unicos = motivos
		.sort((a, b) => a.pos - b.pos)
		.map((m) => m.texto)
		.filter((m) => {
			const chave = normalizar(m).t;
			if (!m || vistos.has(chave)) return false;
			vistos.add(chave);
			return true;
		});
	return {
		negativo: negativos >= 2 && negativos > positivos,
		motivos: unicos.slice(0, MAX_MOTIVOS),
		avaliacao: lerAvaliacao(original, semNeutras),
		espera: lerEspera(original, semNeutras, origem),
		categorias: CATEGORIAS.filter(([, r]) => r.test(semNeutras)).map(([nome]) => nome),
	};
}
