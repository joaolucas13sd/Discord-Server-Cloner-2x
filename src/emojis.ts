import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Routes, type APIEmoji, type Guild, type REST, type RESTGetAPIApplicationEmojisResult } from 'discord.js';

/**
 * Ícones minimalistas do bot. Cada um é um PNG em emojis/ que o bot envia sozinho para o Discord
 * como "emoji do aplicativo" (dá para usar em qualquer servidor). Enquanto um ícone não está
 * pronto, aparece o emoji padrão no lugar, então os painéis nunca quebram.
 *
 * Para trocar um ícone, substitua o arquivo emojis/<nome>.png (ou .gif, para animado) e
 * reinicie o bot: ele percebe a mudança e envia a versão nova.
 */

export const GRUPOS = {
	loja: 'Loja e vendas',
	destaque: 'Avisos e destaque',
	comunidade: 'Comunidade e suporte',
	outros: 'Outros',
	cores: 'Bolinhas coloridas',
} as const;

interface Icone {
	/** Emoji usado enquanto o ícone não foi enviado ao Discord. */
	padrao: string;
	/** Ícone da Lucide (lucide.dev) usado para gerar o PNG (scripts/gerar-emojis.js). */
	lucide?: string;
	/** Ou uma bolinha desta cor. */
	ponto?: string;
	/** Ou um desenho próprio no estilo da Lucide: o conteúdo de um SVG 24×24 feito só de traços. */
	desenho?: string;
	/** Aparece na galeria "Ícones" do editor, para usar nos anúncios. */
	grupo?: keyof typeof GRUPOS;
}

