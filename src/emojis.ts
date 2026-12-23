import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Routes, type APIEmoji, type Guild, type REST, type RESTGetAPIApplicationEmojisResult } from 'discord.js';
import { PNG } from 'pngjs';
import { GLOBAL, lerModulo, salvarModulo } from './armazenamento';

/**
 * Ícones minimalistas do bot. Cada um é um PNG em emojis/ que o bot envia sozinho para o Discord
 * como "emoji do aplicativo" (dá para usar em qualquer servidor). Enquanto um ícone não está
 * pronto, aparece o emoji padrão no lugar, então os painéis nunca quebram.
 *
 * Para trocar um ícone, substitua o arquivo emojis/<nome>.png (ou .gif, para animado) e
 * reinicie o bot: ele percebe a mudança e envia a versão nova.
 *
 * O Tema da loja (/painel → Configurações → Tema da loja) pinta os ícones numa cor: cada cor é um
 * conjunto de emojis próprio, enviado uma vez. Só as bolinhas que mostram uma cor ficam como são.
 */

/** As cores do Tema da loja, na ordem dos botões. */
export const CORES_DO_TEMA = {
	branco: { nome: 'Branco', hex: '#FFFFFF' },
	cinza: { nome: 'Cinza', hex: '#9CA3AF' },
	vermelho: { nome: 'Vermelho', hex: '#EF4444' },
	laranja: { nome: 'Laranja', hex: '#F97316' },
	amarelo: { nome: 'Amarelo', hex: '#FACC15' },
	verde: { nome: 'Verde', hex: '#22C55E' },
	turquesa: { nome: 'Turquesa', hex: '#14B8A6' },
	ciano: { nome: 'Ciano', hex: '#06B6D4' },
	azul: { nome: 'Azul', hex: '#3B82F6' },
	indigo: { nome: 'Índigo', hex: '#6366F1' },
	roxo: { nome: 'Roxo', hex: '#A855F7' },
	rosa: { nome: 'Rosa', hex: '#EC4899' },
} as const;

