import { ButtonBuilder, ButtonStyle, CheckboxBuilder, ModalBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { buscarComprasDoCliente, lojaConfigurada, comoConectarALoja } from '../loja/ereemby';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehAdministrador, ehDonoDoBot, podeUsar } from '../permissoes';
import { atualizarAbertura } from '../tickets/atendimento';
import { numeroDoTicket, ticketDoCanal, type Ticket } from '../tickets/dados';
import { escreverData } from '../util/tempo';
import { segundos, plural, bom, ruim, voltarPara, caber } from '../util/texto';
import {
	COR_ATENCAO,
	botao,
	campo,
	canalDeTexto,
	container,
	encurtar,
	lerInteiro,
	linha,
	lista,
	maiuscula,
	marcado,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { MAX_LINKS_POR_VEZ, cancelarConexao, comecarConexao, conectarPeloLink, conectarVarios, conexaoComecada, removerCaixa, terminarComGoogle, terminarComMicrosoft, trocarLink, type ItemConectado, type Resultado } from './conectar';
import {
	MAX_CAIXAS,
	MAX_CONTAS,
	acharCaixa,
	acharConta,
	aplicativoDe,
	auditar,
	erroDaConta,
	lerEmails,
	mudarEmails,
	nomeDoServico,
	novoId,
	salvarAplicativo,
	servicosDe,
	verEmails,
	vinculoVale,
	vinculosDaConta,
	type Caixa,
	type Conta,
	type DadosDosEmails,
	type StatusDaMensagem,
	type Vinculo,
	regraLigada,
} from './dados';
import { ligarPelaEquipe } from './direito';
import { ANTES_DO_PEDIDO, mensagemDoCodigo, nomeDoPedido } from './entrega';
import { ID_EML } from './ids';
import { desligarPedido, ligarPedido } from './ligar';
import { PROVEDORES, lerCaixa, ultimaLeitura } from './monitor';
import { ErroDoEmail, type ProvedorId } from './provedores/comum';
import { EXEMPLO_DE_LINK, lerListaDeLinks } from './provedores/site';
import { MAX_SERVICOS, descreverTamanhos, ehPronto, lerDominios, lerPalavras, lerTamanhos, type Servico } from './servicos';

/**
 * Gerenciamento de e-mails (/painel → Configurações → E-mails) e o "Conta e códigos" do ticket.
 *
 * Quem tem a função "e-mails" liga pedidos e vê o histórico. Só o dono do servidor e quem tem a
 * permissão Administrador conecta e remove caixas, contas, serviços e regras. O aplicativo do Google
 * e o da Microsoft valem para o bot inteiro: só o dono do bot mexe.
 */

const POR_PAGINA = 8;
const SO_ADMIN = () => `${icone('cadeado')} Só o dono do servidor e quem tem a permissão **Administrador** muda isto.`;
const SO_DONO = () => `${icone('cadeado')} Só o dono do bot configura os aplicativos: eles valem para o bot inteiro.`;
/** Um menu do Discord tem até 25 opções. */
const NO_MENU = 25;
const paginas = (total: number, por = POR_PAGINA) => Math.max(1, Math.ceil(total / por));
const pagina = (p: unknown, total: number, por = POR_PAGINA) => Math.min(paginas(total, por) - 1, Math.max(0, Math.trunc(Number(p)) || 0));
const setas = (id: (p: number) => string, p: number, total: number, por = POR_PAGINA) => [
	botao(id(p - 1), 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
	botao(id(p + 1), 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas(total, por) - 1 }),
];

const ESTADOS = { ok: ['sucesso', 'conectada'], reconectar: ['sem_link', 'precisa reconectar'], falha: ['aviso', 'com falha'] } as const;

function situacaoDaCaixa(d: Readonly<DadosDosEmails>, c: Readonly<Caixa>): string {
	if (!c.ativa || !d.ativo) return `${icone('pausar')} pausada`;
	const [i, nome] = ESTADOS[c.conexao.estado];
	if (c.conexao.estado !== 'ok') return `${icone(i)} ${nome} (${trecho(c.conexao.motivo ?? 'sem detalhes', 120)})`;
	if (!c.contas.length) return `${icone('info')} conectada, sem contas: ainda não leio nada`;
	const lida = ultimaLeitura(c.id);
	return `${icone(i)} ${nome}${lida ? ` · lida <t:${segundos(lida)}:R>` : ''}`;
}

// ---------- Início ----------

export function resumoDosEmails(guildId: string): string {
	const d = verEmails(guildId);
	if (!d?.caixas.length) return 'nenhuma caixa conectada';
	const ruins = d.caixas.filter((c) => c.ativa && c.conexao.estado !== 'ok').length;
	return `${d.ativo ? 'monitorando' : 'pausado ·'} ${plural(d.caixas.length, 'caixa', 'caixas')}${ruins ? ` · ${ruins} com problema` : ''}`;
}

export function painelEmails(member: GuildMember, aviso?: string, qual: unknown = 0): Painel {
	const d = lerEmails(member.guild.id);
	const admin = ehAdministrador(member);
	const agora = Date.now();
	const hoje = d.historico.filter((r) => agora - r.recebidaEm < 86_400_000);
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone('email')} Gerenciamento de e-mails`,
				'-# Eu acompanho as caixas autorizadas, acho os códigos de verificação e entrego ao cliente certo, dentro do ticket dele.',
				...(aviso ? [aviso] : []),
			].join('\n'),
		),
		separador(),
		texto(
			[
				`${icone(d.ativo ? 'ligar' : 'pausar')} **Monitoramento** · ${d.ativo ? 'ligado' : 'pausado'}`,
				`${icone('link')} **Pedidos ligados** · ${d.vinculos.filter((v) => vinculoVale(v, agora)).length}`,
				`${icone('ticket')} **Código pela conversa do ticket** · ${regraLigada(d, 'conversa') ? 'ligado' : 'desligado'} (em **Regras**)`,
				`${icone('historico')} **Últimas 24 horas** · ${plural(hoje.filter((r) => r.status === 'codigo').length, 'código recebido', 'códigos recebidos')}, ${plural(hoje.filter((r) => r.entrega).length, 'entregue', 'entregues')}`,
			].join('\n'),
		),
		separador(),
	];
	if (d.caixas.length) {
		// As que precisam de atenção primeiro; as outras ficam no menu
		const ordem = [...d.caixas].sort((a, b) => Number(a.conexao.estado === 'ok') - Number(b.conexao.estado === 'ok'));
		const linhas = ordem.slice(0, 8).map((c) => `**${trecho(c.nome, 50)}** · ${PROVEDORES[c.provedor].nome} · ${plural(c.contas.length, 'conta', 'contas')}\n-# ${situacaoDaCaixa(d, c)}`);
		if (d.caixas.length > 8) linhas.push(`-# …e mais ${d.caixas.length - 8} no menu.`);
		itens.push(texto(linhas.join('\n')));
		const p = pagina(qual, d.caixas.length, NO_MENU);
		const total = paginas(d.caixas.length, NO_MENU);
		const servicos = (c: Readonly<Caixa>) => [...new Set(c.contas.map((k) => nomeDoServico(d, k.servicoId)))].join(', ') || 'sem contas';
		itens.push(
			linha(
				lista(
					ID_EML.caixas,
					...d.caixas.slice(p * NO_MENU, (p + 1) * NO_MENU).map((c) => opcao(c.id, encurtar(c.nome, 90), { emoji: icone('email'), descricao: encurtar(`${c.nome === c.endereco ? '' : `${encurtar(c.endereco, 60)} · `}${servicos(c)}`, 95) })),
				).setPlaceholder(total > 1 ? `Abrir uma caixa (página ${p + 1} de ${total})` : 'Abrir uma caixa'),
			),
		);
		if (total > 1) itens.push(linha(...setas((n) => `${ID_EML.inicio}:${n}`, p, d.caixas.length, NO_MENU)));
	} else {
		itens.push(
			texto(
				[
					'**Para começar:**',
					`${icone('seta')} Tem só o **link** da caixa, dado pelo fornecedor? Vá direto em **Conectar caixa → Link do site**.`,
					`${icone('seta')} Para Gmail e Outlook, o dono do bot configura o Google ou a Microsoft em **Aplicativos** (uma vez só).`,
					`${icone('seta')} Depois, em **Conectar caixa**, o dono da caixa autoriza na página oficial. Eu nunca peço a senha.`,
					`${icone('seta')} Na caixa, cadastre as contas (Disney+, Netflix...) e o e-mail de cada uma.`,
					`${icone('seta')} No ticket do cliente, use **Painel Staff → Conta e códigos** para ligar o pedido dele à conta.`,
				].join('\n'),
			),
		);
	}
	return painel(
		container(itens),
		linha(
			botao(ID_EML.conectar, 'Conectar caixa', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: !admin || d.caixas.length >= MAX_CAIXAS }),
			botao(ID_EML.ligar, d.ativo ? 'Pausar tudo' : 'Ligar', { estilo: d.ativo ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone(d.ativo ? 'pausar' : 'ligar'), desativado: !admin }),
			botao(`${ID_EML.pedidos}:0`, 'Pedidos ligados', { emoji: icone('link') }),
			botao(`${ID_EML.historico}:tudo:0`, 'Histórico', { emoji: icone('historico') }),
		),
		linha(
			botao(ID_EML.servicos, 'Serviços', { emoji: icone('tag') }),
			botao(ID_EML.regras, 'Regras', { emoji: icone('regras'), desativado: !admin }),
			botao(`${ID_EML.auditoria}:0`, 'Auditoria', { emoji: icone('logs') }),
			botao(ID_EML.apps, 'Aplicativos', { emoji: icone('chave') }),
			podeUsar(member, 'configuracoes') ? voltarPara(ID_CFG.inicio) : voltarPara(ID_PAINEL.inicio),
		),
	);
}

