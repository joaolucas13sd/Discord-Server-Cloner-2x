/* A base do bot: a conexão com o Discord, o desligamento, as permissões e o caminho de cada clique. */
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';
import { Collection, DiscordAPIError, GatewayCloseCodes, HTTPError, PermissionFlagsBits as P, PermissionsBitField, Status } from 'discord.js';
import { DONO, SRC, ate, banco, cargo, clicar, client, conferir, criarServidor, erroDoDiscord, errosNoConsole, esperar, foraDoAr, igual, membro, novoId, ok, usuario } from './apoio/discord';

const { conectado, motivoDoFim, vigiarConexao } = require(`${SRC}/conexao`);
const { desligarDireito } = require(`${SRC}/desligar`);
const permissoes = require(`${SRC}/permissoes`);
const { _mudarEsperas, interacaoPerdida } = require(`${SRC}/util/discord`);
require(`${SRC}/util/validacao`);

/** Um cliente do discord.js de mentira, com uma conexão. */
function clienteDeMentira(status: Status) {
	const shard = { status };
	const c: any = Object.assign(new EventEmitter(), { isReady: () => true, ws: { shards: new Collection([[0, shard]]) } });
	return { c, shard };
}

/** Todos os .ts de src/. */
function arquivos(pasta = SRC): string[] {
	return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(pasta, e.name)) : e.name.endsWith('.ts') ? [path.join(pasta, e.name)] : []));
}

