/* Auth, o lado do site: o Worker de verdade recebendo quem volta do Discord e a página de contingência. */
import { createHash, createHmac } from 'node:crypto';
import { checagens, falhas, igual, ok } from './apoio/discord';
import { Navegador, RETORNO, SEGREDO_BOT, WORKER, lerPagina, ligarWorker, linhasDoAuth, pedirAoWorker, portal, w } from './apoio/auth';

const b64 = (n: number, letra = 'A') => letra.repeat(n);
const assinar = (corpo: string, segredo = SEGREDO_BOT) => createHmac('sha256', createHmac('sha256', segredo).update('auth:state').digest()).update(corpo).digest().subarray(0, 16).toString('base64url');
const agoraReal = Date.now;
let n = 0;
const estado = ({ tipo = 'v', id, em = 10 * 60_000, segredo }: { tipo?: string; id?: string; em?: number; segredo?: string } = {}) => {
	const corpo = `${tipo}${id ?? String(++n).padStart(22, 'k')}.${Math.floor((Date.now() + em) / 1000).toString(36)}`;
	return `${corpo}.${assinar(corpo, segredo)}`;
};
const volta = (q: Record<string, string>) => `${RETORNO}?${new URLSearchParams({ iss: 'https://discord.com', ...q })}`;
const bot = (rota: string, corpo?: unknown, segredo = SEGREDO_BOT) =>
	pedirAoWorker(WORKER + rota, { method: corpo === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${segredo}`, 'Content-Type': 'application/json' }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
const visita = (url: string) => new Navegador({ id: '1', username: 'x' }).abrir(url);
/** O que ficou guardado de um login (null = nada). */
const guardado = (s: string) => JSON.parse(linhasDoAuth().find((l) => l.id === s.split('.')[0])?.dados ?? 'null');

(async () => {
	const erros: string[] = [];
	const original = console.error;
	console.error = (...a: unknown[]) => void erros.push(a.map(String).join(' '));
	await ligarWorker();

	// ---------- Antes de tudo: o que já existia ----------
	const saude = await (await pedirAoWorker(`${WORKER}/v1/saude`)).json();
	igual([saude.versao, saude.pronto, saude.auth], [4, true, true], 'a saúde diz a versão nova e que o login está pronto');
	igual((await pedirAoWorker(`${WORKER}/v1/bot/fila`, { headers: { Authorization: `Bearer ${SEGREDO_BOT}` } })).status, 200, 'a fila de sempre continua respondendo');

	// ---------- O endereço de volta ----------
	const bom = estado();
	const ruins: [string, string, number][] = [
		['sem nada', RETORNO, 400],
		['sem o state', volta({ code: 'abcdefghij1234' }), 400],
		['state inventado', volta({ code: 'abcdefghij1234', state: 'qualquer' }), 400],
		['assinatura de outro segredo', volta({ code: 'abcdefghij1234', state: estado({ segredo: 'outro-segredo-com-mais-de-32-letras-aqui' }) }), 400],
		['id trocado', volta({ code: 'abcdefghij1234', state: bom.replace(/^v./, 'vZ') }), 400],
		['prazo trocado', volta({ code: 'abcdefghij1234', state: bom.replace(/\.[0-9a-z]+\./, '.zzzzzz.') }), 400],
		['tipo trocado', volta({ code: 'abcdefghij1234', state: bom.replace(/^v/, 'c') }), 400],
		['vencido', volta({ code: 'abcdefghij1234', state: estado({ em: -5000 }) }), 410],
		['outro emissor', volta({ code: 'abcdefghij1234', state: estado(), iss: 'https://discord.com.golpe.example' }), 400],
		['sem código', volta({ state: estado() }), 400],
		['código com letras estranhas', volta({ code: '<script>alert(1)</script>', state: estado() }), 400],
		['código comprido demais', volta({ code: b64(300), state: estado() }), 400],
	];
	for (const [nome, url, status] of ruins) {
		const r = await visita(url);
		igual(r.status, status, `retorno recusado: ${nome}`);
		igual(lerPagina(r.html).tipo, 'erro', `${nome}: a página diz que não deu`);
	}
	igual(linhasDoAuth().length, 0, 'nada do que foi recusado fica guardado');

	const semEmissor = estado();
	const r1 = await visita(`${RETORNO}?${new URLSearchParams({ code: 'codigo-certo-123', state: semEmissor })}`);
	igual([r1.status, lerPagina(r1.html).tipo], [200, 'esperando'], 'sem o emissor (o Discord nem sempre mandou) também vale');

	// ---------- A página enquanto o bot confere ----------
	const r = await visita(volta({ code: 'codigo-certo-456', state: bom }));
	const p = lerPagina(r.html);
	igual([r.status, p.tipo, p.login, p.botao], [200, 'esperando', bom, null], 'a página espera o bot');
	ok(!r.html.includes('codigo-certo-456'), 'o código do login não aparece na página');
	const csp = r.headers.get('Content-Security-Policy') ?? '';
	const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1];
	ok(!!nonce && r.html.includes(`<script nonce="${nonce}">`) && r.html.includes(`<style nonce="${nonce}">`), 'o script e o estilo só rodam com a senha da página', csp);
	ok(/default-src 'none'/.test(csp) && /frame-ancestors 'none'/.test(csp) && /base-uri 'none'/.test(csp) && /form-action 'none'/.test(csp) && !/unsafe/.test(csp), 'a página não carrega nada de fora nem abre dentro de outra', csp);
	igual([r.headers.get('Cache-Control'), r.headers.get('Referrer-Policy'), r.headers.get('X-Content-Type-Options'), r.headers.get('X-Frame-Options')], ['no-store', 'no-referrer', 'nosniff', 'DENY'], 'não fica guardada nem conta de onde veio');
	ok(/<a class="botao" hidden><\/a>/.test(r.html) && r.html.includes('[hidden]{display:none!important}'), 'sem link, não sobra um botão vazio na página');
	ok(!/(?:src|href)="https?:/.test(r.html) && !r.html.includes('http-equiv'), 'nenhum endereço de fora na página');
	const outroNonce = /script-src 'nonce-([^']+)'/.exec((await visita(`${RETORNO}?s=${bom}`)).headers.get('Content-Security-Policy') ?? '')?.[1];
	ok(!!outroNonce && outroNonce !== nonce, 'a senha da página muda a cada visita');

	igual(guardado(bom), { codigo: 'codigo-certo-456' }, 'só o código fica guardado, até o bot buscar');
	const est = async (s: string) => {
		const x = await pedirAoWorker(`${WORKER}/auth/estado?s=${encodeURIComponent(s)}`);
		return { status: x.status, ...(await x.json()) };
	};
	igual(await est(bom), { status: 200, situacao: 'esperando' }, 'a página pergunta e ainda não terminou');
	igual((await est('inventado')).status, 400, 'pergunta com endereço inventado é recusada');
	igual((await est(estado())).status, 410, 'pergunta de um login que nunca voltou');

	// O mesmo endereço aberto de novo com outro código
	const de_novo = await visita(volta({ code: 'codigo-de-outra-pessoa', state: bom }));
	igual(lerPagina(de_novo.html).tipo, 'esperando', 'abrir de novo só mostra como está');
	igual(guardado(bom)?.codigo, 'codigo-certo-456', 'e não troca o código que chegou primeiro');
	// Três retornos do mesmo login, e nenhum viu os outros: todos leem antes de qualquer um gravar
	const juntos = estado();
	const { DB } = w.env;
	const preparar = DB.prepare;
	const gravacoes: any[] = [];
	let leram = 0;
	let abrir!: () => void;
	const todosLeram = new Promise<void>((r) => (abrir = r));
	DB.prepare = (sql: string) => {
		const c = preparar.call(DB, sql);
		const com = (fazer: (x: any, v: unknown[]) => object) => ({ bind: (...v: unknown[]) => fazer(c.bind(...v), v) });
		if (/^SELECT resultado FROM auth/.test(sql))
			return com((x) => ({
				first: async () => {
					const lido = await x.first();
					if (++leram === 3) abrir();
					await todosLeram;
					return lido;
				},
			}));
		if (/ INTO auth /.test(sql)) return com((x, v) => ({ run: () => (gravacoes.push(JSON.parse(String(v[1]))), x.run()) }));
		return c;
	};
	const paginas = await Promise.all(['um-codigo-aaaa', 'um-codigo-bbbb', 'um-codigo-cccc'].map((code) => visita(volta({ code, state: juntos }))));
	delete DB.prepare;
	igual([gravacoes.length, linhasDoAuth().filter((l) => l.id === juntos.split('.')[0]).length], [3, 1], 'três retornos ao mesmo tempo viram um só');
	igual(guardado(juntos), gravacoes[0], 'e vale o que chegou primeiro');
	igual(paginas.map((x) => lerPagina(x.html).tipo), ['esperando', 'esperando', 'esperando'], 'as três páginas esperam o bot');

	// ---------- O bot ----------
	for (const [rota, corpo] of [['/v1/bot/auth', undefined], ['/v1/bot/auth/resultado', { id: bom.split('.')[0], certo: true }], ['/v1/bot/auth/pagina', { nome: 'x' }]] as const) {
		igual((await bot(rota, corpo, 'segredo-errado')).status, 401, `${rota}: com o segredo errado, nada`);
		igual((await pedirAoWorker(WORKER + rota, corpo ? { method: 'POST', body: JSON.stringify(corpo) } : {})).status, 401, `${rota}: sem segredo, nada`);
		igual((await pedirAoWorker(WORKER + rota, { method: corpo ? 'GET' : 'POST', headers: { Authorization: `Bearer ${SEGREDO_BOT}` } })).status, 405, `${rota}: método errado`);
	}
	const fila = await (await bot('/v1/bot/auth')).json();
	igual(fila.itens.map((x: any) => x.id).sort(), [semEmissor, bom, juntos].map((s) => s.split('.')[0]).sort(), 'o bot recebe os três que esperam');
	const mandar = (id: string, mais: object = {}) => bot('/v1/bot/auth/resultado', { id, certo: true, titulo: 'Pronto', texto: 'Pode voltar.', ...mais });
	igual((await (await mandar(bom.split('.')[0], { titulo: 'Tudo <b>certo</b>', texto: 'Olá\n<img src=x onerror=alert(1)>', link: 'https://discord.com/channels/1/2', rotulo: 'Voltar "agora"' })).json()).achou, true, 'o bot responde');
	igual(linhasDoAuth().find((l) => l.id === bom.split('.')[0])?.dados, null, 'o código do login é apagado assim que o bot responde');
	igual(await est(bom), { status: 200, situacao: 'certo', titulo: 'Tudo <b>certo</b>', texto: 'Olá\n<img src=x onerror=alert(1)>', link: 'https://discord.com/channels/1/2', rotulo: 'Voltar "agora"' }, 'a página recebe o resultado');
	const pronta = await visita(`${RETORNO}?s=${bom}`);
	ok(!pronta.html.includes('<img') && !pronta.html.includes('<b>certo') && pronta.html.includes('&#60;img'), 'texto com código HTML aparece como texto');
	igual(lerPagina(pronta.html), { tipo: 'certo', login: undefined, titulo: 'Tudo <b>certo</b>', texto: 'Olá\n<img src=x onerror=alert(1)>', botao: { href: 'https://discord.com/channels/1/2', rotulo: 'Voltar "agora"' } }, 'aberta de novo, a página mostra o resultado');
	igual((await (await bot('/v1/bot/auth')).json()).itens.length, 2, 'o que foi respondido sai da lista do bot');
	for (const link of ['https://discord.com.golpe.example/x', 'http://discord.com/x', 'javascript:alert(1)', 'https://golpe.example', 'https://discord.gg/a b', 5]) {
		await mandar(juntos.split('.')[0], { link });
		igual((await est(juntos)).link, null, `link recusado: ${link}`);
	}
	await mandar(juntos.split('.')[0], { link: 'https://discord.gg/aBc-1' });
	igual((await est(juntos)).link, 'https://discord.gg/aBc-1', 'convite do Discord vale');
	igual((await mandar('v123')).status, 400, 'id torto é recusado');
	igual((await mandar(semEmissor.split('.')[0], { certo: 'sim' })).status, 400, 'certo precisa ser verdadeiro ou falso');
	igual((await (await mandar(`v${b64(22)}`)).json()).achou, false, 'login que não existe: o bot fica sabendo');
	igual(((await (await mandar(semEmissor.split('.')[0], { certo: false, titulo: b64(500), texto: b64(2000) })).json()), (await est(semEmissor)).texto.length), 600, 'texto comprido é cortado');

	// ---------- Não autorizou ----------
	const negou = estado();
	const cancelado = await visita(volta({ error: 'access_denied', error_description: '<script>x</script>', state: negou }));
	igual([lerPagina(cancelado.html).tipo, lerPagina(cancelado.html).titulo], ['aviso', 'Você não autorizou'], 'quem cancela vê que nada mudou');
	ok(!cancelado.html.includes('<script>x'), 'a descrição que vem no endereço não vai para a página');
	igual(guardado(negou), { erro: 'negado' }, 'e o bot fica sabendo');
	const outroErro = estado();
	await visita(volta({ error: 'invalid_scope', state: outroErro }));
	igual(guardado(outroErro), { erro: 'outro' }, 'outro erro do Discord chega sem o texto dele');

	// ---------- A página de contingência ----------
	const pagina = async () => lerPagina((await visita(`${WORKER}/auth/contingencia`)).html);
	igual((await pagina()).titulo, 'Nenhuma mudança de servidor agora', 'sem emergência, a página só explica');
	igual([(await visita(`${WORKER}/auth/entrar`)).status, lerPagina((await visita(`${WORKER}/auth/entrar`)).html).titulo], [200, 'Nenhuma mudança de servidor agora'], 'e não começa login nenhum');
	igual((await bot('/v1/bot/auth/pagina', { nome: 'Loja', contingencia: { client_id: 'abc', titulo: 'x' } })).status, 400, 'aplicativo torto é recusado');
	igual((await bot('/v1/bot/auth/pagina', { nome: 'Loja', contingencia: { client_id: portal.clientId } })).status, 400, 'sem título é recusado');
	igual((await bot('/v1/bot/auth/pagina', { nome: 'Rei <dos> Nitros', retorno: null, contingencia: { client_id: portal.clientId, titulo: 'Servidor fora do ar', texto: 'Entre no reserva.' } })).status, 200, 'o bot liga a página');
	igual(await pagina(), { tipo: 'aviso', login: undefined, titulo: 'Servidor fora do ar', texto: 'Entre no reserva.', botao: { href: '/auth/entrar', rotulo: 'Autorizar e entrar com o Discord' } }, 'com a emergência, aparece o botão');
	const html = (await visita(`${WORKER}/auth/contingencia`)).html;
	ok(html.includes('Rei &#60;dos&#62; Nitros') && /você autoriza a loja a mandar um convite/.test(html), 'com o nome da loja (como texto) e o que a pessoa está autorizando');

	const cliente = new Navegador({ id: '77', username: 'cliente' });
	const ida = await cliente.abrir(`${WORKER}/auth/entrar`);
	const destino = new URL(ida.headers.get('Location')!);
	igual([ida.status, destino.origin + destino.pathname], [302, 'https://discord.com/oauth2/authorize'], 'vai para a página oficial do Discord');
	igual([destino.searchParams.get('scope'), destino.searchParams.get('response_type'), destino.searchParams.get('client_id'), destino.searchParams.get('redirect_uri'), destino.searchParams.get('code_challenge_method')], ['identify', 'code', portal.clientId, RETORNO, 'S256'], 'pedindo só a identidade');
	const cookie = ida.headers.get('Set-Cookie') ?? '';
	ok(/^__Host-/.test(cookie) && ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=600'].every((x) => cookie.includes(x)) && !/Domain/i.test(cookie), 'o cookie só vale neste site e o script não lê', cookie);
	const endereco = cliente.autorizar(destino.href);
	igual([(await visita(endereco)).status, linhasDoAuth().filter((l) => l.id.startsWith('c')).length], [400, 0], 'terminar em outro navegador não vale');
	const chegou = await cliente.abrir(endereco);
	igual(lerPagina(chegou.html).tipo, 'esperando', 'no mesmo navegador, segue');
	const dele = guardado(linhasDoAuth().find((l) => l.id.startsWith('c'))?.id ?? '') ?? { verificador: '?', codigo: '?' };
	igual(createHash('sha256').update(dele.verificador).digest('base64url'), destino.searchParams.get('code_challenge'), 'o bot recebe a prova de quem começou');
	ok(!chegou.html.includes(dele.verificador) && !chegou.html.includes(dele.codigo), 'e ela não aparece na página');
	ok(/Max-Age=0/.test(chegou.headers.get('Set-Cookie') ?? ''), 'o cookie é apagado depois de usado');
	igual(lerPagina((await cliente.abrir(endereco)).html).tipo, 'esperando', 'recarregar a página continua mostrando como está');
	const desistiu = new Navegador({ id: '78', username: 'outro' });
	const ida2 = (await desistiu.abrir(`${WORKER}/auth/entrar`)).headers.get('Location')!;
	const antesDeCancelar = linhasDoAuth().length;
	const cancelou = lerPagina((await desistiu.entrar(ida2, { cancelar: true })).html);
	igual([cancelou.titulo, cancelou.botao?.href, linhasDoAuth().length], ['Você não autorizou', '/auth/contingencia', antesDeCancelar], 'quem cancela pode tentar de novo, e o bot não é incomodado');

	// Dois começos no mesmo navegador: o retorno de um não serve para o outro
	const dois = new Navegador({ id: '79', username: 'dois' });
	const comecar = async () => dois.autorizar((await dois.abrir(`${WORKER}/auth/entrar`)).headers.get('Location')!);
	const doPrimeiroComeco = await comecar();
	const doSegundo = await comecar();
	const trocado = await dois.abrir(doPrimeiroComeco);
	igual([trocado.status, lerPagina(trocado.html).titulo, lerPagina(trocado.html).botao?.href], [400, 'Comece de novo por aqui', '/auth/contingencia'], 'o retorno de um login não termina com a prova de outro');
	igual(lerPagina((await dois.abrir(doSegundo)).html).tipo, 'esperando', 'o que a pessoa começou por último termina');

	// Endereço próprio da loja
	for (const [retorno, vale] of [['https://entrar.loja.example/auth/retorno', true], ['http://entrar.loja.example/auth/retorno', false], ['https://a@golpe.example/auth/retorno', false], ['https://loja.example/outra', false]] as const) {
		await bot('/v1/bot/auth/pagina', { nome: 'Loja', retorno, contingencia: { client_id: portal.clientId, titulo: 't', texto: 'x' } });
		const l = (await visita(`${WORKER}/auth/entrar`)).headers.get('Location')!;
		igual(l.startsWith(vale ? 'https://entrar.loja.example/auth/entrar' : 'https://discord.com/oauth2/authorize'), true, `endereço de retorno ${retorno}: ${vale ? 'começo nele' : 'ignorado'}`);
	}
	await bot('/v1/bot/auth/pagina', { nome: 'Loja', retorno: 'https://entrar.loja.example/auth/retorno', contingencia: { client_id: portal.clientId, titulo: 't', texto: 'x' } });
	igual(new URL((await visita('https://entrar.loja.example/auth/entrar')).headers.get('Location')!).searchParams.get('redirect_uri'), 'https://entrar.loja.example/auth/retorno', 'e nele o Discord devolve para o mesmo lugar');
	await bot('/v1/bot/auth/pagina', { nome: 'Loja', contingencia: null });
	igual((await pagina()).titulo, 'Nenhuma mudança de servidor agora', 'o bot desliga a página');

	// ---------- Limites, falhas e limpeza ----------
	igual((await pedirAoWorker(RETORNO, { method: 'POST' })).status, 405, 'só GET');
	igual((await visita(`${WORKER}/auth/nada`)).status, 404, 'página que não existe');
	const curioso = new Navegador({ id: '9', username: 'z' });
	const respostas = [];
	for (let k = 0; k < 35; k++) respostas.push((await curioso.abrir(`${WORKER}/auth/contingencia`)).status);
	igual([respostas.filter((s) => s === 200).length, respostas.at(-1)], [30, 429], 'quem insiste demais espera');
	w.env.DB.db.exec(`WITH RECURSIVE x(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM x WHERE n < 3000) INSERT INTO auth (id, dados, em) SELECT 'v-cheio-' || n, NULL, ${Date.now()} FROM x`);
	igual([(await visita(volta({ code: 'codigo-certo-789', state: estado() }))).status], [429], 'um ataque não enche o banco');
	w.env.DB.db.exec(`UPDATE auth SET em = ${Date.now() - 2 * 60 * 60_000} WHERE id LIKE 'v-cheio-%'`);
	const vivos = linhasDoAuth().filter((l) => !l.id.startsWith('v-cheio')).length;
	await w.mod.default.scheduled({}, w.env, { waitUntil: (x: Promise<unknown>) => void w.esperas.push(x) });
	await Promise.all(w.esperas);
	igual(linhasDoAuth().length, vivos, 'a limpeza apaga só o que passou de uma hora');
	Date.now = () => agoraReal() + 2 * 60 * 60_000;
	igual((await visita(`${RETORNO}?s=${bom}`)).status, 200, 'o resultado aparece enquanto a linha existe');
	await mandar(`v${b64(22)}`);
	await Promise.all(w.esperas);
	igual([linhasDoAuth().length, (await visita(`${RETORNO}?s=${bom}`)).status], [0, 410], 'depois, ele some');
	Date.now = agoraReal;

	const semBanco = await pedirAoWorker(volta({ code: 'codigo-certo-000', state: estado() }), {}, { SEGREDO_BOT });
	igual([semBanco.status, lerPagina(await semBanco.text()).titulo], [503, 'O login ainda não está ligado'], 'sem o banco, a página diz que não está ligado');
	igual((await pedirAoWorker(`${WORKER}/auth/retorno`, {}, { DB: w.env.DB, SEGREDO_BOT: 'curto' })).status, 503, 'com o segredo curto também');
	erros.length = 0;
	const quebrado = { ...w.env, DB: { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('D1_ERROR: fora'); } }), first: async () => { throw new Error('D1_ERROR: fora'); } }), batch: async () => [] } };
	const quebrou = await pedirAoWorker(volta({ code: 'codigo-secreto-1', state: estado() }), {}, quebrado);
	igual([quebrou.status, lerPagina(await quebrou.text()).tipo], [500, 'erro'], 'com o banco fora, a pessoa vê uma página, e não um erro cru');
	ok(erros.length === 1 && !erros[0].includes('codigo-secreto'), 'e o registro do Worker não leva o código', erros.join());
	igual((await (await pedirAoWorker(`${WORKER}/auth/estado?s=${estado()}`, {}, quebrado)).json()).situacao, 'esperando', 'a página que já esperava continua esperando');

	console.error = original;
	console.log(falhas ? `❌ ${falhas} falhas em ${checagens} conferências` : `✅ ${checagens} conferências certas (Auth: o lado do site)`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ parou:', e);
	process.exit(1);
});