// ---------- Conectar ----------

function telaConectar(aviso?: string): Painel {
	const tem = { google: !!aplicativoDe('google'), microsoft: !!aplicativoDe('microsoft') };
	const falta = (p: keyof typeof tem) => (tem[p] ? '' : ' · falta configurar em **Aplicativos**');
	return painel(
		container([
			texto(
				[
					`## ${icone('mais')} Conectar uma caixa`,
					'Onde está a caixa que recebe os códigos?',
					...(aviso ? [aviso] : []),
					'',
					`${icone('email')} **Gmail** e Google Workspace${falta('google')}`,
					`${icone('email')} **Outlook**, Hotmail e Microsoft 365${falta('microsoft')}`,
					`${icone('link')} **Link do site**: a caixa que o fornecedor da conta mostra em ${EXEMPLO_DE_LINK.replace('https://', '').replace(/[^/]+$/, '…')}`,
					`${icone('mais')} **Vários links**: vários e-mails do mesmo serviço de uma vez, cada um com o seu link`,
					'',
					`-# ${icone('cadeado')} No Gmail e no Outlook, o dono da caixa autoriza na página do Google ou da Microsoft, só para leitura, e pode tirar a autorização quando quiser. Eu nunca peço nem guardo a senha.`,
					`-# ${icone('info')} A conta usa um e-mail de outro provedor? Configure nele o encaminhamento automático para um Gmail ou Outlook e conecte esse.`,
				].join('\n'),
			),
			linha(
				botao(`${ID_EML.com}:google`, 'Gmail', { estilo: ButtonStyle.Primary, desativado: !tem.google }),
				botao(`${ID_EML.com}:microsoft`, 'Outlook', { estilo: ButtonStyle.Primary, desativado: !tem.microsoft }),
				botao(`${ID_EML.com}:site`, 'Link do site', { estilo: ButtonStyle.Primary, emoji: icone('link') }),
				botao(ID_EML.varios, 'Vários links', { estilo: ButtonStyle.Primary, emoji: icone('mais') }),
				voltarPara(ID_EML.inicio),
			),
		]),
	);
}

const modal = (nome: string, titulo: string) => new ModalBuilder().setCustomId(`${ID_EML.modal}:${nome}`).setTitle(titulo.slice(0, 45));

const autorizo = () => rotulo('Tenho autorização', 'Sou o dono desta caixa ou tenho a autorização expressa dele para ler e encaminhar os códigos.').setCheckboxComponent(new CheckboxBuilder().setCustomId('autorizo').setDefault(false));
const escolherServico = (d: DadosDosEmails, atual?: string) =>
	new StringSelectMenuBuilder()
		.setCustomId('servico')
		.setRequired(true)
		.addOptions(servicosDe(d).slice(0, 25).map((s) => opcao(s.id, encurtar(s.nome, 90), { padrao: s.id === atual })));

/** A caixa do fornecedor: conecta e cadastra a conta de uma vez. Com a caixa, só troca o link. */
const modalSite = (d: DadosDosEmails, caixa?: Readonly<Caixa>) =>
	modal(`site:${caixa?.id ?? ''}`, caixa ? 'Trocar o link da caixa' : 'Conectar pelo link').addLabelComponents(
		...(caixa
			? []
			: [
					rotulo('Serviço', 'De qual streaming é a conta.').setStringSelectMenuComponent(escolherServico(d)),
					rotulo('E-mail da conta', 'O que a pessoa digita para entrar no serviço. A senha não é necessária.').setTextInputComponent(campo('endereco', { max: 120, obrigatorio: true })),
				]),
		rotulo('Link da caixa de e-mail', 'Quem tem o link lê a caixa: ele fica cifrado e não aparece mais.').setTextInputComponent(campo('link', { max: 200, obrigatorio: true, dica: EXEMPLO_DE_LINK })),
		autorizo(),
	);

/** Mais de um e-mail do mesmo serviço, cada um com o seu link. */
const modalVarios = (d: DadosDosEmails, servicoId?: string) =>
	modal('varios', 'Adicionar vários e-mails').addLabelComponents(
		rotulo('Serviço', 'De qual streaming são estas contas. Vale para a lista inteira.').setStringSelectMenuComponent(escolherServico(d, servicoId)),
		rotulo('E-mails e links', `Um por linha: o e-mail, dois-pontos e o link dele. Até ${MAX_LINKS_POR_VEZ} por vez, sem a senha.`).setTextInputComponent(campo('lista', { longo: true, max: 4000, obrigatorio: true, dica: `conta1@email.com:${EXEMPLO_DE_LINK.replace(/[^/]+$/, 'conta1')}` })),
		autorizo(),
	);

function telaVarios(d: DadosDosEmails, servicoId: string, feitos: readonly ItemConectado[], avisos: readonly string[]): Painel {
	const grupos = new Map<string, string[]>();
	const titulos = { pronto: 'Conectados', ja: 'Já estavam cadastrados (para trocar o link, use **Reconectar** na caixa)' };
	const por = (s: ItemConectado['situacao']) => feitos.filter((x) => x.situacao === s);
	for (const x of [...por('erro'), ...por('aviso'), ...por('pronto'), ...por('ja')]) {
		const motivo = maiuscula(x.motivo ?? '');
		const titulo = x.situacao === 'erro' ? `${icone('proibido')} **Não entrou:** ${motivo}` : x.situacao === 'aviso' ? `${icone('aviso')} **Entrou, mas confira:** ${motivo}` : `${icone(x.situacao === 'ja' ? 'info' : 'sucesso')} **${titulos[x.situacao]}**`;
		grupos.set(titulo, [...(grupos.get(titulo) ?? []), trecho(x.endereco, 60)]);
	}
	const entraram = feitos.filter((x) => x.situacao === 'pronto' || x.situacao === 'aviso').length;
	const linhas = [...grupos].flatMap(([titulo, emails]) => [titulo, ...emails.map((e) => `${icone('seta')} ${e}`)]);
	return painel(
		container([
			texto([`## ${icone('email')} ${trecho(nomeDoServico(d, servicoId), 40)}: ${entraram} de ${plural(feitos.length, 'e-mail adicionado', 'e-mails adicionados')}`, ...avisos].join('\n')),
			separador(),
			texto(caber(linhas, 3000).join('\n')),
			...(entraram ? [separador(), texto(`-# ${icone('info')} Cada link novo virou uma caixa. Agora ligue o pedido de cada cliente: abra a caixa ou use **Painel Staff → Conta e códigos** no ticket dele.`)] : []),
		]),
		linha(botao(`${ID_EML.varios}:${servicoId}`, 'Adicionar mais', { estilo: ButtonStyle.Success, emoji: icone('mais') }), voltarPara(ID_EML.inicio)),
	);
}

const modalConectar = (p: ProvedorId, caixa?: Readonly<Caixa>) =>
	modal(`conectar:${p}:${caixa?.id ?? ''}`, `${caixa ? 'Reconectar' : 'Conectar'} ${PROVEDORES[p].nome}`).addLabelComponents(
		...(caixa ? [] : [rotulo('Nome da caixa no painel', 'Para você reconhecer. Vazio = o próprio endereço.').setTextInputComponent(campo('nome', { max: 60, dica: 'Ex.: Contas de streaming 1' }))]),
		autorizo(),
	);

function telaAutorizar(guildId: string, userId: string, aviso?: string): Painel {
	const c = conexaoComecada(guildId, userId);
	if (!c) return telaConectar(ruim('essa conexão venceu: comece de novo'));
	const topo = [`## ${icone('escudo')} Autorizar no ${c.provedor === 'google' ? 'Google' : 'site da Microsoft'}`, ...(aviso ? [aviso] : [])];
	if (c.google) {
		return painel(
			container([
				texto(
					[
						...topo,
						`**1.** Toque em **Abrir o Google** e entre com a conta da caixa.`,
						`**2.** Marque a permissão de ver as mensagens do Gmail e continue.`,
						`**3.** O navegador vai abrir uma página que **não carrega** (127.0.0.1). É assim mesmo: copie o endereço inteiro dela.`,
						`**4.** Toque em **Colar o endereço**.`,
						`-# O endereço vale poucos minutos e só para você. Não mande ele no chat.`,
					].join('\n'),
				),
				linha(
					new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Abrir o Google').setURL(c.google.link),
					botao(ID_EML.colar, 'Colar o endereço', { estilo: ButtonStyle.Success, emoji: icone('copiar') }),
					botao(ID_EML.cancelar, 'Cancelar', { emoji: icone('fechar') }),
				),
			]),
		);
	}
	const m = c.microsoft!;
	return painel(
		container([
			texto(
				[
					...topo,
					`**1.** Toque em **Abrir a Microsoft** e digite este código:`,
					`# \`${m.codigo}\``,
					`**2.** Entre com a conta da caixa e autorize.`,
					`**3.** Volte aqui e toque em **Já autorizei**.`,
					`-# O código vence <t:${segundos(m.venceEm)}:R>. Só digite ele se foi você quem começou esta conexão.`,
				].join('\n'),
			),
			linha(
				new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Abrir a Microsoft').setURL(m.pagina),
				botao(ID_EML.jaAutorizei, 'Já autorizei', { estilo: ButtonStyle.Success, emoji: icone('check') }),
				botao(ID_EML.cancelar, 'Cancelar', { emoji: icone('fechar') }),
			),
		]),
	);
}