export const ICONES = {
	// Painéis
	editar: { padrao: '✏️', lucide: 'pencil' },
	imagem: { padrao: '🖼️', lucide: 'image' },
	miniatura: { padrao: '🔳', lucide: 'picture-in-picture-2' },
	aparencia: { padrao: '🎨', lucide: 'palette' },
	mais: { padrao: '➕', lucide: 'plus' },
	canal: { padrao: '#️⃣', lucide: 'hash' },
	olho: { padrao: '👁️', lucide: 'eye' },
	modelo: { padrao: '🔖', lucide: 'bookmark' },
	enviar: { padrao: '📤', lucide: 'send' },
	voltar: { padrao: '◀️', lucide: 'arrow-left' },
	lixeira: { padrao: '🗑️', lucide: 'trash-2' },
	sucesso: { padrao: '✅', lucide: 'circle-check' },
	copiar: { padrao: '♻️', lucide: 'copy' },
	proibido: { padrao: '🚫', lucide: 'ban' },
	embed: { padrao: '🔲', lucide: 'panel-left' },
	container: { padrao: '📦', lucide: 'layout-template' },
	texto: { padrao: '💬', lucide: 'message-square' },
	fechar: { padrao: '✖️', lucide: 'x' },
	tag: { padrao: '🏷️', lucide: 'tag' },
	sem_sino: { padrao: '🔕', lucide: 'bell-off' },
	boas_vindas: { padrao: '👋', lucide: 'user-plus' },
	infinito: { padrao: '♾️', lucide: 'infinity' },
	cronometro: { padrao: '⏱️', lucide: 'timer' },
	agendar: { padrao: '⏰', lucide: 'alarm-clock' },
	repetir: { padrao: '🔁', lucide: 'repeat' },
	pausar: { padrao: '⏸️', lucide: 'pause' },
	play: { padrao: '▶️', lucide: 'play' },
	teste: { padrao: '🧪', lucide: 'flask-conical' },
	painel: { padrao: '🏠', lucide: 'layout-dashboard' },
	configuracoes: { padrao: '⚙️', lucide: 'settings' },
	cargo: { padrao: '🏷️', lucide: 'at-sign' },
	entrada: { padrao: '📥', lucide: 'log-in' },
	saida: { padrao: '📤', lucide: 'log-out' },
	sorteio: { padrao: '🎉', lucide: 'party-popper' },
	automacao: { padrao: '🤖', lucide: 'bot' },
	cadeado_aberto: { padrao: '🔓', lucide: 'lock-open' },
	feedback: { padrao: '💭', lucide: 'message-square-heart' },
	feedback_negativo: { padrao: '🚨', lucide: 'message-square-warning' },
	convite: { padrao: '📨', lucide: 'mail-plus' },
	moderacao: { padrao: '🔨', lucide: 'gavel' },
	raid: { padrao: '🛡️', lucide: 'shield-alert' },
	armadilha: { padrao: '🎯', lucide: 'crosshair' },
	selfbot: { padrao: '🤖', lucide: 'bot-off' },
	sem_link: { padrao: '⛔', lucide: 'link-2-off' },
	customizar: { padrao: '🎨', lucide: 'paintbrush' },
	status: { padrao: '🟢', lucide: 'activity' },
	logs: { padrao: '📜', lucide: 'scroll-text' },
	expulsar: { padrao: '🚪', lucide: 'door-open' },
	dado: { padrao: '🎲', lucide: 'dices' },
	limite: { padrao: '📊', lucide: 'gauge' },
	emoji: { padrao: '😀', lucide: 'smile-plus' },
	medalha: { padrao: '🏅', lucide: 'medal' },
	participar: { padrao: '✅', lucide: 'user-round-check' },
	ampulheta: { padrao: '⏳', lucide: 'hourglass' },
	ligar: { padrao: '🔌', lucide: 'power' },
	castigo: { padrao: '🔇', lucide: 'shield-ban' },
	call: { padrao: '🔊', lucide: 'volume-2' },
	microfone: { padrao: '🎙️', lucide: 'mic' },
	microfone_off: { padrao: '🎙️', lucide: 'mic-off' },
	fone_off: { padrao: '🎧', lucide: 'headphone-off' },
	// Itens das contas (Produtos)
	traje: { padrao: '👕', lucide: 'shirt' },
	picareta: { padrao: '⛏️', lucide: 'pickaxe' },
	planador: { padrao: '🪂', lucide: 'plane' },
	espadas: { padrao: '⚔️', lucide: 'swords' },
	varinha: { padrao: '🪄', lucide: 'wand-sparkles' },
	// Contas de Minecraft: o bloco no título e a capa (desenho próprio) no botão Ver Capa
	bloco: { padrao: '🟩', lucide: 'box' },
	capa: {
		padrao: '🧣',
		desenho: '<path d="M8 3.5h8"/><path d="M8 3.5 5 20.5l3.5-1.6 3.5 1.6 3.5-1.6 3.5 1.6-3-17"/><path d="M10 3.5c0 1.6.9 2.8 2 2.8s2-1.2 2-2.8"/>',
	},
	// Backup do servidor
	backup: { padrao: '💾', lucide: 'database-backup' },
	restaurar: { padrao: '♻️', lucide: 'archive-restore' },
	webhook: { padrao: '🪝', lucide: 'webhook' },

	// Loja e vendas
	carrinho: { padrao: '🛒', lucide: 'shopping-cart', grupo: 'loja' },
	sacola: { padrao: '🛍️', lucide: 'shopping-bag', grupo: 'loja' },
	loja: { padrao: '🏪', lucide: 'store', grupo: 'loja' },
	presente: { padrao: '🎁', lucide: 'gift', grupo: 'loja' },
	cartao: { padrao: '💳', lucide: 'credit-card', grupo: 'loja' },
	dinheiro: { padrao: '💵', lucide: 'banknote', grupo: 'loja' },
	moedas: { padrao: '🪙', lucide: 'coins', grupo: 'loja' },
	desconto: { padrao: '🏷️', lucide: 'badge-percent', grupo: 'loja' },
	ticket: { padrao: '🎫', lucide: 'ticket', grupo: 'loja' },
	pacote: { padrao: '📦', lucide: 'package', grupo: 'loja' },
	entrega: { padrao: '🚚', lucide: 'truck', grupo: 'loja' },
	diamante: { padrao: '💎', lucide: 'gem', grupo: 'loja' },
	coroa: { padrao: '👑', lucide: 'crown', grupo: 'loja' },
	estoque: { padrao: '🗃️', lucide: 'archive', grupo: 'loja' },
	pedido: { padrao: '📝', lucide: 'package-plus', grupo: 'loja' },
	reestoque: { padrao: '📦', lucide: 'package-check', grupo: 'loja' },

	// Avisos e destaque
	anuncio: { padrao: '📢', lucide: 'megaphone', grupo: 'destaque' },
	sino: { padrao: '🔔', lucide: 'bell', grupo: 'destaque' },
	fixar: { padrao: '📌', lucide: 'pin', grupo: 'destaque' },
	estrela: { padrao: '⭐', lucide: 'star', grupo: 'destaque' },
	fogo: { padrao: '🔥', lucide: 'flame', grupo: 'destaque' },
	raio: { padrao: '⚡', lucide: 'zap', grupo: 'destaque' },
	brilho: { padrao: '✨', lucide: 'sparkles', grupo: 'destaque' },
	trofeu: { padrao: '🏆', lucide: 'trophy', grupo: 'destaque' },
	verificado: { padrao: '☑️', lucide: 'badge-check', grupo: 'destaque' },
	coracao: { padrao: '❤️', lucide: 'heart', grupo: 'destaque' },
	foguete: { padrao: '🚀', lucide: 'rocket', grupo: 'destaque' },
	grafico: { padrao: '📈', lucide: 'trending-up', grupo: 'destaque' },
	aviso: { padrao: '⚠️', lucide: 'triangle-alert', grupo: 'destaque' },
	info: { padrao: 'ℹ️', lucide: 'info', grupo: 'destaque' },
	check: { padrao: '✔️', lucide: 'check', grupo: 'destaque' },
	notificar: { padrao: '🔔', lucide: 'bell-ring', grupo: 'destaque' },
	novidades: { padrao: '📰', lucide: 'newspaper', grupo: 'destaque' },
	importante: { padrao: '❗', lucide: 'circle-alert', grupo: 'destaque' },

	// Comunidade e suporte
	usuario: { padrao: '👤', lucide: 'user', grupo: 'comunidade' },
	usuarios: { padrao: '👥', lucide: 'users', grupo: 'comunidade' },
	chat: { padrao: '💬', lucide: 'message-circle', grupo: 'comunidade' },
	suporte: { padrao: '🎧', lucide: 'headphones', grupo: 'comunidade' },
	ajuda: { padrao: '❓', lucide: 'circle-help', grupo: 'comunidade' },
	regras: { padrao: '📋', lucide: 'clipboard-list', grupo: 'comunidade' },
	escudo: { padrao: '🛡️', lucide: 'shield-check', grupo: 'comunidade' },
	cadeado: { padrao: '🔒', lucide: 'lock', grupo: 'comunidade' },
	chave: { padrao: '🔑', lucide: 'key-round', grupo: 'comunidade' },
	globo: { padrao: '🌐', lucide: 'globe', grupo: 'comunidade' },
	link: { padrao: '🔗', lucide: 'link', grupo: 'comunidade' },
	casa: { padrao: '🏠', lucide: 'house', grupo: 'comunidade' },

	// Outros
	calendario: { padrao: '📅', lucide: 'calendar', grupo: 'outros' },
	relogio: { padrao: '🕒', lucide: 'clock', grupo: 'outros' },
	download: { padrao: '📥', lucide: 'download', grupo: 'outros' },
	jogo: { padrao: '🎮', lucide: 'gamepad-2', grupo: 'outros' },
	musica: { padrao: '🎵', lucide: 'music', grupo: 'outros' },
	camera: { padrao: '📷', lucide: 'camera', grupo: 'outros' },
	video: { padrao: '🎬', lucide: 'video', grupo: 'outros' },
	local: { padrao: '📍', lucide: 'map-pin', grupo: 'outros' },
	telefone: { padrao: '📞', lucide: 'phone', grupo: 'outros' },
	email: { padrao: '📧', lucide: 'mail', grupo: 'outros' },
	arquivo: { padrao: '📄', lucide: 'file', grupo: 'outros' },
	seta: { padrao: '➡️', lucide: 'chevron-right', grupo: 'outros' },
	seta_direita: { padrao: '➡️', lucide: 'arrow-right', grupo: 'outros' },
	setas: { padrao: '⏩', lucide: 'chevrons-right', grupo: 'outros' },
	ponto: { padrao: '▫️', ponto: '#FFFFFF', grupo: 'outros' },

	// Bolinhas (cores do anúncio e status)
	cor_azul: { padrao: '🔵', ponto: '#5865F2', grupo: 'cores' },
	cor_verde: { padrao: '🟢', ponto: '#57F287', grupo: 'cores' },
	cor_amarelo: { padrao: '🟡', ponto: '#FEE75C', grupo: 'cores' },
	cor_laranja: { padrao: '🟠', ponto: '#E67E22', grupo: 'cores' },
	cor_vermelho: { padrao: '🔴', ponto: '#ED4245', grupo: 'cores' },
	cor_rosa: { padrao: '🌸', ponto: '#EB459E', grupo: 'cores' },
	cor_roxo: { padrao: '🟣', ponto: '#9B59B6', grupo: 'cores' },
	cor_branco: { padrao: '⚪', ponto: '#FFFFFF', grupo: 'cores' },
	cor_preto: { padrao: '⚫', ponto: '#23272A', grupo: 'cores' },
	cor_cinza: { padrao: '🔘', ponto: '#80848E', grupo: 'cores' },
} as const satisfies Record<string, Icone>;

