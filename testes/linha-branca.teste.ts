/* A linha branca do lado das mensagens que já estavam nos canais: sai uma vez só, sem mudar mais nada nelas. */
import { isDeepStrictEqual } from 'node:util';
import { ButtonStyle, ChannelType, Collection, MessageFlags, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { DONO, SRC, banco, canal, client, comoJson, conferir, criarServidor, erroDoDiscord, errosNoConsole, igual, mensagem, mensagemDoBot, novoId, ok, usuario } from './apoio/discord';

const { _mudarPausa, tirarLinhasBrancas } = require(`${SRC}/tema/linha-branca`);
_mudarPausa(0);

const BRANCA = 0xffffff;
const HORA = 60 * 60_000;
const CDN = 'https://cdn.discordapp.com/attachments/1/2';
/** Como o Discord devolve uma imagem: o endereço dele, assinado, e o que ele sabe dela. */
const noDiscord = (nome: string, base = CDN) => ({ url: `${base}/${nome}?ex=6abc&is=5abc&hm=ff00&`, proxy_url: `https://media.discordapp.net/attachments/1/2/${nome}?ex=6abc`, width: 10, height: 10, content_type: 'image/png', attachment_id: novoId() });
const quadro = (accent_color: number | null | undefined, ...components: any[]) => ({ type: 17, id: 1, ...(accent_color === undefined ? {} : { accent_color }), spoiler: false, components });
const texto = (content: string) => ({ type: 10, id: 2, content });

const g = criarServidor('900000000000000001', 'Loja', DONO);
g.joinedTimestamp = Date.now() - 400 * 24 * HORA;
client.guilds.cache = new Collection<string, any>([[g.id, g]]);

/** Uma mensagem que o bot já tinha mandado. */
function publicada(c: any, ...componentes: any[]) {
	const m = mensagemDoBot(c, { components: componentes, flags: MessageFlags.IsComponentsV2 });
	c.mensagens.push(m);
	return m;
}
const cores = (m: any) => m.components.map((c: any) => (c.toJSON ? c.toJSON() : c)).map((c: any) => c.accent_color ?? null);
const andamento = () => banco.lerModulo(g.id, 'linha_branca', () => null);
const recomecar = () => banco.salvarModulo(g.id, 'linha_branca', { pronto: false, vezes: 0 });

// Os arquivos do Discord, e quantas vezes o bot leu um canal
const arquivos: Record<string, () => Response> = {};
const baixados: string[] = [];
globalThis.fetch = (async (u: any) => {
	const url = new URL(String(u));
	const nome = url.pathname.split('/').at(-1)!;
	if (!/^(cdn\.discordapp\.com|media\.discordapp\.net)$/.test(url.hostname) || !arquivos[nome]) throw new Error(`o teste tentou acessar ${url.origin}${url.pathname}`);
	ok(url.searchParams.get('hm') === 'ff00', 'o arquivo é baixado pelo endereço assinado');
	baixados.push(nome);
	return arquivos[nome]();
}) as typeof fetch;
let leituras = 0;
function novoCanal(nome: string, tipo: number = ChannelType.GuildText) {
	const c = canal(g, novoId(), nome, tipo);
	const ler = c.messages.fetch;
	// Como no discord.js: cada leitura devolve uma cópia da mensagem, do jeito que ela está naquela hora
	c.messages.fetch = async (q: any) => {
		leituras++;
		const r = await ler(q);
		const copia = (m: any) => Object.defineProperties({}, Object.getOwnPropertyDescriptors(m)) as any;
		return r instanceof Collection ? r.mapValues(copia) : copia(r);
	};
	return c;
}
/** O que ficou marcado para daqui a uma hora. */
const paraDepois: (() => void)[] = [];
const relogio = globalThis.setTimeout;
globalThis.setTimeout = ((f: any, ms: number, ...a: any[]) => (ms === HORA ? (paraDepois.push(f), { unref() {} }) : relogio(f, ms, ...a))) as any;
const calma = () => new Promise((r) => relogio(r, 30));

conferir('Linha branca', async () => {
	const geral = novoCanal('geral');
	const equipe = novoCanal('equipe');

	// ---------- Só a linha branca, e só ela ----------
	const botoes = { type: 1, id: 5, components: [{ type: 2, id: 6, style: ButtonStyle.Primary, custom_id: 'inscr:ver:1', label: 'Ver cliente', emoji: { id: '1', name: 'usuario' }, disabled: true }] };
	const comImagem = { type: 9, id: 7, components: [texto('**Produto** <@600000000000000003>')], accessory: { type: 11, id: 8, media: { url: 'https://loja.exemplo/robux.png', width: 5, height: 5 }, description: 'Robux', spoiler: false } };
	const branca = publicada(geral, texto('Solto'), quadro(BRANCA, texto('## Nova inscrição'), comImagem, botoes));
	const antes = JSON.parse(comoJson(branca.p));
	const outras = [publicada(geral, quadro(0x57f287, texto('Entregue'))), publicada(geral, quadro(null, texto('Sem cor'))), publicada(geral, quadro(undefined, texto('Nem o campo'))), publicada(geral, quadro(0xfffffe, texto('Quase branca')))];
	const duas = publicada(equipe, quadro(BRANCA, texto('Uma')), quadro(0xed4245, texto('Outra')));
	const deOutro = mensagem(geral, usuario('600000000000000003', 'Outro'), 'oi');
	const deWebhook = mensagem(geral, usuario('600000000000000004', 'Feedbacks'), 'oi', { webhook: true });
	for (const m of [deOutro, deWebhook]) (m.components = branca.components), geral.mensagens.push(m);
	await tirarLinhasBrancas(client);
	const depois = JSON.parse(comoJson(branca.p));
	igual(cores(branca), [null, null], 'a linha branca saiu');
	delete antes[1].accent_color;
	ok(isDeepStrictEqual(depois, antes), 'e nada mais mudou: os textos, a imagem de fora e o botão apagado são os mesmos', depois);
	igual([branca.p.allowedMentions, branca.p.attachments, branca.p.files, branca.editada], [{ parse: [] }, [], [], 1], 'sem marcar ninguém de novo, numa edição só');
	igual(outras.map((m) => [m.editada ?? 0, ...cores(m)]), [[0, 0x57f287], [0, null], [0, null], [0, 0xfffffe]], 'as outras cores ficam: elas dizem alguma coisa');
	igual([cores(duas), duas.editada], [[null, 0xed4245], 1], 'com dois quadros, só o branco perde a linha');
	igual([deOutro.editada, deWebhook.editada], [undefined, undefined], 'as mensagens dos outros não são minhas para mudar');
	igual([andamento(), paraDepois.length], [{ pronto: true, vezes: 1 }, 0], 'e o servidor fica marcado');

	// ---------- Uma vez só ----------
	const nova = publicada(geral, quadro(BRANCA, texto('Cor escolhida depois')));
	leituras = 0;
	await tirarLinhasBrancas(client);
	igual([leituras, nova.editada], [0, undefined], 'nas próximas vezes que o bot ligar, ele nem lê os canais');

	// ---------- As imagens e os arquivos vão de novo, iguais ----------
	const bytes = (t: string) => () => new Response(Buffer.from(t));
	Object.assign(arquivos, { 'compra.jpg': bytes('foto'), 'transcript-0001.html': bytes('<html>'), 'icone.png': bytes('icone'), 'fora.png': bytes('x') });
	const DE_FORA = ['https://loja.exemplo/capa.png', 'https://cdn.discordapp.com.exemplo/capa.png'];
	const cheia = publicada(
		equipe,
		{ type: 12, id: 20, items: [{ media: noDiscord('compra.jpg'), description: 'Solta', spoiler: false }] },
		quadro(
			BRANCA,
			{ type: 12, id: 21, items: [{ media: noDiscord('compra.jpg', 'https://media.discordapp.net/attachments/1/9'), description: 'Comprovante', spoiler: true }, ...DE_FORA.map((url) => ({ media: { url }, description: null, spoiler: false }))] },
			{ type: 9, id: 22, components: [texto('Com ícone')], accessory: { type: 11, id: 23, media: noDiscord('icone.png'), description: null, spoiler: false } },
			{ type: 13, id: 24, file: noDiscord('transcript-0001.html'), name: 'transcript-0001.html', size: 6, spoiler: false },
		),
	);
	recomecar();
	await tirarLinhasBrancas(client);
	igual([cheia.p.files.map((f: any) => [f.name, f.attachment.toString()]), cheia.p.attachments], [[['compra.jpg', 'foto'], ['1-compra.jpg', 'foto'], ['icone.png', 'icone'], ['transcript-0001.html', '<html>']], []], 'os arquivos dela vão junto, sem dois com o mesmo nome');
	const [solta, dentro] = JSON.parse(comoJson(cheia.p));
	igual([solta.items[0].media.url, dentro.components[0].items.map((x: any) => x.media.url), dentro.components[1].accessory.media.url, dentro.components[2].file.url], ['attachment://compra.jpg', ['attachment://1-compra.jpg', ...DE_FORA], 'attachment://icone.png', 'attachment://transcript-0001.html'], 'cada lugar aponta para o arquivo dele, e a imagem de fora continua de fora');
	igual([dentro.accent_color, dentro.components[0].items[0].description, dentro.components[0].items[0].spoiler], [undefined, 'Comprovante', true], 'com a descrição e o spoiler de antes');
	igual(baixados, ['compra.jpg', 'compra.jpg', 'icone.png', 'transcript-0001.html'], 'só baixo o que é do Discord');

	// Um arquivo que sumiu, um grande demais e um que falhou por um instante
	Object.assign(arquivos, { 'sumiu.png': () => new Response('', { status: 404 }), 'enorme.png': () => new Response(Buffer.alloc(4 * 1024 * 1024 + 1)), 'no-limite.png': () => new Response(Buffer.alloc(4 * 1024 * 1024)) });
	const comArquivo = (nome: string) => publicada(equipe, quadro(BRANCA, { type: 12, id: 30, items: [{ media: noDiscord(nome), description: null, spoiler: false }] }));
	const [sumiu, enorme, noLimite] = [comArquivo('sumiu.png'), comArquivo('enorme.png'), comArquivo('no-limite.png')];
	recomecar();
	await tirarLinhasBrancas(client);
	igual([sumiu.editada, enorme.editada, noLimite.editada, andamento()], [undefined, undefined, 1, { pronto: true, vezes: 1 }], 'sem conseguir o arquivo, a mensagem fica como está: melhor com a linha do que sem a imagem');
	for (const status of [503, 429]) {
		equipe.mensagens.splice(0);
		arquivos['falhou.png'] = () => new Response('', { status });
		const antesDela = publicada(equipe, quadro(BRANCA, texto('Mais antiga')));
		const falhou = comArquivo('falhou.png');
		recomecar();
		await tirarLinhasBrancas(client);
		igual([falhou.editada, antesDela.editada, andamento(), paraDepois.length], [undefined, 1, { pronto: false, vezes: 1 }, 1], `${status} num arquivo: as outras mudam agora, e essa fica para daqui a uma hora`);
		arquivos['falhou.png'] = bytes('voltou');
		paraDepois.shift()!();
		await calma();
		igual([cores(falhou), falhou.p.files[0].attachment.toString(), antesDela.editada, andamento(), paraDepois.length], [[null], 'voltou', 1, { pronto: true, vezes: 2 }, 0], `${status}: na segunda vez ela muda, e acaba`);
	}

	// ---------- O Discord não aceitou ----------
	const limite = (codigo: number, status: number) => {
		equipe.mensagens.splice(0);
		geral.mensagens.splice(0);
		const m = [publicada(equipe, quadro(BRANCA, texto('Antiga'))), publicada(equipe, quadro(BRANCA, texto('Nova'))), publicada(geral, quadro(BRANCA, texto('Em outro canal')))];
		let tentou = 0;
		equipe.falharEdicao = () => (tentou++, erroDoDiscord(codigo, status));
		recomecar();
		return { m, tentou: () => tentou };
	};
	for (const [codigo, status, porque] of [[30046, 400, 'edições demais em mensagens antigas'], [0, 429, 'pedidos demais'], [0, 503, 'fora do ar']] as const) {
		const { m, tentou } = limite(codigo, status);
		await tirarLinhasBrancas(client);
		igual([tentou(), m.map((x) => x.editada ?? 0), andamento().pronto, paraDepois.length], [1, [0, 0, 1], false, 1], `${porque}: paro nesse canal, sigo nos outros e volto em uma hora`);
		delete equipe.falharEdicao;
		paraDepois.shift()!();
		await calma();
		igual([m.map((x) => x.editada ?? 0), andamento().pronto], [[1, 1, 1], true], `${porque}: depois, termina`);
	}
	{
		const { m, tentou } = limite(50001, 403);
		await tirarLinhasBrancas(client);
		igual([tentou(), m.map((x) => x.editada ?? 0), andamento(), paraDepois.length], [2, [0, 0, 1], { pronto: true, vezes: 1 }, 0], 'sem permissão: pulo cada uma e não insisto');
		delete equipe.falharEdicao;
	}
	{
		const { m } = limite(0, 503);
		for (let k = 1; k <= 3; k++) {
			if (k > 1) paraDepois.shift()!();
			else await tirarLinhasBrancas(client);
			await calma();
			igual([andamento(), paraDepois.length], [{ pronto: k === 3, vezes: k }, k === 3 ? 0 : 1], `falhou ${k}ª vez: ${k === 3 ? 'desisto' : 'tento de novo'}`);
		}
		igual(m[0].editada, undefined, 'e a mensagem fica como estava');
		delete equipe.falharEdicao;
	}
	// A leitura do canal também falha
	for (const [status, pronto] of [[503, false], [403, true]] as const) {
		equipe.falharLeitura = erroDoDiscord(status === 403 ? 50001 : 0, status);
		recomecar();
		await tirarLinhasBrancas(client);
		igual([andamento().pronto, paraDepois.splice(0).length], [pronto, pronto ? 0 : 1], `ler o canal deu ${status}: ${pronto ? 'pulo' : 'tento depois'}`);
	}
	delete equipe.falharLeitura;

	// ---------- A mensagem mudou enquanto eu olhava ----------
	equipe.mensagens.splice(0);
	const andou = comArquivo('devagar.png');
	let noMeio: unknown;
	arquivos['devagar.png'] = () => {
		noMeio = structuredClone(andamento());
		// Um clique da equipe refaz a mensagem, já sem a linha
		void equipe.messages.edit(andou.id, { components: [{ toJSON: () => quadro(0x57f287, texto('Concluída')) }] });
		return new Response('x');
	};
	recomecar();
	await tirarLinhasBrancas(client);
	igual([andou.editada, JSON.parse(comoJson(andou.p))[0].components[0].content, cores(andou)], [1, 'Concluída', [0x57f287]], 'a versão nova fica: não volto a mensagem para trás');
	igual(noMeio, { pronto: false, vezes: 1 }, 'a vez já está contada no meio do caminho: se o bot cair ali, não fica recomeçando para sempre');
	equipe.mensagens.splice(0);
	comArquivo('de-novo.png');
	arquivos['de-novo.png'] = () => ((noMeio = structuredClone(andamento())), new Response('x'));
	banco.salvarModulo(g.id, 'linha_branca', { pronto: false, vezes: 2 });
	await tirarLinhasBrancas(client);
	igual(noMeio, { pronto: true, vezes: 3 }, 'e a terceira vez é a última, mesmo se ele cair nela');

	// ---------- Os canais ----------
	const fechado = novoCanal('fechado');
	const semHistorico = novoCanal('sem-historico');
	fechado.permissionsFor = () => new PermissionsBitField(P.ReadMessageHistory | P.SendMessages);
	semHistorico.permissionsFor = () => new PermissionsBitField(P.ViewChannel | P.SendMessages);
	const call = novoCanal('categoria', ChannelType.GuildCategory);
	const escondidas = [fechado, semHistorico, call].map((c) => publicada(c, quadro(BRANCA, texto('x'))));
	leituras = 0;
	recomecar();
	await tirarLinhasBrancas(client);
	igual([leituras, escondidas.map((m) => m.editada ?? 0), andamento().pronto], [2, [0, 0, 0], true], 'só leio os canais de texto que vejo, com o histórico');
	for (const c of [fechado, semHistorico, call]) g.channels.cache.delete(c.id);

	// Muitas mensagens: 5 páginas de 100, da mais nova para a mais antiga
	geral.mensagens.splice(0);
	equipe.mensagens.splice(0);
	const antiga = publicada(geral, quadro(BRANCA, texto('A 501ª')));
	const ultima = publicada(geral, quadro(BRANCA, texto('A 500ª')));
	for (let k = 0; k < 499; k++) geral.mensagens.push(mensagem(geral, usuario('600000000000000003', 'Outro'), 'oi'));
	for (const m of geral.mensagens) m.components ??= [];
	leituras = 0;
	recomecar();
	await tirarLinhasBrancas(client);
	igual([antiga.editada, ultima.editada, leituras], [undefined, 1, 5 + 1 + 1], 'olho as 500 mais novas de cada canal');
	// Antes de eu entrar no servidor não há nada meu
	g.joinedTimestamp = Date.now() + HORA;
	leituras = 0;
	recomecar();
	await tirarLinhasBrancas(client);
	igual(leituras, 2, 'e paro na primeira página que é toda de antes de eu entrar');
	g.joinedTimestamp = 0;

	// ---------- Os servidores ----------
	geral.mensagens.splice(0);
	const minha = publicada(geral, quadro(BRANCA, texto('x')));
	const g2 = criarServidor('900000000000000002', 'Outro', DONO);
	const noOutro = publicada(canal(g2, novoId(), 'geral', ChannelType.GuildText), quadro(BRANCA, texto('y')));
	client.guilds.cache.set(g2.id, g2);
	g.available = false;
	recomecar();
	await tirarLinhasBrancas(client);
	igual([minha.editada, noOutro.editada, andamento(), banco.lerModulo(g2.id, 'linha_branca', () => null)?.pronto, paraDepois.length], [undefined, 1, { pronto: false, vezes: 0 }, true, 1], 'um servidor fora do ar espera sem gastar uma tentativa, e o outro é feito agora');
	g.available = true;
	paraDepois.shift()!();
	await calma();
	igual([minha.editada, noOutro.editada, andamento()], [1, 1, { pronto: true, vezes: 1 }], 'quando ele volta, é a vez dele');
	igual(errosNoConsole.length, 0, 'sem erros no console');
});
