import { ButtonStyle, ModalBuilder, type Guild, type ModalSubmitInteraction, type TextChannel } from 'discord.js';
import { painelDoCliente } from '../clientes/consulta';
import { integracaoAqui, lerIntegracao } from '../clientes/dados';
import { ErroDoSite, buscarFicha, situacaoDoPedido, type Ficha } from '../clientes/api';
import { ErroDoEmail } from '../emails/provedores/comum';
import { icone } from '../emojis';
import { canalDaEntrega } from '../filas/donos';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { conteudoDaEntrega } from '../entregas/conteudo';
import { ErroDaLoja, buscarComprasPorEmail, buscarConteudoEntregue, buscarLoja, lojaConfigurada } from '../loja/ereemby';
import { compraEscolhida } from '../solicitacoes/caso';
import { atualizarAbertura, estaFechando, mudarTicket } from '../tickets/atendimento';
import { acharOpcao, acharPainel, numeroDoTicket, slug, ticketDoCanal, verTickets, type DadosTickets, type Ticket } from '../tickets/dados';
import { agendarRespostaDaIa } from '../tickets/eventos';
import { ehAdminDoBot } from '../permissoes';
import { renomearCanal } from '../util/canal-privado';
import { linkDoCanal, sumiu } from '../util/discord';
import { ruim } from '../util/texto';
import { comTrava } from '../util/trava';
import { FLAGS_PAINEL_NOVO, botao, campo, canalDeTexto, container, encurtar, linha, painel, rotulo, separador, texto, trecho, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { blocosDoPedido, montarCartao, preencher, type ParaOCartao } from './cartao';
import { cadastrarEmail, emailCadastrado, lerConfig, mudarAndamento, naLista, naListaDoSite, podeConsultar, verAndamento, type Andamento, type CompraNaLista } from './dados';
import { abrirEntregas, ligarDoTicket } from './entrega';
import { SERVICOS_DE_ENVIO, enviarEmail, envioDeEmail, textoDoCodigo } from './envio';
import { ID_IDT } from './ids';
import { carregarCompra, preco, temConteudo, type SituacaoDaCompra } from './pedido';
import { VALE_POR, conferirCodigo, criarCodigo, emailPendente, esquecerCodigo, lerEmail, mascararEmail, problemaParaPedir } from './verificacao';

/**
 * O caminho do cliente no ticket: informar o e-mail → digitar o código → escolher a compra. O e-mail confirmado fica
 * cadastrado, e nos próximos tickets ele já começa escolhendo a compra. Só mostro as compras
 * depois do código (ou do Discord ligado na loja, se a equipe deixar), e não digo se um e-mail tem compras
 * antes disso. Nada aqui fecha ou trava o ticket: em qualquer passo dá para tentar de novo ou seguir sem a compra.
 */

const simples = (t: string): Painel => painel(container([texto(t)]));
/** A resposta do formulário com a compra: aparece no começo do ticket, no transcript e para a IA. */
const RESPOSTA = 'Compra';

/** A falha da última consulta ou do último envio, para o Diagnóstico. */
const falhas = new Map<string, { em: number; motivo: string }>();
export const falhaDaIdentificacao = (guildId: string) => falhas.get(guildId) ?? null;
export const semFalha = (guildId: string) => void falhas.delete(guildId);

export function motivoDaFalha(e: unknown): string {
	if (e instanceof ErroDaLoja || e instanceof ErroDoEmail || e instanceof ErroDoSite) return e.message;
	console.error('Sistema de Compras: erro inesperado:', e instanceof Error ? e.message : String(e));
	return 'erro inesperado';
}
/** A equipe fica sabendo do motivo; o cliente só vê que não deu. */
function registrarFalha(guild: Guild, canalId: string, oQue: string, motivo: string) {
	falhas.set(guild.id, { em: Date.now(), motivo: `${oQue}: ${motivo}` });
	void registrarEvento(guild, 'identificacao.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', oQue], ['Ticket', `<#${canalId}>`], ['Motivo', escrito(motivo, 300)]] });
}

const opcaoDo = (guildId: string, t: Pick<Ticket, 'painelId' | 'opcaoId'>) => {
	const d = verTickets(guildId) as DadosTickets | undefined;
	return acharOpcao(d && acharPainel(d, t.painelId), t.opcaoId);
};

// ---------- O cartão ----------

/** Dá para achar as compras pelo e-mail? Precisa da loja, e de como confirmar que o e-mail é da pessoa. */
const podePeloEmail = (guildId: string) => lojaConfigurada() && (!!envioDeEmail() || lerConfig(guildId).discordVale);