function depoisDeAutorizar(i: Interacao, r: Resultado): Painel {
	if (r.situacao === 'pronta') return telaCaixa(i.member, r.caixaId, bom('Caixa conectada. Agora cadastre as contas que recebem códigos nela.'));
	if (r.situacao === 'esperando') return telaAutorizar(i.guildId, i.user.id, `${icone('ampulheta')} A Microsoft ainda não recebeu a sua autorização. Termine lá e toque de novo.`);
	if (r.continua) return telaAutorizar(i.guildId, i.user.id, ruim(r.motivo));
	cancelarConexao(i.guildId, i.user.id);
	return telaConectar(ruim(r.motivo));
}

// ---------- Uma caixa ----------

const SUMIU = () => ruim('isso não existe mais');

function telaCaixa(member: GuildMember, caixaId: string, aviso?: string): Painel {
	const d = lerEmails(member.guild.id);
	const c = acharCaixa(d, caixaId);
	if (!c) return painelEmails(member, SUMIU());
	const admin = ehAdministrador(member);
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone('email')} ${trecho(c.nome, 60)}`,
				...(aviso ? [aviso] : []),
				`${icone('seta')} **Endereço:** ${trecho(c.endereco, 100)} · ${PROVEDORES[c.provedor].nome}`,
				`${icone('seta')} **Situação:** ${situacaoDaCaixa(d, c)}${c.conexao.estado === 'ok' ? '' : ` desde <t:${segundos(c.conexao.em)}:R>`}`,
				`${icone('seta')} **Autorizada por:** <@${c.autorizadaPor}> <t:${segundos(c.autorizadaEm)}:d>`,
			].join('\n'),
		),
		separador(),
		texto(
			c.contas.length
				? [
						`**Contas desta caixa**`,
						...caber(c.contas.slice(0, MAX_CONTAS).map((k) => {
							const n = new Set(vinculosDaConta(d, k.id).map((v) => v.clienteId)).size;
							return `${icone('chave')} **${trecho(nomeDoServico(d, k.servicoId), 30)}** · ${trecho(k.endereco, 60)} · ${n ? plural(n, 'cliente', 'clientes') : 'sem cliente'}`;
						}), 2800),
					].join('\n')
				: `**Nenhuma conta ainda.** Adicione o serviço e o e-mail cadastrado nele: eu só leio mensagens dos serviços que estão aqui.`,
		),
	];
	if (c.contas.length) {
		itens.push(linha(lista(`${ID_EML.contas}:${c.id}`, ...c.contas.slice(0, 25).map((k) => opcao(k.id, encurtar(`${nomeDoServico(d, k.servicoId)} · ${k.endereco}`, 95), { emoji: icone('chave') }))).setPlaceholder('Abrir uma conta')));
	}
	return painel(
		container(itens),
		linha(
			botao(`${ID_EML.contaNova}:${c.id}`, 'Adicionar conta', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: !admin || c.contas.length >= MAX_CONTAS }),
			...(c.provedor === 'site' ? [botao(`${ID_EML.varios}:${c.contas[0]?.servicoId ?? ''}`, 'Mais e-mails', { emoji: icone('link'), desativado: !admin })] : []),
			botao(`${ID_EML.testar}:${c.id}`, 'Testar agora', { emoji: icone('teste'), desativado: !c.contas.length }),
			botao(`${ID_EML.ativar}:${c.id}`, c.ativa ? 'Pausar' : 'Ativar', { emoji: icone(c.ativa ? 'pausar' : 'ligar'), desativado: !admin }),
			botao(`${ID_EML.renomear}:${c.id}`, 'Renomear', { emoji: icone('editar'), desativado: !admin }),
		),
		linha(
			botao(`${ID_EML.reconectar}:${c.id}`, 'Reconectar', { estilo: c.conexao.estado === 'reconectar' ? ButtonStyle.Primary : ButtonStyle.Secondary, emoji: icone('repetir'), desativado: !admin }),
			botao(`${ID_EML.remover}:${c.id}`, 'Remover caixa', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !admin }),
			voltarPara(ID_EML.inicio),
		),
	);
}

function modalConta(d: DadosDosEmails, caixa: Readonly<Caixa>, conta?: Readonly<Caixa['contas'][number]>) {
	return modal(conta ? `contaed:${conta.id}` : `conta:${caixa.id}`, conta ? 'Editar conta' : 'Adicionar conta').addLabelComponents(
		rotulo('Serviço').setStringSelectMenuComponent(escolherServico(d, conta?.servicoId)),
		rotulo('E-mail cadastrado no serviço', 'O endereço que a pessoa digita para entrar. É para ele que o código é enviado.').setTextInputComponent(campo('endereco', { max: 120, obrigatorio: true, valor: conta?.endereco ?? caixa.endereco })),
	);
}

function telaConta(member: GuildMember, contaId: string, aviso?: string): Painel {
	const d = lerEmails(member.guild.id);
	const achada = acharConta(d, contaId);
	if (!achada) return painelEmails(member, SUMIU());
	const { caixa, conta } = achada;
	const admin = ehAdministrador(member);
	const ligados = vinculosDaConta(d, conta.id);
	const clientes = new Set(ligados.map((v) => v.clienteId)).size;
	const linhas = ligados.slice(0, 12).map((v) => `${icone('usuario')} <@${v.clienteId}> · pedido \`${v.pedidoId}\` · ${v.venceEm ? `até <t:${segundos(v.venceEm)}:d>` : 'sem prazo'}`);
	if (ligados.length > 12) linhas.push(`-# …e mais ${ligados.length - 12} em **Pedidos ligados**.`);
	return painel(
		container([
			texto(
				[
					`## ${icone('chave')} ${trecho(nomeDoServico(d, conta.servicoId), 40)}`,
					...(aviso ? [aviso] : []),
					`${icone('seta')} **E-mail da conta:** ${trecho(conta.endereco, 100)}`,
					`${icone('seta')} **Caixa:** ${trecho(caixa.nome, 60)}`,
					...(clientes > 1 ? [`-# ${icone('info')} ${clientes} clientes dividem esta conta: cada código vai só para quem pediu primeiro, e só vale o que chegar depois do pedido.`] : []),
				].join('\n'),
			),
			separador(),
			texto(linhas.length ? `**Quem recebe os códigos**\n${linhas.join('\n')}` : '**Ninguém recebe os códigos ainda.** Ligue o pedido de um cliente, aqui ou no ticket dele.'),
		]),
		linha(
			botao(`${ID_EML.ligarPedido}:${conta.id}`, 'Ligar pedido', { estilo: ButtonStyle.Success, emoji: icone('link') }),
			botao(`${ID_EML.varios}:${conta.servicoId}`, 'Mais e-mails', { emoji: icone('mais'), desativado: !admin }),
			botao(`${ID_EML.contaEditar}:${conta.id}`, 'Editar', { emoji: icone('editar'), desativado: !admin }),
			botao(`${ID_EML.contaRemover}:${conta.id}`, 'Remover', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !admin }),
			voltarPara(`${ID_EML.caixa}:${caixa.id}`),
		),
	);
}

// ---------- Pedidos ligados ----------

const modalLigarPedido = (contaId: string) =>
	modal(`pedido:${contaId}`, 'Ligar pedido').addLabelComponents(
		rotulo('Cliente').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('cliente').setRequired(true)),
		rotulo('E-mail da compra', 'O que o cliente usou no site.').setTextInputComponent(campo('compra', { max: 100, obrigatorio: true, dica: 'cliente@email.com' })),
	);

function telaPedidos(guild: Guild, qual: unknown, aviso?: string): Painel {
	const d = lerEmails(guild.id);
	const todos = [...d.vinculos].sort((a, b) => b.criadoEm - a.criadoEm);
	const p = pagina(qual, todos.length);
	const daqui = todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const conta = (v: Vinculo) => {
		const k = acharConta(d, v.contaId);
		return k ? nomeDoServico(d, k.conta.servicoId) : 'Conta removida';
	};
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone('link')} Pedidos ligados`,
				`-# Só quem está aqui recebe os códigos da conta ligada ao pedido. Para ligar outro, abra o ticket do cliente (**Painel Staff → Conta e códigos**) ou a conta.`,
				...(aviso ? [aviso] : []),
			].join('\n'),
		),
		separador(),
		texto(
			daqui.length
				? daqui
						.map((v) => `${icone(vinculoVale(v) ? 'check' : 'relogio')} <@${v.clienteId}> · **${trecho(conta(v), 30)}** · \`${v.pedidoId}\`\n-# por <@${v.criadoPor}> · ${v.venceEm ? (vinculoVale(v) ? `vale até <t:${segundos(v.venceEm)}:d>` : `venceu <t:${segundos(v.venceEm)}:R>`) : 'sem prazo'}`)
						.join('\n')
				: 'Nenhum pedido ligado ainda.',
		),
	];
	if (daqui.length) itens.push(linha(lista(`${ID_EML.pedido}:${p}`, ...daqui.map((v) => opcao(v.id, encurtar(`${nomeDoPedido(v.pedidoId)} · ${conta(v)}`, 90), { emoji: icone('sem_link'), descricao: 'Parar de enviar os códigos' }))).setPlaceholder('Desligar um pedido')));
	return painel(container(itens), linha(...setas((n) => `${ID_EML.pedidos}:${n}`, p, todos.length), voltarPara(ID_EML.inicio)));
}

