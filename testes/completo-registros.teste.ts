/* Configurações centrais (cargos e canais) e registros. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, Collection, DiscordAPIError, MessageFlagsBitField, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, OUTRO, SRC, banco, botoesDe, campos, canal, cargo, checagens, checarPainel, clicar, client, comoJson, criarServidor, dms, errosNoConsole, escrever, esperar, falhas, idsDe, igual, membro, mensagem, menusDe, ok, privado, registro, textos, tratarInteracao, usuario, usuarios } from './apoio/discord';

const R = SRC;
const permissoes = require(`${SRC}/permissoes`);
const { AuditLogEvent } = require('discord.js');
const { execFileSync } = require('node:child_process');
const { HTTPError } = require('discord.js');
require(`${SRC}/util/discord`)._mudarEsperas([1, 1, 1]);
const registroCentral = require(`${SRC}/registro/registro`);
const conferir = require(`${SRC}/registro/conferir`);
const logsDados = require(`${SRC}/logs/dados`);
const registrar = require(`${SRC}/logs/registrar`);
const alteracoes = require(`${SRC}/logs/alteracoes`);
const { comoAutor } = require(`${SRC}/logs/autor`);
const perm = require(`${SRC}/permissoes`);
const { estado } = require(`${SRC}/estado`);
const regVendas = require(`${SRC}/vendas/registros`);
const compras = require(`${SRC}/compras/canal`);
const vendas = require(`${SRC}/vendas/vendas`);
const vendasDados = require(`${SRC}/vendas/dados`);
const toque = clicar;
const FASE = process.env.FASE20 ?? '1';
const G = '700000000000000200';
const ARQ = path.join(process.env.DATA_DIR!, 'fase20.json');
const CHAVE = 'sk_chave_falsa_de_teste_123456';
process.env.EREEMBY_API_KEY = CHAVE;

// A loja de mentira: só pedidos
const pedidos: any[] = [];
let lojaFora = false;
globalThis.fetch = (async (url: any) => {
	const u = new URL(String(url));
	const json = (c: any, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { 'content-type': 'application/json' } });
	if (u.hostname !== 'api.ereemby.app') throw new Error(`internet: ${u.href}`);
	if (lojaFora) throw new TypeError('fetch failed');
	if (u.pathname.endsWith('/orders')) {
		const st = (u.searchParams.get('payment_status') ?? '').split(',');
		const dep = u.searchParams.get('updated_after');
		const pago = u.searchParams.get('paid_after');
		const l = pedidos.filter((p) => st.includes(p.payment_status) && (!u.searchParams.get('discord_id') || p.customer.discord_id === u.searchParams.get('discord_id')) && (!dep || Date.parse(p.updated_at) > Date.parse(dep)) && (!pago || Date.parse(p.paid_at) > Date.parse(pago)));
		if (dep) l.sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at));
		return json({ object: 'list', items: l, next_cursor: null });
	}
	return json({}, 404);
}) as any;
const pedido = (id: string, extra: any = {}) => {
	const em = new Date(Date.now() + 1500).toISOString();
	const p = { object: 'order', id, payment_status: 'paid', paid_at: em, updated_at: em, amount_total: 2990, currency: 'BRL', payment_method: 'pix', line_items: [{ name: 'Nitro 1 mês', unit_amount: 2990, quantity: 1 }], customer: { name: 'Maria Aparecida Souza', email: 'maria.segredo@exemplo.com', discord_id: null }, ...extra };
	pedidos.push(p);
	return p;
};

(async () => {
	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 880000000000000000n;
	await emojis.sincronizarIcones({ get: async () => ({ items: remotos.map((e) => ({ ...e })) }), post: async (_r: string, { body }: any) => { const e = { id: String(idEmoji++), name: body.name, animated: false }; remotos.push(e); return e; }, delete: async () => {} }, BOT_ID);
	emojis.marcarTemaEscolhido();
	estado.intentMembros = true;
	estado.intentConteudo = true;
	// IDs fixos: a fase 2 (outro processo) encontra o mesmo servidor
	const g = criarServidor(G, 'Rei dos Testes', DONO);
	const id = (n: number) => `7000000000000010${String(n).padStart(2, '0')}`;
	const nomes = ['geral', 'logs', 'logs-vendas', 'logs-entradas', 'armadilha', 'avaliacoes', 'so-do-evento', 'outro'];
	const [geral, logs, logsVendas, logsEntradas, isca, feedbacks, proprio, outro] = nomes.map((n, k) => canal(g, id(k), n, ChannelType.GuildText));
	const voz = canal(g, id(20), 'voz', ChannelType.GuildVoice);
	const categoria = canal(g, id(21), 'tickets', ChannelType.GuildCategory);
	const cVip = cargo(g, id(30), 'VIP', 5, 0n);
	const cCliente = cargo(g, id(31), 'Cliente', 4, 0n);
	const cAnuncios = cargo(g, id(32), 'Só anúncios', 3, 0n);
	const cPerigoso = cargo(g, id(33), 'Moderador', 10, PermissionFlagsBits.BanMembers);
	const cGerencia = cargo(g, id(34), 'Gerência', 20, PermissionFlagsBits.ManageRoles | PermissionFlagsBits.ManageGuild);
	const cAcima = cargo(g, id(35), 'Diretoria', 30, 0n);
	const cInteg = cargo(g, id(36), 'Integração', 6, 0n, true);
	const dono = g.members.cache.get(DONO);
	const gerente = membro(g, '720000000000000001', [cGerencia]);
	const locutor = membro(g, '720000000000000002', [cAnuncios]);
	const comum = membro(g, '720000000000000003', []);
	for (const m of g.members.cache.values()) {
		m.roles.add = async (r: any) => void [].concat(r?.values ? [...r.values()] : r).forEach((x: any) => m.roles.cache.set(x.id ?? x, g.roles.cache.get(x.id ?? x)));
		m.roles.remove = async (r: any) => void (r?.values ? [...r.values()] : [].concat(r)).forEach((x: any) => m.roles.cache.delete(x.id ?? x));
		m.displayAvatarURL = m.user.displayAvatarURL;
		m.joinedTimestamp = Date.now() - 86_400_000;
		m.user.createdTimestamp = Date.now() - 900 * 86_400_000;
		m.kickable = m.bannable = m.moderatable = true;
		m.timeout = m.kick = m.ban = async () => {};
	}
	client.users.cache = usuarios;
	client.fetchInvite = async () => ({ guild: { id: '1' } });
	const modulos = registroCentral.modulosDeclarados();
	const todos = modulos.flatMap((m: any) => (m.logs ?? []).map((e: any) => ({ m, e, nome: `${m.id}.${e.id}` })));
	const textoDe = (m: any) => comoJson(m.p);
	const em = (c: any) => c.mensagens.length;
	const esvaziar = () => registrar._filasVazias();
	const limpar = () => { for (const c of g.channels.cache.values()) c.mensagens?.splice(0); };

	if (FASE === '2') {
		console.log('Depois de reiniciar (outro processo, mesmos dados)');
		const antes = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
		igual(Object.fromEntries(todos.map((x: any) => [x.nome, logsDados.situacaoDoEvento(G, x.m, x.e)])), antes.logs, 'o que é registrado e onde continua igual');
		const escolhas: any = {};
		for (const m of modulos) for (const t of ['cargos', 'canais']) for (const d of conferir.dependenciasDe(g, m, t).itens) escolhas[`${t}.${m.id}.${d.id}`] = d.ids;
		igual(escolhas, antes.escolhas, 'todos os cargos e canais escolhidos continuam iguais');
		igual(perm.podeUsar(locutor, 'anuncios'), true, 'o cargo por função continua valendo');
		igual([await regVendas.verificarDevolucoes()], [0], 'devoluções: nada repetido');
		console.log(falhas ? `\n${falhas} falha(s) ❌` : `\nTudo certo ✅ (fase 2)`);
		process.exit(falhas ? 1 : 0);
	}

	// ---------- O registro encontra tudo ----------
	console.log('Registro central');
	igual(registroCentral.falhasDoRegistro(), [], 'todos os dependencias.ts carregam');
	const src = (f: string) => fs.readFileSync(path.join(R, f), 'utf8');
	const pastas = fs.readdirSync(R, { withFileTypes: true }).filter((d: any) => d.isDirectory()).map((d: any) => d.name);
	const arquivosDe = (p: string) => (fs.readdirSync(path.join(R, p), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => `${p}/${f}`);
	// Quem tem menu de cargo ou canal, ou guarda um canal/cargo, precisa declarar
	const infra = new Set(['util', 'registro', 'logs', 'historico', 'permanentes', 'ia', 'tema', 'painel']);
	const sem = pastas.filter((p: string) => !infra.has(p) && !arquivosDe(p).includes(`${p}/dependencias.ts`) && arquivosDe(p).some((f: string) => /ChannelSelectMenuBuilder|RoleSelectMenuBuilder|canalId: string \| null|cargoId: string \| null/.test(src(f))));
	igual(sem, [], 'nenhuma pasta usa canal ou cargo sem declarar');
	const fontes = pastas.flatMap(arquivosDe).concat(fs.readdirSync(R).filter((f: string) => f.endsWith('.ts'))).filter((f: string) => !f.endsWith('dependencias.ts'));
	const codigo = fontes.map(src).join('\n');
	// As filas de entrega usam o mesmo código: o começo do nome do evento é o id da fila
	const filas: string[] = require(`${R}/filas/todas`).FILAS.map((f: any) => f.id);
	const dasFilas = fontes.filter((f: string) => f.startsWith('filas/')).map(src).join('\n');
	const usadoNaFila = (m: string, e: string) => filas.includes(m) && new RegExp(`registrar(?:NaFila)?\\([^\\n]*'${e}'|\\.id\\}\\.${e}\``).test(dasFilas);
	const naoUsados = todos.map((x: any) => x.nome).filter((n: string) => !codigo.includes(`'${n}'`) && !new RegExp(`\`${n.split('.')[0]}\\.\\$\\{`).test(codigo) && !usadoNaFila(...(n.split('.') as [string, string])));
	igual(naoUsados, [], `os ${todos.length} eventos declarados são usados no código`);
	const mandados = [...codigo.matchAll(/(?:registrarEvento|mandarAoLog|registraEvento|registrar)\([^,()]+(?:\([^)]*\))?, *(?:dosClientes \? )?'([a-z_]+\.[a-z_]+)'/g)].map((x) => x[1]).filter((n) => n !== 'estoque.avisado');
	igual([...new Set(mandados)].filter((n) => !logsDados.acharEvento(n)), [], 'todo evento mandado foi declarado');
	ok(mandados.length > 40, `a varredura do código achou os envios (${mandados.length})`);
	for (const ruim of [{ id: 'X Y' }, { id: 'equipe' }, { id: 'novo', logs: [{ id: 'a' }, { id: 'a' }] }]) {
		let erro = '';
		try { registroCentral.declararModulo({ nome: 'x', ordem: 1, ...ruim }); } catch (e: any) { erro = e.message; }
		ok(erro.startsWith('Registro:'), `declaração inválida é recusada: ${erro.slice(0, 60)}`);
	}

	// ---------- Telas ----------
	console.log('Telas de Cargos, Canais, Diagnóstico e Registros');
	const conferido = (nome: string, p: any) => (checarPainel(nome, p, { emojiDoUsuario: nome === 'criação automática' }), { texto: comoJson(p) });
	const todasAsPaginas = async (t: string, quem: any, fase = '') => {
		const opcoes: string[] = [];
		const textosDas: string[] = [];
		let linhas = 0;
		let p = 0;
		for (; p < 20; p++) {
			const r = (await toque(g, 'botao', `cfg:lista:${t}:${p}`, quem)).ultimo;
			checarPainel(`${t}, página ${p} (${fase})`, r);
			const daqui = menusDe(r).flatMap((m: any) => m.options.map((o: any) => o.value));
			opcoes.push(...daqui);
			textosDas.push(textos(r));
			linhas += textos(r).split('\n').filter((l: string) => l.startsWith('• **')).length;
			ok(daqui.length <= 25 && textos(r).length < 3900, `${t}, página ${p}: cabe no Discord (${daqui.length} opções, ${textos(r).length} letras)`);
			if (!idsDe(r).includes(`cfg:lista:${t}:${p + 1}`)) break;
		}
		return { opcoes, linhas, paginas: p + 1, texto: textosDas.join('\n') };
	};
	const abrirTudo = async (fase: string) => {
		for (const [nome, cid] of [['Configurações', 'cfg:inicio'], ['Cargos', 'cfg:cargos'], ['Canais', 'cfg:canais'], ['Diagnóstico', 'cfg:diag'], ['Registros', 'log:abrir']]) checarPainel(`${nome} (${fase})`, (await toque(g, 'botao', cid, dono)).ultimo);
		for (const t of ['cargos', 'canais']) {
			const { opcoes, linhas, paginas } = await todasAsPaginas(t, dono, fase);
			const deveria = modulos.flatMap((m: any) => conferir.dependenciasDe(g, m, t).itens.map((d: any) => `${m.id}:${d.id}`));
			igual([...opcoes].sort(), [...deveria].sort(), `${t} (${fase}): tudo aparece no menu, uma vez cada (${paginas} páginas)`);
			igual(linhas, deveria.length, `${t} (${fase}): uma linha para cada`);
		}
		for (const m of modulos) {
			for (const t of ['cargos', 'canais']) {
				const { itens, erro } = conferir.dependenciasDe(g, m, t);
				ok(!erro, `${m.id}: ${t} sem erro ${erro ?? ''}`);
				for (const d of itens) {
					const r = conferido(`${m.id}.${d.id} (${fase})`, (await toque(g, 'lista', `cfg:red:${t}:0`, dono, { values: [`${m.id}:${d.id}`] })).ultimo);
					ok(r.texto.includes(`cfg:dep:${t}:${m.id}:0:${d.id}`), `${t} ${m.id}.${d.id}: abre com o menu do Discord`);
				}
			}
			if (!m.logs?.length) continue;
			checarPainel(`Registros de ${m.id} (${fase})`, (await toque(g, 'lista', 'log:mod', dono, { values: [m.id] })).ultimo);
			for (const e of m.logs) checarPainel(`Evento ${m.id}.${e.id} (${fase})`, (await toque(g, 'lista', `log:ev:${m.id}`, dono, { values: [e.id] })).ultimo);
		}
	};
	await abrirTudo('vazio');
	const telaCanais = textos((await toque(g, 'botao', 'cfg:canais', dono)).ultimo);
	console.log(telaCanais.split('\n').map((l: string) => `    ${l}`).join('\n'));
	ok(['Configurar Canais', '**Vendas (equipe):** Não definido', '**Compras (público):** Não definido', '**Boas-vindas:**', '**Entradas:**', '**Saídas:**', '**Logs gerais:**'].every((x) => telaCanais.includes(x)), 'Canais: a primeira página é a lista curta dos principais');
	igual(em(logs), 0, 'sem canal escolhido, nada é registrado');

	// ---------- Cada menu salva no módulo certo ----------
	console.log('Cada menu salva e tira');
	let salvos = 0;
	for (const m of modulos) {
		for (const t of ['cargos', 'canais'] as const) {
			for (const [k, d0] of conferir.dependenciasDe(g, m, t).itens.entries()) {
				if (d0.id.startsWith('usa.') && d0.id !== 'usa.anuncios') continue;
				const alvo = t === 'cargos' ? cVip : d0.tipos?.includes(ChannelType.GuildCategory) ? categoria : d0.tipos?.includes(ChannelType.GuildVoice) && !d0.tipos.includes(ChannelType.GuildText) ? voz : outro;
				const r = await toque(g, t, `cfg:dep:${t}:${m.id}:${Math.floor(k / 5)}:${d0.id}`, dono, { values: [alvo.id] });
				checarPainel(`${m.id}.${d0.id} escolhido`, r.ultimo);
				const agora = () => conferir.dependenciasDe(g, m, t).itens.find((x: any) => x.id === d0.id);
				ok(agora()?.ids.includes(alvo.id), `${t} ${m.id}.${d0.id}: salvou (${textos(r.ultimo).split('\n')[2]?.slice(0, 90)})`);
				if (!d0.sempre) {
					await toque(g, t, `cfg:dep:${t}:${m.id}:${Math.floor(k / 5)}:${d0.id}`, dono, { values: [] });
					igual(agora()?.ids ?? [], [], `${t} ${m.id}.${d0.id}: tirou`);
				}
				salvos++;
			}
		}
	}
	ok(salvos > 40, `${salvos} dependências conferidas uma a uma`);
	for (const m of modulos) for (const d of conferir.dependenciasDe(g, m, 'canais').itens) if (d.ids.includes(outro.id)) console.log(`    (${m.id}.${d.id} ficou em #outro)`);

	// ---------- Regras dos cargos ----------
	console.log('Regras dos cargos');
	const escolheCargo = (quem: any, modulo: string, dep: string, ids: string[], pag = 0) => toque(g, 'cargos', `cfg:dep:cargos:${modulo}:${pag}:${dep}`, quem, { values: ids });
	const vipDe = () => vendasDados.lerVendas(G).vip.cargoId;
	const recusas: [string, any, any, RegExp][] = [
		['cargo acima do de quem escolhe', gerente, cAcima, /abaixo do seu cargo/],
		['cargo de integração', dono, cInteg, /integração/],
		['@everyone', dono, { id: G }, /@everyone/],
	];
	for (const [nome, quem, c, motivo] of recusas) {
		const r = await escolheCargo(quem, 'vendas', 'vip', [c.id]);
		ok(vipDe() === null && motivo.test(textos(r.ultimo)), `VIP: recusa ${nome} (${textos(r.ultimo).split('\n')[2]?.slice(0, 80)})`);
	}
	const pr = await escolheCargo(dono, 'vendas', 'vip', [cPerigoso.id]);
	await vendas.depoisDaCompra(g, { id: 'ord_perigo', pagoEm: Date.now(), total: 99_000, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: locutor.id, nome: null } });
	ok(/Banir membros/.test(textos(pr.ultimo)) && !locutor.roles.cache.has(cPerigoso.id), 'VIP: um cargo com poder de moderação avisa na hora e nunca é dado a quem compra');
	await escolheCargo(gerente, 'vendas', 'vip', [cVip.id]);
	igual(vipDe(), cVip.id, 'VIP: quem gerencia cargos escolhe um abaixo do seu');
	const adm = await escolheCargo(gerente, 'equipe', 'admin', [cVip.id]);
	ok(!perm.cargosDeAdmin(G).length && /[Ss]ó o dono/.test(textos(adm.ultimo)), 'Cargos de Administrador: quem não é administrador não muda');
	ok(!perm.podeUsar(locutor, 'anuncios') && !perm.podeUsar(locutor, 'sorteios'), 'antes: o cargo comum não usa nada');
	const eq = conferir.dependenciasDe(g, registroCentral.moduloDeclarado('equipe'), 'cargos').itens;
	const kAn = eq.findIndex((d: any) => d.id === 'usa.anuncios');
	await escolheCargo(gerente, 'equipe', 'usa.anuncios', [cAnuncios.id], Math.floor(kAn / 5));
	ok(!perm.podeUsar(locutor, 'anuncios'), 'cargo por função: só administrador libera');
	await escolheCargo(dono, 'equipe', 'usa.anuncios', [cAnuncios.id], Math.floor(kAn / 5));
	igual([perm.podeUsar(locutor, 'anuncios'), perm.podeUsar(locutor, 'sorteios'), perm.podeUsar(locutor, 'protecao'), perm.podeUsar(comum, 'anuncios')], [true, false, false, false], 'cargo por função: libera só aquela função, só para quem tem');
	ok(!eq.some((d: any) => d.id === 'usa.protecao'), 'a Proteção não pode ser liberada por cargo');
	const doGerente = await todasAsPaginas('canais', gerente, 'gerente');
	ok(!doGerente.opcoes.some((x: string) => /^(moderacao|antiraid|backup):/.test(x)) && /não pode mudar/.test(doGerente.texto), 'quem não é administrador não vê a Proteção na lista, e sabe que há algo escondido');
	const semP = await toque(g, 'lista', 'cfg:red:canais:0', gerente, { values: ['moderacao:logs'] });
	ok(!idsDe(semP.ultimo).some((x: string) => x.startsWith('cfg:dep:canais:moderacao')), 'quem não é administrador não vê os menus da Moderação');
	await toque(g, 'canais', 'cfg:dep:canais:moderacao:0:logs', gerente, { values: [geral.id] });
	igual(conferir.dependenciasDe(g, registroCentral.moduloDeclarado('moderacao'), 'canais').itens.flatMap((d: any) => d.ids), [], 'nem mandando o clique direto');

	// ---------- Criação automática e Resetar tudo (num servidor novo) ----------
	console.log('Criação automática e Resetar tudo');
	{
		const n = criarServidor('700000000000000900', 'Loja Nova', DONO);
		const donoN = n.members.cache.get(DONO);
		const cSup = cargo(n, '700000000000090001', 'Suporte', 3, 0n);
		const cGer = cargo(n, '700000000000090002', 'Gerente', 9, PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageChannels);
		const cStaff = cargo(n, '700000000000090003', 'Staff', 8, PermissionFlagsBits.ManageGuild);
		const gerenteN = membro(n, '720000000000000011', [cGer]);
		const staffN = membro(n, '720000000000000012', [cStaff]);
		require(`${SRC}/membros/equipe`).definirCargosDaEquipe(n, 'suporte', [cSup.id], { member: donoN, permissoes: donoN.permissions });
		const P = PermissionFlagsBits;
		// O @everyone enxerga o canal? (o mock diz sempre sim: aqui vale o que está nas permissões dele)
		const comPermissoes = (c: any) => { const todas = c.permissionsFor; c.permissionsFor = (x: any) => (x === n.roles.everyone ? { has: (b: bigint) => !c.permissionOverwrites?.cache.get(n.id)?.deny.has(b) } : todas(x)); return c; };
		const novo = (k: number, nome: string, privado = false) => { const c = comPermissoes(canal(n, `7000000000000910${String(k).padStart(2, '0')}`, nome, ChannelType.GuildText)); if (privado) c.permissionOverwrites.cache.set(n.id, { id: n.id, deny: new PermissionsBitField(P.ViewChannel), allow: new PermissionsBitField(0n) }); return c; };
		const criarDeVerdade = n.channels.create;
		n.channels.create = async (o: any) => comPermissoes(await criarDeVerdade(o));
		const jaVendas = novo(1, '⚙️・𝗹𝗼𝗴𝘀-𝘃𝗲𝗻𝗱𝗮𝘀', true);
		const jaEntrada = novo(2, 'logs-entrada'); // aberto para todos
		const jaCompras = novo(3, '🛒 | compras-aprovadas');
		const meuBoasVindas = novo(4, 'recepcao');
		novo(5, 'logs-saida'); // aberto
		const saidaPrivado = novo(6, '⚙️・logs-saída', true);
		const valor = (m: string, d: string) => conferir.dependenciasDe(n, registroCentral.moduloDeclarado(m), 'canais').itens.find((x: any) => x.id === d)?.ids[0] ?? null;
		const autos = modulos.flatMap((m: any) => conferir.dependenciasDe(n, m, 'canais').itens.filter((d: any) => d.automatico).map((d: any) => ({ m, d, chave: `${m.id}:${d.id}` })));
		ok(autos.length >= 9, `${autos.length} canais têm criação automática`);
		ok(autos.every(({ d }: any) => /^[\p{L}\d-]{2,90}$/u.test(d.automatico.nome)), 'os nomes servem para canais do Discord');
		await toque(n, 'canais', 'cfg:dep:canais:boas_vindas:0:canal', donoN, { values: [meuBoasVindas.id] });
		igual(valor('boas_vindas', 'canal'), meuBoasVindas.id, 'boas-vindas já escolhido à mão');

		// A tela: diz o que vai fazer antes de fazer
		const antes = n.channels.cache.size;
		const tela = await toque(n, 'botao', 'cfg:auto', donoN);
		const telaT = conferido('criação automática', tela.ultimo).texto;
		const txt = textos(tela.ultimo);
		ok(txt.includes(`usar ${jaVendas}`) || txt.includes(jaVendas.id), 'acha o canal que já existe, mesmo com letras enfeitadas e emoji');
		ok(txt.includes(jaCompras.id) && /criar `⚙️・logs-gerais`/.test(txt) && !txt.includes('Boas-vindas'), 'usa os que servem, cria o que falta e deixa em paz o que já foi escolhido');
		igual(n.channels.cache.size, antes, 'abrir a tela não cria nada');
		ok(txt.includes(saidaPrivado.id), 'dois canais com o mesmo nome: prefere o que só a equipe vê');
		const marcadosDe = (r: any) => menusDe(r).find((x: any) => x.custom_id === 'cfg:auto-itens').options.filter((o: any) => o.default).map((o: any) => o.value);
		ok(!marcadosDe(tela.ultimo).includes('membros:log.entrada') && /Todo mundo vê/.test(txt), 'um canal de logs que todo mundo vê vem desmarcado, com o aviso');
		ok(telaT.includes('cfg:auto-sim'), 'tem o botão de confirmar');
		// Escolher só alguns
		const querem = marcadosDe(tela.ultimo).filter((x: string) => x !== 'loja:canal' && !x.startsWith('avaliacoes:'));
		const escolhida = await toque(n, 'lista', 'cfg:auto-itens', donoN, { values: querem });
		igual(marcadosDe(escolhida.ultimo).sort(), [...querem].sort(), 'dá para desmarcar o que não quer');
		const feito = await toque(n, 'botao', 'cfg:auto-sim', donoN);
		checarPainel('criação automática: feito', feito.ultimo);
		ok(/canais definidos/.test(textos(feito.ultimo)), 'avisa quais canais definiu');
		igual([valor('vendas', 'logs'), valor('compras', 'canal'), valor('boas_vindas', 'canal'), valor('membros', 'log.entrada'), valor('avaliacoes', 'canal')], [jaVendas.id, jaCompras.id, meuBoasVindas.id, null, null], 'usa os que existem, não troca o escolhido e respeita o desmarcado');
		const criados = [...n.channels.cache.values()].slice(antes);
		const cats = criados.filter((c: any) => c.type === ChannelType.GuildCategory);
		igual([new Set(cats.map((c: any) => c.name)).size, cats.length <= 2], [cats.length, true], 'no máximo uma categoria de logs e uma da loja');
		const gerais = n.channels.cache.get(valor('registros', 'padrao'));
		ok(gerais?.name === '⚙️・logs-gerais' && gerais.permissionOverwrites.cache.get(n.id).deny.has(P.ViewChannel) && gerais.permissionOverwrites.cache.has(BOT_ID) && !gerais.permissionOverwrites.cache.has(cSup.id), 'o canal de logs nasce escondido de todos, e eu consigo escrever nele');
		const doTicket = n.channels.cache.get(valor('tickets', 'logs'));
		ok(doTicket?.permissionOverwrites.cache.get(cSup.id)?.allow.has(P.ViewChannel) && doTicket.permissionOverwrites.cache.get(n.id).deny.has(P.ViewChannel), 'os logs dos tickets: o suporte vê, os clientes não');
		ok(criados.filter((c: any) => c.type === ChannelType.GuildText).every((c: any) => c.parentId), 'todos dentro de uma categoria');
		const total = n.channels.cache.size;
		const deNovo = await toque(n, 'botao', 'cfg:auto-sim', donoN);
		ok(n.channels.cache.size === total && /Confira de novo/.test(textos(deNovo.ultimo)), 'confirmar duas vezes não cria nada repetido');

		// Falhas
		const zerar = async () => { await toque(n, 'botao', 'cfg:resetar-sim', donoN); };
		await zerar();
		for (const c of [...n.channels.cache.values()].slice(antes)) n.channels.cache.delete(c.id);
		let quantos = 0;
		const certo = n.channels.create;
		n.channels.create = async (o: any) => { if (o.type === ChannelType.GuildText && ++quantos === 2) throw new HTTPError(503, 'fora', 'POST', '/x', {}); return certo(o); };
		await toque(n, 'botao', 'cfg:auto', donoN);
		const metade = await toque(n, 'botao', 'cfg:auto-sim', donoN);
		checarPainel('criação automática: uma falha', metade.ultimo);
		n.channels.create = certo;
		const semCanal = autos.filter(({ m, d }: any) => !valor(m.id, d.id) && `${m.id}:${d.id}` !== 'membros:log.entrada');
		igual(semCanal.length, 1, 'uma falha no meio: os outros continuam e o que faltou é avisado');
		const agoraVai = await toque(n, 'botao', 'cfg:auto', donoN);
		igual(marcadosDe(agoraVai.ultimo), semCanal.map((x: any) => x.chave), 'abrir de novo oferece só o que faltou');

		// Sem permissão
		await zerar();
		const eu = n.members.me;
		const minhas = Object.getOwnPropertyDescriptor(eu, 'permissions');
		Object.defineProperty(eu, 'permissions', { configurable: true, value: new PermissionsBitField(P.ViewChannel | P.SendMessages) });
		const semPerm = textos((await toque(n, 'botao', 'cfg:auto', donoN)).ultimo);
		ok(/Gerenciar canais/.test(semPerm) && !/criar `/.test(semPerm) && semPerm.includes(jaVendas.id), 'sem Gerenciar canais: explica, não oferece criar e ainda usa os que existem');
		if (minhas) Object.defineProperty(eu, 'permissions', minhas); else delete eu.permissions;
		for (const c of [...n.channels.cache.values()].slice(antes)) n.channels.cache.delete(c.id);
		const doStaff = textos((await toque(n, 'botao', 'cfg:auto', staffN)).ultimo);
		ok(!/criar `/.test(doStaff) && /cria canais por aqui/.test(doStaff), 'quem não gerencia canais não cria canais pelo bot');
		const nAntes = n.channels.cache.size;
		await toque(n, 'lista', 'cfg:auto-itens', staffN, { values: ['registros:padrao'] });
		await toque(n, 'botao', 'cfg:auto-sim', staffN);
		igual([n.channels.cache.size, valor('registros', 'padrao')], [nAntes, null], 'nem mandando o clique direto');
		await toque(n, 'botao', 'cfg:auto', gerenteN);
		await toque(n, 'botao', 'cfg:auto-sim', gerenteN);
		const doGer = n.channels.cache.get(valor('registros', 'padrao'));
		ok(doGer?.permissionOverwrites.cache.get(gerenteN.id)?.allow.has(P.ViewChannel), 'quem cria sem ser administrador continua vendo o canal');

		// Resetar tudo
		await toque(n, 'canais', 'cfg:dep:canais:moderacao:0:logs', donoN, { values: [meuBoasVindas.id] });
		const painelTicket = conferir.dependenciasDe(n, registroCentral.moduloDeclarado('estoque'), 'canais').itens[0];
		await toque(n, 'canais', `cfg:dep:canais:estoque:0:${painelTicket.id}`, donoN, { values: [meuBoasVindas.id] });
		const escolhidosAgora = () => modulos.flatMap((m: any) => conferir.dependenciasDe(n, m, 'canais').itens.filter((d: any) => d.ids.length).map((d: any) => `${m.id}:${d.id}`));
		const cheio = escolhidosAgora();
		const canaisAntes = [...n.channels.cache.keys()];
		const perg = await toque(n, 'botao', 'cfg:resetar', gerenteN);
		checarPainel('resetar: pergunta', perg.ultimo);
		ok(JSON.stringify(escolhidosAgora()) === JSON.stringify(cheio) && idsDe(perg.ultimo).includes('cfg:resetar-sim'), 'Resetar tudo primeiro pergunta');
		await toque(n, 'botao', 'cfg:resetar-sim', gerenteN);
		igual(escolhidosAgora().sort(), [`estoque:${painelTicket.id}`, 'moderacao:logs'].sort(), 'o gerente reseta o que pode: a Proteção e o que não pode ficar vazio continuam');
		await zerar();
		igual([escolhidosAgora(), [...n.channels.cache.keys()]], [[`estoque:${painelTicket.id}`], canaisAntes], 'o dono reseta o resto, e nenhum canal do servidor é apagado');
		const nada = (await toque(n, 'botao', 'cfg:canais', donoN)).ultimo;
		ok(botoesDe(nada).find((b: any) => b.custom_id === 'cfg:resetar')?.disabled, 'sem nada para tirar, o botão fica apagado');
		// Um só
		await toque(n, 'canais', 'cfg:dep:canais:registros:0:padrao', donoN, { values: [meuBoasVindas.id] });
		const comGerais = textos((await toque(n, 'botao', 'cfg:canais', donoN)).ultimo);
		ok(comGerais.includes(`**Vendas (equipe):** <#${meuBoasVindas.id}> (logs gerais)`), 'sem canal próprio, a lista diz que vai para os logs gerais');
		await toque(n, 'botao', 'cfg:tirar:canais:registros:0:padrao', donoN);
		igual(valor('registros', 'padrao'), null, 'Tirar canal: tira só aquele');
		await toque(n, 'botao', `cfg:tirar:canais:estoque:0:${painelTicket.id}`, donoN);
		ok(!!valor('estoque', painelTicket.id), 'o que não pode ficar vazio não sai');
		// Apagado no Discord: aparece com aviso e a criação automática cuida dele
		const some = novo(9, 'vai-sumir');
		await toque(n, 'canais', 'cfg:dep:canais:registros:0:padrao', donoN, { values: [some.id] });
		n.channels.cache.delete(some.id);
		ok(/\*\*Logs gerais:\*\* \*apagado\*/.test(textos((await toque(n, 'botao', 'cfg:canais', donoN)).ultimo)), 'canal apagado aparece como apagado');
		ok(marcadosDe((await toque(n, 'botao', 'cfg:auto', donoN)).ultimo).includes('registros:padrao'), 'e a criação automática oferece outro');
		await zerar();
		client.guilds.cache.delete(n.id);
	}

	// ---------- Central de registros ----------
	console.log('Central de registros');
	await toque(g, 'canais', 'log:canal', dono, { values: [logs.id] });
	await esvaziar();
	limpar();
	for (const { m, e, nome } of todos) {
		const s = logsDados.situacaoDoEvento(G, m, e);
		igual([s.ligado, s.canalId], [e.canal ? false : !e.desligado, logs.id], `${nome}: padrão`);
		const n = em(logs);
		const r = await toque(g, 'botao', `log:testar:${m.id}:${e.id}`, dono);
		await esvaziar();
		ok(em(logs) === n + 1 && textos(r.ultimo).includes('Teste enviado'), `${nome}: o botão de teste chega ao canal`);
		checarPainel(`registro ${nome}`, logs.mensagens.at(-1).p);
		igual(logs.mensagens.at(-1).p.allowedMentions, { parse: [] }, `${nome}: não marca ninguém`);
	}
	const avisado = registroCentral.moduloDeclarado('estoque');
	const ev = avisado.logs[0];
	const manda = async () => { limpar(); await registrar.registrarEvento(g, `estoque.${ev.id}`, { por: DONO, linhas: [['Produto', 'X']] }); return [em(logs), em(proprio), em(logsVendas)]; };
	igual(await manda(), [1, 0, 0], 'canal padrão recebe');
	await toque(g, 'canais', 'log:mcanal:estoque', dono, { values: [logsVendas.id] });
	igual(await manda(), [0, 0, 1], 'o canal do módulo vale mais que o padrão');
	await toque(g, 'canais', `log:ecanal:estoque:${ev.id}`, dono, { values: [proprio.id] });
	igual(await manda(), [0, 1, 0], 'o canal do evento vale mais que o do módulo');
	await toque(g, 'botao', `log:alternar:estoque:${ev.id}`, dono);
	igual(await manda(), [0, 0, 0], 'desligado: não registra');
	await toque(g, 'botao', `log:alternar:estoque:${ev.id}`, dono);
	igual(await manda(), [0, 1, 0], 'ligado de novo: volta para o canal dele');
	await toque(g, 'canais', `log:ecanal:estoque:${ev.id}`, dono, { values: [] });
	await toque(g, 'canais', 'log:mcanal:estoque', dono, { values: [] });
	igual(await manda(), [1, 0, 0], 'sem canal próprio: volta para o padrão');
	const antes = structuredClone(banco.verModulo(G, 'logs'));
	await toque(g, 'canais', 'log:mcanal:moderacao', gerente, { values: [geral.id] });
	igual(structuredClone(banco.verModulo(G, 'logs')), antes, 'registros da Moderação: só administrador muda');
	// O menu "o que é registrado"
	await toque(g, 'lista', 'log:ligados:leiloes', dono, { values: ['lance'] });
	igual(registroCentral.moduloDeclarado('leiloes').logs.filter((e: any) => logsDados.situacaoDoEvento(G, registroCentral.moduloDeclarado('leiloes'), e).ligado).map((e: any) => e.id), ['lance'], 'menu dos ligados: só o marcado fica');
	await toque(g, 'lista', 'log:ligados:leiloes', dono, { values: registroCentral.moduloDeclarado('leiloes').logs.map((e: any) => e.id) });
	// Um canal com problema não derruba nada
	limpar();
	logs.falharEnvio = new DiscordAPIError({ code: 50013, message: 'Missing Permissions' }, 50013, 403, 'POST', '/x', {});
	const aviso0 = console.warn;
	const avisos: string[] = [];
	console.warn = (...a: any[]) => void avisos.push(a.join(' '));
	igual([await registrar.registrarEvento(g, 'dm.enviada', {}), await registrar.registrarEvento(g, 'dm.enviada', {})], [false, false], 'sem permissão: devolve que não chegou, sem erro');
	igual(avisos.length, 1, 'o mesmo problema aparece uma vez só no console');
	ok(textos((await toque(g, 'botao', 'log:abrir', dono)).ultimo).includes('último registro não chegou'), 'o painel conta que o último não chegou');
	let quedas = 2;
	const enviarDeVerdade = logs.send;
	logs.falharEnvio = null;
	logs.send = async (p: any) => { if (quedas-- > 0) throw new HTTPError(503, 'Service Unavailable', 'POST', 'https://discord.com/x', {}); return enviarDeVerdade(p); };
	igual([await registrar.registrarEvento(g, 'dm.enviada', {}), em(logs)], [true, 1], 'o Discord falhou duas vezes: insiste e chega uma vez só');
	ok(!registrar.falhaDosLogs(G), 'chegou: o aviso do painel some');
	let soltar: any;
	const espera = new Promise((r) => (soltar = r));
	logs.send = async (p: any) => { await espera; return enviarDeVerdade(p); };
	limpar();
	const muitos = Array.from({ length: 60 }, (_, k) => registrar.registrarEvento(g, 'dm.enviada', { linhas: [['N', k + 1]] }));
	soltar();
	igual((await Promise.all(muitos)).filter(Boolean).length, 50, 'fila cheia: 50 esperam e o resto é descartado (e contado)');
	ok(logs.mensagens.map((m: any) => /\*\*N:\*\* (\d+)/.exec(textoDe(m))?.[1]).filter(Boolean).slice(0, 5).join() === '1,2,3,4,5', `na ordem em que aconteceram ${textoDe(logs.mensagens[0]).slice(0, 300)}`);
	logs.send = enviarDeVerdade;
	console.warn = aviso0;
	const erros0 = errosNoConsole.length;
	igual(await registrar.registrarEvento(g, 'nao.existe', {}), false, 'evento não declarado não manda nada');
	ok(errosNoConsole.length === erros0 + 1, 'e aparece no console para quem programa');

	// ---------- Canais que já existiam ----------
	console.log('Dados de antes');
	limpar();
	banco.mudarConfig(G, (c: any) => { c.canalEntradas = logsEntradas.id; c.canalSaidas = null; });
	await require(`${SRC}/membros/eventos`).aoEntrar(comum);
	await require(`${SRC}/membros/eventos`).aoSair(comum);
	await esvaziar();
	igual([em(logsEntradas), em(logs)], [1, 0], 'canal de entradas de antes: continua registrando lá, e a saída (sem canal) não');
	checarPainel('registro de entrada', logsEntradas.mensagens[0].p);
	let buscou = 0;
	const fetchMembros = g.members.fetch;
	g.members.fetch = async (x: any) => { if (x === undefined) buscou++; return fetchMembros(x); };
	await toque(g, 'canais', 'log:ecanal:membros:saida', dono, { values: [logsEntradas.id] });
	igual([banco.obterConfig(G).canalSaidas, buscou], [logsEntradas.id, 1], 'escolher o canal de saídas liga e já carrega os membros');
	await require(`${SRC}/membros/eventos`).aoSair(comum);
	await esvaziar();
	ok(textoDe(logsEntradas.mensagens.at(-1)).includes('Membro saiu'), 'a saída é registrada');

	// ---------- Cada evento que faltava, pelo fluxo de verdade ----------
	console.log('Eventos de verdade');
	const achou = async (nome: string, trechos: string[], fazer: () => any, onde = logs) => {
		limpar();
		await fazer();
		for (let k = 0; k < 60 && !onde.mensagens.length; k++) await esperar(5);
		await esvaziar();
		const t = onde.mensagens.map(textoDe).join('\n');
		const falta = trechos.filter((x) => !t.includes(x));
		ok(onde.mensagens.length >= 1 && !falta.length, `${nome}${falta.length ? `: falta ${falta.join(' | ')} em ${t.slice(0, 500)}` : ''}`);
		for (const [k, m] of onde.mensagens.entries()) checarPainel(`${nome} (real ${k})`, m.p);
		return t;
	};
	const modera = require(`${SRC}/protecao/moderacao`);
	const msg = (c: any, quem: any, texto: string) => ({ ...mensagem(c, quem.user, texto), guild: g, guildId: G, channel: c, client, member: quem, author: quem.user, inGuild: () => true, react: async () => {} });
	g.invites = { cache: new Collection() };
	client.channels = { cache: g.channels.cache };
	const cfgMod = modera.padraoModeracao();
	cfgMod.convites.ativo = cfgMod.selfbot.ativo = cfgMod.armadilha.ativo = true;
	cfgMod.armadilha.canais = [isca.id];
	banco.salvarModulo(G, 'moderacao', cfgMod);
	await achou('moderacao.armadilha', ['Canal armadilha', comum.id, 'oi gente'], () => modera.aoMensagemModeracao(msg(isca, comum, 'oi gente')));
	await achou('moderacao.convite', ['Anti-invite', 'abcdef'], () => modera.aoMensagemModeracao(msg(geral, comum, 'entrem em discord.gg/abcdef')));
	await achou('moderacao.selfbot', ['Self-bot', 'canais'], async () => { for (let k = 0; k < 8; k++) await modera.aoMensagemModeracao(msg(k % 2 ? geral : outro, comum, 'https://golpe.exemplo')); });
	const raid = require(`${SRC}/protecao/antiraid`);
	banco.salvarModulo(G, 'antiraid', { ...raid.padraoAntiRaid(), ativo: true });
	const auditoria = (action: number, extra: any) => raid.aoRegistroDeAuditoria({ action, executorId: gerente.id, targetId: null, changes: [], ...extra }, g);
	await achou('antiraid.bot', ['Adição de Bots', gerente.id], () => auditoria(AuditLogEvent.BotAdd, { targetId: comum.id }));
	gerente.roles.cache.set(cGerencia.id, cGerencia);
	await achou('antiraid.cargo', ['Cargos Sensíveis', cPerigoso.id], () => auditoria(AuditLogEvent.MemberRoleUpdate, { targetId: comum.id, changes: [{ key: '$add', new: [{ id: cPerigoso.id }] }] }));
	await achou('antiraid.url', ['Proteção de URL', 'lojadeteste'], () => auditoria(AuditLogEvent.GuildUpdate, { changes: [{ key: 'vanity_url_code', old: 'lojadeteste', new: 'x' }] }));
	gerente.roles.cache.set(cGerencia.id, cGerencia);

	const lock = require(`${SRC}/automacoes/lock`);
	geral.permissionOverwrites.edit = async (alvo: any, o: any) => {
		const bits = (v: boolean) => new PermissionsBitField(Object.entries(o).filter(([, x]) => x === v).map(([k]) => k as any));
		geral.permissionOverwrites.cache.set(alvo.id ?? alvo, { id: alvo.id ?? alvo, allow: bits(true), deny: bits(false) });
	};
	banco.salvarModulo(G, 'lock', { regras: [{ id: 'l1', canalId: geral.id, fecha: 0, abre: 1, ativo: false, avisar: false, estado: 'aberto', anterior: null, manual: null, ultimoAvisoId: null, ultimoErro: null }] });
	await achou('lock.fechado', [geral.id, DONO], () => toque(g, 'botao', 'lock:fechar:l1', dono));
	await achou('lock.aberto', [geral.id, DONO], () => toque(g, 'botao', 'lock:abrir:l1', dono));

	const fb = require(`${SRC}/automacoes/feedbacks`);
	banco.salvarModulo(G, 'feedbacks', { ...fb.lerFeedbacks(G), ativo: true, canais: [feedbacks.id], emojis: [], alertarNegativos: false });
	const dmsAntes = dms.length;
	await achou('feedbacks.negativo', ['golpe', comum.id, 'ver a mensagem'], () => fb.aoMensagemFeedback(msg(feedbacks, comum, 'péssimo, isso é golpe, não recomendo, não recebi')));
	igual(dms.length, dmsAntes, 'feedback negativo: com o alerta na DM desligado, só registra');

	g.members.editMe = async () => {};
	g.voiceStates ??= { cache: new Collection() };
	g.members.fetchMe = async () => g.members.me;
	await achou('call.identidade', ['Apelido', 'Kiro Loja', DONO], () => toque(g, 'modal', 'cust:m:nick', dono, { campos: { nick: 'Kiro Loja' } }));
	// Um erro inesperado: aqui o console.error é esperado
	const nErros = falhas;
	const okReal = errosNoConsole.length;
	await achou('bot.erro', ['Estava usando', 'explodiu'], async () => {
		const i: any = { user: dono.user, guild: g, guildId: G, channelId: geral.id, member: dono, memberPermissions: dono.permissions, customId: 'cfg:inicio', inCachedGuild: () => true, isAutocomplete: () => false, isChatInputCommand: () => false, isButton: () => true, isStringSelectMenu: () => false, isChannelSelectMenu: () => false, isRoleSelectMenu: () => false, isUserSelectMenu: () => false, isModalSubmit: () => false, isRepliable: () => true, isFromMessage: () => false, isAnySelectMenu: () => false, isCommand: () => false, client, message: { flags: new MessageFlagsBitField(0) }, reply: async () => {}, followUp: async () => {}, update: async () => { throw new Error('explodiu'); }, editReply: async () => { throw new Error('explodiu'); } };
		await tratarInteracao(i);
	});
	ok(errosNoConsole.length > okReal && falhas === nErros, 'o erro também fica no console');

	// Mensagens automáticas
	const ag = { id: 'ag1', guildId: G, mensagem: { formato: 'container', canalId: geral.id, titulo: 'Promo do dia', descricao: 'oi', conteudo: 'oi', mencao: 'ninguem', cargoId: null, botoes: [], cor: null, publicar: false }, repetir: 'diario', horario: 600, data: null, dias: [], fuso: 'America/Sao_Paulo', ativo: true, apagarAnterior: false, proximoEnvio: Date.now() + 9e6, novaTentativa: null, ultimoEnvio: null, ultimoErro: null, autorId: DONO, criadoEm: 1, atualizadoEm: 1 };
	banco.criarAgendamento(ag as any);
	await achou('automaticas.mudou', ['pausada', DONO], () => toque(g, 'botao', 'ag:pausar:ag1', dono));
	await achou('automaticas.mudou (apagada)', ['apagada', DONO], () => toque(g, 'botao', 'ag:apagar-sim:ag1', dono));

	// Sorteios
	const sorteio = (sid: string, x: any) => ({ id: sid, guildId: G, titulo: 'Nitro *de* teste', descricao: '', vencedores: 1, duracao: { minutos: 60 }, canalId: geral.id, cargosPermitidos: [], cargosDuplos: [], premio: null, status: 'ativo', participantes: { [comum.id]: 1, [locutor.id]: 1 }, mensagemId: null, terminaEm: Date.now() + 9e6, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: 1, enviadoEm: 1, encerradoEm: null, ...x });
	banco.criarSorteio(sorteio('srtum00001', {}));
	require(`${R}/sorteios/banco`).abrir();
	banco.criarSorteio(sorteio('srtdois001', { status: 'encerrado', ganhadores: [comum.id], encerradoEm: 1 }));
	const tc = await achou('sorteios.cancelado', ['de', DONO, geral.id, 'Participantes'], () => toque(g, 'botao', 'srt:cancelar-sim:srtum00001', dono));
	ok(tc.includes('Nitro \\\\*de\\\\* teste'), 'o que alguém escreveu aparece como foi escrito, sem virar formatação');
	await achou('sorteios.outro', [`<@${locutor.id}>`, DONO], () => toque(g, 'botao', 'srt:outro:srtdois001', dono));

	// Pedir estoque: avisar o cliente
	const { guardarPedido } = require(`${SRC}/estoque/dados`);
	guardarPedido(G, { id: 'ped1', userId: comum.id, usuario: 'comum', produto: 'Spotify', descricao: '', link: null, criadoEm: Date.now() - 9e5, logCanalId: outro.id, logMensagemId: null, avisadoEm: null, avisadoPor: null });
	await achou('estoque.avisado', ['Spotify', comum.id, DONO], () => toque(g, 'modal', 'estlog:m:avisar:ped1', dono, { campos: { recado: '', link: '' } }));

	// Backup que não deu certo
	const iconeDeVerdade = g.iconURL;
	g.iconURL = () => { throw new Error('disco cheio'); };
	await achou('backup.falhou', ['disco cheio', DONO], () => toque(g, 'botao', 'bkp:fazer', dono));
	g.iconURL = iconeDeVerdade;

	// Pontos: o observador da auditoria
	const pBanco = require(`${SRC}/pontos/banco`);
	const pReg = require(`${SRC}/pontos/registros`);
	pReg.iniciarRegistrosDosPontos(client);
	pBanco.transacao((t: any) => { t.e.config.servidorPrincipal = G; pBanco.lojaNaTransacao(t, G); });
	const audita = (acao: string, d: string, gid: string | null = G) => () => pBanco.transacao((t: any) => t.auditar(gid, DONO, acao, d));
	await achou('pontos.config', ['ligou os pontos', DONO], audita('ligou', '100 por compra', null));
	await achou('pontos.recompensas', ['criou uma recompensa', 'r1'], audita('recompensa_criada', 'r1 · Cupom'));
	await achou('pontos.ajuste', ['ajustou pontos'], audita('ajuste', '+50 para <@1>'));
	logsDados.definirLigados(g, registroCentral.moduloDeclarado('pontos'), registroCentral.moduloDeclarado('pontos').logs.map((e: any) => e.id));
	await achou('pontos.consulta', ['consultou um pedido'], audita('consulta_pedido', 'ord_1'));
	await achou('pontos.resgate', ['recusou um resgate', 'KP-0001'], audita('resgate_recusado', 'KP-0001 · sem estoque'));
	limpar();
	try { pBanco.transacao((t: any) => { t.auditar(G, DONO, 'ajuste', 'x'); throw new Error('desfaz'); }); } catch {}
	await esperar(20);
	igual(em(logs), 0, 'pontos: o que foi desfeito não é registrado');

	// ---------- Vendas e devoluções ----------
	console.log('Vendas e pagamentos devolvidos');
	regVendas.iniciarRegistrosDasVendas(client);
	pedidos.length = 0;
	pedido('ord_velho', { paid_at: new Date(Date.now() - 60_000).toISOString(), updated_at: new Date(Date.now() - 60_000).toISOString() });
	pedido('ord_velho_dev', { payment_status: 'refunded', updated_at: new Date(Date.now() - 60_000).toISOString() });
	const p1 = pedido('ord_um', { customer: { name: 'Maria Aparecida Souza', email: 'maria.segredo@exemplo.com', discord_id: comum.id }, line_items: [{ name: 'Nitro 1 mês', unit_amount: 1000, quantity: 2 }, { name: 'Boost', unit_amount: 990, quantity: 1 }] });
	pedido('ord_sem_discord');
	const tv = await achou('vendas.venda', ['ord_um', '2× Nitro 1 mês · 1× Boost', '29,90', 'Pix', comum.id, 'Maria S.'], () => compras.verificarCompras(client));
	ok(!tv.includes('ord_velho') && em(logs) === 2, 'só as compras depois de ligar o registro, uma mensagem cada');
	ok(!/exemplo\.com|segredo|Aparecida/.test(tv), 'nunca o e-mail nem o nome inteiro');
	limpar();
	await compras.verificarCompras(client);
	await esvaziar();
	igual(em(logs), 0, 'a mesma compra não aparece duas vezes');
	logs.falharEnvio = new DiscordAPIError({ code: 50013, message: 'Missing Permissions' }, 50013, 403, 'POST', '/x', {});
	console.warn = () => {};
	Object.assign(p1, { payment_status: 'refunded', updated_at: new Date(Date.now() + 2500).toISOString() });
	pedido('ord_outra', { payment_status: 'refunded', updated_at: new Date(Date.now() + 9000).toISOString() });
	igual(await regVendas.verificarDevolucoes(), 0, 'devolução com o canal sem permissão: ainda não registrada');
	logs.falharEnvio = null;
	console.warn = aviso0;
	const td = await achou('vendas.reembolso', ['ord_um', 'ord_outra', '29,90', comum.id], () => regVendas.verificarDevolucoes());
	ok(em(logs) === 2 && !td.includes('ord_velho_dev') && !/exemplo\.com/.test(td), 'na volta, as duas que faltaram; a de antes de ligar não');
	igual(await regVendas.verificarDevolucoes(), 0, 'a mesma devolução não repete');
	lojaFora = true;
	igual(await regVendas.verificarDevolucoes(), 0, 'loja fora do ar: sem erro');
	lojaFora = false;
	const reemb = registroCentral.moduloDeclarado('vendas');
	logsDados.definirLigados(g, reemb, ['venda']);
	await regVendas.verificarDevolucoes();
	pedido('ord_desligado', { payment_status: 'refunded', updated_at: new Date().toISOString() });
	await esperar(1100);
	logsDados.definirLigados(g, reemb, ['venda', 'reembolso', 'cargo']);
	pedidos.splice(0, pedidos.length, ...pedidos.filter((p) => p.id === 'ord_desligado'));
	limpar();
	await regVendas.verificarDevolucoes();
	igual(em(logs), 0, 'desligou e ligou de novo: o que houve no meio não aparece');

	// Cargo de cliente e VIP depois da compra
	vendas.mudarPosCompra(G, (c: any) => { c.cargoId = cCliente.id; c.vip = { cargoId: cVip.id, minimo: 20_000 }; });
	const compraDe = (cid: string, total: number) => ({ id: cid, pagoEm: Date.now(), total, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: comum.id, nome: null } });
	await achou('vendas.cargo', ['Cliente', 'ord_c1'], () => vendas.depoisDaCompra(g, compraDe('ord_c1', 5000)));
	igual([comum.roles.cache.has(cCliente.id), comum.roles.cache.has(cVip.id)], [true, false], 'compra de R$ 50: vira cliente, não VIP');
	await achou('vendas.cargo (VIP)', ['VIP', 'ord_c2'], () => vendas.depoisDaCompra(g, compraDe('ord_c2', 20_000)));
	igual(comum.roles.cache.has(cVip.id), true, 'compra de R$ 200: vira VIP');
	comum.roles.cache.delete(cVip.id);
	const dele = { name: 'M', email: 'm@exemplo.com', discord_id: comum.id };
	pedido('ord_s1', { amount_total: 12_000, customer: dele });
	pedido('ord_s2', { amount_total: 15_000, customer: dele, payment_status: 'refunded' });
	await vendas.depoisDaCompra(g, compraDe('ord_c3', 12_000));
	igual(comum.roles.cache.has(cVip.id), false, 'R$ 120 pagos e R$ 150 devolvidos: ainda não é VIP');
	pedido('ord_s3', { amount_total: 8000, customer: dele });
	lojaFora = true;
	console.warn = () => {};
	igual([await vendas.depoisDaCompra(g, compraDe('ord_s3', 8000)), comum.roles.cache.has(cVip.id)], [false, false], 'loja fora do ar na hora de somar: fica para tentar de novo');
	console.warn = aviso0;
	lojaFora = false;
	igual([await vendas.depoisDaCompra(g, compraDe('ord_s3', 8000)), comum.roles.cache.has(cVip.id)], [true, true], 'compras que somam R$ 200: vira VIP na nova tentativa');

	// ---------- Registro de alterações ----------
	console.log('Registro de alterações');
	alteracoes.iniciarAlteracoes(client);
	const mudou = async (fazer: () => any) => { limpar(); await fazer(); await alteracoes.mandarAlteracoes(); await esvaziar(); return logs.mensagens.map(textoDe).filter((t: string) => t.includes('configuração mudada')); };
	let t = await mudou(() => comoAutor(DONO, () => vendasDados.mudarVendas(G, (c: any) => { c.canalId = geral.id; c.dm = !c.dm; c.contagem.avisosEnviados++; })));
	ok(t.length === 1 && t[0].includes('Canal da vitrine') && t[0].includes(`<#${geral.id}>`) && t[0].includes('ligado') && t[0].includes(DONO), 'mostra quem, o quê, e o antes → depois');
	ok(!/contagem|avisosEnviados/.test(t[0]), 'contadores não aparecem');
	t = await mudou(() => { for (let k = 0; k < 5; k++) comoAutor(DONO, () => vendasDados.mudarVendas(G, (c: any) => (c.vip.minimo = 30_000 + k))); });
	ok(t.length === 1 && t[0].includes('20000') && t[0].includes('30004'), 'cinco toques seguidos viram um registro, do primeiro ao último valor');
	t = await mudou(() => { for (const v of [1, 30_004]) comoAutor(DONO, () => vendasDados.mudarVendas(G, (c: any) => (c.vip.minimo = v))); });
	igual(t.length, 0, 'ir e voltar não é alteração');
	t = await mudou(() => vendasDados.mudarVendas(G, (c: any) => (c.vip.minimo = 777)));
	igual(t.length, 0, 'o que o bot muda sozinho não aparece');
	t = await mudou(() => toque(g, 'canais', 'log:canal', dono, { values: [logs.id] }).then(() => toque(g, 'cargos', 'cfg:dep:cargos:membros:0:membro', dono, { values: [cVip.id] })));
	ok(t.length === 1 && t[0].includes('Entrada e saída') && t[0].includes(cVip.id), `uma escolha no painel aparece com quem escolheu: ${t.length} ${t.join('').slice(0, 900)}`);
	const SEGREDO = 'sk-super-secreta-123';
	t = await mudou(() => comoAutor(DONO, () => {
		banco.salvarModulo(G, 'ia', { ...(banco.verModulo(G, 'ia') ?? {}), chave: SEGREDO, chaveGroq: SEGREDO });
		banco.salvarModulo(G, 'enviar_dm', { ...(banco.verModulo(G, 'enviar_dm') ?? {}), ativo: true, token: SEGREDO });
		vendasDados.mudarVendas(G, (c: any) => (c.textos = { ...c.textos, titulo: SEGREDO }));
	}));
	ok(!logs.mensagens.map(textoDe).join('').includes(SEGREDO), 'chaves e textos nunca aparecem no registro');
	ok(t.some((x: string) => x.includes('Textos da vitrine')), 'mas a mudança dos textos é contada');
	// Todo dado acompanhado existe com esse nome no código
	const acompanhados = modulos.flatMap((m: any) => (m.alteracoes ?? []).map((a: any) => a.dados)).filter((d: string) => !d.startsWith('@'));
	igual(acompanhados.filter((d: string) => !codigo.includes(`'${d}'`)), [], 'os dados acompanhados existem');
	ok(!modulos.some((m: any) => (m.alteracoes ?? []).some((a: any) => Object.keys(a.campos).some((c) => /token|chave|secret|segredo|senha/i.test(c)))), 'nenhum campo de chave é acompanhado');

	// ---------- Diagnóstico ----------
	console.log('Diagnóstico');
	vendasDados.mudarVendas(G, (c: any) => { c.canalId = '799999999999999999'; c.vip.cargoId = '799999999999999998'; });
	const diag = textos((await toque(g, 'botao', 'cfg:diag', dono)).ultimo);
	ok(/canal foi apagado/.test(diag) && /cargo foi apagado/.test(diag), 'canal e cargo apagados aparecem');
	await abrirTudo('com apagados');
	// A lista dos Registros cabe numa mensagem com qualquer escolha: sem espaço para os ícones, vai sem eles
	{
		const comLogs = modulos.filter((m: any) => m.logs?.length);
		const tela = async (nome: string) => {
			const p = (await toque(g, 'botao', 'log:abrir', dono)).ultimo;
			checarPainel(`Registros (${nome})`, p);
			const t = textos(p);
			igual(comLogs.filter((m: any) => !t.includes(`**${m.nome}** · `)).map((m: any) => m.id), [], `${nome}: todos os módulos aparecem na lista`);
			return t;
		};
		const antes = comLogs.map((m: any) => logsDados.canalDoGrupo(G, m));
		const padrao = logsDados.canalPadraoDosLogs(G);
		logsDados.definirCanalPadrao(g, logs.id);
		for (const m of comLogs) logsDados.definirCanalDoGrupo(g, m, null);
		ok((await tela('tudo no canal padrão')).split(`<#${logs.id}>`).length < 5, 'quem vai para o canal padrão não repete o nome dele');
		for (const m of comLogs) logsDados.definirCanalDoGrupo(g, m, proprio.id);
		ok((await tela('cada módulo com o próprio canal')).includes(` · <#${proprio.id}>`), 'e quem vai para outro diz qual');
		comLogs.forEach((m: any, k: number) => logsDados.definirCanalDoGrupo(g, m, antes[k]));
		logsDados.definirCanalPadrao(g, padrao);
	}
	const outroSrv = criarServidor('700000000000000201', 'Outro servidor', OUTRO);
	igual(logsDados.canalPadraoDosLogs(outroSrv.id), null, 'cada servidor tem os próprios registros');
	vendasDados.mudarVendas(G, (c: any) => { c.canalId = geral.id; c.vip.cargoId = cVip.id; });

	// ---------- Módulo novo: aparece sozinho ----------
	console.log('Módulo novo (cópia do projeto)');
	const copia = path.join(process.env.DATA_DIR!, 'copia');
	const raiz = path.join(R, '..');
	fs.cpSync(R, path.join(copia, 'src'), { recursive: true });
	for (const x of ['package.json', 'tsconfig.json', 'assets', 'emojis', 'node_modules']) if (fs.existsSync(path.join(raiz, x))) fs.symlinkSync(fs.realpathSync(path.join(raiz, x)), path.join(copia, x));
	fs.mkdirSync(path.join(copia, 'src/cashback'));
	fs.mkdirSync(path.join(copia, 'src/quebrado'));
	fs.writeFileSync(path.join(copia, 'src/quebrado/dependencias.ts'), `throw new Error('quebrei');`);
	fs.writeFileSync(path.join(copia, 'src/cashback/dependencias.ts'), `import { declararModulo } from '../registro/registro';
let canal: string | null = null;
declararModulo({ id: 'cashback', nome: 'Cashback', emoji: 'dinheiro', ordem: 99, funcao: 'configuracoes',
	canais: () => [{ id: 'canal', nome: 'Canal do cashback', descricao: 'x', emoji: 'canal', ids: canal ? [canal] : [], salvar: ([id]) => { canal = id ?? null; return 'ok'; } }],
	logs: [{ id: 'pago', nome: 'Cashback pago', descricao: 'Quem recebeu.', emoji: 'dinheiro' }] });`);
	fs.writeFileSync(path.join(copia, 'ver.ts'), `const S = '${path.join(copia, 'src')}';
console.error = () => {};
const { painelDependencias } = require(S + '/painel/cargos-canais'); const { painelDiagnostico } = require(S + '/painel/configuracoes'); const { painelLogs } = require(S + '/logs/painel');
const { Collection, PermissionsBitField } = require('discord.js');
const cache = new Collection(); const all = new PermissionsBitField(PermissionsBitField.All);
const g: any = { id: '1', ownerId: '2', name: 'x', roles: { cache }, channels: { cache }, members: { me: { permissions: all } }, emojis: { cache }, client: { user: { username: 'b' } } };
const m: any = { id: '2', guild: g, permissions: all, roles: { cache } };
const canais = { components: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((p) => painelDependencias(m, all, 'canais', undefined, p).components) };
for (const p of [canais, painelLogs(m, all), painelDiagnostico(m, all)]) console.log(JSON.stringify(p.components.map((c: any) => c.toJSON())).replace(/\\n/g, ' '));
process.exit(0);`);
	const saida = execFileSync('npx', ['tsx', path.join(copia, 'ver.ts')], { encoding: 'utf8', env: { ...process.env, DATA_DIR: path.join(copia, 'dados'), FASE20: '' }, maxBuffer: 1e8 }).trim().split('\n');
	ok(saida[0].includes('Cashback'), 'módulo novo aparece em Canais sem mexer nas telas');
	ok(saida[1].includes('Cashback'), 'e em Registros');
	ok(saida[2].includes('quebrado') && saida[2].includes('quebrei'), 'um módulo com erro não derruba os outros e aparece no Diagnóstico');
	fs.rmSync(copia, { recursive: true, force: true });

	// ---------- Reinício ----------
	const escolhas: any = {};
	for (const m of modulos) for (const x of ['cargos', 'canais']) for (const d of conferir.dependenciasDe(g, m, x).itens) escolhas[`${x}.${m.id}.${d.id}`] = d.ids;
	fs.writeFileSync(ARQ, JSON.stringify({ logs: Object.fromEntries(todos.map((x: any) => [x.nome, logsDados.situacaoDoEvento(G, x.m, x.e)])), escolhas }));
	banco.salvarPendencias();
	regVendas.pararRegistrosDasVendas();
	try {
		console.log(execFileSync('npx', ['tsx', process.argv[1]], { encoding: 'utf8', env: { ...process.env, FASE20: '2' }, maxBuffer: 1e8 }));
	} catch (e: any) {
		console.log(e.stdout);
		ok(false, 'a fase 2 falhou');
	}
	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ ERRO', e);
	process.exit(1);
});