type DoCartao = Omit<ParaOCartao, 'donoId' | 'codigo' | 'cadastrado' | 'entrega' | 'paginaDeConexao' | 'peloEmail'>;
/** Mostra a etapa de agora: no mesmo cartão, ou num novo no fim da conversa. Uma troca por vez em cada ticket. */
function publicar(guild: Guild, canalId: string, x: DoCartao = {}, novo = false): Promise<void> {
	return comTrava(`identificacao:${canalId}`, async () => {
		// Antes do cartão: ele mostra o canal da entrega, e o cliente já precisa conseguir abrir
		await ligarDoTicket(guild, canalId);
		const t = ticketDoCanal(guild.id, canalId);
		const a = verAndamento(guild.id, canalId);
		const canal = canalDeTexto(guild, canalId);
		if (!t || !a || !canal || estaFechando(canalId)) return;
		const pendente = a.etapa === 'codigo' ? emailPendente(canalId, t.donoId) : null;
		const cadastrado = emailCadastrado(guild.id, t.donoId);
		const entrega = a.escolhida ? canalDaEntrega(guild.id, a.escolhida.pedido, t.donoId) : null;
		const cartao = montarCartao(a, lerConfig(guild.id), { ...x, donoId: t.donoId, paginaDeConexao: lerIntegracao().paginaDeConexao, peloEmail: podePeloEmail(guild.id), ...(cadastrado ? { cadastrado: mascararEmail(cadastrado) } : {}), entrega: entrega ? { canal: entrega, link: linkDoCanal(guild.id, entrega) } : null, ...(pendente ? { codigo: { email: mascararEmail(pendente.email), venceEm: pendente.venceEm } } : {}) }, novo && a.etapa !== 'email' && a.etapa !== 'conectar');
		if (a.mensagemId && !novo) {
			try {
				return void (await canal.messages.edit(a.mensagemId, cartao));
			} catch (e) {
				// Apagaram o cartão: mando outro
				if (!sumiu(e)) throw e;
			}
		}
		const antigo = a.mensagemId;
		const { id } = await canal.send(cartao);
		mudarAndamento(guild.id, canalId, (y) => void (y.mensagemId = id));
		if (antigo) await canal.messages.delete(antigo).catch(() => {});
	}).catch((e) => console.warn(`Sistema de Compras: não consegui mostrar o cartão no ticket ${canalId}:`, explicarErro(e)));
}

const irPara = (guild: Guild, canalId: string, etapa: Andamento['etapa'], x: DoCartao = {}, novo = false) => {
	mudarAndamento(guild.id, canalId, (a) => void (a.etapa = etapa));
	return publicar(guild, canalId, x, novo);
};

/**
 * Põe o cartão no ticket que acabou de abrir. `email`: o que a pessoa escreveu no formulário ('' = não é sobre
 * uma compra; null = o formulário não perguntou: uso o cadastrado, se houver). Nunca lança: o ticket já está aberto e funciona sem isto.
 */
export async function iniciarIdentificacao(guild: Guild, canalId: string, email: string | null): Promise<void> {
	try {
		const t = ticketDoCanal(guild.id, canalId);
		if (!t) return;
		if (email) await pedirCodigo(guild, canalId, t.donoId, email);
		else if (email === null) await comecar(guild, canalId, t.donoId);
		else await irPara(guild, canalId, 'fora');
	} catch (e) {
		registrarFalha(guild, canalId, 'não consegui começar a identificação da compra', motivoDaFalha(e));
	}
}

// ---------- O Discord ligado à conta do site ----------

const registrarIdentificacao = (guild: Guild, evento: 'identificado' | 'sem_vinculo', canalId: string, donoId: string, linhas: [string, string | number][] = []) =>
	void registrarEvento(guild, `clientes.${evento}`, { cor: evento === 'identificado' ? COR_DO_LOG.bom : COR_DO_LOG.atencao, linhas: [['Cliente', `<@${donoId}> (\`${donoId}\`)`], ['Ticket', `<#${canalId}>`], ...linhas] });

/**
 * As compras de quem abriu o ticket: primeiro pela conta do site ligada ao Discord, depois pelo e-mail cadastrado. Com a
 * API do site fora, segue o que a equipe escolheu, sem travar o ticket. `fresco`: a pessoa acabou de conectar.
 */
