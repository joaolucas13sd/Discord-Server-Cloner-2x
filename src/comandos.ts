import { MessageFlags, PermissionFlagsBits, REST, Routes, type APIApplication, type ChatInputCommandInteraction, type Interaction } from 'discord.js';
import * as agendamentos from './agendamentos/comando';
import * as anuncio from './anuncio/comando';
import * as authComando from './auth/comando';
import { tratarComponente as tratarAutorizacao, tratarDm as tratarDmDoAuth } from './auth/migracao/autorizacao';
import { tratarMigracao } from './auth/migracao/painel';
import * as authPainel from './auth/painel';
import * as authPublico from './auth/publico';
import * as avaliacoes from './avaliacoes/painel';
import * as convites from './automacoes/convites';
import * as enviarDm from './automacoes/enviar-dm';
import * as feedbacks from './automacoes/feedbacks';
import * as automacoes from './automacoes/hub';
import * as lock from './automacoes/lock';
import * as backupComando from './backup/comando';
import * as backup from './backup/painel';
import * as boasVindas from './boas-vindas/comando';
import * as compras from './compras/painel';
import * as customizar from './customizar/comando';
import * as dm from './dm/comando';
import { tratarConversaDoCodigo } from './emails/conversa';
import { icone } from './emojis';
import * as emails from './emails/painel';
import { tratarEntrega } from './emails/entrega';
import { tratarFormulario } from './emails/formulario';
import { tratarAviso } from './encomendas/canal';
import * as encomendas from './encomendas/painel';
import * as clientesCargo from './clientes/cargo-comando';
import * as clientesConsulta from './clientes/consulta';
import * as clientesPainel from './clientes/painel';
import * as filasJuntas from './filas/acompanhar';
import * as entreguesComando from './entregues/comando';
import * as entregues from './entregues/painel';
import { comandoDaFila } from './filas/comando';
import * as filas from './filas/painel';
import { FILAS } from './filas/todas';
import * as kiroComando from './kiro/comando';
import * as kiroConversa from './kiro/conversa';
import * as kiroPainel from './kiro/painel';
import * as identificacaoFluxo from './identificacao/fluxo';
import * as identificacaoPainel from './identificacao/painel';
import { tratarDm as tratarDmDaPosVenda } from './posvenda/botoes';
import * as posVendaPainel from './posvenda/painel';
import * as inscricoes from './restock/inscricoes-botoes';
import * as restockPainel from './restock/painel';
import { tratarComponente as tratarSolicitacao } from './solicitacoes/cliques';
import * as solicitacoes from './solicitacoes/painel';
import * as pedidosPainel from './pedidos/painel';
import * as pedidosPedido from './pedidos/pedido';
import * as pedidosTicket from './pedidos/ticket';
import * as premiosPagamentos from './premios/pagamentos';
import * as premios from './premios/painel';
import * as entregas from './entregas/comando';
import * as estoque from './estoque/comando';
import * as leiloes from './leilao/comando';
import * as atualizacoes from './loja/atualizacoes-painel';
import * as divulgacao from './loja/divulgacao-painel';
import * as jogosNoTempo from './loja/jogos-tempo-painel';
import * as produtos from './loja/painel';
import { comoAutor } from './logs/autor';
import { registrarNegado } from './logs/negado';
import * as logs from './logs/painel';
import { COR_DO_LOG, registrarEvento } from './logs/registrar';
import { declararInventario } from './olho/inventario';
import * as olho from './olho/painel';
import { anotarUso } from './olho/sinais';
import * as painel from './painel/comando';
import { FUNCOES, funcoesLiberadas, painelSemPermissao, podeUsar, type Funcao } from './permissoes';
import * as pontosCliente from './pontos/cliente';
import * as pontosPainel from './pontos/painel';
import * as antiraid from './protecao/antiraid';
import * as protecao from './protecao/hub';
import * as moderacao from './protecao/moderacao';
import * as sorteios from './sorteios/comando';
import * as sorteioDiario from './sorteios/diario-painel';
import { tratarDm as tratarDmDaProva } from './sorteios/validacao-dm';
import * as validacaoDosSorteios from './sorteios/validacao-painel';
import * as esgotados from './esgotados/painel';
import * as presentes from './presentes/painel';
import * as afiliados from './afiliados/painel';
import * as saques from './afiliados/saques-painel';
import { tratarDmDeAfiliado } from './afiliados/perfil';
import * as niveisComandos from './niveis/comandos';
import * as niveis from './niveis/painel';
import { tratarDmDoNivel } from './niveis/perfil';
import * as robux from './robux/painel';
import { tratarDmDeStreaming } from './streamings/avisos';
import * as streaming from './streamings/comando';
import * as streamingsPainel from './streamings/painel';
import * as tema from './tema/painel';
import * as tickets from './tickets/comando';
import * as fecharTodos from './tickets/fechar-todos';
import * as vendasCliente from './vendas/cliente';
import * as vendas from './vendas/painel';
import { modulosDeclarados } from './registro/registro';
import { emArea, type Contexto } from './util/acompanhar';
import { interacaoPerdida } from './util/discord';
import { FLAGS_PAINEL_NOVO, type Interacao } from './util/ui';
import { explicarErro } from './util/validacao';