export type NomeIcone = keyof typeof ICONES;

const PASTA = path.join(__dirname, '..', 'emojis');
const EXTENSOES = [
	['gif', 'image/gif'],
	['webp', 'image/webp'],
	['png', 'image/png'],
] as const;

/** Ícones já enviados ao Discord: nome → "<:editar_1a2b3c:123...>". */
const prontos = new Map<NomeIcone, string>();
/** Outros emojis do aplicativo (enviados no Developer Portal), por nome. */
const doApp = new Map<string, string>();
/** IDs de todos os emojis do aplicativo, para saber se um emoji colado ainda existe. */
const idsDoApp = new Set<string>();
let conexao: { rest: REST; appId: string } | undefined;

export const ehIcone = (nome: string): nome is NomeIcone => Object.hasOwn(ICONES, nome);

/** O ícone pronto para usar em textos, botões e menus (ou o emoji padrão, se ainda não estiver pronto). */
export function icone(nome: NomeIcone): string {
	return prontos.get(nome) ?? ICONES[nome].padrao;
}

export const iconesProntos = () => prontos.size;

const marcacao = (e: APIEmoji) => `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
/** "editar_1a2b3c" → "editar", se for um ícone do bot. */
function iconeDoNome(nomeNoDiscord: string): NomeIcone | undefined {
	const base = /^(.+)_[0-9a-f]{6}$/.exec(nomeNoDiscord)?.[1];
	return base && ehIcone(base) ? base : undefined;
}

function guardarEmojisDoApp(emojis: APIEmoji[]) {
	doApp.clear();
	idsDoApp.clear();
	for (const e of emojis) {
		if (!e.id || !e.name) continue;
		idsDoApp.add(e.id);
		if (!iconeDoNome(e.name)) doApp.set(e.name, marcacao(e));
	}
}

/** Procura um emoji pelo nome (:loja:): ícones do bot, depois emojis do aplicativo, depois os do servidor. */
export function emojiPorNome(nome: string, guild?: Guild): string | undefined {
	const minusculo = nome.toLowerCase();
	if (ehIcone(minusculo)) return icone(minusculo);
	const doAplicativo =
		doApp.get(nome) ?? [...doApp].find(([n]) => n.toLowerCase() === minusculo)?.[1];
	if (doAplicativo) return doAplicativo;
	const doServidor =
		guild?.emojis.cache.find((e) => e.name === nome) ??
		guild?.emojis.cache.find((e) => e.name?.toLowerCase() === minusculo);
	return doServidor && doServidor.available !== false ? doServidor.toString() : undefined;
}

const ATALHO = /(?<![\w<]):(\w{2,32}):(?!\d)/g;

/** Troca :nome: pelo ícone ou emoji com esse nome (fora de blocos de código). */
export function trocarAtalhos(texto: string, guild?: Guild): string {
	return texto
		.split(/(```[\s\S]*?```|`[^`\n]*`)/)
		.map((parte, i) => (i % 2 ? parte : parte.replace(ATALHO, (original, nome: string) => emojiPorNome(nome, guild) ?? original)))
		.join('');
}