// ---------- Histórico e auditoria ----------

const STATUS: Record<StatusDaMensagem, [Parameters<typeof icone>[0], string]> = {
	codigo: ['sucesso', 'código recebido'],
	sem_codigo: ['info', 'sem código'],
	duvida: ['aviso', 'mais de um número parece o código: não enviei'],
	bloqueada: ['cadeado', 'troca de senha, compra ou parecido: não enviei'],
	nao_autentica: ['proibido', 'não veio mesmo do serviço: ignorei'],
	sem_conta: ['usuario', 'para um e-mail que não está cadastrado'],
};
const FILTROS = {
	tudo: ['Tudo', () => true],
	codigos: ['Com código', (r) => r.status === 'codigo'],
	entregues: ['Entregues', (r) => !!r.entrega],
	conferir: ['Para a equipe conferir', (r) => r.status === 'duvida' || r.status === 'bloqueada' || r.status === 'sem_conta' || r.status === 'nao_autentica'],
} satisfies Record<string, [string, (r: DadosDosEmails['historico'][number]) => boolean]>;
type Filtro = keyof typeof FILTROS;

function telaHistorico(guild: Guild, qualFiltro: string, qual: unknown): Painel {
	const filtro: Filtro = Object.hasOwn(FILTROS, qualFiltro) ? (qualFiltro as Filtro) : 'tudo';
	const d = lerEmails(guild.id);
	const passa: (r: DadosDosEmails['historico'][number]) => boolean = FILTROS[filtro][1];
	const todos = d.historico.filter(passa);
	const p = pagina(qual, todos.length);
	const daqui = todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	return painel(
		container([
			texto(`## ${icone('historico')} Histórico de mensagens\n-# As mensagens dos serviços cadastrados. O código em si nunca fica guardado.`),
			linha(lista(ID_EML.filtro, ...(Object.keys(FILTROS) as Filtro[]).map((f) => opcao(f, FILTROS[f][0], { padrao: f === filtro })))),
			separador(),
			texto(
				daqui.length
					? daqui
							.map((r) => {
								const [i, nome] = STATUS[r.status];
								const caixa = acharCaixa(d, r.caixaId);
								return `${icone(i)} **${trecho(nomeDoServico(d, r.servicoId), 30)}** · <t:${segundos(r.recebidaEm)}:f>\n-# ${trecho(caixa?.nome ?? 'caixa removida', 40)} · ${nome}${r.entrega ? ` · entregue a <@${r.entrega.clienteId}>, pedido \`${r.entrega.pedidoId}\`` : r.status === 'codigo' ? ' · não entregue' : ''}`;
							})
							.join('\n')
					: 'Nada aqui ainda.',
			),
		]),
		linha(...setas((n) => `${ID_EML.historico}:${filtro}:${n}`, p, todos.length), botao(`${ID_EML.consultas}:0`, 'Consultas', { emoji: icone('email') }), voltarPara(ID_EML.inicio)),
	);
}

function telaConsultas(guild: Guild, qual: unknown): Painel {
	const d = lerEmails(guild.id);
	const todas = d.consultas ?? [];
	const p = pagina(qual, todas.length);
	const linhas = todas
		.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA)
		.map((c) => `${icone(c.achou ? 'sucesso' : 'info')} **Ticket #${numeroDoTicket(c.ticket)}** · <@${c.clienteId}> · <t:${segundos(c.em)}:f>\n-# ${c.servicoId ? trecho(nomeDoServico(d, c.servicoId), 30) : 'serviço não informado'} · ${trecho(c.email ?? 'sem e-mail', 60)}${c.reenvio ? ' · reenvio' : ''} · ${trecho(c.resultado, 120)}`);
	return painel(
		container([
			texto(`## ${icone('email')} Consultas pelos tickets\n-# Cada vez que um cliente pediu um código na conversa. O e-mail aparece mascarado e o código não fica guardado.`),
			separador(),
			texto(linhas.length ? linhas.join('\n') : 'Nenhuma consulta ainda.'),
		]),
		linha(...setas((n) => `${ID_EML.consultas}:${n}`, p, todas.length), voltarPara(`${ID_EML.historico}:tudo:0`)),
	);
}

function telaAuditoria(guild: Guild, qual: unknown): Painel {
	const d = lerEmails(guild.id);
	const p = pagina(qual, d.auditoria.length);
	const daqui = d.auditoria.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	return painel(
		container([
			texto(`## ${icone('logs')} Auditoria\n-# O que a equipe mudou neste módulo.`),
			separador(),
			texto(daqui.length ? daqui.map((a) => `<t:${segundos(a.em)}:f> · <@${a.por}>\n-# ${trecho(a.oQue, 200)}`).join('\n') : 'Nada mudou ainda.'),
		]),
		linha(...setas((n) => `${ID_EML.auditoria}:${n}`, p, d.auditoria.length), voltarPara(ID_EML.inicio)),
	);
}

// ---------- Serviços ----------

function telaServicos(member: GuildMember, aviso?: string): Painel {
	const d = lerEmails(member.guild.id);
	const admin = ehAdministrador(member);
	const servicos = servicosDe(d);
	return painel(
		container([
			texto(
				[
					`## ${icone('tag')} Serviços`,
					'-# De quais endereços cada serviço escreve e como é o código dele. A mensagem só vale se o Gmail ou o Outlook confirmar que ela veio mesmo desse domínio.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(caber(servicos.map((s) => `**${trecho(s.nome, 40)}** · ${descreverTamanhos(s)}\n-# ${trecho(s.dominios.join(', '), 90)}`), 3200).join('\n')),
			linha(lista(ID_EML.servico, ...servicos.slice(0, 25).map((s) => opcao(s.id, encurtar(s.nome, 90), { emoji: icone('tag') }))).setPlaceholder('Abrir um serviço')),
		]),
		linha(botao(ID_EML.servicoNovo, 'Adicionar serviço', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: !admin || servicos.length >= MAX_SERVICOS }), voltarPara(ID_EML.inicio)),
	);
}

function telaServico(member: GuildMember, id: string, aviso?: string): Painel {
	const d = lerEmails(member.guild.id);
	const s = servicosDe(d).find((x) => x.id === id);
	if (!s) return telaServicos(member, SUMIU());
	const admin = ehAdministrador(member);
	const mudado = d.servicos.some((x) => x.id === id);
	const linhas = [
		`## ${icone('tag')} ${trecho(s.nome, 40)}`,
		...(aviso ? [aviso] : []),
		`${icone('seta')} **Domínios:** ${trecho(s.dominios.join(', '), 600)}`,
		`${icone('seta')} **Código:** ${descreverTamanhos(s)}`,
		`${icone('seta')} **Palavras a mais perto do código:** ${s.palavras.length ? trecho(s.palavras.join(', '), 600) : 'nenhuma'}`,
		`${icone('seta')} **Não enviar quando tiver:** ${s.bloqueios.length ? trecho(s.bloqueios.join(', '), 600) : 'só o de sempre'}`,
		`-# Troca de senha, de e-mail ou de telefone, exclusão da conta e compras nunca são enviadas ao cliente.`,
	];
	return painel(
		container([texto(linhas.join('\n'))]),
		linha(
			botao(`${ID_EML.servicoEditar}:${id}`, 'Editar', { emoji: icone('editar'), desativado: !admin }),
			botao(`${ID_EML.servicoVoltar}:${id}`, ehPronto(id) ? 'Voltar ao original' : 'Remover', { estilo: ButtonStyle.Danger, emoji: icone(ehPronto(id) ? 'restaurar' : 'lixeira'), desativado: !admin || !mudado }),
			voltarPara(ID_EML.servicos),
		),
	);
}

const modalServico = (s?: Readonly<Servico>) =>
	modal(`servico:${s?.id ?? ''}`, s ? 'Editar serviço' : 'Adicionar serviço').addLabelComponents(
		rotulo('Nome').setTextInputComponent(campo('nome', { max: 40, obrigatorio: true, valor: s?.nome, dica: 'Ex.: Paramount+' })),
		rotulo('Domínios de onde ele escreve', 'O que vem depois do @, um por linha. Os subdomínios já valem.').setTextInputComponent(campo('dominios', { longo: true, max: 600, obrigatorio: true, valor: s?.dominios.join('\n'), dica: 'paramountplus.com' })),
		rotulo('Tamanho do código', 'Ex.: 6 · 4 a 8 · 6 letras e números').setTextInputComponent(campo('tamanho', { max: 40, obrigatorio: true, valor: s ? descreverTamanhos(s) : '6' })),
		rotulo('Palavras perto do código', 'Só se o serviço usa outras. "Código" e parecidas já valem.').setTextInputComponent(campo('palavras', { max: 300, valor: s?.palavras.join(', ') || undefined })),
		rotulo('Não enviar quando tiver', 'Palavras ou frases que mandam a mensagem para a equipe.').setTextInputComponent(campo('bloqueios', { max: 300, valor: s?.bloqueios.join(', ') || undefined })),
	);

// ---------- Aplicativos ----------

async function telaApps(i: Interacao, aviso?: string): Promise<Painel> {
	const dono = await ehDonoDoBot(i.client, i.user.id);
	const g = aplicativoDe('google');
	const m = aplicativoDe('microsoft');
	const estado = (tem: boolean) => (tem ? `${icone('sucesso')} configurado` : `${icone('info')} não configurado`);
	return painel(
		container([
			texto(
				[
					`## ${icone('chave')} Aplicativos`,
					'-# O registro que deixa as pessoas autorizarem a leitura das caixas. É feito uma vez e vale para o bot inteiro. Configure só o da empresa que cuida da caixa.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					`**Google** · ${estado(!!g)}`,
					'-# Para Gmail e Google Workspace.',
					'1. No [Google Cloud](https://console.cloud.google.com/), crie um projeto e ative a **Gmail API**.',
					'2. Na tela de permissão OAuth, escolha **Externo** e **publique o app** (em teste, a autorização vence em 7 dias).',
					'3. Em **Clientes**, crie um do tipo **App para computador**.',
					'4. Toque em **Google**, aqui embaixo, e cole o ID e a chave secreta.',
				].join('\n'),
			),
			separador(),
			texto(
				[
					`**Microsoft** · ${estado(!!m)}`,
					'-# Para Outlook, Hotmail, Live e Microsoft 365.',
					'1. No [Portal do Azure](https://portal.azure.com/), abra **Microsoft Entra ID → Registros de aplicativo → Novo registro**.',
					'2. Nos tipos de conta, escolha a opção que junta **qualquer locatário e contas pessoais**.',
					'3. Em **Autenticação**, ligue **Permitir fluxos de clientes públicos** e salve.',
					'4. Copie o **ID do aplicativo (cliente)** da **Visão geral**, toque em **Microsoft**, aqui embaixo, e cole.',
					`-# ${icone('info')} Apareceu “criar aplicativos fora de um diretório foi preterida”? Falta a [conta gratuita do Azure](https://azure.microsoft.com/pt-br/free/), que pede cartão e telefone para confirmar quem você é. Sem cartão, use o Google: conecte um Gmail e redirecione para ele os e-mails da outra caixa.`,
				].join('\n'),
			),
			...(dono ? [] : [texto(`-# ${SO_DONO()}`)]),
		]),
		linha(
			botao(`${ID_EML.app}:google`, 'Google', { emoji: icone('chave'), desativado: !dono }),
			botao(`${ID_EML.app}:microsoft`, 'Microsoft', { emoji: icone('chave'), desativado: !dono }),
			botao(`${ID_EML.appTirar}:google`, 'Tirar Google', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !dono || !g }),
			botao(`${ID_EML.appTirar}:microsoft`, 'Tirar Microsoft', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !dono || !m }),
			voltarPara(ID_EML.inicio),
		),
	);
}

/** Os campos nunca vêm preenchidos: o que está guardado não volta para a tela. */
const modalApp = (p: ProvedorId) =>
	p === 'google'
		? modal('app:google', 'Aplicativo do Google').addLabelComponents(
				rotulo('ID do cliente', 'Termina com .apps.googleusercontent.com').setTextInputComponent(campo('id', { max: 200, obrigatorio: true })),
				rotulo('Chave secreta do cliente', 'O Google mostra junto com o ID. Fica cifrada.').setTextInputComponent(campo('segredo', { max: 200 })),
			)
		: modal('app:microsoft', 'Aplicativo da Microsoft').addLabelComponents(rotulo('ID do aplicativo (cliente)', 'Na página "Visão geral" do aplicativo, no Azure.').setTextInputComponent(campo('id', { max: 60, obrigatorio: true })));

// ---------- No ticket ----------

function menusDeContas(d: DadosDosEmails, pedidoId: string, so?: readonly Conta[]) {
	const contas = d.caixas.flatMap((c) => c.contas.map((k) => ({ c, k }))).filter(({ k }) => !so || so.some((x) => x.id === k.id)).sort((a, b) => nomeDoServico(d, a.k.servicoId).localeCompare(nomeDoServico(d, b.k.servicoId), 'pt-BR'));
	return Array.from({ length: Math.min(4, Math.ceil(contas.length / 25)) }, (_, n) =>
		linha(
			lista(
				`${ID_EML.ticketConta}:${pedidoId}:${n}`,
				...contas.slice(n * 25, (n + 1) * 25).map(({ c, k }) => {
					const usam = new Set(vinculosDaConta(d, k.id).map((v) => v.clienteId)).size;
					return opcao(k.id, encurtar(`${nomeDoServico(d, k.servicoId)} · ${k.endereco}`, 95), { emoji: icone('chave'), descricao: `${encurtar(c.nome, 50)} · ${usam ? plural(usam, 'cliente', 'clientes') : 'livre'}` });
				}),
			).setPlaceholder(n ? 'Mais contas' : 'Qual conta foi entregue?'),
		),
	);
}

async function telaDoTicket(i: Interacao, aviso?: string): Promise<Painel> {
	const t = i.channelId ? ticketDoCanal(i.guildId, i.channelId) : undefined;
	if (!t) return painel(container([texto(ruim('abra isto dentro do ticket do cliente'))], COR_ATENCAO));
	const d = lerEmails(i.guildId);
	const ligados = d.vinculos.filter((v) => v.clienteId === t.donoId && vinculoVale(v));
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone('chave')} Conta e códigos · Ticket #${numeroDoTicket(t.numero)}`,
				`${icone('usuario')} **Cliente:** <@${t.donoId}>`,
				...(aviso ? [aviso] : []),
				...(ligados.length ? ['**Já recebe os códigos de:**', ...ligados.slice(0, 8).map((v) => `${icone('check')} ${trecho(nomeDoServico(d, acharConta(d, v.contaId)?.conta.servicoId ?? ''), 30)} · \`${v.pedidoId}\``)] : []),
			].join('\n'),
		),
		separador(),
	];
	let compras: Awaited<ReturnType<typeof buscarComprasDoCliente>> = [];
	let falha: string | null = lojaConfigurada() ? null : comoConectarALoja();
	if (!falha) {
		try {
			compras = await buscarComprasDoCliente(t.donoId, 25);
		} catch {
			falha = 'a loja não respondeu agora: tente de novo';
		}
	}
	if (falha) itens.push(texto(ruim(falha)));
	else if (!compras.length) itens.push(texto(`${icone('info')} Toque em **Ligar pelos e-mails** e escreva o e-mail da compra e o da conta. Só isso.`));
	else {
		itens.push(texto('Escolha o pedido, ou toque em **Ligar pelos e-mails** e escreva o e-mail da compra e o da conta.'));
		itens.push(
			linha(
				lista(
					ID_EML.ticketPedido,
					...compras.map((c) => opcao(c.id, encurtar(`${nomeDoPedido(c.id)} · ${c.itens.map((x) => x.nome).join(', ') || 'pedido'}`, 95), { emoji: icone('pedido'), descricao: `Pago em ${escreverData(c.pagoEm)}` })),
				).setPlaceholder('Escolha o pedido'),
			),
		);
	}
	return painel(container(itens), linha(botao(ID_EML.ticketOutro, 'Ligar pelos e-mails', { estilo: ButtonStyle.Success, emoji: icone('email') })));
}

