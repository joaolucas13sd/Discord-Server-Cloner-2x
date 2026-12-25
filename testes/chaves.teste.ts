/* As chaves coladas no painel (cifradas em disco), o índice do backup e as mensagens do Pedir estoque. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType } from 'discord.js';
import { DONO, SRC, banco, canal, clicar, client, conferir, criarServidor, dms, erroDoDiscord, igual, membro, novoId, ok, usuario } from './apoio/discord';

const { lerSegredo, guardarSegredo, cifrarSegredosAntigos } = require(`${SRC}/util/segredos`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);
const ereemby = require(`${SRC}/loja/ereemby`);
const tema = require(`${SRC}/loja/tema`);
const publica = require(`${SRC}/loja/loja-publica`);
const brawl = require(`${SRC}/loja/brawl`);
const segundo = require(`${SRC}/automacoes/segundo-bot`);
const groq = require(`${SRC}/ia/groq`);
const claude = require(`${SRC}/ia/claude`);
const backup = require(`${SRC}/backup/dados`);
const estoque = require(`${SRC}/estoque/dados`);
const cmdEstoque = require(`${SRC}/estoque/comando`);

/** Módulo → [campo, como o bot lê, valor de mentira]. */
const CHAVES: Record<string, [string, () => string | null, string]> = {
	loja: ['chave', ereemby.chaveDaLoja, 'chave-de-mentira-da-loja'],
	loja_publica: ['chave', publica.chavePublica, 'pk_de_mentira_123456'],
	tema: ['token', tema.tokenDoTema, 'token-de-mentira-do-tema'],
	'brawl-chave': ['chave', brawl.chaveDoBrawl, 'chave-de-mentira-do-brawl'],
	'dm-bot': ['token', () => (segundo.origemDoSegundoBot() ? lerSegredo('dm-bot') : ''), 'token-de-mentira-do-segundo-bot'],
	'ia-chave': ['chave', claude.chaveDaIa, 'chave-de-mentira-da-ia'],
	'ia-groq': ['chave', groq.chaveDoGroq, 'chave-de-mentira-do-groq'],
};
for (const v of ['EREEMBY_API_KEY', 'EREEMBY_PUBLIC_KEY', 'EREEMBY_THEME_TOKEN', 'BRAWL_STARS_API_KEY', 'DM_BOT_TOKEN', 'ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'COFRE_CHAVE']) delete process.env[v];
const guardado = (modulo: string): any => banco.verModulo(banco.GLOBAL, modulo);

conferir(
	'chaves, backup e estoque',
	async () => {
		_mudarEsperas([1, 1, 1]);

		// ---------- Chaves antigas em texto puro ----------
		for (const [modulo, [campo, , valor]] of Object.entries(CHAVES)) banco.salvarModulo(banco.GLOBAL, modulo, { [campo]: valor, outra: modulo });
		for (const [modulo, [, ler, valor]] of Object.entries(CHAVES)) igual(ler(), valor, `${modulo}: a chave antiga vale antes de ser cifrada`);
		igual(cifrarSegredosAntigos(), 7, 'ao ligar: cifra as 7');
		for (const [modulo, [campo, ler, valor]] of Object.entries(CHAVES)) {
			ok(/^v1\./.test(guardado(modulo)[campo]) && !JSON.stringify(guardado(modulo)).includes(valor), `${modulo}: cifrada em disco`);
			igual(ler(), valor, `${modulo}: continua valendo depois`);
			igual(guardado(modulo).outra, modulo, `${modulo}: o resto da configuração fica`);
		}
		igual(cifrarSegredosAntigos(), 0, 'ao ligar de novo: nada a fazer');
		await banco.salvarPendencias?.();
		const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
		ok(!Object.values(CHAVES).some(([, , v]) => disco.includes(v)), 'dados.json: nenhuma chave legível');

		// ---------- Conectar e desconectar ----------
		{
			const original = globalThis.fetch;
			globalThis.fetch = (async () => new Response(JSON.stringify({ data: { id: 'l', name: 'Loja' }, id: 'l', name: 'Loja' }), { status: 200, headers: { 'content-type': 'application/json' } })) as any;
			try {
				await brawl.conectarBrawl('chave-nova-do-brawl');
				await ereemby.conectarLoja('chave-nova-da-loja');
			} finally {
				globalThis.fetch = original;
			}
			ok(/^v1\./.test(guardado('brawl-chave').chave) && brawl.chaveDoBrawl() === 'chave-nova-do-brawl', 'conectar: guarda cifrada (Brawl Stars)');
			ok(/^v1\./.test(guardado('loja').chave) && ereemby.chaveDaLoja() === 'chave-nova-da-loja', 'conectar: guarda cifrada (loja)');
			brawl.desconectarBrawl();
			ok(!brawl.brawlConfigurado() && guardado('brawl-chave').chave === null, 'desconectar: apaga');
			const modelo = Object.keys(claude.MODELOS)[0];
			ok(claude.escolherModelo(modelo) && claude.chaveDaIa() === CHAVES['ia-chave'][2] && /^v1\./.test(guardado('ia-chave').chave), 'trocar o modelo não mexe na chave');
			process.env.GROQ_API_KEY = 'do-env';
			ok(groq.chaveDoGroq() === 'do-env' && groq.origemDaChaveDoGroq() === 'env', 'a do .env vale mais');
			delete process.env.GROQ_API_KEY;
			igual(guardarSegredo('tema', null), null, 'sem valor: nada guardado');
		}

		// ---------- Chave do cofre trocada, ou uma chave movida de lugar ----------
		{
			const antes = guardado('tema').token;
			banco.salvarModulo(banco.GLOBAL, 'ia-groq', { ...guardado('ia-groq'), chave: antes });
			igual(groq.chaveDoGroq(), '', 'a chave de um serviço não abre em outro');
			process.env.COFRE_CHAVE = 'outra chave do cofre';
			banco.salvarModulo(banco.GLOBAL, 'tema', { token: `${antes.slice(0, -1)}${antes.endsWith('A') ? 'B' : 'A'}` });
			igual(tema.temaConectado(), false, 'cofre com outra chave: aparece como não conectado');
			igual(cifrarSegredosAntigos(), 0, 'cofre com outra chave: não cifra o que já está cifrado');
			ok(guardado('tema').token.startsWith('v1.'), 'cofre com outra chave: o que estava guardado não é apagado');
			delete process.env.COFRE_CHAVE;
			banco.salvarModulo(banco.GLOBAL, 'tema', { token: antes });
			igual(tema.tokenDoTema(), CHAVES.tema[2], 'com a chave certa de volta, abre');
		}

		// ---------- Índice do backup ----------
		{
			const salvo = (guildId: string, nome: string, feitoEm: number, canais = 5) =>
				({ versao: 1, guildId, feitoEm, feitoPor: DONO, donoId: DONO, autorizados: [DONO], servidor: { nome }, everyone: '0', cargoDoBot: null, cargos: [{}, {}], canais: Array(canais).fill({}), config: {}, feedbacks: [] }) as any;
			const A = novoId();
			const B = novoId();
			igual(backup.listarBackups(), [], 'sem backups: lista vazia');
			backup.guardarBackup(salvo(A, 'Loja A', 1000));
			backup.guardarBackup(salvo(A, 'Loja A', 2000));
			backup.guardarBackup(salvo(B, 'Loja B', 1500));
			backup.mudarResumo(A, (r: any) => (r.restaurarSozinho = false));
			backup.guardarBackup(salvo(A, 'Loja A', 3000));
			igual(backup.resumoDoBackup(A).restaurarSozinho, false, 'um backup novo mantém a escolha do Restaurar sozinho');
			const indice = path.join(process.env.DATA_DIR!, 'backups', 'indice.json');
			for (const [como, estragar] of [
				['estragado', () => fs.writeFileSync(indice, '{"meta')],
				['apagado', () => fs.rmSync(indice)],
				['com outra coisa dentro', () => fs.writeFileSync(indice, '[]')],
			] as const) {
				estragar();
				const l = backup.listarBackups();
				igual(l.map((r: any) => [r.nome, r.feitoEm, r.canais, backup.lerBackup(r.guildId, 'anterior')?.feitoEm ?? null]), [['Loja A', 3000, 5, 2000], ['Loja B', 1500, 5, null]], `índice ${como}: refeito com todos os backups`);
				ok(fs.readFileSync(indice, 'utf8').includes('Loja B'), `índice ${como}: gravado de novo`);
			}
			fs.writeFileSync(indice, 'nada');
			backup.guardarBackup(salvo(B, 'Loja B', 4000));
			igual(backup.listarBackups().length, 2, 'guardar um backup com o índice estragado não esquece os outros');
		}

		// ---------- Pedir estoque ----------
		{
			const g = criarServidor(novoId(), 'Loja', DONO);
			const dono = membro(g, DONO, []);
			const logs = canal(g, novoId(), 'logs', ChannelType.GuildText);
			const c1 = canal(g, novoId(), 'pedidos', ChannelType.GuildText);
			const c = estoque.lerConfig(g.id);
			const id = c.paineis[0].id;
			c.paineis[0].canalLogs = logs.id;
			estoque.salvarConfig(g.id, c);
			const apagadas: string[] = [];
			const apagarAntes = client.rest.delete;
			client.rest.delete = async (rota: string) => void apagadas.push(rota);
			const enviar = () => clicar(g, 'modal', `est:m:enviar:${id}`, dono, { campos: { canal: [c1] } });
			const mensagem = () => estoque.lerConfig(g.id).paineis[0].mensagem;

			let r = await enviar();
			const primeira = mensagem();
			ok(primeira?.canalId === c1.id && !apagadas.length && !/anterior/.test(r.texto), 'primeiro envio: nada a apagar', r.texto);
			r = await enviar();
			ok(mensagem().mensagemId !== primeira.mensagemId && apagadas.length === 1 && apagadas[0].includes(primeira.mensagemId), 'enviar de novo: a anterior sai do canal', apagadas);
			ok(/A anterior foi apagada/.test(r.texto), 'e a equipe fica sabendo', r.texto);
			client.rest.delete = async () => {
				throw erroDoDiscord(50013, 403);
			};
			r = await enviar();
			ok(/Não consegui apagar a anterior/.test(r.texto) && /Mensagem enviada/.test(r.texto), 'sem permissão para apagar: envia e avisa', r.texto);
			client.rest.delete = apagarAntes;

			// Numa queda do Discord os canais somem: a mensagem não pode ser esquecida
			const agora = mensagem().mensagemId;
			const canais = [...g.channels.cache.entries()];
			g.available = false;
			g.channels.cache.clear();
			igual(await cmdEstoque.atualizarMensagensDePedidos(g), 0, 'servidor fora do ar: não atualiza');
			igual(mensagem()?.mensagemId, agora, 'servidor fora do ar: a mensagem continua guardada');
			g.available = true;
			igual(await cmdEstoque.atualizarMensagensDePedidos(g), 0, 'canal apagado de verdade');
			igual(mensagem(), null, 'canal apagado de verdade: a mensagem é esquecida');
			for (const [k, v] of canais) g.channels.cache.set(k, v);

			// Avisar o cliente: uma falha passageira não vira "conta apagada"
			const cliente = usuario(novoId(), 'cliente');
			const pedido = (idDoPedido: string) => ({ id: idDoPedido, userId: cliente.id, usuario: 'cliente', produto: 'Produto X', descricao: '', link: null, criadoEm: Date.now(), logCanalId: logs.id, logMensagemId: null, avisadoEm: null, avisadoPor: null, painelId: id });
			banco.salvarModulo(g.id, 'estoque_pedidos', [pedido('p1'), pedido('p2'), pedido('p3')]);
			const avisar = (p: string) => clicar(g, 'modal', `estlog:m:avisar:${p}`, dono, { campos: { recado: '', link: '' } });
			const fetchAntes = client.users.fetch;
			let vezes = 0;
			client.users.fetch = async (...a: any[]) => {
				if (vezes++ < 1) throw erroDoDiscord(0, 503);
				return fetchAntes(...(a as [any]));
			};
			const antesDms = dms.length;
			r = await avisar('p1');
			ok(estoque.obterPedido(g.id, 'p1').avisadoEm && dms.length === antesDms + 1, 'uma falha do Discord: tenta de novo e avisa uma vez', r.texto);
			client.users.fetch = async () => {
				throw erroDoDiscord(0, 503);
			};
			r = await avisar('p2');
			ok(/não respondeu agora/.test(r.texto) && !/apagada/.test(r.texto) && !estoque.obterPedido(g.id, 'p2').avisadoEm, 'Discord fora do ar: dá para tentar de novo', r.texto);
			client.users.fetch = async () => {
				throw erroDoDiscord(10013, 404);
			};
			r = await avisar('p3');
			ok(/pode ter sido apagada/.test(r.texto), 'conta que não existe: explica', r.texto);
			client.users.fetch = fetchAntes;
		}
	},
);
