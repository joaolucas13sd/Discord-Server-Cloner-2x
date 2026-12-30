/* Backup inteligente: o que some volta, o que mudou aparece, e o histórico nunca se perde. */
import fs from 'node:fs';
import path from 'node:path';
import { AuditLogEvent, ChannelType, OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, ate, botoesDe, canal, cargo, checarPainel, clicar, conferir, criarServidor, dms, erroDoDiscord, esperar, idsDe, igual, membro, mensagem, menusDe, novoId, ok, registro, textos, usuario } from './apoio/discord';

/** As partes do bot, como estão na memória. Depois de `reiniciar` são outras, lidas do disco de novo. */
const carregar = () => ({
	banco: require(`${SRC}/armazenamento`),
	dados: require(`${SRC}/backup/dados`),
	fazer: require(`${SRC}/backup/fazer`),
	restaurar: require(`${SRC}/backup/restaurar`),
	monitor: require(`${SRC}/backup/monitor`),
	diario: require(`${SRC}/backup/diario`),
	config: require(`${SRC}/backup/config`),
	identidade: require(`${SRC}/backup/identidade`),
	ocorrencias: require(`${SRC}/backup/ocorrencias`),
	historico: require(`${SRC}/historico/arquivo`),
	registrar: require(`${SRC}/logs/registrar`),
	logs: require(`${SRC}/logs/dados`),
});
let bot = carregar();
/** O processo caiu e voltou: nada da memória continua, só o que está no disco. */
function reiniciar() {
	for (const nome of Object.keys(require.cache)) if (nome.startsWith(path.resolve(SRC))) delete require.cache[nome];
	bot = carregar();
	require(`${SRC}/comandos`);
}

const DIA = 86_400_000;
const VER = PermissionFlagsBits.ViewChannel;
const ESCREVER = PermissionFlagsBits.SendMessages;
/** Um ID de canal criado há tantos dias (a idade dele está no próprio ID). */
let sequencia = 0n;
const idDe = (dias: number) => String(((BigInt(Date.now() - dias * DIA) - 1420070400000n) << 22n) + ++sequencia);

interface Loja {
	g: any;
	dono: any;
	equipe: any;
	outroBot: any;
	c: Record<string, any>;
}
/** Uma loja com categorias, canais de vários tipos, permissões e registros ligados. */
async function montar({ canais = 0, automatico = true } = {}): Promise<Loja> {
	const g = criarServidor(novoId(), 'Loja', DONO);
	const vip = cargo(g, novoId(), 'VIP', 5, VER);
	const staff = cargo(g, novoId(), 'Equipe', 10, PermissionFlagsBits.ManageChannels);
	const outro = cargo(g, novoId(), 'OutroBot', 12, PermissionFlagsBits.ManageChannels, true);
	const equipe = membro(g, usuario(novoId(), 'Ajudante').id, [staff]);
	usuario(novoId(), 'BotDeCalls', { bot: true });
	const outroBot = membro(g, novoId(), [outro], { bot: true });
	const fechado = (c: any, ...ve: any[]) => {
		c.permissionOverwrites.cache.set(g.id, { id: g.id, type: OverwriteType.Role, allow: new PermissionsBitField(0n), deny: new PermissionsBitField(VER) });
		for (const x of ve) c.permissionOverwrites.cache.set(x.id, { id: x.id, type: x.user ? OverwriteType.Member : OverwriteType.Role, allow: new PermissionsBitField(VER | ESCREVER), deny: new PermissionsBitField(0n) });
		return c;
	};
	const c: Record<string, any> = {};
	const novo = (chave: string, nome: string, tipo: ChannelType, op: any = {}) => (c[chave] = canal(g, idDe(30), nome, tipo, op));
	novo('catLogs', 'Registros', ChannelType.GuildCategory, { posicao: 0 });
	novo('catLoja', 'Loja', ChannelType.GuildCategory, { posicao: 1 });
	fechado(c.catLogs, staff, outro);
	fechado(novo('logs', 'logs-gerais', ChannelType.GuildText, { parentId: c.catLogs.id, posicao: 0, opcoes: { topic: 'Só a equipe' } }), staff, outro, equipe);
	fechado(novo('logsBackup', 'logs-backup', ChannelType.GuildText, { parentId: c.catLogs.id, posicao: 1 }), staff);
	novo('vendas', 'vendas', ChannelType.GuildText, { parentId: c.catLoja.id, posicao: 0, opcoes: { topic: 'Compre aqui', rateLimitPerUser: 10 } });
	novo('avisos', 'avisos', ChannelType.GuildText, { parentId: c.catLoja.id, posicao: 1 });
	novo('duvidas', 'dúvidas', ChannelType.GuildText, { parentId: c.catLoja.id, posicao: 2 });
	novo('ideias', 'ideias', ChannelType.GuildForum, { parentId: c.catLoja.id, posicao: 3, opcoes: { topic: 'Mande a sua', availableTags: [{ name: 'boa', moderated: true, emoji: null }] } });
	novo('call', 'Atendimento', ChannelType.GuildVoice, { parentId: c.catLoja.id, posicao: 0, opcoes: { userLimit: 5, bitrate: 64_000 } });
	for (let k = 0; k < canais; k++) canal(g, idDe(30), `extra-${k}`, ChannelType.GuildText, { posicao: 10 + k });
	bot.logs.definirCanalPadrao(g, c.logs.id);
	const grupo = bot.logs.acharEvento('backup.feito');
	bot.logs.definirCanalDoGrupo(g, grupo.modulo, c.logsBackup.id);
	if (automatico) bot.config.mudarConfigDoBackup(g.id, (x: any) => (x.automatico = true));
	await bot.fazer.fazerBackup(g, DONO);
	await bot.registrar._filasVazias();
	return { g, dono: g.members.cache.get(DONO), equipe, outroBot, c };
}
const anotar = (g: any, action: AuditLogEvent, alvo: string, quem: any) => g.auditoria.push({ action, targetId: alvo, executorId: quem.id, executor: quem.user, createdTimestamp: Date.now() });
async function apagar(g: any, quem: any, ...canais: any[]) {
	for (const c of canais) {
		anotar(g, AuditLogEvent.ChannelDelete, c.id, quem);
		await c.delete();
	}
}
const rodada = async (g: any, daHora = false) => {
	await bot.monitor.cuidarDoServidor(g, daHora);
	await bot.registrar._filasVazias();
};
const porNome = (g: any, nome: string) => [...g.channels.cache.values()].filter((c: any) => c.name === nome);
const permissoes = (c: any) => [...c.permissionOverwrites.cache.values()].map((p: any) => `${p.type}:${p.id}:${p.allow.bitfield}:${p.deny.bitfield}`).sort();
const registros = (g: any, evento?: string) => bot.historico.lerHistorico([g.id], { limite: 10_000, ...(evento ? { evento } : {}) });
/** Enche o histórico com o que o bot registrou, e devolve quem confere depois que nada sumiu. */
async function comHistorico(g: any) {
	for (let k = 0; k < 5; k++) await bot.registrar.registrarEvento(g, 'backup.feito', { linhas: [['Versão', `registro antigo ${k}`]] });
	await bot.registrar._filasVazias();
	const pasta = path.join(process.env.DATA_DIR!, 'historico', g.id);
	const antes = fs.readdirSync(pasta).filter((n) => n.endsWith('.jsonl')).map((n) => [n, fs.readFileSync(path.join(pasta, n), 'utf8')]);
	const versoes = bot.dados.versoesDe(g.id).map((v: any) => v.n);
	return (cenario: string) => {
		ok(antes.length && antes.every(([n, t]) => fs.readFileSync(path.join(pasta, n), 'utf8').startsWith(t)), `${cenario}: o histórico continua inteiro (só cresce)`);
		igual(registros(g).filter((r: any) => /registro antigo/.test(r.texto)).length, 5, `${cenario}: os registros antigos continuam legíveis`);
		const agora = bot.dados.versoesDe(g.id);
		ok(versoes.every((n: number) => agora.some((v: any) => v.n === n && !bot.dados.problemaDaVersao(g.id, v))), `${cenario}: as versões de antes continuam inteiras`);
	};
}