conferir(
	'núcleo',
	async () => {
		_mudarEsperas([1, 1, 1]);

		// ---------- Erros do Discord no console ----------
		{
			const url = 'https://discord.com/api/v10/webhooks/123456789012345678/TOKEN-DA-INTERACAO/messages/@original?with_components=true';
			const corpo = { files: undefined, body: { content: 'senha: SEGREDO-DO-CLIENTE' } };
			for (const [nome, erro] of [
				['recusado', new DiscordAPIError({ code: 50035, message: 'Invalid Form Body' }, 50035, 400, 'PATCH', url, corpo)],
				['fora do ar', new HTTPError(503, 'Service Unavailable', 'PATCH', url, corpo)],
			] as const) {
				const t = inspect({ onde: 'no painel', erro });
				ok(t.includes(erro.message) && t.includes('PATCH https://discord.com/api/v10/webhooks/123456789012345678/…/messages/@original') && t.includes(String(erro.status)), `erro ${nome}: o console diz o que foi e onde`, t);
				ok(!/SEGREDO-DO-CLIENTE|TOKEN-DA-INTERACAO/.test(t), `erro ${nome}: sem o que ia na mensagem e sem o token`, t);
			}
		}

		// ---------- Conexão ----------
		{
			const { c, shard } = clienteDeMentira(Status.Ready);
			ok(conectado(c), 'conectado: pronto');
			for (const s of [Status.Connecting, Status.Resuming, Status.Disconnected, Status.WaitingForGuilds]) {
				shard.status = s;
				ok(!conectado(c), `conectado: ${Status[s]} não vale`);
			}
			ok(!conectado({ isReady: () => true, ws: { shards: new Collection() } }), 'conectado: sem nenhuma conexão não vale');

			// Uma queda curta não reinicia: a conta volta a zero
			shard.status = Status.Ready;
			const avisos: number[] = [];
			const parar = vigiarConexao(c, (m: number) => avisos.push(m), { cada: 10, limite: 100 });
			shard.status = Status.Connecting;
			await esperar(55);
			shard.status = Status.Ready;
			await esperar(30);
			shard.status = Status.Connecting;
			await esperar(55);
			shard.status = Status.Ready;
			igual(avisos, [], 'queda curta (duas vezes): não reinicia');
			// Uma queda longa reinicia uma vez só
			shard.status = Status.Disconnected;
			ok(await ate(() => avisos.length, 1000), 'queda longa: reinicia');
			await esperar(150);
			igual(avisos.length, 1, 'queda longa: avisa uma vez só');
			parar();
			// Parado, não avisa mais
			const outros: number[] = [];
			vigiarConexao(c, (m: number) => outros.push(m), { cada: 5, limite: 10 })();
			await esperar(40);
			igual(outros, [], 'parado: não olha mais');
			ok(/token/.test(motivoDoFim(GatewayCloseCodes.AuthenticationFailed)) && /4004/.test(motivoDoFim(4004)), 'motivo: token trocado', motivoDoFim(4004));
			ok(/desconhecido.*4999/.test(motivoDoFim(4999)), 'motivo desconhecido mostra o código');
		}

		// ---------- Desligar ----------
		{
			const ordem: string[] = [];
			const passos = {
				salvar: () => ordem.push('salvar'),
				registrar: async () => ordem.push('registrar'),
				parar: () => ordem.push('parar'),
				desconectar: async () => ordem.push('desconectar'),
			};
			await desligarDireito(passos, 50);
			igual(ordem, ['salvar', 'registrar', 'parar', 'salvar', 'desconectar'], 'desligar: salva antes de tudo e de novo no fim');

			// Um passo que trava ou falha não segura os outros
			const antes = errosNoConsole.length;
			ordem.length = 0;
			const inicio = Date.now();
			await desligarDireito(
				{
					salvar: () => {
						ordem.push('salvar');
						throw new Error('disco cheio');
					},
					registrar: () => new Promise(() => {}),
					parar: () => {
						ordem.push('parar');
						throw new Error('x');
					},
					desconectar: async () => {
						ordem.push('desconectar');
						throw new Error('y');
					},
				},
				40,
			);
			igual(ordem, ['salvar', 'parar', 'salvar', 'desconectar'], 'desligar: continua com passos que falham');
			ok(Date.now() - inicio < 1000, 'desligar: não espera para sempre');
			igual(errosNoConsole.length - antes, 4, 'desligar: as falhas aparecem no console');
			errosNoConsole.length = antes;
		}

		// ---------- Permissões: só num canal não vale ----------
		const g = criarServidor('710000000000000001', 'Servidor', DONO);
		const comum = cargo(g, novoId(), 'Membro', 1, 0n);
		const mod = cargo(g, novoId(), 'Moderador', 5, P.ManageMessages);
		const gerente = cargo(g, novoId(), 'Gerente', 6, P.ManageGuild | P.ManageRoles | P.ManageChannels);
		usuario('600000000000000020', 'Parceiro');
		usuario('600000000000000021', 'Mod');
		usuario('600000000000000022', 'Gerente');
		const parceiro = membro(g, '600000000000000020', [comum]);
		const moderador = membro(g, '600000000000000021', [mod]);
		const gerenteM = membro(g, '600000000000000022', [gerente]);
		const dono = g.members.cache.get(DONO);
		const noCanal = new PermissionsBitField(P.ViewChannel | P.ManageMessages | P.ManageRoles | P.ManageChannels);
		igual(permissoes.funcoesLiberadas(parceiro, noCanal), [], 'permissão só naquele canal não libera nenhuma função');
		ok(!permissoes.podeMudarCargos(parceiro, noCanal), 'Gerenciar permissões num canal não deixa escolher cargos');
		ok(!!permissoes.recusaParaDar(parceiro, comum, noCanal), 'nem escolher um cargo que o bot dá');
		ok(!permissoes.ehAdministrador(parceiro, new PermissionsBitField(P.Administrator)), 'Administrador só no clique não vale');
		ok(permissoes.podeUsar(moderador, 'anuncios'), 'Gerenciar mensagens no servidor libera os anúncios');
		ok(!permissoes.podeUsar(moderador, 'anuncios', new PermissionsBitField(P.ViewChannel)), 'tirada naquele canal, não vale nele (como antes)');
		ok(permissoes.podeUsar(gerenteM, 'configuracoes', gerenteM.permissions) && permissoes.podeMudarCargos(gerenteM), 'quem tem no servidor continua podendo');
		ok(permissoes.podeUsar(dono, 'protecao', new PermissionsBitField(0n)), 'o dono do servidor pode sempre');

		// O mesmo pelo roteador: o /painel e um botão da equipe, com as permissões do canal
		const negado = await clicar(g, 'botao', 'painel:inicio', parceiro, { permissoes: noCanal });
		ok(/não tem acesso ao painel/.test(negado.texto), 'roteador: permissão só do canal não abre o painel', negado.texto);
		const negado2 = await clicar(g, 'botao', 'srt:criar', parceiro, { permissoes: noCanal });
		ok(/não tem permissão/.test(negado2.texto), 'roteador: nem usa os botões da equipe', negado2.texto);
		const negado3 = await clicar(g, 'comando', '', parceiro, { commandName: 'boas_vindas', permissoes: noCanal });
		ok(/não tem permissão/.test(negado3.texto), 'roteador: nem os comandos', negado3.texto);
		const liberado = await clicar(g, 'botao', 'painel:inicio', moderador);
		igual(liberado.atualizacoes.length, 1, 'roteador: quem tem no servidor abre o painel');

		// ---------- Botões: todo começo de customId tem permissão declarada ----------
		{
			const fonte = arquivos().map((a) => fs.readFileSync(a, 'utf8'));
			const usados = new Set<string>();
			for (const t of fonte) for (const m of t.matchAll(/customId\.startsWith\((?:`\$\{(\w+)\}:`|'([a-z]+):')\)/g)) usados.add(m[2] ?? { KPA: 'kpa', KP: 'kp', KPR: 'kpr' }[m[1]] ?? '');
			usados.delete('');
			const roteador = fs.readFileSync(path.join(SRC, 'comandos.ts'), 'utf8');
			const mapa = roteador.slice(roteador.indexOf('PERMISSAO_POR_PREFIXO:'), roteador.indexOf('const prefixoDe'));
			const declarados = new Set([...mapa.matchAll(/^\t(\w+): /gm)].map((m) => m[1]));
			// Os que chegam na DM são tratados antes, fora do servidor
			const daDm = ['afdm', 'fbdm', 'nvdm', 'srtdm', 'srtvdm', 'tktdm'];
			ok(usados.size > 30, 'achei os começos de customId no código', [...usados]);
			igual([...usados].filter((p) => !declarados.has(p) && !daDm.includes(p)), [], 'todo começo usado por um módulo está em PERMISSAO_POR_PREFIXO');
			// Sem permissão declarada, ninguém usa (nem o dono)
			const antigo = await clicar(g, 'botao', 'xyz:apagar_tudo', dono);
			ok(/painel antigo/.test(antigo.respostas[0]?.content), 'começo desconhecido: responde que é de um painel antigo');
			const herdado = await clicar(g, 'botao', 'constructor:x', dono);
			ok(/painel antigo/.test(herdado.respostas[0]?.content), 'começo "constructor" não engana a lista');
		}

		// ---------- Interação que venceu ----------
		{
			ok(/3 segundos/.test(interacaoPerdida(erroDoDiscord(10062, 404), 'app')), 'Unknown interaction: venceu');
			ok(/duas cópias/.test(interacaoPerdida(erroDoDiscord(40060), 'app')), 'já respondida: fala das duas cópias');
			ok(!!interacaoPerdida(erroDoDiscord(50027, 401, 'https://discord.com/api/v10/webhooks/app/segredo/messages/@original'), 'app'), '15 minutos: venceu');
			igual(interacaoPerdida(erroDoDiscord(50027, 401, 'https://discord.com/api/v10/webhooks/999/segredo'), 'app'), null, 'um webhook comum recusado não é interação vencida');
			igual(interacaoPerdida(erroDoDiscord(50013, 403), 'app'), null, 'sem permissão não é interação vencida');
			igual(interacaoPerdida(new Error('x'), 'app'), null, 'outro erro não é interação vencida');

			// No roteador: não vira erro no console, e não tento responder de novo
			const vencida = await clicar(g, 'botao', 'painel:inicio', dono, { recusa: erroDoDiscord(10062, 404) });
			igual(vencida.respostas.length + vencida.followUps.length, 0, 'interação vencida: não tenta responder de novo');
			const outroErro = await clicar(g, 'botao', 'painel:inicio', dono, { recusa: erroDoDiscord(50013, 403), comErro: true });
			ok(/50013|erro 50013/.test(outroErro.erro), 'outro erro continua aparecendo no console', outroErro.erro);
		}

		// ---------- Quem entra: um erro não impede o resto e aparece no console ----------
		{
			const { aoEntrar } = require(`${SRC}/membros/eventos`);
			const antes = errosNoConsole.length;
			const quebrado: any = { get guild() { throw new Error('quebrou'); }, user: { bot: false }, client };
			await aoEntrar(quebrado);
			ok(errosNoConsole.length > antes, 'erro ao receber quem entra aparece no console');
			errosNoConsole.length = antes;
		}

		// ---------- Boas-vindas: apagar depois, mesmo com o Discord fora do ar ----------
		{
			const { pararExclusoes, retomarExclusoes } = require(`${SRC}/boas-vindas/evento`);
			const apagadas: string[] = [];
			let fora = true;
			const cliente: any = { rest: { delete: async (rota: string) => { if (fora) throw foraDoAr(); apagadas.push(rota); } } };
			banco.adicionarExclusao({ canalId: '1', mensagemId: '2', apagarEm: Date.now() - 1000 });
			retomarExclusoes(cliente);
			await esperar(60);
			igual(banco.listarExclusoes().length, 1, 'Discord fora do ar: a mensagem continua na lista para apagar depois');
			fora = false;
			pararExclusoes();
			retomarExclusoes(cliente);
			ok(await ate(() => apagadas.length), 'quando ele volta, apago');
			igual(banco.listarExclusoes().length, 0, 'e sai da lista');
			// Parar cancela os relógios
			banco.adicionarExclusao({ canalId: '1', mensagemId: '3', apagarEm: Date.now() + 20 });
			retomarExclusoes(cliente);
			pararExclusoes();
			await esperar(60);
			igual(apagadas.length, 1, 'parado: nenhum relógio sobra');
			banco.removerExclusao('3');
		}
	},
);