const modalDosEmails = () =>
	modal('tkoutro', 'Ligar pelos e-mails').addLabelComponents(
		rotulo('E-mail da compra', 'O que o cliente usou no site.').setTextInputComponent(campo('compra', { max: 100, obrigatorio: true, dica: 'cliente@email.com' })),
		rotulo('E-mail da conta', 'O da conta que ele recebeu, onde o código chega.').setTextInputComponent(campo('conta', { max: 100, obrigatorio: true, dica: 'conta@email.com' })),
	);

/** `so`: a equipe escreveu os e-mails, e este serve a mais de um serviço (o "!" leva isso até a escolha). */
function telaEscolherConta(d: DadosDosEmails, pedidoId: string, so?: readonly Conta[]): Painel {
	const menus = menusDeContas(d, `${pedidoId}${so ? '!' : ''}`, so);
	return painel(
		container([
			texto(`## ${icone('chave')} Pedido ${nomeDoPedido(pedidoId)}\n${menus.length ? 'Qual conta este cliente recebeu? Ele vai poder pegar os códigos dela, e só dela.' : 'Nenhuma conta cadastrada ainda. Cadastre em **/painel → Configurações → E-mails**.'}`),
			...menus,
		]),
		linha(voltarPara(ID_EML.ticket)),
	);
}