async function comecar(guild: Guild, canalId: string, donoId: string, fresco = false): Promise<void> {
	if (!integracaoAqui(guild.id)) return usarCadastrado(guild, canalId, donoId);
	// Quem clicou em "Já conectei" já foi atendido pela IA ao abrir o ticket
	const seguir = () => (fresco ? undefined : chamarIa(guild, canalId));
	let f: Ficha;
	try {
		f = await buscarFicha(guild, donoId, { fresco });
	} catch (e) {
		// A API já contou a falha dela nos registros
		if (!(e instanceof ErroDoSite)) throw e;
		if (lerIntegracao().semApi === 'equipe') {
			await irPara(guild, canalId, 'fora', { aviso: 'não consegui consultar as suas compras no site agora. A equipe ajuda por aqui' });
			return seguir();
		}
		if ((emailCadastrado(guild.id, donoId) && lojaConfigurada()) || podePeloEmail(guild.id)) return usarCadastrado(guild, canalId, donoId, true);
		await irPara(guild, canalId, 'conectar', { aviso: 'não consegui consultar o site agora. Tente de novo daqui a pouco ou explique o que precisa: a equipe ajuda por aqui' });
		return seguir();
	}
	if (!f.cliente) {
		registrarIdentificacao(guild, 'sem_vinculo', canalId, donoId);
		// Quem já confirmou o e-mail num ticket anterior continua sem precisar de mais nada
		if (!fresco && emailCadastrado(guild.id, donoId) && lojaConfigurada()) return usarCadastrado(guild, canalId, donoId);
		await irPara(guild, canalId, 'conectar', fresco ? { aviso: 'ainda não achei uma conta do site ligada a este Discord. Confira se entrou no site com a sua conta e conectou este mesmo Discord' } : {});
		return seguir();
	}
	const compras = naListaDoSite(f.pedidos);
	const pendentes = f.pedidos.filter((p) => situacaoDoPedido(p) === 'pendente').length;
	registrarIdentificacao(guild, 'identificado', canalId, donoId, [['Pedidos', f.pedidos.length], ['Sem entrega', pendentes], ...(f.velha ? [['Dados', 'de uma consulta anterior: a API não respondeu'] as [string, string]] : [])]);
	if (!compras.length) {
		if (podePeloEmail(guild.id)) await irPara(guild, canalId, 'email', { aviso: 'a sua conta do site está conectada, mas não achei compras nela. Se a compra foi com outro e-mail, informe ele aqui' });
		else await irPara(guild, canalId, 'fora', { aviso: 'a sua conta do site está conectada, mas não achei compras nela' });
		return seguir();
	}
	esquecerCodigo(canalId);
	mudarAndamento(guild.id, canalId, (a) => {
		a.compras = compras;
		a.pagina = 0;
		a.peloDiscord = true;
	});
	await irPara(guild, canalId, 'escolher', f.velha ? { aviso: 'o site não respondeu agora: estas são as compras da última consulta. Ao escolher uma, confiro de novo' } : {});
}

// ---------- E-mail e código ----------

/** Mostra as compras do e-mail que a pessoa já confirmou, sem perguntar de novo. Sem cadastro, pede o e-mail. */
async function usarCadastrado(guild: Guild, canalId: string, donoId: string, siteFora = false): Promise<void> {
	const email = emailCadastrado(guild.id, donoId);
	if (!email) {
		await irPara(guild, canalId, 'email', siteFora ? { aviso: 'não consegui reconhecer a sua conta do site agora. Informe o e-mail da compra ou explique o que precisa: a equipe ajuda por aqui' } : {});
		if (integracaoAqui(guild.id)) chamarIa(guild, canalId);
		return;
	}
	let compras: CompraNaLista[];
	try {
		compras = naLista(await buscarComprasPorEmail(email));
	} catch (e) {
		registrarFalha(guild, canalId, 'não consegui consultar as compras no site', motivoDaFalha(e));
		return irPara(guild, canalId, 'email', { aviso: 'não consegui consultar o site agora. Tente de novo daqui a pouco ou continue sem a compra: a equipe ajuda por aqui' });
	}
	falhas.delete(guild.id);
	esquecerCodigo(canalId);
	if (!compras.length) return irPara(guild, canalId, 'email', { aviso: 'não achei compras nesse e-mail. Mude o e-mail cadastrado ou continue sem a compra: a equipe ajuda por aqui' });
	return confirmar(guild, canalId, compras, 'o cadastro de um ticket anterior', false);
}

async function mandarCodigo(guild: Guild, canalId: string, email: string, codigo: string) {
	const envio = envioDeEmail();
	try {
		if (!envio) throw new ErroDoEmail('o serviço de envio foi desconectado', 'aplicativo');
		const loja = await buscarLoja().then(
			(l) => l.name,
			() => envio.nome,
		);
		const m = textoDoCodigo(loja, codigo, VALE_POR / 60_000);
		await enviarEmail(envio, email, m.assunto, m.puro, m.html);
		void registrarEvento(guild, 'identificacao.codigo', { linhas: [['O que aconteceu', 'código enviado'], ['Ticket', `<#${canalId}>`], ['E-mail', escrito(mascararEmail(email))], ['Por', SERVICOS_DE_ENVIO[envio.servico].nome]] });
	} catch (e) {
		registrarFalha(guild, canalId, 'não consegui enviar o código por e-mail', motivoDaFalha(e));
		// Só volta se a pessoa ainda está esperando este código
		if (emailPendente(canalId)?.email !== email) return;
		esquecerCodigo(canalId);
		await irPara(guild, canalId, 'email', { aviso: 'não consegui enviar o código agora. Tente de novo daqui a pouco ou continue sem a compra: a equipe ajuda por aqui' });
	}
}

