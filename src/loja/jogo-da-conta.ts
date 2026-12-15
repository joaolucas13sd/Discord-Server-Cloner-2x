/** Os jogos das contas que o bot reconhece (cada um tem o seu estilo nos posts e nas imagens). */
export type Jogo = 'fortnite' | 'valorant' | 'lol' | 'brawl' | 'roblox' | 'minecraft' | 'discord' | 'steam' | 'outro';

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

const JOGOS: [Jogo, RegExp][] = [
	['fortnite', /fortnite/],
	['valorant', /valorant/],
	['lol', /\blol\b|league ?of ?legends/],
	['brawl', /brawl/],
	['roblox', /roblox/],
	['minecraft', /minecraft/],
	['discord', /discord|nitro/],
	['steam', /steam/],
];

/** O jogo da conta: pela marca do site no vestiário (data-rv-tipo), ou pelo nome da conta e da categoria. */
export function jogoDaConta(...textos: (string | null | undefined)[]): Jogo {
	for (const t of textos) {
		const n = normalizar(t ?? '');
		if (!n) continue;
		const achado = JOGOS.find(([, re]) => re.test(n));
		if (achado) return achado[0];
	}
	return 'outro';
}