async function ligarNoTicket(i: Componente, pedido: string, contaId: string) {
	const t = i.channelId ? ticketDoCanal(i.guildId, i.channelId) : undefined;
	if (!t) return mostrar(i, await telaDoTicket(i));
	await i.deferUpdate();
	const peloEmail = pedido.endsWith('!');
	const r = await ligarPedido(i.guild, i.user.id, { contaId, clienteId: t.donoId, pedidoId: pedido.replace('!', ''), confirmado: peloEmail, ...(peloEmail ? { como: 'equipe' as const, desde: Date.now() - ANTES_DO_PEDIDO } : {}) });
	return 'erro' in r ? mostrar(i, await telaDoTicket(i, ruim(r.erro))) : avisarQueLigou(i, t, [r.vinculo]);
}

/** O cliente já pode pegar o código: aviso no ticket, com o botão. */
async function avisarQueLigou(i: Interacao, t: Readonly<Ticket>, vinculos: Vinculo[]) {
	const d = verEmails(i.guildId);
	const servico = [...new Set(vinculos.map((v) => nomeDoServico(d, acharConta(d, v.contaId)?.conta.servicoId ?? '')))].join(' e ');
	const canal = canalDeTexto(i.guild, t.canalId);
	const avisou = await canal
		?.send(mensagemDoCodigo(t.donoId, `${icone('chave')} <@${t.donoId}>, o seu pedido ${nomeDoPedido(vinculos[0].pedidoId)} já pode receber os códigos do **${trecho(servico, 40)}**. Quando a tela do serviço pedir um código, toque no botão: ele aparece só para você.`))
		.catch(() => null);
	await atualizarAbertura(i.guild, t.canalId);
	await mostrar(i, await telaDoTicket(i, avisou ? bom(`Pedido ligado ao **${trecho(servico, 40)}**. Avisei o cliente aqui no ticket.`) : ruim('liguei o pedido, mas não consegui avisar no ticket: confira as minhas permissões no canal')));
}

// ---------- Botões, menus e formulários ----------

/** O que só o dono do servidor e o Administrador podem usar. */
const DE_ADMIN = new Set<string>(
	[
		ID_EML.ligar, ID_EML.ativar, ID_EML.renomear, ID_EML.reconectar, ID_EML.remover, ID_EML.removerSim, ID_EML.conectar, ID_EML.com, ID_EML.varios, ID_EML.colar, ID_EML.jaAutorizei, ID_EML.cancelar,
		ID_EML.contaNova, ID_EML.contaEditar, ID_EML.contaRemover, ID_EML.contaRemoverSim, ID_EML.servicoNovo, ID_EML.servicoEditar, ID_EML.servicoVoltar, ID_EML.regras,
	].map((id) => id.split(':')[1]),
);
const MODAIS_DE_ADMIN = new Set(['conectar', 'site', 'varios', 'colar', 'conta', 'contaed', 'renomear', 'servico', 'regras']);

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('eml:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarBotao(i);
	return true;
}