conferir(
	'Backup',
	async () => {
		bot.monitor._mudarEsperaDoMonitor(30);
		// Os ícones do bot (sem eles os painéis usam emojis comuns)
		let idEmoji = 880000000000000000n;
		const emojis = require(`${SRC}/emojis`);
		await emojis.sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(idEmoji++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);
		emojis.marcarTemaEscolhido();
		console.log = ((original) => (...a: any[]) => /^(💾|♻️)/u.test(String(a[0])) || original(...a))(console.log);
		console.warn = () => {};

		// ---------- 1. Um canal de registros apagado ----------
		{
			const { g, equipe, c } = await montar();
			const inteiro = await comHistorico(g);
			await c.logsBackup.createWebhook({ name: 'Site' });
			g.webhooks[0].applicationId = null;
			await bot.fazer.fazerBackup(g, DONO);
			const [idVelho, permissoesDeAntes] = [c.logsBackup.id, permissoes(c.logsBackup)];
			await apagar(g, equipe, c.logsBackup);
			await rodada(g);
			const [novo, ...sobra] = porNome(g, 'logs-backup');
			ok(novo && !sobra.length && novo.id !== idVelho, 'canal de registros: recriado uma vez');
			igual([novo.parentId, novo.rawPosition > c.logs.rawPosition, permissoes(novo)], [c.catLogs.id, true, permissoesDeAntes], 'canal de registros: na categoria, na posição e com as permissões de antes');
			const s = bot.logs.situacaoDoEvento(g.id, bot.logs.acharEvento('backup.feito').modulo, bot.logs.acharEvento('backup.feito').evento);
			igual([s.ligado, s.canalId, s.origem], [true, novo.id, 'modulo'], 'canal de registros: os registros voltam a ir para ele, sem configurar nada');
			const conta = novo.mensagens.find((m: any) => /foi recriado/.test(textos(m.p)));
			ok(conta && /não devolve as mensagens/.test(textos(conta.p)), 'canal de registros: avisa que as mensagens antigas não voltam');
			ok(conta?.p.files?.[0]?.attachment?.toString().includes('registro antigo 3'), 'canal de registros: o que o bot tinha guardado dele vem no arquivo');
			const aviso = novo.mensagens.map((m: any) => textos(m.p)).find((t: string) => /recriados sozinho/i.test(t));
			ok(aviso?.includes(`<@${equipe.id}>`) && aviso.includes('logs-backup') && /apague de novo/.test(aviso), 'canal de registros: conta quem apagou e o que fazer se foi de propósito', aviso);
			ok(g.webhooks.some((w: any) => w.name === 'Site' && w.channelId === novo.id), 'canal de registros: o webhook dele é criado de novo');
			ok(/Site/.test(aviso ?? ''), 'canal de registros: avisa que o endereço do webhook mudou');
			igual(bot.historico.lerHistorico([g.id], { canais: [idVelho], limite: 50 }).length >= 5, true, 'os registros antigos continuam ligados ao ID original do canal');
			inteiro('canal de registros apagado');
			// Rodar de novo não faz nada
			const [n, v] = [registro.length, bot.dados.versoesDe(g.id).length];
			await rodada(g);
			await rodada(g, true);
			igual([registro.length, bot.dados.versoesDe(g.id).length], [n, v], 'sem mudança: nada é criado, e não nasce outra versão');
			// Alguém apaga de novo: foi de propósito
			await apagar(g, equipe, novo);
			await rodada(g);
			igual(porNome(g, 'logs-backup').length, 0, 'apagado de novo: não entro num vai e vem');
			ok(/Apagado de novo/.test(registros(g, 'backup.sumiu')[0]?.texto ?? ''), 'apagado de novo: fica registrado, com o botão para recriar');
			await rodada(g, true);
			igual(porNome(g, 'logs-backup').length, 0, 'apagado de novo: continua assim nas próximas rodadas');
			// Mas dá para recriar pelo botão
			const o = bot.ocorrencias.lerOcorrencias(g.id)[0];
			const r = await clicar(g, 'botao', `bkp:recriar:${o.id}`, g.members.cache.get(DONO));
			ok(r.adiado && porNome(g, 'logs-backup').length === 1, 'o botão Recriar funciona, e responde só para quem tocou', r.texto);
			inteiro('canal apagado duas vezes');
			// O primeiro da categoria volta a ser o primeiro
			await apagar(g, equipe, c.logs);
			await rodada(g);
			ok(porNome(g, 'logs-gerais')[0].rawPosition < porNome(g, 'logs-backup')[0].rawPosition, 'o canal que era o primeiro volta para o começo');
		}

		// ---------- 2. Uma categoria inteira ----------
		{
			const { g, equipe, c } = await montar();
			const inteiro = await comHistorico(g);
			const filhos = ['vendas', 'avisos', 'duvidas', 'ideias', 'call'];
			const era = filhos.map((k) => [c[k].name, c[k].type, c[k].rawPosition, c[k].topic, c[k].rateLimitPerUser, c[k].userLimit]);
			await apagar(g, equipe, ...filhos.map((k) => c[k]), c.catLoja);
			await rodada(g);
			const [cat, ...mais] = porNome(g, 'Loja');
			ok(cat && !mais.length && cat.type === ChannelType.GuildCategory, 'categoria inteira: a categoria volta');
			igual(filhos.map((k) => porNome(g, c[k].name)[0]).map((x: any) => x && [x.name, x.type, x.rawPosition, x.topic, x.rateLimitPerUser, x.userLimit]), era, 'categoria inteira: cada canal com o tipo, a ordem e as opções de antes');
			ok(filhos.every((k) => porNome(g, c[k].name)[0]?.parentId === cat.id), 'categoria inteira: todos dentro dela');
			igual(porNome(g, 'ideias')[0].availableTags, [{ name: 'boa', moderated: true, emoji: null }], 'categoria inteira: o fórum volta com as etiquetas');
			inteiro('categoria inteira apagada');
			// Só a categoria: os canais ficaram soltos
			const cat2 = porNome(g, 'Loja')[0];
			await apagar(g, equipe, c.catLogs);
			ok(c.logs.parentId === null, '(o Discord solta os canais da categoria apagada)');
			await rodada(g);
			const logs = porNome(g, 'Registros')[0];
			ok(logs && c.logs.parentId === logs.id && c.logsBackup.parentId === logs.id, 'só a categoria apagada: os canais que ficaram soltos voltam para ela');
			ok(cat2.id === porNome(g, 'Loja')[0].id, 'só a categoria apagada: a outra não é mexida');
			ok(!registros(g, 'backup.mudou').length, 'só a categoria apagada: o que já foi arrumado não vira aviso de mudança', registros(g, 'backup.mudou')[0]?.texto);
			igual(logs.rawPosition, 0, 'a categoria recriada volta para a posição dela');
		}

		// ---------- 3. Permissões mudadas ----------
		{
			const { g, equipe, dono, c } = await montar();
			const inteiro = await comHistorico(g);
			const antes = permissoes(c.logs);
			c.logs.permissionOverwrites.cache.delete(g.id);
			anotar(g, AuditLogEvent.ChannelOverwriteDelete, c.logs.id, equipe);
			await rodada(g);
			ok(permissoes(c.logs).join() !== antes.join(), 'permissão mudada: não desfaço sozinho uma escolha da equipe');
			const aviso = c.logsBackup.mensagens.at(-1)?.p;
			const m = c.logsBackup.mensagens.map((x: any) => x.p).find((p: any) => /ficou visível para todos/.test(textos(p)));
			ok(m && textos(m).includes(`<@${equipe.id}>`) && /permissões/.test(textos(m)), 'canal escondido que ficou aberto: aviso forte, com quem mudou', textos(aviso));
			const desfazer = idsDe(m).find((x: string) => x.startsWith('bkp:desfazer:'))!;
			ok(!!desfazer, 'o aviso tem o botão Desfazer');
			const semPoder = await clicar(g, 'botao', desfazer, equipe);
			ok(permissoes(c.logs).join() !== antes.join() && !/Desfazer estas mudanças/.test(semPoder.texto), 'quem não é administrador não desfaz');
			const r = await clicar(g, 'botao', desfazer, dono);
			checarPainel('backup: desfazer', r.ultimo);
			ok(permissoes(c.logs).join() !== antes.join(), 'desfazer pede confirmação antes');
			await clicar(g, 'botao', desfazer.replace('desfazer', 'desfazer-sim'), dono);
			igual(permissoes(c.logs), antes, 'desfazer: as permissões voltam a ser as de antes');
			inteiro('permissão mudada');
			// O mesmo aviso não se repete, e o que o bot faz não é novidade
			const n = registros(g, 'backup.mudou').length;
			c.vendas.permissionOverwrites.cache.set(g.id, { id: g.id, type: 0, allow: new PermissionsBitField(0n), deny: new PermissionsBitField(ESCREVER) });
			anotar(g, AuditLogEvent.ChannelOverwriteCreate, c.vendas.id, g.members.cache.get(BOT_ID));
			await rodada(g);
			igual(registros(g, 'backup.mudou').length, n, 'o que o próprio bot muda (abrir e fechar canais) não vira aviso');
			// Mudar de categoria e de configuração
			c.avisos.parentId = c.catLogs.id;
			c.avisos.topic = 'outro';
			anotar(g, AuditLogEvent.ChannelUpdate, c.avisos.id, equipe);
			await rodada(g);
			const mudou = registros(g, 'backup.mudou')[0]?.texto ?? '';
			ok(/categoria \(de “Loja” para “Registros”\)/.test(mudou) && /descrição/.test(mudou), 'canal movido e editado: conta de onde veio e o que mudou', mudou);
		}

		// ---------- 4. Vários canais de uma vez ----------
		{
			const { g, equipe, c } = await montar({ canais: 12 });
			const inteiro = await comHistorico(g);
			const nomes = [...g.channels.cache.values()].map((x: any) => x.name).sort();
			const alvos = [...g.channels.cache.values()].filter((x: any) => x.name !== 'avisos');
			await apagar(g, equipe, ...alvos);
			igual(g.channels.cache.size, 1, '(sobrou um canal)');
			await rodada(g);
			igual([...g.channels.cache.values()].map((x: any) => x.name).sort(), nomes, 'vários canais: todos voltam, sem repetir');
			ok(porNome(g, 'avisos')[0].id === c.avisos.id && c.avisos.parentId === porNome(g, 'Loja')[0].id, 'vários canais: o que ficou não é recriado, e volta para a categoria');
			const padrao = bot.logs.canalPadraoDosLogs(g.id);
			igual(padrao, porNome(g, 'logs-gerais')[0].id, 'vários canais: o canal geral dos registros também foi religado');
			inteiro('vários canais apagados');
			igual(bot.dados.versaoAtual(g.id).resumo.canais, nomes.length, 'vários canais: a versão nova já é a do servidor inteiro');
		}

		// ---------- 5. Falha durante a restauração ----------
		{
			const { g, equipe, dono, c } = await montar();
			const inteiro = await comHistorico(g);
			await apagar(g, equipe, c.vendas, c.avisos, c.duvidas);
			g.falharCriacao = (o: any) => (o.name === 'avisos' ? erroDoDiscord(50013, 403) : undefined);
			await rodada(g);
			igual([porNome(g, 'vendas').length, porNome(g, 'avisos').length, porNome(g, 'dúvidas').length], [1, 0, 1], 'o Discord recusou um canal: os outros voltam');
			ok(/avisos/.test(registros(g, 'backup.recuperado')[0]?.texto ?? ''), 'o Discord recusou um canal: fica dito qual', registros(g, 'backup.recuperado')[0]?.texto);
			ok(!/avisos/.test(JSON.stringify(bot.dados.lerBackup(g.id).canais)), '(a versão nova não tem o canal que falta)');
			g.falharCriacao = undefined;
			// A versão de antes continua guardada: ela recria o que faltou
			const boa = bot.dados.versoesDe(g.id).find((v: any) => bot.dados.lerBackup(g.id, v.n).canais.some((x: any) => x.nome === 'avisos')).n;
			const r = await clicar(g, 'botao', `bkp:confirmar:${g.id}:${boa}`, dono);
			igual([porNome(g, 'vendas').length, porNome(g, 'avisos').length, porNome(g, 'dúvidas').length], [1, 1, 1], 'restaurar a versão de antes recria só o que faltou, sem repetir os que já tinham voltado');
			checarPainel('backup: relatório', r.ultimo);
			ok(/Conferi os canais e os cargos: iguais ao backup/.test(r.texto) && /BACKUP RESTAURADO COM SUCESSO/.test(r.texto), 'o relatório diz que conferiu', r.texto);
			inteiro('falha durante a restauração');
			// O Discord não responde: não ver os canais não quer dizer que sumiram
			const [canais, n] = [g.channels.fetch, registro.length];
			g.channels.fetch = async () => {
				throw erroDoDiscord(0, 503);
			};
			await apagar(g, equipe, c.call);
			await rodada(g, true);
			igual(registro.length, n + 1, 'sem resposta do Discord: nada é criado'); // só o "apagou"
			g.channels.fetch = canais;
			ok(!!bot.monitor.falhaDoBackup(g.id), 'sem resposta do Discord: a falha fica anotada');
			await rodada(g, true);
			ok(porNome(g, 'Atendimento').length === 1 && !bot.monitor.falhaDoBackup(g.id), 'quando ele volta, a recuperação acontece');
		}

		// ---------- 6. Recuperar uma versão anterior ----------
		{
			const { g, equipe, dono, c } = await montar();
			const inteiro = await comHistorico(g);
			const v1 = bot.dados.versaoAtual(g.id);
			// A loja muda (à mão), e depois se quer voltar
			c.vendas.name = 'compras';
			c.vendas.topic = 'novo texto';
			await apagar(g, equipe, c.duvidas);
			bot.config.mudarConfigDoBackup(g.id, (x: any) => (x.recuperar = false));
			await rodada(g);
			igual(porNome(g, 'dúvidas').length, 0, 'com a recuperação desligada, não recrio sozinho');
			ok(/recuperação automática está desligada/.test(registros(g, 'backup.sumiu')[0]?.texto ?? '') && dms.some((d) => d.para === DONO && /dúvidas/.test(textos(d.p))), 'mas aviso no canal e na DM do dono');
			const criado = canal(g, novoId(), 'criado-depois', ChannelType.GuildText, { posicao: 30 });
			await rodada(g);
			let r = await clicar(g, 'lista', 'bkp:escolher', dono, { values: [`${g.id}:${v1.n}`] });
			checarPainel('backup: confirmar versão anterior', r.ultimo);
			ok(/#dúvidas/.test(r.texto) && idsDe(r.ultimo).includes(`bkp:tudo:${g.id}:${v1.n}`), 'versão anterior: mostra o que falta e oferece voltar o que mudou', idsDe(r.ultimo));
			r = await clicar(g, 'botao', `bkp:tudo:${g.id}:${v1.n}`, dono);
			checarPainel('backup: confirmar voltar tudo', r.ultimo);
			ok(/nome \(era “vendas”\)/.test(r.texto) && c.vendas.name === 'compras', 'voltar tudo: lista o que vai ser trocado e só mexe depois da confirmação', r.texto);
			r = await clicar(g, 'botao', `bkp:tudo-sim:${g.id}:${v1.n}`, dono);
			igual([c.vendas.name, c.vendas.topic, porNome(g, 'dúvidas').length], ['vendas', 'Compre aqui', 1], 'versão anterior: o nome, a descrição e o canal voltam');
			ok(g.channels.cache.has(criado.id), 'versão anterior: o que foi criado depois não é apagado');
			ok(bot.dados.versoesDe(g.id).some((v: any) => v.motivo === 'antes'), 'versão anterior: o estado de antes foi guardado primeiro');
			const rel = bot.diario.lerRelatorios(g.id)[0];
			ok(rel.terminou && rel.por === DONO && rel.versao === v1.n && rel.canais === 1, 'versão anterior: o relatório fica guardado', rel);
			inteiro('versão anterior recuperada');
			// A mais nova estraga: a de antes assume, e nada se perde
			const [ultima] = bot.dados.versoesDe(g.id).filter((v: any) => v.motivo !== 'antes');
			const pasta = path.join(process.env.DATA_DIR!, 'backups', g.id);
			fs.writeFileSync(path.join(pasta, 'partes', `${ultima.partes.estrutura}.gz`), 'lixo');
			c.vendas.topic = 'mais um';
			ok(!!bot.dados.problemaDaVersao(g.id, bot.dados.verVersao(g.id, ultima.n)), 'arquivo estragado: a conferência percebe');
			const usada = bot.dados.versaoAtual(g.id);
			ok(usada && usada.n < ultima.n && !bot.dados.problemaDaVersao(g.id, usada), 'arquivo estragado: a versão inteira mais nova assume', usada?.n);
			await rodada(g, true);
			ok(!bot.dados.problemaDaVersao(g.id, bot.dados.versaoAtual(g.id)) && /estraga|não/.test(registros(g, 'backup.estragado')[0]?.texto ?? ''), 'arquivo estragado: um backup novo é feito e o problema fica registrado', registros(g, 'backup.estragado')[0]?.texto);
			ok(fs.readdirSync(path.join(pasta, 'versoes')).some((n) => n.endsWith('.estragada')), 'a versão estragada é separada, e não apagada');
		}

		// ---------- O que não é recriado ----------
		{
			const { g, equipe, outroBot, c } = await montar();
			// Outro bot cria e apaga as calls dele
			const temporaria = canal(g, idDe(0), 'Call do João', ChannelType.GuildVoice, { parentId: c.catLoja.id, posicao: 1 });
			await rodada(g);
			await apagar(g, outroBot, temporaria);
			await rodada(g);
			igual(porNome(g, 'Call do João').length, 0, 'canal temporário de outro bot: não é recriado');
			// Pausado para arrumar
			bot.config.mudarConfigDoBackup(g.id, (x: any) => (x.pausadoAte = Date.now() + 60_000));
			await apagar(g, equipe, c.duvidas);
			await rodada(g);
			igual(porNome(g, 'dúvidas').length, 0, 'pausado: não recrio');
			ok(!!bot.ocorrencias.lerOcorrencias(g.id)[0].resolvida, 'pausado: não fica como um problema aberto');
			bot.config.mudarConfigDoBackup(g.id, (x: any) => (x.pausadoAte = null));
			await rodada(g, true);
			igual(porNome(g, 'dúvidas').length, 0, 'depois da pausa, o que saiu nela continua fora');
			// Alguém recriou à mão antes de mim
			await apagar(g, equipe, c.avisos);
			canal(g, novoId(), 'avisos', ChannelType.GuildText, { parentId: c.catLoja.id, posicao: 1 });
			await rodada(g);
			igual(porNome(g, 'avisos').length, 1, 'já recriado por alguém: uso esse, sem duplicar');
			// Os registros já estavam sem canal quando cheguei (alguém tirou a escolha junto)
			bot.logs.definirCanalPadrao(g, null);
			await apagar(g, equipe, c.logs);
			await rodada(g);
			igual(bot.logs.canalPadraoDosLogs(g.id), porNome(g, 'logs-gerais')[0].id, 'a escolha do canal de registros também volta, se tinha se perdido');
			// Um cargo apagado: só aviso, com o botão
			await apagar(g, equipe, c.vendas);
			const vip = [...g.roles.cache.values()].find((x: any) => x.name === 'VIP') as any;
			anotar(g, AuditLogEvent.RoleDelete, vip.id, equipe);
			await vip.delete();
			await rodada(g);
			igual(porNome(g, 'vendas').length, 1, '(o canal apagado junto com o cargo volta)');
			ok(![...g.roles.cache.values()].some((x: any) => x.name === 'VIP') && /Cargo “VIP”: saiu/.test(registros(g, 'backup.mudou')[0]?.texto ?? ''), 'cargo apagado: aviso, e não recrio sozinho', registros(g, 'backup.mudou')[0]?.texto);
			const o = bot.ocorrencias.lerOcorrencias(g.id)[0];
			await clicar(g, 'botao', `bkp:desfazer-sim:${o.id}`, g.members.cache.get(DONO));
			igual([...g.roles.cache.values()].filter((x: any) => x.name === 'VIP').length, 1, 'cargo apagado: o botão recria');
		}

		// ---------- Um cargo que tinha permissão num canal ----------
		{
			const { g, equipe, dono, c } = await montar();
			const staff = equipe.roles.highest;
			await staff.delete();
			ok(!c.logs.permissionOverwrites.cache.has(staff.id), '(o Discord tira as permissões do cargo apagado)');
			await clicar(g, 'botao', `bkp:confirmar:${g.id}`, dono);
			const novo = [...g.roles.cache.values()].find((x: any) => x.name === 'Equipe') as any;
			ok(novo && c.logs.permissionOverwrites.cache.get(novo.id)?.allow.has(VER), 'cargo recriado: ganha de volta as permissões nos canais que ficaram');
			ok([...c.logs.permissionOverwrites.cache.values()].length === 4, 'as permissões dos outros cargos e das pessoas não são mexidas');
			igual(bot.dados.lerBackup(g.id).cargos.find((x: any) => x.nome === 'Equipe').uid, `cargo-${staff.id}`, 'o identificador interno continua o mesmo com outro ID do Discord');
		}

		// ---------- Acompanhar sozinho ----------
		{
			const { g, equipe, c } = await montar();
			bot.monitor.iniciarBackups(g.client);
			await apagar(g, equipe, c.vendas);
			let olhadas = 0;
			const olhar = g.roles.fetch;
			g.roles.fetch = async () => (olhadas++, olhar());
			for (let k = 0; k < 6; k++) {
				bot.monitor.aoMudarServidor(g);
				await esperar(10);
			}
			igual(olhadas, 0, 'enquanto as mudanças continuam, espero elas pararem');
			g.roles.fetch = olhar;
			bot.monitor.aoMudarServidor(g);
			await apagar(g, equipe, c.avisos);
			bot.monitor.aoMudarServidor(g);
			await ate(() => porNome(g, 'avisos').length && porNome(g, 'vendas').length && !bot.restaurar.estaRestaurando(g.id));
			igual([porNome(g, 'vendas').length, porNome(g, 'avisos').length], [1, 1], 'segundos depois do evento, os dois voltam numa rodada só');
			await esperar(80);
			bot.monitor.pararBackups();
			await bot.registrar._filasVazias();
			igual(registros(g, 'backup.recuperado').length, 1, 'as mudanças seguidas são juntadas');
			// Duas rodadas e um clique ao mesmo tempo
			await apagar(g, equipe, c.duvidas);
			g.demorarCriacao = 20;
			await Promise.all([rodada(g), rodada(g), bot.restaurar.restaurarBackup(g, bot.dados.lerBackup(g.id), { feedbacks: false, config: true, servidor: false, limparPadrao: false })]);
			igual(porNome(g, 'dúvidas').length, 1, 'restaurações ao mesmo tempo: uma só acontece');
			const pedir = () => bot.restaurar.restaurarBackup(g, bot.dados.lerBackup(g.id), { feedbacks: false, config: true, servidor: false, limparPadrao: false });
			const relatorios = bot.diario.lerRelatorios(g.id).length;
			const [r1, r2] = await Promise.all([pedir(), pedir()]);
			igual([r1 === r2, bot.diario.lerRelatorios(g.id).length], [true, relatorios + 1], 'dois pedidos juntos: o segundo espera o primeiro, sem rodar outra vez');
			g.demorarCriacao = 0;
			// Automático desligado: não acompanha
			bot.config.mudarConfigDoBackup(g.id, (x: any) => (x.automatico = false));
			await apagar(g, equipe, porNome(g, 'ideias')[0]);
			const [nv, nr] = [bot.dados.versoesDe(g.id).length, registros(g).length];
			await rodada(g, true);
			igual([porNome(g, 'ideias').length, bot.dados.versoesDe(g.id).length, registros(g).length], [0, nv, nr], 'automático desligado: não mexe em nada, nem faz backup');
		}

		// ---------- De hora em hora, e o que fica guardado ----------
		{
			const { g } = await montar();
			const v = bot.dados.versaoAtual(g.id);
			ok(bot.monitor.proximoBackup(g.id) - v.conferidoEm === 3_600_000, 'o próximo backup é uma hora depois do último');
			const HORA = 3_600_000;
			const agora = Date.now();
			const muitas = Array.from({ length: 24 * 400 }, (_, k) => ({ n: 24 * 400 - k, em: agora - k * HORA, motivo: 'automatico' }));
			const ficam: Set<number> = bot.dados.versoesQueFicam(muitas, agora);
			const idade = (d: number) => [...ficam].filter((n) => (24 * 400 - n) / 24 >= d).length;
			ok(ficam.size < 120 && ficam.size > 70, `um ano de backups por hora cabe em poucas versões (${ficam.size})`);
			ok(idade(2) >= 28 && idade(30) >= 10, 'ficam as de cada hora por 2 dias, uma por dia por 30, e uma por mês', [idade(2), idade(30)]);
			// Um servidor atacado não estraga o backup
			const { g: atacado, c } = await montar({ canais: 12 });
			bot.config.mudarConfigDoBackup(atacado.id, (x: any) => (x.recuperar = false));
			const antes = bot.dados.versaoAtual(atacado.id).n;
			for (const x of [...atacado.channels.cache.values()] as any[]) if (x !== c.logs && x !== c.catLogs) await x.delete();
			await rodada(atacado, true);
			await rodada(atacado, true);
			igual(bot.dados.versaoAtual(atacado.id).n, antes, 'mais da metade sumiu de uma vez: o backup inteiro continua sendo o que vale');
			igual(registros(atacado, 'backup.sumiu').length, 1, 'e o mesmo aviso não se repete a cada rodada');
		}

		// ---------- Telas e comando ----------
		{
			const { g, dono, equipe, c } = await montar();
			await apagar(g, equipe, c.vendas);
			await rodada(g);
			for (const [nome, id] of [['painel', 'bkp:inicio'], ['configurar', 'bkp:configurar'], ['restaurar', 'bkp:restaurar'], ['verificar', 'bkp:verificar'], ['comparar', 'bkp:comparar'], ['histórico', 'bkp:historico']]) {
				const r = await clicar(g, 'botao', id, dono);
				checarPainel(`backup: ${nome}`, r.ultimo);
				if (nome === 'painel') for (const x of ['Último backup', 'Próximo', 'categoria', 'canais', 'Integridade', 'Problemas', 'Últimas restaurações', 'Últimas mudanças']) ok(r.texto.includes(x), `o painel mostra: ${x}`, textos(r.ultimo));
			}
			const comando = async (sub: string, opcoes: any = {}, quem = dono) => clicar(g, 'comando', '', quem, { commandName: 'backup', opcoes: { sub, ...opcoes } });
			for (const [sub, espera] of [['status', /Integridade/], ['historico', /Versões guardadas/], ['verificar', /Verificação do backup/], ['comparar', /Está tudo igual|agora/], ['configurar', /Recriar sozinho/], ['restaurar', /Escolha a versão/], ['criar', /Backup feito e conferido/]] as const) {
				const r = await comando(sub);
				checarPainel(`/backup ${sub}`, r.ultimo);
				ok(espera.test(r.texto), `/backup ${sub}`, r.texto);
			}
			const [nova, velha] = [bot.dados.versaoAtual(g.id).n, bot.dados.versoesDe(g.id).at(-1).n];
			ok(/versão/.test((await comando('comparar', { de: velha, com: nova })).texto), '/backup comparar entre duas versões');
			ok(/Restaurar este servidor/.test((await comando('restaurar', { versao: velha })).texto), '/backup restaurar com a versão vai para a confirmação');
			ok(/não existe mais/.test((await comando('restaurar', { versao: 999 })).texto), '/backup restaurar com uma versão que não existe');
			const negado = await comando('status', {}, equipe);
			ok(!/Integridade/.test(negado.texto), 'quem não é administrador não usa o /backup', negado.texto);
			const baixado = await clicar(g, 'botao', 'bkp:baixar', dono);
			ok(baixado.adiado && baixado.ultimo.files?.length === 1, 'baixar os registros: um arquivo, só para quem pediu');
			// A conversa de um ticket fechado, guardada junto do registro
			await bot.registrar.mandarAoLog(g, 'tickets.fechado', { content: 'ticket fechado', files: [{ name: 'ticket-ana.html', attachment: Buffer.from('<p>oi, comprei ontem</p>') }] });
			const h = await clicar(g, 'botao', 'bkp:historico', dono);
			checarPainel('backup: histórico com conversas', h.ultimo);
			const conversa = menusDe(h.ultimo)[0]?.options[0].value;
			ok(/ticket-ana\.html$/.test(conversa ?? ''), 'a conversa do ticket fica no histórico', conversa);
			const aberta = await clicar(g, 'lista', 'bkp:arquivo', dono, { values: [conversa] });
			ok(aberta.adiado?.flags && aberta.ultimo.files?.[0].attachment.toString().includes('comprei ontem'), 'e abre só para quem pediu');
			ok(!fs.readFileSync(path.join(process.env.DATA_DIR!, 'historico', g.id, 'arquivos', conversa), 'utf8').includes('comprei'), 'no disco ela fica cifrada');
			const fora = await clicar(g, 'lista', 'bkp:arquivo', dono, { values: ['../../dados.html'] });
			ok(!fora.ultimo.files && /Não consegui abrir/.test(fora.ultimo.content), 'um nome adulterado não abre outro arquivo');
			// Escolha adulterada: o backup de outro servidor em que o bot ainda está
			const { g: vizinho } = await montar();
			const r = await clicar(g, 'botao', `bkp:confirmar:${vizinho.id}`, dono);
			ok(/não está mais disponível/.test(r.texto), 'não dá para restaurar aqui o backup de outro servidor');
			// Opções
			await clicar(g, 'botao', 'bkp:pausar', dono);
			ok(bot.config.estaPausado(bot.config.lerConfigDoBackup(g.id)), 'pausar 1 hora');
			await clicar(g, 'botao', 'bkp:pausar', dono);
			await clicar(g, 'botao', 'bkp:recuperar', dono);
			igual([bot.config.estaPausado(bot.config.lerConfigDoBackup(g.id)), bot.config.lerConfigDoBackup(g.id).recuperar], [false, false], 'tirar a pausa e desligar a recuperação');
			ok(!/bkp:confirmar/.test(JSON.stringify(botoesDe((await clicar(g, 'botao', 'bkp:verificar', dono)).ultimo))), 'nada faltando: Verificar não oferece recriar');
			ok(menusDe((await clicar(g, 'botao', 'bkp:restaurar', dono)).ultimo)[0].options.length >= 3, 'todas as versões aparecem para restaurar');
			ok(!JSON.stringify(bot.dados.lerBackup(g.id)).includes('discord.com/api/webhooks'), 'nenhum endereço de webhook é guardado');
		}

		// ---------- Contadores e o histórico que já estava nos canais ----------
		{
			const { g, outroBot, c } = await montar();
			const versoes = () => bot.dados.versoesDe(g.id).length;
			const [n, r] = [versoes(), registros(g).length];
			c.call.name = 'Membros: 11';
			anotar(g, AuditLogEvent.ChannelUpdate, c.call.id, outroBot);
			await rodada(g);
			igual([versoes(), registros(g).length], [n, r], 'contador de outro bot: nem aviso, nem uma versão por troca de nome');
			await rodada(g, true);
			igual(versoes(), n + 1, 'contador de outro bot: entra no backup da hora');

			const importar = require(`${SRC}/historico/importar`);
			importar._mudarEsperaDaImportacao(0);
			const { inicio } = bot.historico.lerImportacao(g.id);
			c.logs.mensagens.length = c.logsBackup.mensagens.length = 0;
			for (let k = 0; k < 130; k++) c.logs.mensagens.push(mensagem(c.logs, { id: BOT_ID, displayName: 'BotTeste' }, `venda antiga ${k}`, { bot: true, em: inicio - 1000 }));
			c.logs.mensagens.push(mensagem(c.logs, { id: DONO, displayName: 'Dono' }, 'conversa da equipe', { em: inicio - 1000 }));
			c.logs.mensagens.push(mensagem(c.logs, { id: BOT_ID, displayName: 'BotTeste' }, 'já está no histórico', { bot: true, em: inicio + 1000 }));
			igual(await importar.importarDosCanais(g), 130, 'registros antigos dos canais: guardados uma vez, com as páginas');
			igual(await importar.importarDosCanais(g), 0, 'registros antigos: não lê de novo');
			const antigos = bot.historico.lerHistorico([g.id], { limite: 1000 });
			ok(antigos.some((x: any) => x.texto === 'venda antiga 129' && x.canalId === c.logs.id && x.em === inicio - 1000) && !antigos.some((x: any) => /conversa da equipe|já está/.test(x.texto)), 'registros antigos: com o canal e a data de verdade, e só os do bot');
		}

		// ---------- Tickets ----------
		{
			const { g, equipe, dono, c } = await montar();
			const { mudarTickets } = require(`${SRC}/tickets/dados`);
			const ticket = canal(g, idDe(0), 'ticket-joao', ChannelType.GuildText, { parentId: c.catLoja.id, posicao: 9 });
			const abertos = (lista: any) => mudarTickets(g.id, (d: any) => (d.abertos = lista));
			abertos({ [ticket.id]: { canalId: ticket.id, userId: DONO, numero: 1 } });
			await rodada(g, true);
			const comTicket = bot.dados.versaoAtual(g.id).n;
			ok(bot.dados.lerBackup(g.id).canais.find((x: any) => x.id === ticket.id)?.ticket, 'o canal de um ticket aberto é marcado no backup');
			abertos({});
			await apagar(g, equipe, ticket);
			await rodada(g, true);
			await clicar(g, 'botao', `bkp:confirmar:${g.id}:${comTicket}`, dono);
			igual(porNome(g, 'ticket-joao').length, 0, 'ticket fechado: o canal dele não volta, nem com uma versão antiga');
		}

		// ---------- O backup do formato antigo ----------
		{
			const { g, equipe, c } = await montar();
			const pasta = path.join(process.env.DATA_DIR!, 'backups', g.id);
			const { n: _n, ...antigo } = bot.dados.lerBackup(g.id);
			fs.rmSync(pasta, { recursive: true });
			fs.mkdirSync(pasta, { recursive: true });
			bot.identidade._esquecerIdentidades();
			fs.writeFileSync(path.join(pasta, 'backup.json'), JSON.stringify(antigo));
			igual(bot.dados.versaoAtual(g.id)?.motivo, 'importado', 'o backup do formato antigo vira uma versão');
			await apagar(g, equipe, c.vendas);
			await rodada(g, true);
			igual(porNome(g, 'vendas').length, 0, 'na primeira vez não recrio sozinho: pode ter sido apagado de propósito antes');
			ok(/comecei a acompanhar/.test(registros(g, 'backup.sumiu')[0]?.texto ?? ''), 'na primeira vez aviso o que falta, com o botão');
			ok(fs.existsSync(path.join(pasta, 'backup.json')), 'o arquivo antigo continua lá');
			await apagar(g, equipe, c.avisos);
			await rodada(g);
			igual(porNome(g, 'avisos').length, 1, 'daí em diante, recrio');
		}

		// ---------- O servidor caiu ----------
		{
			const { g, c } = await montar();
			const inteiro = await comHistorico(g);
			const nomes = [...g.channels.cache.values()].map((x: any) => x.name).sort();
			g.client.guilds.cache.delete(g.id);
			const novo = criarServidor(novoId(), 'Servidor novo', DONO, { criadoHa: 1000 });
			const feito = await bot.restaurar.restaurarSozinho(novo);
			await bot.registrar._filasVazias();
			igual([feito?.aviso.tipo, [...novo.channels.cache.values()].map((x: any) => x.name).sort()], ['pronto', nomes], 'servidor novo: a estrutura inteira volta sozinha');
			const destino = bot.logs.canalPadraoDosLogs(novo.id);
			ok(destino !== c.logs.id && novo.channels.cache.get(destino)?.name === 'logs-gerais', 'servidor novo: os registros já saem nos canais novos');
			ok(bot.historico.lerHistorico(bot.identidade.servidoresDoHistorico(novo.id), { limite: 1000 }).filter((r: any) => /registro antigo/.test(r.texto)).length === 5, 'servidor novo: o histórico do antigo aparece aqui');
			inteiro('servidor novo');
			await rodada(novo, true);
			igual(novo.channels.cache.size, nomes.length, 'servidor novo: a rodada seguinte não recria nada');
			const outro = criarServidor(novoId(), 'De outra pessoa', usuario(novoId(), 'Estranho').id, { criadoHa: 1000 });
			igual(await bot.restaurar.restaurarSozinho(outro), null, 'o servidor de outra pessoa não recebe o meu backup');
		}

		// ---------- 7. O bot cai no meio (por último: a memória é toda trocada) ----------
		{
			const { g, equipe, c } = await montar();
			const inteiro = await comHistorico(g);
			const antes = bot.dados.versaoAtual(g.id);
			// Cai entre gravar o conteúdo e gravar a versão
			c.vendas.topic = 'mudou antes da queda';
			const renomear = fs.renameSync;
			fs.renameSync = ((de: any, para: any) => {
				if (/versoes/.test(String(para))) throw new Error('o processo morreu aqui');
				return renomear(de, para);
			}) as any;
			const erro = await bot.fazer.fazerBackup(g, DONO).then(() => null, (e: any) => e);
			fs.renameSync = renomear;
			ok(!!erro, '(o backup parou no meio)');
			bot.banco.salvarPendencias();
			reiniciar();
			igual(bot.dados.versaoAtual(g.id).n, antes.n, 'queda no meio de um backup: o último inteiro continua valendo');
			ok(bot.dados.versoesDe(g.id).every((v: any) => !bot.dados.problemaDaVersao(g.id, v)), 'queda no meio de um backup: nenhuma versão pela metade');
			await rodada(g, true);
			igual(bot.dados.lerBackup(g.id).canais.find((x: any) => x.nome === 'vendas').topico, 'mudou antes da queda', 'ao voltar, o backup é feito');
			inteiro('queda no meio de um backup');

			// Cai no meio da restauração: o Discord criou o segundo canal, e o bot não chegou a anotar
			await apagar(g, equipe, c.vendas, c.avisos, c.duvidas, c.logs);
			let criados = 0;
			const criar = g.channels.create;
			g.channels.create = async (o: any) => {
				const novo = await criar(o);
				return ++criados === 2 ? new Promise(() => {}) : novo;
			};
			void bot.monitor.cuidarDoServidor(g);
			await ate(() => criados === 2);
			await esperar(30);
			ok(!!bot.diario.lerDiario(g.id), '(a restauração ficou pela metade)');
			bot.banco.salvarPendencias();
			g.channels.create = criar;
			reiniciar();
			await bot.restaurar.retomarRestauracoes(g.client);
			await rodada(g);
			igual(['vendas', 'avisos', 'dúvidas', 'logs-gerais'].map((n) => porNome(g, n).length), [1, 1, 1, 1], 'queda no meio da restauração: continua de onde parou, sem repetir nenhum canal');
			igual(bot.logs.canalPadraoDosLogs(g.id), porNome(g, 'logs-gerais')[0].id, 'queda no meio da restauração: os registros são religados mesmo assim');
			const rel = bot.diario.lerRelatorios(g.id)[0];
			ok(rel.terminou && rel.tentativas === 2 && !bot.diario.lerDiario(g.id), 'queda no meio da restauração: o relatório diz que foi retomada', rel);
			inteiro('queda no meio da restauração');
			// Os arquivos de identidade somem: refeitos pelas versões
			fs.rmSync(path.join(process.env.DATA_DIR!, 'backups', g.id, 'identidades.json'), { force: true });
			reiniciar();
			igual(bot.identidade.idsTrocados(g.id).get(c.vendas.id), porNome(g, 'vendas')[0].id, 'sem o arquivo dos identificadores: as versões dizem quem é quem');
			// Depois de três quedas, para de insistir
			const d = { em: Date.now(), por: null, origem: g.id, versao: bot.dados.versaoAtual(g.id).n, backupDe: 0, nome: 'Loja', opcoes: {}, tentativas: 3, feitas: [], mapa: [], trocados: [], feedbacks: [], relatorio: bot.diario.relatorioVazio() };
			bot.diario.salvarDiario(g.id, d);
			// Cada retomada conta antes de começar: se cair logo no início, também vale
			bot.diario.salvarDiario(g.id, { ...d, tentativas: 1 });
			const responder = g.roles.fetch;
			g.roles.fetch = () => new Promise(() => {});
			void bot.restaurar.retomarRestauracao(g);
			await esperar(20);
			igual(bot.diario.lerDiario(g.id).tentativas, 2, 'cada retomada é contada antes de começar');
			g.roles.fetch = responder;
			bot.diario.salvarDiario(g.id, d);
			reiniciar();
			igual(await bot.restaurar.retomarRestauracao(g), null, 'três quedas seguidas: para de insistir');
			ok(!bot.diario.lerDiario(g.id) && !bot.diario.lerRelatorios(g.id)[0].terminou, 'três quedas seguidas: fica o relatório de que não terminou');
		}
	},
	{ errosEsperados: /^$/ },
);