export type CorDoTema = keyof typeof CORES_DO_TEMA;
export const ehCorDoTema = (c: string): c is CorDoTema => Object.hasOwn(CORES_DO_TEMA, c);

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
	/** Ou um desenho próprio no estilo da Lucide: o conteúdo de um SVG 24×24 feito de traços (fill="cor" preenche na cor do ícone). */
	desenho?: string;
	/** Ou um desenho com as próprias cores (o conteúdo de um SVG 24×24): use com `fixo`. */
	arte?: string;
	/** Aparece na galeria "Ícones" do editor, para usar nos anúncios. */
	grupo?: keyof typeof GRUPOS;
	/** Fica com a própria cor em qualquer tema (como as bolinhas do grupo "cores"). */
	fixo?: boolean;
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
	// Leilões
	martelo: { padrao: '🔨', lucide: 'gavel', grupo: 'loja' },
	lance: { padrao: '🪙', lucide: 'hand-coins', grupo: 'loja' },
	historico: { padrao: '🕘', lucide: 'history' },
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
	// A nota dos Feedbacks do site: estrela cheia (a vazia é a "estrela"), a mesma estrela da Lucide preenchida
	estrela_cheia: {
		padrao: '⭐',
		desenho: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" fill="cor"/>',
		grupo: 'destaque',
	},
	// A nota dos Feedbacks do site, no amarelo da marca (não muda com o tema): cheia e apagada
	estrela_nota: {
		padrao: '⭐',
		arte: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" fill="#FFC800" stroke="#FFC800" stroke-width="1.6" stroke-linejoin="round"/>',
		fixo: true,
	},
	estrela_apagada: {
		padrao: '▫️',
		arte: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" fill="#8B93A7" fill-opacity=".28" stroke="#8B93A7" stroke-opacity=".28" stroke-width="1.6" stroke-linejoin="round"/>',
		fixo: true,
	},
	fogo: { padrao: '🔥', lucide: 'flame', grupo: 'destaque' },
	raio: { padrao: '⚡', lucide: 'zap', grupo: 'destaque' },
	brilho: { padrao: '✨', lucide: 'sparkles', grupo: 'destaque' },
	trofeu: { padrao: '🏆', lucide: 'trophy', grupo: 'destaque' },
	verificado: { padrao: '☑️', lucide: 'badge-check', grupo: 'destaque' },
	coracao: { padrao: '❤️', lucide: 'heart', grupo: 'destaque' },
	// A nota dos Feedbacks do site: o coração do roxo ao dourado, com brilho, e o vazio só no contorno.
	// (Os de antes, coracao_nota e coracao_vazio, continuam no Discord: mensagens antigas ainda usam eles)
	coracao_cheio: {
		padrao: '💜',
		arte: '<defs><linearGradient id="g" x1="3" y1="3" x2="19" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#A855F7"/><stop offset=".45" stop-color="#EC4899"/><stop offset="1" stop-color="#FACC15"/></linearGradient></defs><g transform="translate(12 12) scale(1.12) translate(-12 -12.05)"><path d="M12 21.2C11.6 21.2 11.2 21 10.9 20.8 6.2 17 1.6 13.3 1.6 8.7 1.6 5.4 4.1 2.9 7.2 2.9c1.9 0 3.6.9 4.8 2.4 1.2-1.5 2.9-2.4 4.8-2.4 3.1 0 5.6 2.5 5.6 5.8 0 4.6-4.6 8.3-9.3 12.1-.3.2-.7.4-1.1.4Z" fill="url(#g)"/><path d="M4.6 8.6c0-2 1.3-3.4 3-3.5" fill="none" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="1.5" stroke-linecap="round"/></g>',
		fixo: true,
	},
	coracao_contorno: {
		padrao: '🤍',
		arte: '<g transform="translate(12 12) scale(1.04) translate(-12 -12.05)"><path d="M12 21.2C11.6 21.2 11.2 21 10.9 20.8 6.2 17 1.6 13.3 1.6 8.7 1.6 5.4 4.1 2.9 7.2 2.9c1.9 0 3.6.9 4.8 2.4 1.2-1.5 2.9-2.4 4.8-2.4 3.1 0 5.6 2.5 5.6 5.8 0 4.6-4.6 8.3-9.3 12.1-.3.2-.7.4-1.1.4Z" fill="#8B93A7" fill-opacity=".18" stroke="#8B93A7" stroke-width="1.7"/></g>',
		fixo: true,
	},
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
	// Tickets e IA de atendimento
	robo: { padrao: '🤖', lucide: 'bot', grupo: 'comunidade' },
	cerebro: { padrao: '🧠', lucide: 'brain' },
	livro: { padrao: '📖', lucide: 'book-open' },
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

	// Bolinhas das cores do Tema da loja (os botões da escolha do tema)
	tema_branco: { padrao: '⚪', ponto: CORES_DO_TEMA.branco.hex, fixo: true },
	tema_cinza: { padrao: '🔘', ponto: CORES_DO_TEMA.cinza.hex, fixo: true },
	tema_vermelho: { padrao: '🔴', ponto: CORES_DO_TEMA.vermelho.hex, fixo: true },
	tema_laranja: { padrao: '🟠', ponto: CORES_DO_TEMA.laranja.hex, fixo: true },
	tema_amarelo: { padrao: '🟡', ponto: CORES_DO_TEMA.amarelo.hex, fixo: true },
	tema_verde: { padrao: '🟢', ponto: CORES_DO_TEMA.verde.hex, fixo: true },
	tema_turquesa: { padrao: '🟢', ponto: CORES_DO_TEMA.turquesa.hex, fixo: true },
	tema_ciano: { padrao: '🔵', ponto: CORES_DO_TEMA.ciano.hex, fixo: true },
	tema_azul: { padrao: '🔵', ponto: CORES_DO_TEMA.azul.hex, fixo: true },
	tema_indigo: { padrao: '🟣', ponto: CORES_DO_TEMA.indigo.hex, fixo: true },
	tema_roxo: { padrao: '🟣', ponto: CORES_DO_TEMA.roxo.hex, fixo: true },
	tema_rosa: { padrao: '🌸', ponto: CORES_DO_TEMA.rosa.hex, fixo: true },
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

// ---------- Tema da loja: a cor dos ícones ----------

const MODULO_TEMA = 'tema_icones';

/** Os nomes no Discord dos ícones de uma cor (ex.: "editar_1a2b3c") e quando ela foi usada. */
interface ConjuntoDeIcones {
	nomes: string[];
	usadoEm: number;
}

export interface TemaDosIcones {
	/** A cor escolhida. */
	cor: CorDoTema;
	/** A escolha do tema já apareceu e a pessoa escolheu (no primeiro /painel). */
	escolhido: boolean;
	/**
	 * Cada cor já enviada ao Discord. Os emojis de uma cor antiga ficam lá (as mensagens já
	 * enviadas continuam mostrando os ícones delas) até faltar espaço para uma cor nova.
	 */
	conjuntos: Partial<Record<CorDoTema, ConjuntoDeIcones>>;
	/** A cor em que as mensagens que o bot mantém (divulgação, sorteios...) foram atualizadas. */
	mensagensNaCor: CorDoTema;
}