async function tratarBotao(i: Componente) {
	const partes = i.customId.split(':');
	const [, acao, a = '', b = ''] = partes;
	const id = `eml:${acao}`;
	const { guild, member, guildId } = i;
	const valor = i.isStringSelectMenu() ? (i.values[0] ?? '') : '';
	if (DE_ADMIN.has(acao) && !ehAdministrador(member, i.memberPermissions)) return i.reply({ content: SO_ADMIN(), flags: 'Ephemeral' });
	const d = lerEmails(guildId);

	switch (id) {
		case ID_EML.inicio:
			return mostrar(i, painelEmails(member, undefined, a));
		case ID_EML.ligar: {
			const ativo = mudarEmails(guildId, (x) => {
				x.ativo = !x.ativo;
				auditar(x, i.user.id, x.ativo ? 'Ligou o monitoramento' : 'Pausou o monitoramento');
			}).ativo;
			return mostrar(i, painelEmails(member, bom(ativo ? 'Monitoramento ligado.' : 'Monitoramento pausado: não leio nenhuma caixa e os clientes não recebem códigos.')));
		}
		case ID_EML.caixas:
			return mostrar(i, telaCaixa(member, valor));
		case ID_EML.caixa:
			return mostrar(i, telaCaixa(member, a));
		case ID_EML.ativar: {
			const novo = mudarEmails(guildId, (x) => {
				const c = acharCaixa(x, a);
				if (!c) return;
				c.ativa = !c.ativa;
				auditar(x, i.user.id, `${c.ativa ? 'Ativou' : 'Pausou'} a caixa ${c.endereco}`);
			});
			return mostrar(i, telaCaixa(member, a, bom(acharCaixa(novo, a)?.ativa ? 'Caixa ativada.' : 'Caixa pausada.')));
		}
		case ID_EML.testar: {
			if (!acharCaixa(d, a)) return mostrar(i, painelEmails(member, SUMIU()));
			await i.deferUpdate();
			await lerCaixa(guildId, a);
			const c = acharCaixa(verEmails(guildId), a);
			return mostrar(i, telaCaixa(member, a, c?.conexao.estado === 'ok' && ultimaLeitura(a) ? bom('Li a caixa agora e deu tudo certo.') : ruim(`não consegui ler a caixa${c?.conexao.motivo ? `: ${c.conexao.motivo}` : ' agora: tente de novo em um minuto'}`)));
		}
		case ID_EML.renomear: {
			const c = acharCaixa(d, a);
			if (!c || !i.isButton()) return mostrar(i, painelEmails(member, SUMIU()));
			return i.showModal(modal(`renomear:${a}`, 'Renomear caixa').addLabelComponents(rotulo('Nome da caixa no painel').setTextInputComponent(campo('nome', { max: 60, obrigatorio: true, valor: c.nome }))));
		}
		case ID_EML.reconectar: {
			const c = acharCaixa(d, a);
			if (!c || !i.isButton()) return mostrar(i, painelEmails(member, SUMIU()));
			return i.showModal(c.provedor === 'site' ? modalSite(d, c) : modalConectar(c.provedor, c));
		}
		case ID_EML.remover: {
			const c = acharCaixa(d, a);
			if (!c) return mostrar(i, painelEmails(member, SUMIU()));
			const ligados = d.vinculos.filter((v) => v.caixaId === a && vinculoVale(v)).length;
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Remover esta caixa?',
					linhas: [`Paro de ler **${trecho(c.endereco, 80)}** e apago a autorização dela.`, `Saem também ${plural(c.contas.length, 'conta', 'contas')} e ${plural(ligados, 'pedido ligado', 'pedidos ligados')}. O histórico fica.`],
					sim: { id: `${ID_EML.removerSim}:${a}`, rotulo: 'Sim, remover', emoji: icone('lixeira') },
					nao: { id: `${ID_EML.caixa}:${a}` },
					emoji: icone('aviso'),
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		case ID_EML.removerSim: {
			await i.deferUpdate();
			const provedor = acharCaixa(d, a)?.provedor;
			const r = await removerCaixa(guild, i.user.id, a);
			if (!r) return mostrar(i, painelEmails(member, SUMIU()));
			if (provedor === 'site') return mostrar(i, painelEmails(member, bom('Caixa removida e link apagado. No site do fornecedor o link continua funcionando: se precisar, peça para ele trocar.')));
			const onde = provedor === 'google' ? 'https://myaccount.google.com/connections' : 'https://account.live.com/consent/Manage';
			return mostrar(i, painelEmails(member, bom(`Caixa removida.${r.revogada ? ' A autorização também foi cancelada no Google.' : ` Para cancelar a autorização também no provedor, o dono da caixa usa [esta página](${onde}).`}`)));
		}

		case ID_EML.conectar:
			return mostrar(i, telaConectar());
		case ID_EML.com:
			if (a === 'site' && i.isButton()) return i.showModal(modalSite(d));
			if ((a !== 'google' && a !== 'microsoft') || !i.isButton()) return mostrar(i, telaConectar());
			return i.showModal(modalConectar(a));
		case ID_EML.varios:
			if (!i.isButton()) return;
			return i.showModal(modalVarios(d, a));
		case ID_EML.colar:
			if (!i.isButton()) return;
			return i.showModal(modal('colar', 'Colar o endereço').addLabelComponents(rotulo('Endereço da página que não abriu', 'Começa com http://127.0.0.1:53682').setTextInputComponent(campo('endereco', { longo: true, max: 2000, obrigatorio: true }))));
		case ID_EML.jaAutorizei:
			await i.deferUpdate();
			return mostrar(i, depoisDeAutorizar(i, await terminarComMicrosoft(guild, i.user.id)));
		case ID_EML.cancelar:
			cancelarConexao(guildId, i.user.id);
			return mostrar(i, painelEmails(member, `${icone('info')} Conexão cancelada.`));

		case ID_EML.contaNova: {
			const c = acharCaixa(d, a);
			if (!c || !i.isButton()) return mostrar(i, painelEmails(member, SUMIU()));
			return i.showModal(modalConta(d, c));
		}
		case ID_EML.contas:
			return mostrar(i, telaConta(member, valor));
		case ID_EML.conta:
			return mostrar(i, telaConta(member, a));
		case ID_EML.contaEditar: {
			const k = acharConta(d, a);
			if (!k || !i.isButton()) return mostrar(i, painelEmails(member, SUMIU()));
			return i.showModal(modalConta(d, k.caixa, k.conta));
		}
		case ID_EML.contaRemover: {
			const k = acharConta(d, a);
			if (!k) return mostrar(i, painelEmails(member, SUMIU()));
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Remover esta conta?',
					linhas: [`**${trecho(nomeDoServico(d, k.conta.servicoId), 40)}** · ${trecho(k.conta.endereco, 80)}`, `${plural(vinculosDaConta(d, a).length, 'pedido ligado deixa', 'pedidos ligados deixam')} de receber os códigos.`],
					sim: { id: `${ID_EML.contaRemoverSim}:${a}`, rotulo: 'Sim, remover', emoji: icone('lixeira') },
					nao: { id: `${ID_EML.conta}:${a}` },
					emoji: icone('aviso'),
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		case ID_EML.contaRemoverSim: {
			const k = acharConta(d, a);
			if (!k) return mostrar(i, painelEmails(member, SUMIU()));
			mudarEmails(guildId, (x) => {
				const c = acharCaixa(x, k.caixa.id);
				if (c) c.contas = c.contas.filter((y) => y.id !== a);
				x.vinculos = x.vinculos.filter((v) => v.contaId !== a);
				auditar(x, i.user.id, `Removeu a conta ${nomeDoServico(x, k.conta.servicoId)} (${k.conta.endereco})`);
			});
			return mostrar(i, telaCaixa(member, k.caixa.id, bom('Conta removida.')));
		}

		case ID_EML.pedidos:
			return mostrar(i, telaPedidos(guild, a));
		case ID_EML.pedido: {
			const v = d.vinculos.find((x) => x.id === valor);
			if (!v) return mostrar(i, telaPedidos(guild, a, SUMIU()));
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Desligar este pedido?',
					linhas: [`<@${v.clienteId}> deixa de receber os códigos do pedido \`${v.pedidoId}\`.`],
					sim: { id: `${ID_EML.desligarPedido}:${v.id}:${a}`, rotulo: 'Sim, desligar', emoji: icone('sem_link') },
					nao: { id: `${ID_EML.pedidos}:${a}` },
					emoji: icone('aviso'),
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		case ID_EML.desligarPedido:
			return mostrar(i, telaPedidos(guild, b, desligarPedido(guild, i.user.id, a) ? bom('Pedido desligado.') : SUMIU()));
		case ID_EML.ligarPedido:
			if (!acharConta(d, a) || !i.isButton()) return mostrar(i, painelEmails(member, SUMIU()));
			return i.showModal(modalLigarPedido(a));

		case ID_EML.historico:
			return mostrar(i, telaHistorico(guild, a, b));
		case ID_EML.filtro:
			return mostrar(i, telaHistorico(guild, valor, 0));
		case ID_EML.consultas:
			return mostrar(i, telaConsultas(guild, a));
		case ID_EML.auditoria:
			return mostrar(i, telaAuditoria(guild, a));

		case ID_EML.servicos:
			return mostrar(i, telaServicos(member));
		case ID_EML.servico:
			return mostrar(i, telaServico(member, valor));
		case ID_EML.servicoNovo:
			if (!i.isButton()) return;
			return i.showModal(modalServico());
		case ID_EML.servicoEditar: {
			const s = servicosDe(d).find((x) => x.id === a);
			if (!s || !i.isButton()) return mostrar(i, telaServicos(member, SUMIU()));
			return i.showModal(modalServico(s));
		}
		case ID_EML.servicoVoltar: {
			const usam = d.caixas.flatMap((c) => c.contas).filter((k) => k.servicoId === a).length;
			if (!ehPronto(a) && usam) return mostrar(i, telaServico(member, a, ruim(`${plural(usam, 'conta usa', 'contas usam')} este serviço: remova antes`)));
			mudarEmails(guildId, (x) => {
				auditar(x, i.user.id, `${ehPronto(a) ? 'Voltou ao original' : 'Removeu'} o serviço ${nomeDoServico(x, a)}`);
				x.servicos = x.servicos.filter((s) => s.id !== a);
			});
			return mostrar(i, ehPronto(a) ? telaServico(member, a, bom('Voltou ao original.')) : telaServicos(member, bom('Serviço removido.')));
		}
		case ID_EML.regras:
			if (!i.isButton()) return;
			return i.showModal(
				modal('regras', 'Regras').addLabelComponents(
					rotulo('Códigos por hora para cada cliente', 'De 1 a 20.').setTextInputComponent(campo('hora', { max: 2, obrigatorio: true, valor: String(d.regras.porHora) })),
					rotulo('Por quantos dias o pedido vale', 'Vale para os próximos pedidos ligados. 0 = sem prazo.').setTextInputComponent(campo('dias', { max: 4, obrigatorio: true, valor: String(d.regras.dias) })),
					rotulo('Mandar o código pela conversa', 'A IA (ou o bot) pede os dois e-mails e manda o código no ticket.').setCheckboxComponent(new CheckboxBuilder().setCustomId('conversa').setDefault(regraLigada(d, 'conversa'))),
					rotulo('Ligar o pedido sozinho', 'Pelo e-mail da compra e o da conta, sem esperar a equipe.').setCheckboxComponent(new CheckboxBuilder().setCustomId('sozinho').setDefault(regraLigada(d, 'sozinho'))),
					rotulo('Enviar códigos de recuperação de senha', 'Só de contas com um cliente. Quem recebe pode trocar a senha.').setCheckboxComponent(new CheckboxBuilder().setCustomId('recuperacao').setDefault(regraLigada(d, 'recuperacao'))),
				),
			);

		case ID_EML.apps:
			return mostrar(i, await telaApps(i));
		case ID_EML.app:
		case ID_EML.appTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return i.reply({ content: SO_DONO(), flags: 'Ephemeral' });
			if ((a !== 'google' && a !== 'microsoft') || !i.isButton()) return mostrar(i, await telaApps(i));
			if (id === ID_EML.app) return i.showModal(modalApp(a));
			salvarAplicativo(a, null);
			mudarEmails(guildId, (x) => auditar(x, i.user.id, `Tirou o aplicativo do ${PROVEDORES[a].nome}`));
			return mostrar(i, await telaApps(i, bom('Aplicativo removido. As caixas dele param de ser lidas até você configurar outro.')));
		}

		case ID_EML.ticket:
			// Vindo do painel da equipe ou do próprio passo a passo: a mensagem já é só de quem clicou
			await i.deferUpdate();
			return mostrar(i, await telaDoTicket(i));
		case ID_EML.ticketPedido:
			return mostrar(i, telaEscolherConta(d, valor));
		case ID_EML.ticketConta:
			return ligarNoTicket(i, a, valor);
		case ID_EML.ticketOutro:
			if (!i.isButton()) return;
			return i.showModal(modalDosEmails());
		default:
			return mostrar(i, painelEmails(member));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const [, , nome, a = '', b = ''] = i.customId.split(':');
	const { guild, member, guildId } = i;
	const ler = (campoId: string) => {
		try {
			return i.fields.getTextInputValue(campoId).trim();
		} catch {
			return '';
		}
	};
	if (MODAIS_DE_ADMIN.has(nome) && !ehAdministrador(member, i.memberPermissions)) return i.reply({ content: SO_ADMIN(), flags: 'Ephemeral' });
	const d = lerEmails(guildId);

	switch (nome) {
		case 'conectar': {
			if (a !== 'google' && a !== 'microsoft') return mostrar(i, telaConectar());
			if (!marcado(i, 'autorizo')) return mostrar(i, b ? telaCaixa(member, b, ruim('marque que você é o dono da caixa ou tem a autorização dele')) : telaConectar(ruim('marque que você é o dono da caixa ou tem a autorização dele')));
			await i.deferUpdate();
			try {
				await comecarConexao(guildId, i.user.id, a, { nome: ler('nome'), caixaId: b || undefined });
				return mostrar(i, telaAutorizar(guildId, i.user.id));
			} catch (e) {
				if (!(e instanceof ErroDoEmail)) throw e;
				return mostrar(i, b ? telaCaixa(member, b, ruim(e.message)) : telaConectar(ruim(e.message)));
			}
		}
		case 'site': {
			const voltar = (aviso: string) => mostrar(i, a ? telaCaixa(member, a, aviso) : telaConectar(aviso));
			if (!marcado(i, 'autorizo')) return voltar(ruim('marque que você é o dono da caixa ou tem a autorização dele'));
			await i.deferUpdate();
			const r = a ? await trocarLink(guild, i.user.id, a, ler('link')) : await conectarPeloLink(guild, i.user.id, { link: ler('link'), servicoId: i.fields.getStringSelectValues('servico')[0] ?? '', endereco: ler('endereco').toLowerCase() });
			if ('erro' in r) return voltar(ruim(r.erro));
			return mostrar(i, telaCaixa(member, r.caixaId, [bom(a ? 'Link trocado.' : 'Caixa conectada e conta cadastrada. Agora ligue o pedido do cliente: abra a conta aqui embaixo ou use **Painel Staff → Conta e códigos** no ticket dele.'), ...(r.aviso ? [ruim(r.aviso)] : [])].join('\n')));
		}
		case 'varios': {
			if (!marcado(i, 'autorizo')) return mostrar(i, telaConectar(ruim('marque que você é o dono das caixas ou tem a autorização deles')));
			const servicoId = i.fields.getStringSelectValues('servico')[0] ?? '';
			const { itens, linksSemEmail, sobrou } = lerListaDeLinks(ler('lista'));
			if (!itens.length) return mostrar(i, telaConectar(ruim(`não achei nenhum e-mail na lista. Cada linha é assim: conta1@email.com:${EXEMPLO_DE_LINK.replace(/[^/]+$/, 'conta1')}`)));
			await i.deferUpdate();
			const feitos = await conectarVarios(guild, i.user.id, servicoId, itens.slice(0, MAX_LINKS_POR_VEZ));
			return mostrar(
				i,
				telaVarios(lerEmails(guildId), servicoId, feitos, [
					...(itens.length > MAX_LINKS_POR_VEZ ? [ruim(`são até ${MAX_LINKS_POR_VEZ} por vez: ${plural(itens.length - MAX_LINKS_POR_VEZ, 'ficou', 'ficaram')} de fora. Mande o resto em **Adicionar mais**`)] : []),
					...(linksSemEmail ? [ruim(`${plural(linksSemEmail, 'link veio', 'links vieram')} sem o e-mail na frente e não ${linksSemEmail === 1 ? 'entrou' : 'entraram'}`)] : []),
					...(sobrou ? [`-# ${icone('info')} Havia mais texto entre o e-mail e o link. Não guardei: a senha não é necessária.`] : []),
				]),
			);
		}
		case 'colar':
			await i.deferUpdate();
			return mostrar(i, depoisDeAutorizar(i, await terminarComGoogle(guild, i.user.id, ler('endereco'))));
		case 'renomear': {
			const novo = ler('nome').slice(0, 60);
			if (!acharCaixa(d, a) || !novo) return mostrar(i, telaCaixa(member, a, novo ? undefined : ruim('escreva um nome')));
			mudarEmails(guildId, (x) => {
				acharCaixa(x, a)!.nome = novo;
				auditar(x, i.user.id, `Renomeou a caixa ${acharCaixa(x, a)!.endereco} para "${novo}"`);
			});
			return mostrar(i, telaCaixa(member, a, bom('Nome mudado.')));
		}
		case 'conta':
		case 'contaed': {
			const achada = nome === 'contaed' ? acharConta(d, a) : undefined;
			const caixa = achada?.caixa ?? acharCaixa(d, a);
			if (!caixa || (nome === 'contaed' && !achada)) return mostrar(i, painelEmails(member, SUMIU()));
			const voltar = (aviso: string) => mostrar(i, achada ? telaConta(member, a, aviso) : telaCaixa(member, caixa.id, aviso));
			const servicoId = i.fields.getStringSelectValues('servico')[0] ?? '';
			const endereco = ler('endereco').toLowerCase();
			const erro = erroDaConta(d, servicoId, endereco, achada?.conta.id);
			if (erro) return voltar(ruim(erro));
			if (!achada && caixa.contas.length >= MAX_CONTAS) return voltar(ruim(`são até ${MAX_CONTAS} contas por caixa`));
			mudarEmails(guildId, (x) => {
				const c = acharCaixa(x, caixa.id)!;
				const atual = achada && c.contas.find((k) => k.id === achada.conta.id);
				if (atual) Object.assign(atual, { servicoId, endereco });
				else c.contas.push({ id: novoId(), servicoId, endereco });
				auditar(x, i.user.id, `${atual ? 'Editou' : 'Adicionou'} a conta ${nomeDoServico(x, servicoId)} (${endereco}) na caixa ${c.endereco}`);
			});
			void registrarEvento(guild, 'emails.config', { por: i.user.id, linhas: [['O que mudou', achada ? 'conta editada' : 'conta adicionada'], ['Conta', escrito(nomeDoServico(d, servicoId), 40)], ['Caixa', escrito(caixa.nome, 60)]] });
			return voltar(bom(achada ? 'Conta salva.' : 'Conta adicionada. Agora ligue o pedido do cliente, aqui ou no ticket dele.'));
		}
		case 'pedido': {
			const cliente = i.fields.getSelectedUsers('cliente', true).first();
			if (!cliente || cliente.bot) return mostrar(i, telaConta(member, a, ruim('escolha o cliente (uma pessoa, não um bot)')));
			await i.deferUpdate();
			const k = acharConta(d, a)?.conta;
			if (!k) return mostrar(i, painelEmails(member, SUMIU()));
			const r = await ligarPelaEquipe(guild, i.user.id, { clienteId: cliente.id, compra: ler('compra'), conta: k.endereco, contaId: a });
			return mostrar(i, telaConta(member, a, 'erro' in r ? ruim(r.erro) : bom(`Pedido ligado: <@${cliente.id}> pega os códigos no ticket dele.`)));
		}
		case 'tkoutro': {
			await i.deferUpdate();
			const t = i.channelId ? ticketDoCanal(guildId, i.channelId) : undefined;
			if (!t) return mostrar(i, await telaDoTicket(i));
			const r = await ligarPelaEquipe(guild, i.user.id, { clienteId: t.donoId, compra: ler('compra'), conta: ler('conta') });
			if ('erro' in r) return mostrar(i, await telaDoTicket(i, ruim(r.erro)));
			return 'contas' in r ? mostrar(i, telaEscolherConta(d, r.pedidoId, r.contas)) : avisarQueLigou(i, t, r.vinculos);
		}
		case 'servico': {
			const antes = servicosDe(d).find((s) => s.id === a);
			if (a && !antes) return mostrar(i, telaServicos(member, SUMIU()));
			const voltar = (aviso: string, id = a) => mostrar(i, id ? telaServico(member, id, aviso) : telaServicos(member, aviso));
			const dominios = lerDominios(ler('dominios'));
			const tamanho = lerTamanhos(ler('tamanho'));
			const titulo = encurtar(ler('nome'), 40);
			if ('erro' in dominios) return voltar(ruim(dominios.erro));
			if (!tamanho) return voltar(ruim('o tamanho do código vai de 4 a 10 (ex.: 6, ou 4 a 8)'));
			if (!titulo) return voltar(ruim('escreva o nome do serviço'));
			if (!a && servicosDe(d).length >= MAX_SERVICOS) return voltar(ruim(`são até ${MAX_SERVICOS} serviços`));
			const dele = servicosDe(d).find((s) => s.id !== a && s.dominios.some((x) => dominios.dominios.includes(x)));
			if (dele) return voltar(ruim(`um desses domínios já é do ${dele.nome}`));
			const novo: Servico = { id: a || `s${novoId()}`, nome: titulo, dominios: dominios.dominios, ...tamanho, palavras: lerPalavras(ler('palavras')), bloqueios: lerPalavras(ler('bloqueios')) };
			mudarEmails(guildId, (x) => {
				x.servicos = [...x.servicos.filter((s) => s.id !== novo.id), novo];
				auditar(x, i.user.id, `${antes ? 'Editou' : 'Adicionou'} o serviço ${novo.nome}`);
			});
			void registrarEvento(guild, 'emails.config', { por: i.user.id, linhas: [['O que mudou', antes ? 'serviço editado' : 'serviço adicionado'], ['Serviço', escrito(novo.nome, 40)]] });
			return voltar(bom('Serviço salvo.'), novo.id);
		}
		case 'regras': {
			const porHora = lerInteiro(ler('hora'), 1, 20);
			const dias = lerInteiro(ler('dias'), 0, 3650);
			const [conversa, sozinho, recuperacao] = ['conversa', 'sozinho', 'recuperacao'].map((c) => marcado(i, c));
			if (porHora === null || dias === null) return mostrar(i, painelEmails(member, ruim('os códigos por hora vão de 1 a 20, e os dias de 0 a 3650')));
			mudarEmails(guildId, (x) => {
				x.regras = { ...x.regras, porHora, dias, conversa, sozinho, recuperacao };
				auditar(x, i.user.id, `Mudou as regras: ${porHora} por hora, ${dias || 'sem'} ${dias ? 'dias' : 'prazo'}, pela conversa ${conversa ? 'sim' : 'não'}, ligar sozinho ${sozinho ? 'sim' : 'não'}, recuperação ${recuperacao ? 'sim' : 'não'}`);
			});
			return mostrar(i, painelEmails(member, bom('Regras salvas.')));
		}
		case 'app': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return i.reply({ content: SO_DONO(), flags: 'Ephemeral' });
			const clientId = ler('id');
			const segredo = ler('segredo');
			if (a === 'google') {
				if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return mostrar(i, await telaApps(i, ruim('o ID do cliente do Google termina com .apps.googleusercontent.com')));
				salvarAplicativo('google', { clientId, segredo: segredo || null });
			} else if (a === 'microsoft') {
				if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId)) return mostrar(i, await telaApps(i, ruim('o ID do aplicativo da Microsoft tem este formato: 00000000-0000-0000-0000-000000000000')));
				salvarAplicativo('microsoft', { clientId, segredo: null });
			} else return mostrar(i, await telaApps(i));
			mudarEmails(guildId, (x) => auditar(x, i.user.id, `Configurou o aplicativo do ${PROVEDORES[a].nome}`));
			return mostrar(i, await telaApps(i, bom('Aplicativo salvo. Agora dá para conectar as caixas.')));
		}
		default:
			return mostrar(i, painelEmails(member));
	}
}