/**
 * O emoji de um botão na hora de montar a mensagem. Ícones do bot ficam guardados como :nome:
 * e só viram emoji aqui (assim continuam valendo quando o ícone é atualizado). Devolve
 * undefined se o emoji não existe mais: o botão sai sem emoji em vez de o envio falhar.
 */
export function emojiDoBotao(emoji: string | undefined, guild?: Guild): string | undefined {
	if (!emoji) return undefined;
	const atalho = /^:(\w{2,32}):$/.exec(emoji);
	if (atalho) return emojiPorNome(atalho[1], guild);
	if (emoji.startsWith('<')) {
		const id = /^<a?:\w{2,32}:(\d{17,20})>$/.exec(emoji)?.[1];
		// Emoji mal formado ou que o bot não consegue usar (de um servidor onde ele não está)
		if (!id || (guild && !guild.client.emojis.cache.has(id) && !idsDoApp.has(id))) return undefined;
	}
	return emoji;
}

/** Os outros emojis do aplicativo (enviados no Developer Portal), em ordem alfabética. */
export function emojisDoAplicativo(): { nome: string; emoji: string }[] {
	return [...doApp]
		.map(([nome, emoji]) => ({ nome, emoji }))
		.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Os ícones da galeria, separados por grupo. */
export function galeria(): { titulo: string; itens: { nome: NomeIcone; emoji: string }[] }[] {
	return Object.entries(GRUPOS).map(([grupo, titulo]) => ({
		titulo,
		itens: (Object.keys(ICONES) as NomeIcone[])
			.filter((nome) => (ICONES[nome] as Icone).grupo === grupo)
			.map((nome) => ({ nome, emoji: icone(nome) })),
	}));
}

// ---------- Envio dos ícones para o Discord ----------

function lerIconesLocais() {
	const locais: { nome: NomeIcone; nomeNoDiscord: string; dados: Buffer; tipo: string }[] = [];
	for (const nome of Object.keys(ICONES) as NomeIcone[]) {
		for (const [extensao, tipo] of EXTENSOES) {
			let dados: Buffer;
			try {
				dados = fs.readFileSync(path.join(PASTA, `${nome}.${extensao}`));
			} catch {
				continue;
			}
			const hash = createHash('sha1').update(dados).digest('hex').slice(0, 6);
			locais.push({ nome, nomeNoDiscord: `${nome}_${hash}`, dados, tipo });
			break;
		}
	}
	return locais;
}

async function listarEmojisDoApp(rest: REST, appId: string): Promise<APIEmoji[]> {
	const { items } = (await rest.get(Routes.applicationEmojis(appId))) as RESTGetAPIApplicationEmojisResult;
	return items;
}

/** Busca de novo os emojis do aplicativo (para achar um que acabou de ser enviado no Developer Portal). */
export async function recarregarEmojisDoApp() {
	if (!conexao) return;
	guardarEmojisDoApp(await listarEmojisDoApp(conexao.rest, conexao.appId));
}

/**
 * Deixa os ícones de emojis/ prontos como emojis do aplicativo: envia os que faltam, troca os que
 * mudaram e apaga as versões antigas. Os nomes no Discord levam um código do arquivo
 * (editar_1a2b3c), assim um PNG novo vira um emoji novo.
 */
export async function sincronizarIcones(rest: REST, appId: string) {
	conexao = { rest, appId };
	const locais = lerIconesLocais();
	const remotos = await listarEmojisDoApp(rest, appId);
	guardarEmojisDoApp(remotos);
	const porNome = new Map(remotos.map((e) => [e.name, e]));

	// Ícones sem arquivo aqui (ex.: a pasta emojis/ não foi enviada) usam a versão que já está no Discord
	for (const e of remotos) {
		const nome = e.name && iconeDoNome(e.name);
		if (nome && !prontos.has(nome)) prontos.set(nome, marcacao(e));
	}

	let enviados = 0;
	let falhas = 0;
	for (const local of locais) {
		let emoji = porNome.get(local.nomeNoDiscord);
		if (!emoji) {
			try {
				emoji = (await rest.post(Routes.applicationEmojis(appId), {
					body: { name: local.nomeNoDiscord, image: `data:${local.tipo};base64,${local.dados.toString('base64')}` },
				})) as APIEmoji;
				enviados++;
				if (emoji.id) idsDoApp.add(emoji.id);
			} catch (e) {
				falhas++;
				console.warn(`⚠️ Não consegui enviar o ícone "${local.nome}":`, e instanceof Error ? e.message : e);
				continue;
			}
		}
		prontos.set(local.nome, marcacao(emoji));
	}

	// Apaga as versões antigas dos ícones que têm arquivo novo
	const atuais = new Set(locais.map((l) => l.nomeNoDiscord));
	const comArquivo = new Set<string>(locais.map((l) => l.nome));
	for (const e of remotos) {
		const nome = e.name && iconeDoNome(e.name);
		if (!nome || !comArquivo.has(nome) || atuais.has(e.name!)) continue;
		await rest.delete(Routes.applicationEmoji(appId, e.id!)).then(
			() => idsDoApp.delete(e.id!),
			() => {},
		);
	}

	return { prontos: prontos.size, total: Object.keys(ICONES).length, enviados, falhas, semPasta: locais.length === 0 };
}
