/* Baixar imagens, vídeos e páginas: os limites de tamanho, os endereços da rede interna e a fila de imagens. */
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { SRC, ate, conferir, errosNoConsole, esperar, fetchDeVerdade, igual, ok } from './apoio/discord';

const { _paraTestar, abrirLink, ehInterno, gravarAte, lerAte, lerJsonAte } = require(`${SRC}/util/baixar`);
const { baixarImagem, ehAnexoDoDiscord, imagemDoFormulario, lerLink, nomeDoLink } = require(`${SRC}/util/links`);
const { baixarVideo } = require(`${SRC}/anuncio/video`);
const { _mudarPrazoDasImagens, naFilaDeImagens } = require(`${SRC}/util/fila-de-imagens`);
const { ErroDeUsuario } = require(`${SRC}/util/validacao`);

const MB = 1024 * 1024;
const erroDe = (p: Promise<unknown>) => p.then(() => 'sem erro', (e: any) => (e instanceof ErroDeUsuario ? e.message : `inesperado: ${e}`));

/** Um PNG de 1 pixel. */
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

conferir('downloads', async () => {
	// ---------- Endereços internos ----------
	const interno = (u: string) => ehInterno(new URL(u));
	for (const u of [
		'http://127.0.0.1/x',
		'http://127.9.9.9',
		'http://2130706433/',
		'http://0x7f.1/',
		'http://10.1.2.3',
		'http://172.16.0.1',
		'http://172.31.255.255',
		'http://192.168.0.10:8080/a.png',
		'http://169.254.169.254/latest/meta-data',
		'http://100.100.100.200',
		'http://0.0.0.0',
		'http://224.0.0.1',
		'http://[::1]/',
		'http://[::]/',
		'http://[fd00::1]/',
		'http://[fe80::1]/',
		'http://[::ffff:127.0.0.1]/',
		'http://[::ffff:a9fe:a9fe]/',
	])
		ok(await interno(u), `endereço interno recusado: ${u}`);
	for (const u of ['http://172.32.0.1', 'http://8.8.8.8/a.png', 'https://[2606:4700::1111]/', 'http://100.128.0.1', 'http://192.169.0.1']) ok(!(await interno(u)), `endereço da internet vale: ${u}`);
	// Um nome que aponta para dentro
	_paraTestar({ procurar: async (nome: string) => (nome === 'dentro.exemplo' ? [{ address: '203.0.113.7', family: 4 }, { address: '10.0.0.5', family: 4 }] : [{ address: '203.0.113.7', family: 4 }]) });
	ok(await interno('https://dentro.exemplo/foto.png'), 'um nome que aponta para a rede interna é recusado');
	ok(!(await interno('https://fora.exemplo/foto.png')), 'um nome da internet vale');
	_paraTestar({
		procurar: async () => {
			throw new Error('ENOTFOUND');
		},
	});
	ok(!(await interno('https://naoexiste.exemplo/')), 'um nome que não existe não é interno (quem falha é o pedido)');
	_paraTestar({ procurar: async () => [{ address: '203.0.113.7', family: 4 }] });

	// Redirecionamento para dentro, e que nunca termina
	const pedidos: string[] = [];
	globalThis.fetch = (async (url: any, init: any) => {
		pedidos.push(String(url));
		igual(init.redirect, 'manual', 'os redirecionamentos são conferidos um por um');
		if (/\/dentro$/.test(url)) return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
		if (/\/volta/.test(url)) return new Response(null, { status: 302, headers: { location: '/volta' } });
		if (/\/arquivo$/.test(url)) return new Response(null, { status: 302, headers: { location: 'file:///etc/passwd' } });
		if (/\/certo$/.test(url)) return new Response(null, { status: 301, headers: { location: 'https://cdn.exemplo/final.png' } });
		return new Response(PNG_1PX, { headers: { 'content-type': 'image/png' } });
	}) as any;
	ok(/não é da internet/.test(await erroDe(abrirLink('https://site.exemplo/dentro'))), 'redirecionamento para a rede interna: recusado');
	ok(!pedidos.some((p) => p.includes('169.254')), 'e nenhum pedido chega lá');
	ok(/não é da internet/.test(await erroDe(abrirLink('https://site.exemplo/arquivo'))), 'redirecionamento para um arquivo do computador: recusado');
	pedidos.length = 0;
	ok(/redireciona sem parar/.test(await erroDe(abrirLink('https://site.exemplo/volta'))), 'redirecionamento sem fim: desisto');
	igual(pedidos.length, 6, 'depois de 5 voltas');
	igual((await baixarImagem('https://site.exemplo/certo')).extensao, 'png', 'um redirecionamento comum funciona');
	ok(/não é da internet/.test(await erroDe(baixarImagem('http://127.0.0.1/a.png'))), 'imagem num endereço interno: recusada');
	ok(/não é da internet/.test(await erroDe(baixarVideo('http://192.168.0.1/a.mp4', MB))), 'vídeo num endereço interno: recusado');

	// ---------- Tamanho ----------
	const servidor = http.createServer((req, res) => {
		const corpo = Buffer.alloc(300_000, 1);
		if (req.url === '/mente') {
			// Não diz o tamanho e manda sem parar
			res.writeHead(200, { 'content-type': 'image/png' });
			const relogio = setInterval(() => (res.destroyed ? clearInterval(relogio) : res.write(Buffer.alloc(MB, 1))), 1);
		} else if (req.url === '/json') {
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end('{"a":1}');
		} else if (req.url === '/cortado') {
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end('{"a":');
		} else if (req.url === '/texto') {
			res.writeHead(200, { 'content-type': 'text/plain' });
			res.end('abcdefghij');
		} else {
			res.writeHead(200, { 'content-type': req.url!.endsWith('.png') ? 'image/png' : 'video/mp4', 'content-length': corpo.length });
			res.end(corpo);
		}
	});
	await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
	const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
	globalThis.fetch = fetchDeVerdade;
	_paraTestar({ internos: true });
	igual((await lerAte(await fetch(`${base}/a.png`), MB))?.length, 300_000, 'lerAte: o corpo inteiro');
	igual(await lerAte(await fetch(`${base}/a.png`), 299_999), null, 'lerAte: passou do limite');
	igual(await lerAte(await fetch(`${base}/mente`), 2 * MB), null, 'lerAte: para no meio quando o servidor não diz o tamanho');
	igual((await lerAte(await fetch(`${base}/mente`), 1000, { cortar: true }))?.length, 1000, 'lerAte com cortar: só o começo');
	igual((await lerAte(await fetch(`${base}/texto`), 4, { cortar: true }))?.toString(), 'abcd', 'cortar vale mesmo com o tamanho dito');
	igual((await lerAte(new Response(null, { status: 204 }), 10))?.length, 0, 'lerAte: sem corpo');
	igual(await lerJsonAte(await fetch(`${base}/json`), 100), { a: 1 }, 'lerJsonAte: o JSON');
	igual(await lerJsonAte(await fetch(`${base}/json`), 3), undefined, 'lerJsonAte: grande demais');
	igual(await lerJsonAte(await fetch(`${base}/cortado`), 100), undefined, 'lerJsonAte: cortado no meio');
	ok(/passa de 8 MB/.test(await erroDe(baixarImagem(`${base}/mente`))), 'imagem sem tamanho declarado: para nos 8 MB');

	const pasta = path.join(process.env.DATA_DIR!, 'saida');
	igual(await gravarAte(await fetch(`${base}/a.mp4`), path.join(pasta, 'a.mp4'), MB, () => new Error('grande')), 300_000, 'gravarAte: grava e diz o tamanho');
	igual(fs.readdirSync(pasta), ['a.mp4'], 'gravarAte: sem sobra');
	ok(/grande/.test(await erroDe(gravarAte(await fetch(`${base}/a.mp4`), path.join(pasta, 'b.mp4'), 1000, () => new ErroDeUsuario('grande')))), 'gravarAte: grande demais pelo tamanho dito');
	ok(/grande/.test(await erroDe(gravarAte(await fetch(`${base}/mente`), path.join(pasta, 'c.mp4'), 3 * MB, () => new ErroDeUsuario('grande')))), 'gravarAte: grande demais no meio');
	igual(fs.readdirSync(pasta), ['a.mp4'], 'gravarAte: não sobra arquivo pela metade');
	ok(/passa do limite de envio/.test(await erroDe(baixarVideo(`${base}/a.mp4`, 1000))), 'vídeo grande demais');
	igual((await baixarVideo(`${base}/a.mp4`, MB)).tamanho, 300_000, 'vídeo guardado');
	servidor.closeAllConnections();
	servidor.close();
	_paraTestar({ internos: false });

	// ---------- Links ----------
	igual(nomeDoLink(new URL('https://x.com/a/foto%20boa.png'), 'imagem'), 'foto boa.png', 'nome do arquivo no link');
	igual(nomeDoLink(new URL('https://x.com/a/100%.png'), 'imagem'), '100%.png', 'um % solto não quebra');
	igual(nomeDoLink(new URL('https://x.com/'), 'imagem'), 'imagem', 'sem nome: o padrão');
	igual(lerLink('javascript:alert(1)'), null, 'só http e https');
	ok(ehAnexoDoDiscord(new URL('https://cdn.discordapp.com/attachments/1/2/a.png')) && !ehAnexoDoDiscord(new URL('https://cdn.discordapp.com.exemplo.com/attachments/1/2/a.png')), 'anexo do Discord só no endereço dele');

	// ---------- A imagem do formulário ----------
	globalThis.fetch = (async (url: any) => {
		pedidos.push(String(url));
		return new Response(PNG_1PX, { headers: { 'content-type': 'image/png' } });
	}) as any;
	const formulario = (campos: { link?: string; arquivo?: any }) => {
		const i: any = {
			deferred: false,
			replied: false,
			deferUpdate: async () => void (i.deferred = true),
			fields: { getTextInputValue: () => campos.link ?? '', getUploadedFiles: () => (campos.arquivo ? { first: () => campos.arquivo } : null) },
		};
		return i;
	};
	igual(await imagemDoFormulario(formulario({})), null, 'formulário vazio: nenhuma imagem');
	const doArquivo = await imagemDoFormulario(formulario({ arquivo: { url: 'https://cdn.discordapp.com/ephemeral-attachments/1/2/a.png', size: 100, name: 'a.png' } }));
	ok(/^[0-9a-f-]{36}\.png$/.test(doArquivo.arquivo) && doArquivo.nome === 'a.png', 'arquivo enviado: guardado no bot', doArquivo);
	const doAnexo = await imagemDoFormulario(formulario({ link: 'https://cdn.discordapp.com/attachments/1/2/100%.png?ex=1' }));
	ok(!!doAnexo.arquivo && doAnexo.nome === '100%.png', 'link de anexo do Discord: guardado, mesmo com um % solto no nome', doAnexo);
	igual(await imagemDoFormulario(formulario({ link: ' https://i.imgur.com/a.png ' })), { url: 'https://i.imgur.com/a.png' }, 'link direto: só o link');
	ok(/termine em/.test(await erroDe(imagemDoFormulario(formulario({ link: 'https://imgur.com/a' })))), 'link que não é de imagem: recusado');
	ok(/endereço completo/.test(await erroDe(imagemDoFormulario(formulario({ link: 'imgur' })))), 'nem é um link: recusado');
	ok(/8 MB/.test(await erroDe(imagemDoFormulario(formulario({ arquivo: { url: 'x', size: 9 * MB, name: 'a.png' } })))), 'arquivo grande: recusado antes de baixar');

	// ---------- A fila de imagens ----------
	{
		_mudarPrazoDasImagens(80);
		const falhas: string[] = [];
		const travada = naFilaDeImagens('travada', () => new Promise(() => {}), (e: Error) => falhas.push(e.message));
		const seguinte = naFilaDeImagens('seguinte', async () => 'pronta', (e: Error) => falhas.push(e.message));
		igual(await Promise.all([travada, seguinte]), [null, 'pronta'], 'uma imagem que trava não segura as outras');
		ok(falhas.length === 1 && /demorou demais/.test(falhas[0]), 'e a falha é avisada uma vez', falhas);
		const [a, b] = [naFilaDeImagens('igual', async () => ({}), () => {}), naFilaDeImagens('igual', async () => ({}), () => {})];
		ok(a === b, 'a mesma imagem não é feita duas vezes');
		await a;
		const andamento: number[] = [];
		let agora = 0;
		await Promise.all(
			Array.from({ length: 5 }, (_, k) =>
				naFilaDeImagens(`k${k}`, async () => {
					agora++;
					andamento.push(agora);
					await esperar(3);
					agora--;
				}, () => {}),
			),
		);
		igual(Math.max(...andamento), 1, 'uma por vez');
		ok(await ate(() => true), '');
	}
	void errosNoConsole;
});