/** Procura as compras do e-mail e manda o código. Devolve o motivo quando a pessoa precisa esperar (e nada mudou). */
async function pedirCodigo(guild: Guild, canalId: string, donoId: string, email: string): Promise<string | null> {
	const { discordVale } = lerConfig(guild.id);
	const envio = envioDeEmail();
	if (!envio && !discordVale) {
		registrarFalha(guild, canalId, 'não dá para confirmar o e-mail do cliente', 'o serviço de envio de e-mail não está conectado');
		await irPara(guild, canalId, 'email', { aviso: 'a confirmação por e-mail não está funcionando agora. Continue sem a compra: a equipe ajuda por aqui' });
		return null;
	}
	const espera = problemaParaPedir(canalId, donoId, email);
	if (espera) {
		// Acabou de abrir o ticket: sem isto, ele ficaria sem o cartão
		if (!verAndamento(guild.id, canalId)?.mensagemId) await irPara(guild, canalId, 'email', { aviso: espera });
		return espera;
	}
	let achadas;
	try {
		achadas = await buscarComprasPorEmail(email);
	} catch (e) {
		registrarFalha(guild, canalId, 'não consegui consultar as compras no site', motivoDaFalha(e));
		await irPara(guild, canalId, 'email', { aviso: 'não consegui consultar o site agora. Tente de novo daqui a pouco ou continue sem a compra: a equipe ajuda por aqui' });
		return null;
	}
	falhas.delete(guild.id);
	const compras = naLista(achadas);
	if (discordVale && achadas.some((c) => c.discordId === donoId)) {
		cadastrarEmail(guild.id, donoId, email);
		await confirmar(guild, canalId, compras, 'o Discord ligado à conta na loja');
		return null;
	}
	if (!envio) {
		await irPara(guild, canalId, 'email', { aviso: 'não achei compras ligadas ao seu Discord com esse e-mail. Confira o e-mail ou continue sem a compra: a equipe ajuda por aqui' });
		return null;
	}
	const codigo = criarCodigo(canalId, donoId, email, compras);
	// O cartão é o mesmo com ou sem compras: quem digita o e-mail dos outros não descobre nada
	await irPara(guild, canalId, 'codigo');
	if (codigo) void mandarCodigo(guild, canalId, email, codigo);
	else void registrarEvento(guild, 'identificacao.codigo', { cor: COR_DO_LOG.atencao, linhas: [['O que aconteceu', 'nenhuma compra neste e-mail: não enviei o código'], ['Ticket', `<#${canalId}>`], ['E-mail', escrito(mascararEmail(email))]] });
	return null;
}

async function confirmar(guild: Guild, canalId: string, compras: CompraNaLista[], como: string, novo = true) {
	mudarAndamento(guild.id, canalId, (a) => {
		a.compras = compras;
		a.pagina = 0;
		delete a.peloDiscord;
	});
	void registrarEvento(guild, 'identificacao.codigo', { cor: COR_DO_LOG.bom, linhas: [['O que aconteceu', `e-mail confirmado com ${como}`], ['Ticket', `<#${canalId}>`], ['Compras', compras.length]] });
	await irPara(guild, canalId, 'escolher', {}, novo);
}

// ---------- A compra ----------

/** "🔥・{produto}" → "🔥・3-meses-de-nitrox", no formato dos canais do Discord. */
export function nomeDoCanal(modelo: string, v: { produto: string; numero: number; cliente: string }): string {
	const curto = (t: string, reserva: string) => (/[a-z0-9]/i.test(t.normalize('NFD')) ? slug(t, 60) : reserva);
	return preencher(modelo, { produto: curto(v.produto, 'compra'), numero: numeroDoTicket(v.numero), cliente: curto(v.cliente, 'cliente') })
		.trim()
		.toLowerCase()
		.replace(/\s+/g, '-')
		.slice(0, 100)
		.replace(/-+$/, '');
}

async function trocarNome(guild: Guild, canalId: string, nome: string) {
	const canal = guild.channels.cache.get(canalId) as TextChannel | undefined;
	if (!canal || !nome || canal.name === nome) return;
	const r = await renomearCanal(canal, nome, 'Sistema de Compras');
	if (r !== 'ok' && r !== 'demorou') registrarFalha(guild, canalId, 'não consegui trocar o nome do canal', r);
}

