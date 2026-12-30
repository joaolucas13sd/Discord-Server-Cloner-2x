/* Todos os comandos do bot, um por um: quem pode, quem não pode, cada subcomando e um servidor sem nada configurado. */
import fs from 'node:fs';
import path from 'node:path';
import { MessageFlags, MessageFlagsBitField } from 'discord.js';
import { BOT_ID, SRC, botoesDe, checarModal, checarPainel, clicar, conferir, criarServidor, idsDe, igual, membro, menusDe, ok, textos, usuario } from './apoio/discord';
import { canais, cargos, g, montar, pessoas } from './apoio/kiro';

const mod = (nome: string) => require(`${SRC}/${nome}`);
const { comandosJSON } = mod('comandos');
type Nome = keyof typeof pessoas;
const TODOS = Object.keys(pessoas) as Nome[];
/** Dono do servidor, Administrador do Discord e Cargo de Administrador do bot. */
const ADMINS: Nome[] = ['dona', 'adm', 'gerente'];
const { ana } = pessoas;
const NEGADO = /não tem permissão para usar|não tem acesso ao painel|só para os administradores|Só administradores fecham|não pode usar o \/entregar|só os entregadores (?:do Nitro|das Decorações de Perfil|dos Impulsos)/i;

/** O comando, as opções, quem pode (como está no README), o que essa pessoa vê e a função que libera o comando para um cargo. */
const COMANDOS: [string, any, Nome[], RegExp, string | null][] = [
	['painel', {}, [...ADMINS, 'pedidos', 'moderador'], /Bom dia|Boa tarde|Boa noite/, 'sorteios'],
	['verificar', {}, TODOS, /A sua conta em Rei Dos Nitros/, null],
	['auth', {}, ADMINS, /Auth/, 'auth'],
	['auth', { pessoa: ana }, ADMINS, /Conta/, 'auth'],
	['kiro', {}, TODOS, /Falar com Kiro/, null],
	['anúncio', {}, [...ADMINS, 'moderador'], /Novo anúncio/, 'anuncios'],
	['boas_vindas', {}, ADMINS, /Boas-vindas/, 'boas_vindas'],
	['mensagens_automáticas', {}, [...ADMINS, 'moderador'], /Mensagens automáticas/, 'automaticas'],
	['dm', { user: ana }, [...ADMINS, 'moderador'], /Mensagem na DM/, 'dm'],
	['entregar', { produto: 'Minecraft Java', categoria: 'Única', para: ana, quantidade: 1 }, ['donoDoBot'], /entrega manual/, null],
	['perfil', {}, TODOS, /^\[imagem\]$|não está conectado a nenhuma conta/, null],
	['perfil_afiliado', {}, TODOS, /perfil de afiliado não está disponível/, null],
	['cliente', { sub: 'perfil' }, TODOS, /^\[imagem\]$|não está conectado a nenhuma conta/, null],
	['cliente', { sub: 'consultar', pessoa: ana }, ADMINS, /Cliente no site/, 'identificacao'],
	['cargo_cliente', {}, ADMINS, /Cargo de cliente/, null],
	['cargo_cliente', { pessoa: ana }, ADMINS, /Cargo de cliente/, null],
	['streaming', { sub: 'listar' }, ADMINS, /Em andamento/, 'streamings'],
	['nitro', {}, ADMINS, /FILA DE ENTREGAS DO NITRO/, 'nitro'],
	['nitro', { pedido: 'AM-nao-existe' }, ADMINS, /não achei nenhum pedido/i, 'nitro'],
	['decoracoes', {}, ADMINS, /FILA DE ENTREGAS DAS DECORAÇÕES DE PERFIL/, 'decoracoes'],
	['decoracoes', { pedido: 'AM-nao-existe' }, ADMINS, /não achei nenhum pedido/i, 'decoracoes'],
	['impulsos', {}, ADMINS, /FILA DE ENTREGAS DOS IMPULSOS DISCORD/, 'impulsos'],
	['impulsos', { pedido: 'AM-nao-existe' }, ADMINS, /não achei nenhum pedido/i, 'impulsos'],
	['entregas', {}, ADMINS, /Central de entregas/, 'entregues'],
	['close_all_tickets', {}, ADMINS, /nenhum ticket aberto/, null],
	['backup', { sub: 'status' }, ['dona', 'adm'], /Backup do servidor/, null],
	['loja', {}, TODOS, /KIRO POINTS/, null],
	['extrato', {}, TODOS, /Extrato/, null],
	['ranking', {}, TODOS, /Ranking/, null],
];

const relogio = Date.now;
let depois = 0;
Date.now = () => relogio() + depois;