/** /nitro, /decoracoes e /impulsos. */
const comandosDasFilas = FILAS.map(comandoDaFila);
/** Todos os comandos de barra do bot. */
const comandos = [painel, authPublico, authComando, kiroComando, anuncio, boasVindas, agendamentos, dm, entregas, entreguesComando, niveisComandos.perfil, niveisComandos.perfilDeAfiliado, niveisComandos.cliente, clientesCargo, streaming, ...comandosDasFilas, fecharTodos, backupComando, ...pontosCliente.comandosDosPontos];

/** Quem trata os botões, menus e formulários (cada um olha o começo do customId). */
const modulos: { tratarComponente(i: Interacao): Promise<boolean> }[] = [
	painel,
	logs,
	tema,
	anuncio,
	agendamentos,
	boasVindas,
	dm,
	sorteios,
	sorteioDiario,
	validacaoDosSorteios,
	leiloes,
	estoque,
	produtos,
	atualizacoes,
	divulgacao,
	jogosNoTempo,
	compras,
	avaliacoes,
	vendas,
	vendasCliente,
	automacoes,
	lock,
	feedbacks,
	convites,
	enviarDm,
	protecao,
	moderacao,
	antiraid,
	backup,
	customizar,
	tickets,
	fecharTodos,
	pontosPainel,
	pontosCliente,
	emails,
	{ tratarComponente: tratarConversaDoCodigo },
	{ tratarComponente: tratarFormulario },
	{ tratarComponente: tratarEntrega },
	encomendas,
	{ tratarComponente: tratarAviso },
	premios,
	premiosPagamentos,
	identificacaoFluxo,
	identificacaoPainel,
	restockPainel,
	inscricoes,
	posVendaPainel,
	streamingsPainel,
	presentes,
	esgotados,
	robux,
	afiliados,
	saques,
	niveis,
	entregues,
	filas,
	filasJuntas,
	olho,
	kiroPainel,
	kiroConversa,
	authPainel,
	authPublico,
	{ tratarComponente: tratarAutorizacao },
	clientesPainel,
	clientesConsulta,
	clientesCargo,
	solicitacoes,
	{ tratarComponente: tratarSolicitacao },
	pedidosPainel,
	pedidosPedido,
	pedidosTicket,
	entregas,
];

/**
 * Quem pode usar cada painel, pelo começo do customId. Todo começo usado por um módulo precisa estar aqui: o que
 * não estiver é tratado como botão antigo, e ninguém usa.
 * - uma lista de funções: basta poder usar uma delas;
 * - 'qualquer': quem pode usar pelo menos uma função do bot;
 * - 'publico': qualquer pessoa. Se o botão mexe em algo da equipe ou de outra pessoa, o módulo confere quem clicou.
 */
