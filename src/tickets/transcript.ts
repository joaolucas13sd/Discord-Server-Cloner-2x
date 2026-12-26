import { ComponentType, type Collection, type GuildTextBasedChannel, type Message } from 'discord.js';
import { semCodigo } from '../emails/esconder';
import { insistir } from '../util/discord';
import { escreverData } from '../util/tempo';

/**
 * O transcript do ticket: uma página HTML só (sem scripts) com a conversa inteira, para o cliente
 * e para a equipe. Os links das imagens são os do Discord.
 */

/** Mensagens lidas do canal no máximo (as mais antigas ficam de fora). */
export const MAX_MENSAGENS = 3000;
/** O arquivo não pode passar disso (o limite de envio do Discord é 10 MB). */
const MAX_BYTES = 8 * 1024 * 1024;

const quando = (ms: number) => escreverData(ms, 'dataEHora');

/** Todas as mensagens do canal, da mais antiga para a mais nova. Lança se o Discord não responder: nunca devolve uma parte. */
export async function lerConversa(canal: GuildTextBasedChannel, max = MAX_MENSAGENS): Promise<Message[]> {
	const todas: Message[] = [];
	let antes: string | undefined;
	while (todas.length < max) {
		const pagina: Collection<string, Message> = await insistir(() => canal.messages.fetch({ limit: 100, ...(antes ? { before: antes } : {}) }), 2);
		if (!pagina.size) break;
		todas.push(...pagina.values());
		antes = pagina.last()!.id;
		if (pagina.size < 100) break;
	}
	return todas.slice(0, max).reverse();
}

export const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export interface Nomes {
	usuarios: Map<string, string>;
	canais: Map<string, string>;
	cargos: Map<string, string>;
}