/** Usa o comando e confere o que vale para todos: uma resposta só, que só a pessoa vê (menos os perfis) e que o Discord aceita. */
async function usar(guild: any, commandName: string, opcoes: any, quem: any) {
	const onde = `/${[commandName, opcoes.sub].filter(Boolean).join(' ')} (${quem.displayName})`;
	// Um perfil só pode ser pedido de novo depois de alguns segundos
	if (/perfil/.test(onde)) depois += 11_000;
	const r = await clicar(guild, 'comando', '', quem, { commandName, opcoes, channelId: canais.geral.id });
	if (r.modal) {
		checarModal(onde, r.modal);
		igual([r.respostas.length, r.edicoes.length, r.adiado ?? null], [0, 0, null], `${onde}: só o formulário`);
		return { r, t: String(r.modal.toJSON().title) };
	}
	igual(r.respostas.length + r.edicoes.length, 1, `${onde}: uma resposta`);
	igual(r.followUps.length, 0, `${onde}: e nada depois dela`);
	// Os perfis são para mostrar: todos no canal veem
	const perfil = commandName.startsWith('perfil') || (commandName === 'cliente' && (opcoes as any).sub === 'perfil');
	igual(new MessageFlagsBitField(Number((r.adiado ?? r.respostas[0]).flags ?? 0)).has(MessageFlags.Ephemeral), !perfil, `${onde}: ${perfil ? 'todos no canal veem' : 'só a pessoa vê'}`);
	// O perfil de cliente é uma imagem sozinha, sem painel
	if (r.ultimo.files?.length && !r.ultimo.components?.length) return { r, t: '[imagem]' };
	// O 📺 das streamings, os 🟡 das filas de entrega e o perfil de afiliado vieram do modelo do dono da loja
	checarPainel(onde, r.ultimo, { emojiDoUsuario: ['streaming', 'nitro', 'decoracoes', 'impulsos', 'perfil_afiliado'].includes(commandName) });
	const t = textos(r.ultimo);
	ok(t.trim() && !/Algo deu errado|undefined|\[object|NaN/.test(t), `${onde}: o texto está inteiro`, t);
	return { r, t };
}

conferir('todos os comandos', async () => {
	await montar();
	mod('emojis').marcarTemaEscolhido();
	mod('niveis/banco').abrir();
	// Os usuários do discord.js sabem quem é o bot
	for (const p of Object.values(pessoas)) (p as any).user.client = { user: { id: BOT_ID } };
	const registrados: any[] = comandosJSON();

	// ---------- O que é registrado no Discord ----------
	{
		const nomes = registrados.map((c) => c.name);
		igual([...new Set(COMANDOS.map(([n]) => n))].sort(), [...nomes].sort(), 'este teste usa todos os comandos registrados');
		igual(new Set(nomes).size, nomes.length, 'sem nome repetido');
		const leiame = fs.readFileSync(path.join(SRC, '..', 'README.md'), 'utf8');
		igual(nomes.filter((n) => !leiame.includes(`| \`/${n}`)), [], 'todos estão no README');
		igual(registrados.filter((c) => c.default_member_permissions === null).map((c) => c.name).sort(), ['perfil', 'perfil_afiliado'], 'só /perfil e /perfil_afiliado aparecem para todo mundo');
		igual(registrados.filter((c) => !['perfil', 'perfil_afiliado'].includes(c.name) && c.default_member_permissions !== '8').map((c) => c.name), [], 'os outros só aparecem para quem tem Administrador');
		const partes = (o: any): any[] => [o, ...(o.options ?? []).flatMap(partes)];
		for (const c of registrados) {
			igual(c.contexts, [0], `/${c.name}: só dentro de um servidor`);
			for (const o of partes(c)) {
				ok(/^[\p{Ll}\p{N}_-]{1,32}$/u.test(o.name), `/${c.name}: o Discord aceita o nome "${o.name}"`);
				ok(o.description.length >= 1 && o.description.length <= 100, `/${c.name} ${o.name}: a descrição cabe`);
				const lista = (o.options ?? []).map((x: any) => !!x.required);
				ok(lista.length <= 25 && (o.choices ?? []).length <= 25 && !lista.some((x: boolean, k: number) => x && k > 0 && !lista[k - 1]), `/${c.name} ${o.name}: as obrigatórias primeiro, e até 25`);
			}
		}
	}

	// ---------- Cada comando com cada tipo de pessoa ----------
	for (const [nome, opcoes, podem, mostra] of COMANDOS) {
		for (const quem of TODOS) {
			const { r, t } = await usar(g, nome, opcoes, pessoas[quem]);
			if (podem.includes(quem)) ok(mostra.test(t) && !NEGADO.test(t), `/${nome}: ${quem} usa`, t);
			else ok(NEGADO.test(t) && !botoesDe(r.ultimo).length && !menusDe(r.ultimo).length, `/${nome}: ${quem} não usa, e não vê nada do que está lá dentro`, t);
		}
	}

	// ---------- O cargo escolhido para uma função ----------
	const { salvarCargosDaFuncao } = mod('permissoes');
	for (const [nome, opcoes, podem, mostra, funcao] of COMANDOS) {
		if (!funcao) continue;
		salvarCargosDaFuncao(g.id, funcao, [cargos.vip.id]);
		const com = await usar(g, nome, opcoes, pessoas.comum);
		ok(mostra.test(com.t), `/${nome}: com o cargo da função, a pessoa usa`, com.t);
		ok(podem.includes('outro') || NEGADO.test((await usar(g, nome, opcoes, pessoas.outro)).t), `/${nome}: quem não tem o cargo continua sem usar`);
		salvarCargosDaFuncao(g.id, funcao, []);
		ok(NEGADO.test((await usar(g, nome, opcoes, pessoas.comum)).t), `/${nome}: sem o cargo, para de usar na hora`);
	}
	// A proteção (e o backup) não pode ser liberada para um cargo
	salvarCargosDaFuncao(g.id, 'protecao', [cargos.vip.id]);
	ok(NEGADO.test((await usar(g, 'backup', { sub: 'status' }, pessoas.comum)).t), '/backup: nem com um cargo escolhido, só o dono e o Administrador');
	salvarCargosDaFuncao(g.id, 'protecao', []);

	// ---------- Todos os subcomandos ----------
	{
		const SUBS: Record<string, [string, any, RegExp][]> = {
			backup: [
				['criar', {}, /Backup do servidor/],
				['status', {}, /Backup do servidor/],
				['historico', {}, /Histórico/],
				['verificar', {}, /Verifica/i],
				['comparar', {}, /Compar/i],
				['configurar', {}, /Configurar|automátic/i],
				['restaurar', {}, /Restaurar/i],
				['restaurar', { versao: 999 }, /a versão 999 não existe mais/i],
			],
			streaming: [
				['listar', { mostrar: 'todas' }, /ST-0001/],
				['buscar', { texto: 'netflix' }, /ST-0001/],
				['buscar', { texto: 'nada com este nome' }, /Não achei nenhuma assinatura/],
				['cliente', { usuario: ana }, /Assinaturas do cliente/],
				['adicionar', { cliente: ana, streaming: 'prod_178693887580184319350851395', dias: 10 }, /Registrei a \*\*ST-0003\*\*/],
				['adicionar', { cliente: ana, streaming: 'inventado' }, /escolha o streaming na lista/i],
				['renovar', { assinatura: 'ST-0003', dias: 5 }, /Renovei/],
				['renovar', { assinatura: 'ST-9999' }, /não achei essa assinatura/i],
				['vencimento', { assinatura: 'ST-0003', data: '31/02/2027' }, /não entendi a data/i],
				['cancelar', { assinatura: 'ST-0003' }, /Cancelei a assinatura/],
			],
			cliente: [
				['perfil', {}, /^\[imagem\]$|não está conectado a nenhuma conta/],
				['consultar', { id: 'torto' }, /Discord ID não parece certo/],
			],
		};
		for (const c of registrados) {
			const subs = (c.options ?? []).filter((o: any) => o.type === 1).map((o: any) => o.name);
			igual([...new Set((SUBS[c.name] ?? []).map(([s]) => s))].sort(), subs.sort(), `/${c.name}: este teste usa todos os subcomandos`);
		}
		for (const [nome, lista] of Object.entries(SUBS)) {
			for (const [sub, opcoes, mostra] of lista) {
				if (`${nome} ${sub}` !== 'cliente perfil') ok(NEGADO.test((await usar(g, nome, { sub, ...opcoes }, pessoas.suporte)).t), `/${nome} ${sub}: o suporte não usa`);
				const { t } = await usar(g, nome, { sub, ...opcoes }, pessoas.adm);
				ok(mostra.test(t), `/${nome} ${sub}: responde o que foi pedido`, t);
			}
		}
	}

	// ---------- Um servidor novo, sem nada configurado ----------
	{
		const novo = criarServidor('830000000000000001', 'Servidor Novo', '830000000000000002', { permissoesReais: true });
		const [chefe, visita] = [['830000000000000002', 'Chefe Novo'], ['830000000000000003', 'Visita']].map(([id, nome]) => {
			usuario(id, nome);
			return membro(novo, id, []);
		});
		for (const p of [chefe, visita]) p.user.client = { user: { id: BOT_ID } };
		for (const [nome, opcoes, podem] of COMANDOS) {
			const aqui = Object.fromEntries(Object.entries(opcoes).map(([k, v]) => [k, v === ana ? visita : v]));
			const doChefe = await usar(novo, nome, aqui, chefe);
			igual(NEGADO.test(doChefe.t), !podem.includes('dona'), `/${nome}: o dono de um servidor novo ${podem.includes('dona') ? 'usa' : 'não usa'}`);
			const daVisita = await usar(novo, nome, aqui, visita);
			igual(NEGADO.test(daVisita.t), !podem.includes('comum'), `/${nome}: quem só visita ${podem.includes('comum') ? 'usa' : 'não usa'}`);
			// Nada do outro servidor aparece aqui
			ok(!/Rei Dos Nitros|Ana Cliente|ST-0001/.test(doChefe.t + daVisita.t), `/${nome}: nada do outro servidor aparece`, doChefe.t);
			ok(!idsDe(doChefe.r.ultimo).some((x: string) => x.includes(g.id)), `/${nome}: nem nos botões`);
		}
	}
});