const padraoDoTema = (): TemaDosIcones => ({ cor: 'branco', escolhido: false, conjuntos: {}, mensagensNaCor: 'branco' });

export function lerTemaDosIcones(): TemaDosIcones {
	const t = lerModulo(GLOBAL, MODULO_TEMA, padraoDoTema);
	if (!ehCorDoTema(t.cor)) t.cor = 'branco';
	if (!ehCorDoTema(t.mensagensNaCor)) t.mensagensNaCor = 'branco';
	return t;
}

const salvarTema = (t: TemaDosIcones) => salvarModulo(GLOBAL, MODULO_TEMA, t);

/** A cor do tema como número (para o destaque de banners e quadros). */
export const corDoTema = (): number => parseInt(CORES_DO_TEMA[lerTemaDosIcones().cor].hex.slice(1), 16);

const emRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Ícones que ficam com a própria cor: as bolinhas que mostram uma cor (cores do anúncio, status e as do tema). */
const mantemACor = (nome: NomeIcone) => {
	const i: Icone = ICONES[nome];
	return i.grupo === 'cores' || i.fixo === true;
};

/** Os pixels de um PNG em tons de cinza (como os ícones, que são brancos); null se for colorido ou não der para ler. */
function pixelsEmCinza(dados: Buffer): PNG | null {
	let png: PNG;
	try {
		png = PNG.sync.read(dados);
	} catch {
		return null;
	}
	const d = png.data;
	for (let i = 0; i < d.length; i += 4) {
		if (d[i + 3] && (Math.abs(d[i] - d[i + 1]) > 8 || Math.abs(d[i + 1] - d[i + 2]) > 8)) return null;
	}
	return png;
}

/**
 * O ícone pintado na cor: o branco vira a cor, o cinza vira a cor mais escura, e a transparência
 * (as bordas suaves) fica igual. null se o PNG for colorido (um logo trocado pelo dono fica como está).
 */
export function pintarIcone(dados: Buffer, hex: string): Buffer | null {
	const png = pixelsEmCinza(dados);
	if (!png) return null;
	const [r, g, b] = emRgb(hex);
	const d = png.data;
	for (let i = 0; i < d.length; i += 4) {
		if (!d[i + 3]) continue;
		const luz = (d[i] + d[i + 1] + d[i + 2]) / 765;
		d[i] = Math.round(r * luz);
		d[i + 1] = Math.round(g * luz);
		d[i + 2] = Math.round(b * luz);
	}
	return PNG.sync.write(png, { colorType: 6 });
}

/** Se cada arquivo (pelo código dele) pode ser pintado: ler o PNG de novo a cada troca de cor é desperdício. */
const podePintar = new Map<string, boolean>();

// ---------- Envio dos ícones para o Discord ----------

interface IconeLocal {
	nome: NomeIcone;
	nomeNoDiscord: string;
	dados: Buffer;
	tipo: string;
	/** Pintar na hora de enviar (só os que faltam no Discord são pintados). */
	pintar: boolean;
}

/**
 * Os ícones da pasta emojis/ na cor. O nome no Discord leva um código do arquivo e da cor
 * (editar_1a2b3c): um PNG novo ou outra cor viram outro emoji. No branco, o código é só do arquivo.
 */