const PERMISSAO_POR_PREFIXO: Record<string, readonly Funcao[] | 'qualquer' | 'publico'> = {
	painel: 'qualquer',
	cfg: ['configuracoes'],
	log: ['configuracoes'],
	tema: ['configuracoes'],
	anu: ['anuncios'],
	ag: ['automaticas'],
	bv: ['boas_vindas'],
	dm: ['dm'],
	srt: ['sorteios'],
	srtd: ['sorteios'],
	lei: ['leiloes'],
	est: ['estoque'],
	estlog: ['estoque'],
	prod: ['produtos'],
	atu: ['produtos'],
	div: ['produtos'],
	jgt: ['produtos'],
	cmp: ['produtos'],
	avs: ['produtos'],
	vnd: ['produtos'],
	auto: ['automaticas', 'automacoes'],
	lock: ['automacoes'],
	fb: ['automacoes'],
	conv: ['automacoes'],
	edm: ['automacoes'],
	prot: ['protecao'],
	mod: ['protecao'],
	raid: ['protecao'],
	bkp: ['protecao'],
	cust: ['customizar'],
	tkc: ['tickets'],
	iac: ['tickets'],
	kpa: ['pontos'],
	eml: ['emails'],
	enc: ['encomendas'],
	prm: ['premios'],
	plj: ['pedidos'],
	idc: ['identificacao'],
	rdn: ['identificacao'],
	rst: ['restock'],
	pve: ['posvenda'],
	pvf: ['posvenda'],
	stm: ['streamings'],
	prs: ['presentes'],
	esg: ['esgotados'],
	rbx: ['robux'],
	afl: ['afiliados'],
	saq: ['saques'],
	niv: ['niveis'],
	nitro: ['nitro'],
	decoracoes: ['decoracoes'],
	impulsos: ['impulsos'],
	odd: ['olho'],
	kia: ['kiro'],
	auth: ['auth'],
	slc: ['solicitacoes'],
	// As mensagens dos canais: sorteios, leilões, pedir estoque, posts da loja e vitrine das vendas
	sorteio: 'publico',
	// A validação dos ganhadores (confere se é da administração e, para decidir, se é o administrador principal)
	srtv: 'publico',
	// (o dou-lhe e as configurações do leilão conferem a equipe)
	leilao: 'publico',
	estoque: 'publico',
	loja: 'publico',
	vndc: 'publico',
	// Tickets: o que é da equipe confere quem atende o ticket
	tkt: 'publico',
	// Kiro Points: a loja pública e os botões dos resgates (que conferem a equipe)
	kp: 'publico',
	kpr: 'publico',
	// E-mails: os botões do cliente no ticket (conferem de quem é o ticket)
	cod: 'publico',
	// Encomendas: os botões do aviso no canal (conferem a equipe)
	ens: 'publico',
	// Prêmios: pagamentos e entregas, também no aviso do canal (conferem a função)
	prp: 'publico',
	// Pedidos do site: os pedidos, no canal e no ticket (conferem o cargo), e o que é do cliente no ticket
	plp: 'publico',
	plt: 'publico',
	// Sistema de Compras: o cartão no ticket (confere quem clicou)
	idt: 'publico',
	// A confirmação do /close_all_tickets (confere se é administrador)
	tkf: 'publico',
	// A consulta de um cliente do site (confere quem clicou e de quem é o ticket)
	cli: 'publico',
	// O cargo de cliente (confere se é administrador)
	cgc: 'publico',
	slt: 'publico',
	// Os botões das entregas e dos pedidos de avaliação, na DM (conferem de quem é o pedido)
	pvdm: 'publico',
	// O botão do aviso de vencimento, na DM (confere de quem é a assinatura)
	stdm: 'publico',
	// Os botões do aviso de inscrição na lista de espera (conferem se é administrador)
	lde: 'publico',
	// /entregar (confere quem o dono do bot liberou)
	etg: 'publico',
	// A conversa com o Kiro: as respostas, as confirmações e a memória (conferem de quem são)
	kib: 'publico',
	// O painel de verificação nos canais e a tela da própria conta (cada um só mexe na sua)
	verif: 'publico',
	// O convite do servidor reserva e a autorização, na DM (conferem de quem são)
	autdm: 'publico',
	// Filas de entrega: os botões do canal do pedido, a fila e a tela que mostra todas (conferem se é entregador)
	ntr: 'publico',
	dcr: 'publico',
	ipl: 'publico',
	filas: 'publico',
	// Central de entregas: os ajustes são dos administradores, e o resto é dos entregadores (confere a cada clique)
	ent: 'publico',
	// A migração de emergência, no servidor principal, no reserva ou na DM (confere a cada clique quem é a pessoa)
	mig: 'publico',
};

const prefixoDe = (customId: string) => customId.split(':')[0];
const permissaoDoBotao = (customId: string) => (Object.hasOwn(PERMISSAO_POR_PREFIXO, prefixoDe(customId)) ? PERMISSAO_POR_PREFIXO[prefixoDe(customId)] : undefined);