/** O texto do Discord (markdown simples, menções, emojis e datas) em HTML seguro. */
export function formatarTexto(texto: string, nomes: Nomes): string {
	// Blocos de código primeiro (o que está dentro deles não vira formatação)
	const blocos: string[] = [];
	let t = texto.replace(/```(?:[\w+-]*\n)?([\s\S]*?)```/g, (_, codigo: string) => {
		blocos.push(`<pre>${escapar(codigo.replace(/\n$/, ''))}</pre>`);
		return `\u0000${blocos.length - 1}\u0000`;
	});
	const codigos: string[] = [];
	t = t.replace(/`([^`\n]+)`/g, (_, c: string) => {
		codigos.push(`<code>${escapar(c)}</code>`);
		return `\u0001${codigos.length - 1}\u0001`;
	});
	t = escapar(t);
	t = t
		.replace(/&lt;a?:(\w{1,32}):(\d{5,25})&gt;/g, (_, nome: string, id: string) => `<img class="emoji" alt=":${nome}:" title=":${nome}:" src="https://cdn.discordapp.com/emojis/${id}.webp?size=44">`)
		.replace(/&lt;@!?(\d{5,25})&gt;/g, (_, id: string) => `<span class="mencao">@${escapar(nomes.usuarios.get(id) ?? id)}</span>`)
		.replace(/&lt;@&amp;(\d{5,25})&gt;/g, (_, id: string) => `<span class="mencao">@${escapar(nomes.cargos.get(id) ?? 'cargo')}</span>`)
		.replace(/&lt;#(\d{5,25})&gt;/g, (_, id: string) => `<span class="mencao">#${escapar(nomes.canais.get(id) ?? 'canal')}</span>`)
		.replace(/&lt;t:(-?\d{1,13})(?::[tTdDfFR])?&gt;/g, (_, s: string) => `<span class="data">${escapar(quando(Number(s) * 1000))}</span>`)
		.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g, (_, rotulo: string, url: string) => `<a href="${url}" rel="noopener noreferrer">${rotulo}</a>`)
		.replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, (_, antes: string, url: string) => `${antes}<a href="${url}" rel="noopener noreferrer">${url}</a>`)
		.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
		.replace(/__([^_\n]+)__/g, '<u>$1</u>')
		.replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
		.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>')
		.replace(/^-# (.*)$/gm, '<small>$1</small>')
		.replace(/^#{1,3} (.*)$/gm, '<b class="titulo">$1</b>')
		.replace(/^&gt; (.*)$/gm, '<span class="citacao">$1</span>')
		.replace(/\n/g, '<br>');
	return t.replace(/\u0001(\d+)\u0001/g, (_, n: string) => codigos[Number(n)]).replace(/\u0000(\d+)\u0000/g, (_, n: string) => blocos[Number(n)]);
}

/** O texto das mensagens com o visual novo do Discord (containers, seções, galerias e botões). */
export function textoDosComponentes(componentes: unknown[]): { textos: string[]; imagens: string[]; botoes: string[] } {
	const textos: string[] = [];
	const imagens: string[] = [];
	const botoes: string[] = [];
	const visitar = (c: Record<string, unknown>) => {
		switch (c.type) {
			case ComponentType.TextDisplay:
				if (typeof c.content === 'string') textos.push(c.content);
				break;
			case ComponentType.MediaGallery:
				for (const item of (c.items as { media?: { url?: string } }[] | undefined) ?? []) if (item.media?.url) imagens.push(item.media.url);
				break;
			case ComponentType.Button:
				if (typeof c.label === 'string') botoes.push(c.label);
				break;
			default:
				for (const filho of (c.components as Record<string, unknown>[] | undefined) ?? []) visitar(filho);
				if (c.accessory) visitar(c.accessory as Record<string, unknown>);
		}
	};
	for (const c of componentes) visitar((c && typeof c === 'object' && 'toJSON' in c ? (c as { toJSON(): unknown }).toJSON() : c) as Record<string, unknown>);
	return { textos, imagens, botoes };
}

export interface InfoDoTranscript {
	servidor: string;
	icone: string | null;
	titulo: string;
	linhas: [string, string][];
	/** Esconde o que não pode ficar guardado em cada texto (um código, um link de presente). */
	esconder?: (texto: string) => string;
}

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#313338;color:#dbdee1;font:15px/1.45 "gg sans","Noto Sans",Helvetica,Arial,sans-serif}
header{background:#2b2d31;padding:20px 24px;border-bottom:1px solid #1f2023;display:flex;gap:16px;align-items:center}
header img{width:64px;height:64px;border-radius:50%}header h1{margin:0;font-size:20px;color:#f2f3f5}header p{margin:2px 0 0;color:#b5bac1}
.info{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;padding:16px 24px;background:#2b2d31;border-bottom:1px solid #1f2023}
.info dt{color:#949ba4}.info dd{margin:0;color:#f2f3f5}
main{padding:8px 0 24px}.msg{display:flex;gap:14px;padding:6px 24px}.msg:hover{background:#2e3035}
.avatar{width:40px;height:40px;border-radius:50%;flex:none;margin-top:2px}.corpo{min-width:0;flex:1}
.nome{font-weight:600;color:#f2f3f5}.bot{background:#5865f2;color:#fff;font-size:10px;border-radius:3px;padding:1px 4px;margin-left:4px;vertical-align:middle}
.hora{color:#949ba4;font-size:12px;margin-left:6px}.texto{white-space:normal;word-wrap:break-word}
.texto a,.anexo a{color:#00a8fc}pre{background:#2b2d31;border:1px solid #1e1f22;border-radius:4px;padding:8px;white-space:pre-wrap;margin:4px 0}
code{background:#2b2d31;border-radius:3px;padding:0 3px;font-size:85%}.mencao{background:rgba(88,101,242,.3);color:#c9cdfb;border-radius:3px;padding:0 2px}
.data{background:#2b2d31;border-radius:3px;padding:0 3px}.emoji{width:22px;height:22px;vertical-align:-5px}small{color:#949ba4;font-size:12px}
.titulo{font-size:17px}.citacao{border-left:4px solid #4e5058;padding-left:8px;display:inline-block}
.caixa{border-left:4px solid #5865f2;background:#2b2d31;border-radius:4px;padding:8px 12px;margin-top:4px;max-width:640px}
.anexo img{max-width:420px;max-height:320px;border-radius:6px;margin-top:4px;display:block}.anexo{margin-top:4px}
.botoes span{display:inline-block;background:#4e5058;color:#fff;border-radius:4px;padding:2px 10px;margin:4px 6px 0 0;font-size:13px}
footer{color:#949ba4;font-size:12px;padding:16px 24px;border-top:1px solid #1f2023}
`;

/** Monta a página. Se passar do limite, as mensagens mais antigas saem (com um aviso no topo). */
export function montarTranscript(mensagens: Message[], info: InfoDoTranscript, nomes: Nomes): Buffer {
	const partes = mensagens.map((m) => mensagemEmHtml(m, nomes, info.esconder));
	const cabecalho = (cortadas: number) =>
		`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'">` +
		`<meta name="referrer" content="no-referrer"><title>${escapar(info.titulo)}</title><style>${CSS}</style></head><body>` +
		`<header>${info.icone ? `<img src="${escapar(info.icone)}" alt="">` : ''}<div><h1>${escapar(info.titulo)}</h1><p>${escapar(info.servidor)}</p></div></header>` +
		`<dl class="info">${info.linhas.map(([k, v]) => `<dt>${escapar(k)}</dt><dd>${escapar(v)}</dd>`).join('')}</dl>` +
		(cortadas ? `<p class="msg"><small>As ${cortadas} mensagens mais antigas não couberam neste arquivo.</small></p>` : '') +
		'<main>';
	const rodape = `</main><footer>Transcript gerado em ${escapar(quando(Date.now()))} · ${mensagens.length} mensagens</footer></body></html>`;
	let inicio = 0;
	let tamanho = partes.reduce((s, p) => s + Buffer.byteLength(p), 0);
	while (tamanho > MAX_BYTES && inicio < partes.length - 1) tamanho -= Buffer.byteLength(partes[inicio++]);
	return Buffer.from(cabecalho(inicio) + partes.slice(inicio).join('') + rodape, 'utf8');
}

function mensagemEmHtml(m: Message, nomes: Nomes, esconder = (t: string) => t): string {
	const nome = m.member?.displayName ?? m.author.displayName ?? m.author.username;
	const avatar = m.author.displayAvatarURL({ size: 64, extension: 'png' });
	const pedacos: string[] = [];
	if (m.content) pedacos.push(`<div class="texto">${formatarTexto(esconder(m.content), nomes)}</div>`);
	const comp = textoDosComponentes(m.components ?? []);
	if (comp.textos.length || comp.imagens.length) {
		pedacos.push(
			`<div class="caixa">${comp.textos.map((t) => `<div class="texto">${formatarTexto(esconder(m.author.bot ? semCodigo(t) : t), nomes)}</div>`).join('')}${comp.imagens
				.filter((u) => /^https:\/\//.test(u))
				.map((u) => `<div class="anexo"><img src="${escapar(u)}" alt=""></div>`)
				.join('')}</div>`,
		);
	}
	for (const e of m.embeds) {
		const linhas = [
			e.title ? `<b>${formatarTexto(e.title, nomes)}</b>` : '',
			e.description ? formatarTexto(e.description, nomes) : '',
			...e.fields.map((f) => `<b>${formatarTexto(f.name, nomes)}</b><br>${formatarTexto(f.value, nomes)}`),
		].filter(Boolean);
		if (linhas.length) pedacos.push(`<div class="caixa"><div class="texto">${linhas.join('<br>')}</div></div>`);
	}
	for (const a of m.attachments.values()) {
		const url = escapar(a.url);
		const tamanho = a.size >= 1024 * 1024 ? `${(a.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(a.size / 1024))} KB`;
		pedacos.push(
			a.contentType?.startsWith('image/')
				? `<div class="anexo"><a href="${url}" rel="noopener noreferrer"><img src="${url}" alt="${escapar(a.name)}"></a></div>`
				: `<div class="anexo">📎 <a href="${url}" rel="noopener noreferrer">${escapar(a.name)}</a> <small>${tamanho}</small></div>`,
		);
	}
	if (comp.botoes.length) pedacos.push(`<div class="botoes">${comp.botoes.map((b) => `<span>${escapar(b)}</span>`).join('')}</div>`);
	if (!pedacos.length) pedacos.push('<div class="texto"><small>(mensagem sem texto)</small></div>');
	return (
		`<div class="msg"><img class="avatar" src="${escapar(avatar)}" alt=""><div class="corpo">` +
		`<span class="nome">${escapar(nome)}</span>${m.author.bot ? '<span class="bot">BOT</span>' : ''}<span class="hora">${escapar(quando(m.createdTimestamp))}</span>` +
		`${pedacos.join('')}</div></div>`
	);
}