/** Guarda a compra (ou tira) nas respostas do ticket. */
function anotarNoTicket(guild: Guild, canalId: string, resposta: string | null) {
	mudarTicket(guild.id, canalId, (t) => {
		t.respostas = [...t.respostas.filter((r) => r.pergunta !== RESPOSTA), ...(resposta ? [{ pergunta: RESPOSTA, resposta }] : [])];
	});
	void atualizarAbertura(guild, canalId);
}

/** Com a etapa da compra resolvida, a IA responde o que o cliente já tinha escrito no formulário. */
function chamarIa(guild: Guild, canalId: string) {
	const t = ticketDoCanal(guild.id, canalId);
	if (t?.ia.ligada && t.respostas.some((r) => r.pergunta !== RESPOSTA)) agendarRespostaDaIa(guild, canalId, 1500);
}

async function selecionar(guild: Guild, canalId: string, s: SituacaoDaCompra, por: string, numero: string | null = s.numero) {
	const t = ticketDoCanal(guild.id, canalId);
	if (!t) return;
	const canal = guild.channels.cache.get(canalId);
	const c = lerConfig(guild.id);
	const escolhida: CompraNaLista = { pedido: s.compra.id, item: s.item.id, nome: s.item.nome.replace(/\s+/g, ' ').slice(0, 150), valor: s.valor, em: s.compra.criadaEm, ...(numero ? { numero } : {}) };
	mudarAndamento(guild.id, canalId, (a) => {
		a.escolhida = escolhida;
		a.nomeDoCanal ??= canal?.name ?? null;
	});
	anotarNoTicket(guild, canalId, `${escolhida.nome} · ${preco(escolhida.valor)} · pedido ${numero ? `#${numero} (${escolhida.pedido})` : escolhida.pedido} · ${c.status[s.status]}`);
	void registrarEvento(guild, 'identificacao.compra', {
		por,
		linhas: [['Produto', escrito(escolhida.nome, 150)], ['Pedido', `${numero ? `#${escrito(numero, 30)} · ` : ''}\`${escolhida.pedido}\``], ['Entrega', escrito(c.status[s.status])], ['Cliente', `<@${t.donoId}>`], ['Ticket', `<#${canalId}>`]],
	});
	await irPara(guild, canalId, 'pedido', { situacao: { ...s, numero } }, true);
	const cliente = guild.members.cache.get(t.donoId)?.user.username ?? 'cliente';
	void trocarNome(guild, canalId, nomeDoCanal(c.nomeDoCanal, { produto: escolhida.nome, numero: t.numero, cliente }));
	// Um reembolso ou uma garantia esperando a compra: a IA analisa agora
	if (compraEscolhida(guild.id, canalId, escolhida) && ticketDoCanal(guild.id, canalId)?.ia.ligada) agendarRespostaDaIa(guild, canalId, 1500);
	else if (por === t.donoId) chamarIa(guild, canalId);
}

// ---------- Cliques ----------

const modalEmail = (guildId: string, cadastrado: boolean) =>
	new ModalBuilder()
		.setCustomId(`${ID_IDT.modal}:email`)
		.setTitle(cadastrado ? 'Mudar o e-mail cadastrado' : 'Identificar a compra')
		.addLabelComponents(rotulo(lerConfig(guildId).textos.pergunta.slice(0, 45), cadastrado ? 'Mando um código para confirmar o novo. Deixe vazio para apagar o cadastrado.' : 'Mando um código para ele. O e-mail não aparece no ticket.').setTextInputComponent(campo('email', { obrigatorio: !cadastrado, max: 200, dica: 'voce@exemplo.com' })));
const modalCodigo = () =>
	new ModalBuilder()
		.setCustomId(`${ID_IDT.modal}:codigo`)
		.setTitle('Confirmar o e-mail')
		.addLabelComponents(rotulo('Código de 6 números', 'Está no e-mail que acabei de mandar.').setTextInputComponent(campo('codigo', { obrigatorio: true, max: 12, dica: '000000' })));
const modalConsultar = () =>
	new ModalBuilder()
		.setCustomId(`${ID_IDT.modal}:consultar`)
		.setTitle('Consultar um pedido')
		.addLabelComponents(rotulo('ID do pedido', 'Está no painel da loja e no e-mail da compra. Só você vê o resultado.').setTextInputComponent(campo('pedido', { obrigatorio: true, max: 80, dica: 'ord_…' })));

/** Uma ação demorada por vez em cada ticket: dois cliques não mandam dois códigos nem escolhem duas compras. */
const ocupados = new Set<string>();

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('idt:')) return false;
	const { guild } = i;
	const canalId = i.channelId ?? '';
	const t = ticketDoCanal(guild.id, canalId);
	const dizer = (oQue: string | Painel) => {
		const p = { ...(typeof oQue === 'string' ? simples(oQue) : oQue), flags: FLAGS_PAINEL_NOVO };
		return i.deferred || i.replied ? i.followUp(p) : i.reply(p);
	};
	if (!t || estaFechando(canalId)) return void (await dizer(ruim('este ticket já foi fechado'))), true;
	const [, acao, a1, a2] = i.customId.split(':');
	const cliente = i.user.id === t.donoId;
	const equipe = podeConsultar(i.member, opcaoDo(guild.id, t));
	const nome = i.isModalSubmit() ? a1 : acao;
	if (nome === 'entregue' && !ehAdminDoBot(i.member)) return void (await dizer(`${icone('cadeado')} Só administradores veem o produto entregue.`)), true;
	const daEquipe = nome === 'consultar' || nome === 'ligar' || nome === 'porid' || nome === 'usar';
	const doCliente = nome === 'conectei' || nome === 'email' || nome === 'codigo' || nome === 'reenviar' || nome === 'cadastrado';
	if (daEquipe && !equipe) return void (await dizer(`${icone('cadeado')} Só a equipe consulta pedidos.`)), true;
	if (doCliente && !cliente) return void (await dizer(`${icone('cadeado')} Só quem abriu o ticket informa a conta ou o e-mail da compra.`)), true;
	if (!cliente && !equipe) return void (await dizer(`${icone('cadeado')} Só quem abriu o ticket ou a equipe usa estes botões.`)), true;

	// Os que só abrem um formulário
	if (nome === 'consultar' && i.isButton() && integracaoAqui(guild.id)) {
		await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
		await i.editReply(await painelDoCliente(i.member, t.donoId, { canalId }));
		return true;
	}
	if (i.isButton() && (nome === 'email' || nome === 'codigo' || nome === 'consultar' || nome === 'porid')) {
		await i.showModal(nome === 'email' ? modalEmail(guild.id, !!emailCadastrado(guild.id, t.donoId)) : nome === 'codigo' ? modalCodigo() : modalConsultar());
		return true;
	}
	if (nome === 'consultar' && i.isModalSubmit()) return void (await consultar(i, dizer)), true;
	if (ocupados.has(canalId)) return void (await dizer(`${icone('ampulheta')} Ainda estou cuidando do último clique neste ticket. Tente em instantes.`)), true;
	ocupados.add(canalId);
	try {
		await i.deferUpdate();
		await agir(i, nome, a1, a2, t, dizer);
	} finally {
		ocupados.delete(canalId);
	}
	return true;
}

type Dizer = (oQue: string | Painel) => Promise<unknown>;

/** Lê a compra na loja; sem resposta, conta para quem clicou e devolve null. */
async function carregar(i: Interacao, pedido: string, item: string | undefined, dizer: Dizer, nome?: string): Promise<SituacaoDaCompra | null> {
	try {
		const donoId = ticketDoCanal(i.guildId, i.channelId ?? '')?.donoId;
		const s = await carregarCompra(i.guildId, pedido, item, donoId ? { guild: i.guild, donoId, nome } : undefined);
		if (!s) await dizer(ruim('esse pedido não existe mais no site. Escolha outra compra ou continue sem ela'));
		return s;
	} catch (e) {
		registrarFalha(i.guild, i.channelId ?? '', 'não consegui abrir um pedido no site', motivoDaFalha(e));
		await dizer(ruim('não consegui abrir esse pedido no site agora. Tente de novo daqui a pouco; o ticket continua aberto'));
		return null;
	}
}

/**
 * O conteúdo entregue da compra deste ticket (conta, chave, código), numa mensagem que só o administrador que clicou
 * vê: não fica no canal, no transcript, nos registros nem no disco. Quem chama já conferiu que é administrador.
 */
async function mostrarEntregue(i: Interacao, canalId: string, dizer: Dizer): Promise<unknown> {
	const { guild } = i;
	const p = verAndamento(guild.id, canalId)?.escolhida;
	if (!p) return dizer(ruim('este ticket não tem uma compra escolhida'));
	const s = await carregar(i, p.pedido, p.item, dizer, p.nome);
	if (!s) return;
	if (!temConteudo(s)) return dizer(ruim('a loja não tem uma entrega para mostrar nesta compra'));
	let conteudos: string[] | null;
	try {
		conteudos = await buscarConteudoEntregue(p.pedido, s.item.id);
	} catch (e) {
		registrarFalha(guild, canalId, 'não consegui abrir o produto entregue', motivoDaFalha(e));
		return dizer(ruim('não consegui abrir o produto entregue agora. Tente de novo em **Ver produto entregue**'));
	}
	if (!conteudos?.length) return dizer(ruim('a loja registrou a entrega, mas sem conteúdo para mostrar'));
	void registrarEvento(guild, 'identificacao.conteudo', { por: i.user.id, linhas: [['Produto', escrito(p.nome, 150)], ['Pedido', `\`${p.pedido}\``], ['Ticket', `<#${canalId}>`]] });
	const { itens, files } = conteudoDaEntrega(conteudos);
	return dizer({ ...painel(container([texto(`## ${icone('entrega')} Produto entregue\n**${trecho(p.nome, 150)}**\n-# Só você vê esta mensagem. Não mande estes dados no ticket.`), ...itens])), files } as Painel);
}

async function apagarCadastro(guild: Guild, canalId: string, donoId: string, dizer: Dizer): Promise<unknown> {
	cadastrarEmail(guild.id, donoId, null);
	esquecerCodigo(canalId);
	void registrarEvento(guild, 'identificacao.codigo', { por: donoId, linhas: [['O que aconteceu', 'o cliente apagou o e-mail cadastrado'], ['Ticket', `<#${canalId}>`]] });
	// Com o pedido já escolhido, o cartão dele continua
	if (verAndamento(guild.id, canalId)?.etapa !== 'pedido') {
		mudarAndamento(guild.id, canalId, (x) => void (x.compras = []));
		await irPara(guild, canalId, 'email');
	}
	return dizer(`${icone('sucesso')} Apaguei o seu e-mail cadastrado. Na próxima compra, pergunto de novo.`);
}

async function agir(i: Interacao, acao: string, a1: string | undefined, a2: string | undefined, t: Readonly<Ticket>, dizer: Dizer): Promise<unknown> {
	const { guild } = i;
	const { canalId } = t;
	const a = verAndamento(guild.id, canalId);
	switch (acao) {
		case 'email': {
			const digitado = i.isModalSubmit() ? i.fields.getTextInputValue('email') : '';
			const atual = emailCadastrado(guild.id, t.donoId);
			if (!digitado.trim() && atual) return apagarCadastro(guild, canalId, t.donoId, dizer);
			const email = lerEmail(digitado);
			if (email && email === atual) return usarCadastrado(guild, canalId, t.donoId);
			if (!email) return dizer(ruim('esse e-mail não parece certo. Ele é assim: voce@exemplo.com'));
			const espera = await pedirCodigo(guild, canalId, t.donoId, email);
			return espera ? dizer(ruim(espera)) : undefined;
		}
		case 'conectei':
			return comecar(guild, canalId, t.donoId, true);
		case 'cadastrado':
			return usarCadastrado(guild, canalId, t.donoId);
		case 'reenviar': {
			const email = emailPendente(canalId, t.donoId)?.email;
			if (!email) return irPara(guild, canalId, 'email', { aviso: 'o código venceu. Informe o e-mail de novo para receber outro' });
			const espera = await pedirCodigo(guild, canalId, t.donoId, email);
			return espera ? dizer(ruim(espera)) : dizer(`${icone('sucesso')} Pedi outro código. O anterior não vale mais.`);
		}
		case 'codigo': {
			if (!i.isModalSubmit()) return;
			const r = conferirCodigo(canalId, t.donoId, i.fields.getTextInputValue('codigo'));
			if (r.certo) {
				const primeiro = emailCadastrado(guild.id, t.donoId) !== r.email;
				cadastrarEmail(guild.id, t.donoId, r.email);
				await confirmar(guild, canalId, r.compras, 'o código');
				return primeiro ? dizer(`${icone('sucesso')} E-mail **${mascararEmail(r.email)}** cadastrado. Nos próximos tickets, não preciso perguntar de novo.`) : undefined;
			}
			if (!r.acabou) return dizer(ruim(r.motivo));
			void registrarEvento(guild, 'identificacao.codigo', { cor: COR_DO_LOG.atencao, linhas: [['O que aconteceu', 'o e-mail não foi confirmado (código vencido ou errado demais)'], ['Ticket', `<#${canalId}>`]] });
			return irPara(guild, canalId, 'email', { aviso: r.motivo });
		}
		case 'pag':
			mudarAndamento(guild.id, canalId, (x) => void (x.pagina = Math.max(0, Number(a1) || 0)));
			return a?.etapa === 'escolher' ? publicar(guild, canalId) : undefined;
		case 'escolher': {
			const p = i.isStringSelectMenu() ? a?.compras[Number(i.values[0])] : undefined;
			if (!p) return dizer(ruim('essa compra não está mais na lista'));
			const s = await carregar(i, p.pedido, p.item, dizer, p.nome);
			// Sem resposta, o menu volta a ficar sem nada escolhido
			if (!s) return publicar(guild, canalId);
			await selecionar(guild, canalId, s, i.user.id, s.numero ?? p.numero ?? null);
			const entrega = canalDaEntrega(guild.id, p.pedido, t.donoId);
			if (entrega) return dizer(`${icone('entrega')} A entrega de **${trecho(s.item.nome, 150)}** é em <#${entrega}>. Fale com a equipe por lá.`);
			return dizer(`${icone('check')} Ticket para tratar sobre o produto **${trecho(s.item.nome, 150)}**. Por favor, forneça as informações necessárias e aguarde a equipe.`);
		}
		case 'entregue':
			return mostrarEntregue(i, canalId, dizer);
		case 'atualizar': {
			if (!a?.escolhida) return publicar(guild, canalId);
			const s = await carregar(i, a.escolhida.pedido, a.escolhida.item, dizer, a.escolhida.nome);
			return s ? publicar(guild, canalId, { situacao: { ...s, numero: s.numero ?? a.escolhida.numero ?? null } }) : undefined;
		}
		case 'trocar':
			if (a?.compras.length) return irPara(guild, canalId, 'escolher');
			// A equipe não abre as compras de um cliente pelo cadastro dele
			return i.user.id === t.donoId ? comecar(guild, canalId, t.donoId) : irPara(guild, canalId, 'email');
		case 'fora': {
			esquecerCodigo(canalId);
			const antes = a?.nomeDoCanal;
			const tinha = !!a?.escolhida;
			mudarAndamento(guild.id, canalId, (x) => void (x.escolhida = null));
			if (tinha) anotarNoTicket(guild, canalId, null);
			await irPara(guild, canalId, 'fora');
			if (tinha && antes) void trocarNome(guild, canalId, antes);
			void registrarEvento(guild, 'identificacao.fora', { por: i.user.id, linhas: [['Ticket', `<#${canalId}>`]] });
			if (i.user.id === t.donoId) chamarIa(guild, canalId);
			return;
		}
		case 'usar': {
			// A posição do item no pedido que o site mostrou agora há pouco
			const [pedidoId, n] = i.isStringSelectMenu() ? i.values[0].split('|') : [];
			const f = pedidoId ? await buscarFicha(guild, t.donoId).catch(() => null) : null;
			const pedido = f?.pedidos.find((x) => x.id === pedidoId);
			const daLista = pedido?.itens[Number(n)];
			if (!pedido || !daLista) return dizer(ruim('essa compra não está mais na lista do cliente. Abra a consulta de novo'));
			const certo = await carregar(i, pedido.id, daLista.id, dizer, daLista.nome);
			if (!certo) return;
			esquecerCodigo(canalId);
			// A lista veio da conta do site deste cliente
			await abrirEntregas(guild, canalId, [pedido.id], 'site');
			await selecionar(guild, canalId, certo, i.user.id, certo.numero ?? pedido.numero);
			return dizer(`${icone('sucesso')} Este ticket agora é sobre **${trecho(certo.item.nome, 150)}**.`);
		}
		case 'ligar': {
			const s = a1 ? await carregar(i, a1, undefined, dizer) : null;
			const item = s?.compra.itens[Number(a2)];
			if (!s || !item) return;
			const certo = await carregar(i, s.compra.id, item.id, dizer);
			if (!certo) return;
			esquecerCodigo(canalId);
			await selecionar(guild, canalId, certo, i.user.id);
			return dizer(`${icone('sucesso')} Este ticket agora é sobre **${trecho(item.nome, 150)}**.`);
		}
	}
}

/** A equipe procura um pedido pelo ID e, se quiser, liga ele a este ticket. Nunca mostra o e-mail nem o que foi entregue. */
async function consultar(i: ModalSubmitInteraction<'cached'>, dizer: Dizer) {
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	const id = i.fields.getTextInputValue('pedido').trim().replace(/^#/, '');
	if (!/^ord_[A-Za-z0-9]{1,64}$/.test(id)) return dizer(ruim('esse ID não parece certo. Ele é assim: ord_…'));
	const s = await carregar(i, id, undefined, dizer);
	if (!s) return;
	void registrarEvento(i.guild, 'identificacao.consulta', { por: i.user.id, linhas: [['Pedido', `\`${id}\``], ['Ticket', `<#${i.channelId}>`]] });
	const itens = s.compra.itens.slice(0, 5);
	return dizer(
		painel(
			container([texto(`## ${icone('pedido')} Pedido consultado`), separador(), ...blocosDoPedido(s, lerConfig(i.guildId), s.compra.discordId)]),
			linha(...itens.map((x, n) => botao(`${ID_IDT.ligar}:${id}:${n}`, itens.length === 1 ? 'Usar neste ticket' : encurtar(`Usar: ${x.nome}`, 80), { estilo: ButtonStyle.Primary, emoji: icone('link') }))),
		),
	);
}

export function _zerarIdentificacao() {
	ocupados.clear();
	falhas.clear();
}