/** Os começos de customId sem permissão declarada que já apareceram no console. */
const semPermissaoDeclarada = new Set<string>();

/** Algum módulo usa esse botão? (não = ele é de uma versão antiga do bot, ou falta declarar a permissão dele) */
function conhecido(customId: string): boolean {
	if (permissaoDoBotao(customId)) return true;
	const prefixo = prefixoDe(customId).slice(0, 40);
	if (!semPermissaoDeclarada.has(prefixo) && semPermissaoDeclarada.size < 100) {
		semPermissaoDeclarada.add(prefixo);
		console.warn(`Botão "${prefixo}:" sem permissão em src/comandos.ts: respondi que ele é de um painel antigo.`);
	}
	return false;
}

/** A função que falta para usar esse customId, ou null se a pessoa pode usar. */
export function funcaoQueFalta(i: Interacao): Funcao | 'painel' | null {
	const exigidas = permissaoDoBotao(i.customId);
	if (!exigidas || exigidas === 'publico') return null;
	if (exigidas === 'qualquer') return funcoesLiberadas(i.member, i.memberPermissions).length ? null : 'painel';
	return exigidas.some((f) => podeUsar(i.member, f, i.memberPermissions)) ? null : exigidas[0];
}

/** "/painel, /anúncio, /boas_vindas, /mensagens_automáticas e /dm" */
export function nomesDosComandos() {
	const nomes = comandos.map((c) => `/${c.data.name}`);
	return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes.join('');
}

/** Os únicos comandos que aparecem para todo mundo. */
const COMANDOS_DE_TODOS = new Set([niveisComandos.perfil.data.name, niveisComandos.perfilDeAfiliado.data.name]);

/**
 * O que o Discord recebe. Fora os de todos, cada comando só aparece para quem tem a permissão Administrador. O dono do
 * servidor pode abrir uma exceção para um cargo em Configurações do servidor → Integrações: por isso cada comando
 * continua conferindo quem usou.
 */
export const comandosJSON = () => comandos.map((c) => ({ ...c.data.toJSON(), default_member_permissions: COMANDOS_DE_TODOS.has(c.data.name) ? null : String(PermissionFlagsBits.Administrator) }));

declararInventario({ comandos: () => comandos.map((c) => c.data.name), botoes: () => Object.keys(PERMISSAO_POR_PREFIXO) });

/**
 * Registra os comandos no Discord. Com GUILD_ID eles aparecem na hora naquele servidor;
 * sem ele, valem para todos os servidores do bot (pode levar alguns minutos).
 */
export async function registrarComandos(token: string, guildId = process.env.GUILD_ID?.trim()) {
	const rest = new REST().setToken(token);
	const app = (await rest.get(Routes.currentApplication())) as APIApplication;
	const rota = guildId ? Routes.applicationGuildCommands(app.id, guildId) : Routes.applicationCommands(app.id);
	await rest.put(rota, { body: comandosJSON() });
	return { app, onde: guildId ? `no servidor ${guildId}` : 'em todos os servidores' };
}

function registrarComando(i: ChatInputCommandInteraction<'cached'>) {
	const dosClientes = [kiroComando, authPublico, niveisComandos.perfil, niveisComandos.perfilDeAfiliado, ...pontosCliente.comandosDosPontos].some((c) => c.data.name === i.commandName) || (i.commandName === 'cliente' && i.options.getSubcommand() === 'perfil');
	void registrarEvento(i.guild, dosClientes ? 'comandos.clientes' : 'comandos.equipe', { pessoa: i.user, linhas: [['Comando', `\`/${[i.commandName, i.options.getSubcommand(false)].filter(Boolean).join(' ')}\``], ['Canal', i.channelId && `<#${i.channelId}>`]] });
}

