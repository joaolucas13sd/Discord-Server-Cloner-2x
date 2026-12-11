/**
 * As regras do Discord na Divulgação. Dois cuidados:
 *
 * 1. Produtos que as regras do Discord não deixam vender ou divulgar (contas e servidores do
 *    Discord, Nitro e impulsos fora da loja oficial, engajamento falso, conteúdo adulto, jogos de
 *    azar, trapaça, pirataria, ferramentas de ataque) ficam de fora da mensagem. Trocar o nome
 *    deles não resolve: o que a regra proíbe é a venda, não a palavra. Quem cuida da loja pode
 *    colocar um de volta no painel, por conta própria.
 * 2. O texto perde o que o Discord costuma tratar como spam (menções em massa, convites e
 *    encurtadores de link, pontuação repetida, caracteres invisíveis), e os palavrões viram
 *    palavras de sentido parecido.
 */

interface Regra {
	motivo: string;
	padroes: RegExp[];
}

/** Sem acentos e em minúsculas: as regras comparam assim. */
const normal = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();

const REGRAS: readonly Regra[] = [
	{
		motivo: 'venda de contas, servidores ou nomes de usuário do Discord',
		padroes: [
			/\bcontas?\s+(?:do\s+|de\s+)?discord\b/,
			/\bdiscord\s+accounts?\b/,
			/\bnitrad[ao]s?\b/,
			/\bservidor(?:es)?\s+(?:prontos?|montados?)\b/,
			/\b(?:user|username|nick|nome de usuario)s?\s+(?:raros?|curtos?|og)\b/,
			/\burl\s+personalizada\b/,
			/\bvanity\b/,
		],
	},
	{
		motivo: 'Nitro, impulsos ou itens pagos do Discord fora da loja oficial',
		padroes: [
			/\bnitro\b/,
			/\bimpulsos?\b/,
			/\bboosts?\s+(?:no\s+|de\s+|para\s+)?(?:servidor|server|discord)\b/,
			/\b(?:server|discord)\s+boosts?\b/,
			/\bdecorac(?:ao|oes)\s+(?:de\s+)?perfil\b/,
			/\bprodutos?\s+(?:do\s+)?discord\b/,
		],
	},
	{
		motivo: 'engajamento falso (seguidores, curtidas, visualizações, membros)',
		padroes: [
			/\bengajamento\b/,
			/\bseguidores\b/,
			/\bcurtidas\b/,
			/\blikes\b/,
			/\bvisualizac(?:ao|oes)\b/,
			/\bviews\b/,
			/\binscritos\b/,
			/\bmembros?\s+(?:reais|online|offline|fakes?|para\s+(?:o\s+)?servidor)\b/,
		],
	},
	{
		motivo: 'conteúdo adulto (+18)',
		padroes: [/(?:^|[^\d])\+\s?18\b/, /\b18\s?\+/, /\badult[oa]s?\b/, /\bnsfw\b/, /\bnudes?\b/, /\bonlyfans\b/, /\bporn/, /\bhentai\b/, /\bputaria\b/],
	},
	{
		motivo: 'jogos de azar (apostas, roletas, raspadinhas)',
		padroes: [/\broletas?\b/, /\braspadinhas?\b/, /\bapostas?\b/, /\bcassino\b/, /\bcasino\b/, /\bbets?\b/, /\bbet\d+/, /\btigrinho\b/],
	},
	{
		motivo: 'trapaça em jogos (hack, cheat)',
		padroes: [/\bhacks?\b/, /\bcheats?\b/, /\baimbot\b/, /\bwall\s?hacks?\b/, /\bspoofer\b/, /\binjetor\b/, /\binjector\b/, /\bmod\s?menu\b/, /\bunban\b/, /\bdesban/, /\bbypass\b/],
	},
	{
		motivo: 'pirataria ou dados vazados',
		padroes: [/\bcrack(?:ead[oa]s?)?\b/, /\bpirat(?:a|as|aria)\b/, /\bvazad[oa]s?\b/, /\bcc\s+full\b/, /\bcartao\s+clonado\b/, /\bconsultas?\s+(?:de\s+)?(?:cpf|dados)\b/, /\bdox/],
	},
	{
		motivo: 'ferramentas de ataque ou spam',
		padroes: [/\bddos\b/, /\bbooter\b/, /\bstresser\b/, /\bgrabber\b/, /\bstealer\b/, /\bself\s?bots?\b/, /\braid\s?bots?\b/, /\bspam\s?bots?\b/, /\bmass\s?dm\b/, /\bnuker\b/, /\bnuke\s?bots?\b/],
	},
];

/**
 * Por que um produto não pode entrar na divulgação (null = pode). Olha o nome dele e o da
 * categoria: na categoria "Produtos Discord", por exemplo, tudo é item do Discord.
 */
export function motivoDasRegras(nome: string, categoria?: string | null): string | null {
	const textos = [normal(nome), categoria ? normal(categoria) : ''].filter(Boolean);
	return REGRAS.find((r) => r.padroes.some((p) => textos.some((t) => p.test(t))))?.motivo ?? null;
}

/** Palavrões trocados por palavras de sentido parecido (vazio = sai). */
const PALAVROES: [RegExp, string][] = [
	[/\b(?:do|pra|para)\s+caralho\b/giu, 'demais'],
	[/\bfod(?:a|as|ona|ástico|astico)\b/giu, 'incrível'],
	[/\bp[i1]ka\b/giu, 'top'],
	[/\bcaralho\b/giu, ''],
	[/\bporra\b/giu, ''],
	[/\bputa\b/giu, ''],
	[/\bfdp\b/giu, ''],
	[/\bmerda\b/giu, ''],
	[/\bbosta\b/giu, ''],
];

/** O que o Discord costuma barrar como spam ou golpe: sai do texto (e aparece no painel). */
const SPAM: RegExp[] = [
	// Menções em massa
	/@(?:everyone|here)\b/giu,
	// Convites de servidor e encurtadores de link
	/(?:https?:\/\/)?(?:www\.)?(?:discord(?:app)?\.(?:gg|io|me|li)|discord(?:app)?\.com\/invite|dsc\.gg)\/[\w-]+/giu,
	/(?:https?:\/\/)?(?:bit\.ly|tinyurl\.com|cutt\.ly|encurtador\.com\.br|is\.gd|rb\.gy|shorturl\.at|t\.co)\/\S*/giu,
];

/**
 * O texto pronto para a divulgação e as trocas feitas (ex.: "foda → incrível"), para o painel
 * mostrar. Também tira a pontuação repetida ("!!!") e os caracteres invisíveis (usados para fugir
 * de filtros), sem anotar.
 */
export function textoSeguro(t: string): { texto: string; trocas: string[] } {
	const trocas: string[] = [];
	let r = t.replace(/[\u200B-\u200F\u2060-\u2064\uFEFF]/gu, '').replace(/([!?.])\1{2,}/gu, '$1');
	let tirou = false;
	for (const [padrao, por] of [...PALAVROES, ...SPAM.map((p): [RegExp, string] => [p, ''])]) {
		r = r.replace(padrao, (achado: string) => {
			trocas.push(por ? `${achado.trim()} → ${por}` : `${achado.trim()} (tirado)`);
			if (!por) tirou = true;
			return por;
		});
	}
	// O que saiu deixa espaços e pontuação sobrando
	if (tirou) {
		r = r
			.replace(/[ \t]{2,}/g, ' ')
			.replace(/ +([,.!?;:])/g, '$1')
			.replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '');
	}
	return { texto: r.trim(), trocas };
}