function lerIconesLocais(cor: CorDoTema): IconeLocal[] {
	const hex = CORES_DO_TEMA[cor].hex;
	const locais: IconeLocal[] = [];
	for (const nome of Object.keys(ICONES) as NomeIcone[]) {
		for (const [extensao, tipo] of EXTENSOES) {
			let dados: Buffer;
			try {
				dados = fs.readFileSync(path.join(PASTA, `${nome}.${extensao}`));
			} catch {
				continue;
			}
			const hash = createHash('sha1').update(dados);
			const codigo = hash.copy().digest('hex');
			let pintar = false;
			if (cor !== 'branco' && extensao === 'png' && !mantemACor(nome)) {
				let pode = podePintar.get(codigo);
				if (pode === undefined) podePintar.set(codigo, (pode = pixelsEmCinza(dados) !== null));
				pintar = pode;
			}
			if (pintar) hash.update(`:${hex}`);
			locais.push({ nome, nomeNoDiscord: `${nome}_${hash.digest('hex').slice(0, 6)}`, dados, tipo, pintar });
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

/** O Discord deixa até 2000 emojis por aplicativo. */
export const LIMITE_DE_EMOJIS = 2000;

/** A cor dos ícones em uso agora (null antes de o bot preparar os ícones). */
let corEmUso: CorDoTema | null = null;
/** A troca de cor em andamento: quantos ícones já foram enviados. */
let andamento: { cor: CorDoTema; feitos: number; total: number } | null = null;
/** A última troca de cor que não deu certo. */
let falhaDaCor: { cor: CorDoTema; motivo: string } | null = null;
/** Cada pedido de troca ganha um número: um pedido mais novo faz o anterior parar. */
let pedido = 0;
let fila: Promise<unknown> = Promise.resolve();
const aoTrocar: ((cor: CorDoTema) => Promise<void> | void)[] = [];

/** Uma troca de cada vez (as trocas mexem nos mesmos emojis). */
function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
	const p = fila.then(tarefa, tarefa);
	fila = p.catch(() => undefined);
	return p;
}

/** Como está a cor dos ícones: em uso, sendo aplicada (quantos de quantos) e o último erro. */
export function situacaoDosIcones() {
	return {
		emUso: corEmUso,
		andamento: andamento && { ...andamento },
		falha: falhaDaCor && { ...falhaDaCor },
	};
}

/**
 * Quem atualiza mensagens já enviadas (divulgação, sorteios...) quando os ícones mudam de cor.
 * Roda uma vez por cor nova, depois que todos os ícones dela estão prontos.
 */
export function aoTrocarACorDosIcones(f: (cor: CorDoTema) => Promise<void> | void) {
	aoTrocar.push(f);
}

export interface ResultadoDaTroca {
	cor: CorDoTema;
	/** A cor passou a ser usada (todos os ícones dela estão prontos). */
	trocou: boolean;
	enviados: number;
	falhas: number;
	semPasta: boolean;
	motivo?: string;
	/** A atualização das mensagens já enviadas, quando a cor em uso mudou. */
	mensagens?: Promise<void>;
}

/**
 * Guarda a cor escolhida e pinta os ícones nela, em segundo plano: os painéis continuam com a cor
 * anterior até todos os ícones da nova estarem no Discord, e então trocam todos de uma vez.
 */
export function escolherCorDosIcones(cor: CorDoTema): Promise<ResultadoDaTroca | null> {
	const tema = lerTemaDosIcones();
	tema.cor = cor;
	tema.escolhido = true;
	salvarTema(tema);
	falhaDaCor = null;
	// Antes de o bot ficar online: a preparação dos ícones já usa a cor escolhida
	if (!conexao) return Promise.resolve(null);
	const meu = ++pedido;
	return naFila(() => (meu === pedido ? trocarConjunto(cor, meu, false) : Promise.resolve(null)));
}

/** Marca que a escolha do tema já apareceu (sem trocar a cor). */
export function marcarTemaEscolhido() {
	const tema = lerTemaDosIcones();
	if (tema.escolhido) return;
	tema.escolhido = true;
	salvarTema(tema);
}

/**
 * Deixa os ícones de emojis/ prontos como emojis do aplicativo, na cor do tema: envia os que
 * faltam e apaga as versões antigas que nenhuma cor usa mais.
 */
export async function sincronizarIcones(rest: REST, appId: string) {
	conexao = { rest, appId };
	const meu = ++pedido;
	const r = await naFila(() => trocarConjunto(lerTemaDosIcones().cor, meu, true));
	return { prontos: prontos.size, total: Object.keys(ICONES).length, enviados: r.enviados, falhas: r.falhas, semPasta: r.semPasta };
}

/** O nome no Discord de um emoji do ícone que está na marcação "<:editar_1a2b3c:123>". */
const nomeNaMarcacao = (m: string) => /^<a?:(\w+):\d+>$/.exec(m)?.[1];

/**
 * Prepara os ícones de uma cor. Na preparação ao ligar (`inicio`), o que não deu para enviar usa
 * outra versão que já está no Discord. Numa troca pelo painel, a cor só passa a valer com todos os
 * ícones prontos; se algum falhar, fica a cor anterior.
 */
async function trocarConjunto(cor: CorDoTema, meu: number, inicio: boolean): Promise<ResultadoDaTroca> {
	const { rest, appId } = conexao!;
	const locais = lerIconesLocais(cor);
	// Sem os arquivos não dá para pintar: numa troca pelo painel, avisa (ao ligar, usa o que está no Discord)
	if (!inicio && !locais.length) {
		const motivo = 'não achei a pasta emojis/ (os arquivos dos ícones) junto do bot';
		falhaDaCor = { cor, motivo };
		return { cor, trocou: false, enviados: 0, falhas: 0, semPasta: true, motivo };
	}
	let remotos: APIEmoji[];
	try {
		remotos = await listarEmojisDoApp(rest, appId);
	} catch (e) {
		if (inicio) throw e;
		const motivo = e instanceof Error ? e.message : String(e);
		falhaDaCor = { cor, motivo };
		return { cor, trocou: false, enviados: 0, falhas: 0, semPasta: !locais.length, motivo };
	}
	guardarEmojisDoApp(remotos);
	const porNome = new Map(remotos.map((e) => [e.name, e]));

	const tema = lerTemaDosIcones();
	// Guarda os nomes antes de enviar: o que for enviado nunca é apagado como sobra. Um ícone sem
	// arquivo aqui continua com o nome que a cor já tinha (a versão que está no Discord)
	if (locais.length) {
		const comArquivo = new Set<string>(locais.map((l) => l.nome));
		const semArquivo = (tema.conjuntos[cor]?.nomes ?? []).filter((n) => {
			const nome = iconeDoNome(n);
			return nome && !comArquivo.has(nome);
		});
		tema.conjuntos[cor] = { nomes: [...locais.map((l) => l.nomeNoDiscord), ...semArquivo], usadoEm: Date.now() };
	}
	const faltam = locais.filter((l) => !porNome.has(l.nomeNoDiscord));
	let livres = LIMITE_DE_EMOJIS - remotos.length;
	if (faltam.length > livres) livres += await liberarEspaco(tema, cor, faltam.length - livres, remotos, locais);
	// Só os conjuntos: a cor escolhida pode ter mudado enquanto isso
	const atual = lerTemaDosIcones();
	atual.conjuntos = tema.conjuntos;
	salvarTema(atual);

	const novos = new Map<NomeIcone, string>();
	for (const l of locais) {
		const e = porNome.get(l.nomeNoDiscord);
		if (e) novos.set(l.nome, marcacao(e));
	}
	let enviados = 0;
	let falhas = 0;
	let motivo: string | undefined;
	const hex = CORES_DO_TEMA[cor].hex;
	andamento = { cor, feitos: 0, total: faltam.length };
	try {
		for (const l of faltam) {
			// Outra cor foi escolhida: para aqui (o que já foi enviado fica guardado para a próxima vez)
			if (meu !== pedido) break;
			if (enviados >= livres) {
				falhas++;
				motivo ??= `o aplicativo chegou ao limite de ${LIMITE_DE_EMOJIS} emojis`;
				continue;
			}
			try {
				const dados = (l.pintar && pintarIcone(l.dados, hex)) || l.dados;
				const emoji = (await rest.post(Routes.applicationEmojis(appId), {
					body: { name: l.nomeNoDiscord, image: `data:${l.tipo};base64,${dados.toString('base64')}` },
				})) as APIEmoji;
				enviados++;
				if (emoji.id) idsDoApp.add(emoji.id);
				novos.set(l.nome, marcacao(emoji));
			} catch (e) {
				falhas++;
				motivo ??= e instanceof Error ? e.message : String(e);
				console.warn(`⚠️ Não consegui enviar o ícone "${l.nome}":`, e instanceof Error ? e.message : e);
			} finally {
				andamento.feitos++;
			}
		}
	} finally {
		andamento = null;
	}

	const interrompido = meu !== pedido;
	const completo = locais.every((l) => novos.has(l.nome));
	if (!inicio && (!completo || interrompido)) {
		if (!interrompido) falhaDaCor = { cor, motivo: motivo ?? 'alguns ícones não foram enviados' };
		return { cor, trocou: false, enviados, falhas, semPasta: !locais.length, motivo };
	}

	// Ícones sem arquivo aqui (ou que não deu para enviar agora) usam uma versão que já está no Discord
	preencherFaltas(novos, remotos, tema, cor);
	// Troca todos de uma vez
	prontos.clear();
	for (const [nome, m] of novos) prontos.set(nome, m);
	corEmUso = cor;
	falhaDaCor = completo ? null : { cor, motivo: motivo ?? 'alguns ícones não foram enviados' };

	// Apaga as versões antigas que nenhuma cor usa mais
	if (locais.length) await apagarSobras(tema, remotos, locais);

	let mensagens: Promise<void> | undefined;
	const depois = lerTemaDosIcones();
	if (completo && depois.mensagensNaCor !== cor) {
		depois.mensagensNaCor = cor;
		salvarTema(depois);
		// Fora da fila: atualizar as mensagens pode demorar e não segura a próxima troca
		mensagens = atualizarMensagens(cor);
	}
	return { cor, trocou: true, enviados, falhas, semPasta: !locais.length, motivo, mensagens };
}

async function atualizarMensagens(cor: CorDoTema) {
	for (const f of aoTrocar) {
		try {
			await f(cor);
		} catch (e) {
			console.warn('⚠️ Não consegui atualizar as mensagens com a cor nova:', e instanceof Error ? e.message : e);
		}
	}
}

/** Completa os ícones que faltam com versões que já estão no Discord: da mesma cor, depois as brancas, depois qualquer uma. */
function preencherFaltas(novos: Map<NomeIcone, string>, remotos: APIEmoji[], tema: TemaDosIcones, cor: CorDoTema) {
	const preferidos = [new Set(tema.conjuntos[cor]?.nomes), new Set(tema.conjuntos.branco?.nomes), null];
	for (const nomes of preferidos) {
		for (const e of remotos) {
			const nome = e.name && iconeDoNome(e.name);
			if (!nome || novos.has(nome) || (nomes && !nomes.has(e.name!))) continue;
			novos.set(nome, marcacao(e));
		}
	}
}

/** Os emojis que alguma cor guardada usa (e os que estão em uso agora), que não podem ser apagados. */
function nomesGuardados(tema: TemaDosIcones, locais: IconeLocal[]): Set<string> {
	const nomes = new Set<string>(locais.map((l) => l.nomeNoDiscord));
	for (const c of Object.values(tema.conjuntos)) for (const n of c?.nomes ?? []) nomes.add(n);
	for (const m of prontos.values()) {
		const n = nomeNaMarcacao(m);
		if (n) nomes.add(n);
	}
	return nomes;
}

/**
 * Abre espaço para uma cor nova apagando as cores usadas há mais tempo (nunca a escolhida nem a em
 * uso). Devolve quantos emojis foram apagados.
 */
async function liberarEspaco(tema: TemaDosIcones, cor: CorDoTema, precisa: number, remotos: APIEmoji[], locais: IconeLocal[]): Promise<number> {
	const { rest, appId } = conexao!;
	const antigas = (Object.keys(tema.conjuntos) as CorDoTema[])
		.filter((c) => c !== cor && c !== corEmUso)
		.sort((a, b) => (tema.conjuntos[a]?.usadoEm ?? 0) - (tema.conjuntos[b]?.usadoEm ?? 0));
	const apagados = new Set<string>();
	for (const antiga of antigas) {
		if (apagados.size >= precisa) break;
		const dela = new Set(tema.conjuntos[antiga]?.nomes);
		delete tema.conjuntos[antiga];
		const guardados = nomesGuardados(tema, locais);
		for (const e of remotos) {
			if (!e.id || !e.name || !dela.has(e.name) || guardados.has(e.name)) continue;
			await rest.delete(Routes.applicationEmoji(appId, e.id)).then(
				() => {
					idsDoApp.delete(e.id!);
					apagados.add(e.id!);
				},
				() => {},
			);
		}
	}
	// Os apagados saem da lista (para não tentar apagar de novo nas sobras)
	const ficam = remotos.filter((e) => !e.id || !apagados.has(e.id));
	remotos.splice(0, remotos.length, ...ficam);
	return apagados.size;
}

/** Apaga as versões antigas dos ícones que têm arquivo aqui e que nenhuma cor guardada usa. */
async function apagarSobras(tema: TemaDosIcones, remotos: APIEmoji[], locais: IconeLocal[]) {
	const { rest, appId } = conexao!;
	const guardados = nomesGuardados(lerTemaDosIcones(), locais);
	for (const n of nomesGuardados(tema, locais)) guardados.add(n);
	const comArquivo = new Set<string>(locais.map((l) => l.nome));
	for (const e of remotos) {
		const nome = e.name && iconeDoNome(e.name);
		if (!nome || !comArquivo.has(nome) || guardados.has(e.name!)) continue;
		await rest.delete(Routes.applicationEmoji(appId, e.id!)).then(
			() => idsDoApp.delete(e.id!),
			() => {},
		);
	}
}