/** O módulo dos botões que ficam nos canais e na DM. Os dos painéis saem do `abrir` de cada módulo. */
const MODULO_DO_PREFIXO: Record<string, string> = {
	sorteio: 'sorteios', srtdm: 'sorteios', srt: 'sorteios', srtd: 'sorteios', srtv: 'sorteios', srtvdm: 'sorteios', leilao: 'leiloes', lei: 'leiloes', estoque: 'estoque', est: 'estoque', loja: 'posts', vndc: 'vendas',
	tkt: 'tickets', tktdm: 'tickets', tkc: 'tickets', tkf: 'tickets', kp: 'pontos', kpr: 'pontos', kpa: 'pontos', cod: 'emails', ens: 'encomendas', prp: 'premios', plp: 'pedidos', plt: 'pedidos',
	idt: 'identificacao', cli: 'clientes', cgc: 'clientes', slt: 'solicitacoes', pvdm: 'entregas_dm', stdm: 'streamings', afdm: 'afiliados', saq: 'afiliados', nvdm: 'niveis', lde: 'restock', ntr: 'nitro', dcr: 'decoracoes', ipl: 'impulsos', etg: 'entregas', ent: 'entregues', kib: 'kiro', verif: 'auth', autdm: 'auth', mig: 'auth', fbdm: 'feedbacks', anu: 'anuncios', bv: 'boas_vindas', dm: 'dm',
};
const MODULO_DO_COMANDO: Record<string, string> = { entregas: 'entregues', auth: 'auth', verificar: 'auth', kiro: 'kiro', entregar: 'entregas', cliente: 'clientes', perfil: 'niveis', perfil_afiliado: 'afiliados', cargo_cliente: 'clientes', streaming: 'streamings', nitro: 'nitro', decoracoes: 'decoracoes', impulsos: 'impulsos', dm: 'dm', close_all_tickets: 'tickets', backup: 'backup', loja: 'pontos', extrato: 'pontos', ranking: 'pontos' };

/** O que a pessoa usou, sem nenhum ID: "/painel" ou "tkt:fechar". */
function usoDaInteracao(i: Interaction): { chave: string; contexto: Contexto } {
	if ('commandName' in i) return { chave: `/${i.commandName}`, contexto: { tipo: 'interacao', area: `Comando /${i.commandName}`, modulo: MODULO_DO_COMANDO[i.commandName] } };
	const [prefixo, acao = ''] = i.customId.split(':');
	const chave = /^[a-z_-]{1,24}$/i.test(acao) ? `${prefixo}:${acao}` : prefixo;
	const id = MODULO_DO_PREFIXO[prefixo];
	const modulo = modulosDeclarados().find((m) => (id ? m.id === id : m.abrir?.split(':')[0] === prefixo && prefixo !== 'painel'));
	return { chave, contexto: { tipo: 'interacao', area: `${modulo?.nome ?? 'Painel'}: ${i.isModalSubmit() ? 'formulário' : i.isButton() ? 'botão' : 'menu'} "${chave}"`, modulo: modulo?.id } };
}

/** Tudo o que a interação salvar aparece nos registros como feito por essa pessoa, e os erros contam para o que ela usou. */
export function tratarInteracao(i: Interaction): Promise<void> {
	const { chave, contexto } = usoDaInteracao(i);
	return emArea(contexto, () => comoAutor(i.user.id, async () => anotarUso(chave, contexto, await tratar(i))));
}

/** Devolve o que deu errado (nada = deu certo). */
async function tratar(i: Interaction): Promise<{ erro?: unknown; demorou?: string } | undefined> {
	try {
		// Os botões "Apagar feedback" e "Manter" chegam na DM dos administradores, fora do servidor
		if (i.isButton() && i.customId.startsWith('fbdm:')) {
			await feedbacks.tratarBotaoDm(i);
			return;
		}
		// A pergunta do fim da rodada do sorteio diário também chega na DM
		if ((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith('srtdm:')) {
			await sorteioDiario.tratarDm(i);
			return;
		}
		// O ganhador de mais de um sorteio diz de qual é a imagem que mandou
		if ((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith('srtvdm:')) {
			await tratarDmDaProva(i);
			return;
		}
		// A avaliação do atendimento (nota e comentário) chega na DM de quem abriu o ticket
		if ((i.isButton() || i.isModalSubmit()) && i.customId.startsWith('tktdm:')) {
			await tickets.tratarDm(i);
			return;
		}
		// Os botões das entregas e dos pedidos de avaliação ficam na DM do cliente (conferem de quem é o pedido)
		if (i.isButton() && i.customId.startsWith('pvdm:')) {
			await tratarDmDaPosVenda(i);
			return;
		}
		// O botão do aviso de vencimento também fica na DM
		if (i.isButton() && i.customId.startsWith('stdm:')) {
			await tratarDmDeStreaming(i);
			return;
		}
		// O VER PERFIL do afiliado: mostra só os números de quem clicou
		if (i.isButton() && i.customId.startsWith('afdm:')) {
			await tratarDmDeAfiliado(i);
			return;
		}
		// O VER MEU PERFIL do novo nível: o mesmo, para o cliente
		if (i.isButton() && i.customId.startsWith('nvdm:')) {
			await tratarDmDoNivel(i);
			return;
		}
		// O convite do servidor reserva: funciona mesmo que a pessoa não tenha mais nenhum servidor em comum comigo
		if (i.isButton() && i.customId.startsWith('autdm:')) {
			await tratarDmDoAuth(i);
			return;
		}
		// Quem comanda a migração usa o mesmo painel em um servidor e na DM, para quando o servidor principal não existe mais
		if ((i.isButton() || i.isStringSelectMenu() || i.isUserSelectMenu() || i.isModalSubmit()) && i.customId.startsWith('mig:')) {
			if ((await tratarMigracao(i)) && i.inCachedGuild()) registrarNegado(i, 'a migração de emergência');
			return;
		}
		if (!i.inCachedGuild()) return;

		// A lista que aparece enquanto a pessoa escreve
		if (i.isAutocomplete()) {
			for (const c of [entregas, streaming, ...comandosDasFilas]) if (i.commandName === c.data.name) await c.autocompletar(i);
			return;
		}
		if (i.isChatInputCommand()) {
			const comando = comandos.find((c) => c.data.name === i.commandName);
			if (!comando) return;
			// As permissões são conferidas aqui (e não no Discord) para o Cargo de Administrador valer
			if (comando.funcao && !podeUsar(i.member, comando.funcao, i.memberPermissions)) {
				registrarNegado(i, `\`/${i.commandName}\``);
				await i.reply({ ...painelSemPermissao(comando.funcao), flags: FLAGS_PAINEL_NOVO });
				return;
			}
			if (comando === painel && !funcoesLiberadas(i.member, i.memberPermissions).length) registrarNegado(i, '`/painel`');
			else registrarComando(i);
			await comando.executar(i);
			return;
		}

		if (
			i.isButton() ||
			i.isStringSelectMenu() ||
			i.isChannelSelectMenu() ||
			i.isRoleSelectMenu() ||
			i.isUserSelectMenu() ||
			i.isModalSubmit()
		) {
			const falta = funcaoQueFalta(i);
			if (falta) {
				registrarNegado(i, falta === 'painel' ? 'o painel de controle' : FUNCOES[falta].nome);
				await i.reply({ ...painelSemPermissao(falta === 'painel' ? undefined : falta), flags: FLAGS_PAINEL_NOVO });
				return;
			}
			if (conhecido(i.customId)) for (const m of modulos) if (await m.tratarComponente(i)) return;
			// Ninguém conhece mais esse botão (painel aberto antes de uma atualização): sem resposta, o Discord só diria "falhou"
			if (!i.replied && !i.deferred) {
				await i.reply({ content: `${icone('aviso')} Esse botão é de um painel antigo. Abra o painel de novo.`, flags: MessageFlags.Ephemeral });
			}
		}
	} catch (e) {
		const perdida = interacaoPerdida(e, i.applicationId);
		if (perdida) {
			// Não há mais como responder, e não é um defeito para a equipe olhar
			console.warn(`Não deu para responder ${i.isCommand() || i.isAutocomplete() ? `/${i.commandName}` : prefixoDe(i.customId)}: ${perdida}.`);
			return { demorou: perdida };
		}
		console.error('Erro ao processar interação:', e);
		if (i.inCachedGuild()) {
			// Só o começo do customId: o resto pode ter IDs que não dizem nada a quem lê
			const oQue = i.isCommand() || i.isAutocomplete() ? `\`/${i.commandName}\`` : `\`${i.customId.split(':').slice(0, 2).join(':')}\``;
			void registrarEvento(i.guild, 'bot.erro', { cor: COR_DO_LOG.ruim, pessoa: i.user, linhas: [['Estava usando', oQue], ['Erro', explicarErro(e)]] });
		}
		if (!i.isRepliable()) return { erro: e };
		const content = `${icone('aviso')} Algo deu errado. Tente de novo.`;
		await (i.deferred || i.replied
			? i.followUp({ content, flags: MessageFlags.Ephemeral })
			: i.reply({ content, flags: MessageFlags.Ephemeral })
		).catch(() => {});
		return { erro: e };
	}
	return undefined;
}
