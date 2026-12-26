import {
	AttachmentBuilder,
	ButtonStyle,
	ChannelType,
	FileBuilder,
	MessageFlags,
	ModalBuilder,
	StringSelectMenuBuilder,
	UserSelectMenuBuilder,
	type ButtonInteraction,
	type Guild,
	type Message,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
} from 'discord.js';
import { integracaoAqui } from '../clientes/dados';
import { corDoTema, icone } from '../emojis';
import { resumirParaAEquipe } from '../ia/atendente';
import { PROVEDORES, conectar, desconectar, escolherModelo, iaConfigurada, nomeDoModelo, origemDaChave, provedorDaChave, provedorDaIa, temChave, traduzirErro, usarProvedor, type ProvedorDaIa } from '../ia/provedor';
import { atualizarBase, baseDoSite } from '../ia/conhecimento';
import { CAMPOS_DA_MEMORIA, mudarMemoria, restaurarMemoria, textoPermanente } from '../ia/memoria';
import { MAX_EXEMPLO, MAX_EXEMPLOS, MAX_LICOES, MAX_ESTILO, MAX_INFORMACAO, contarPedido, dentroDoLimiteDiario, lerIa, novoIdDeLicao, salvarIa, verIa } from '../ia/dados';
import { emailsEmUso } from '../emails/dados';
import { registrarEvento, type Registro } from '../logs/registrar';
import { emailCadastrado, identifica, lerConfig } from '../identificacao/dados';
import { iniciarIdentificacao } from '../identificacao/fluxo';
import { CAMPO_DO_EMAIL } from '../identificacao/ids';
import { lerEmail } from '../identificacao/verificacao';
import { recebeAqui } from '../pedidos/dados';
import { telaDosPedidos } from '../pedidos/ticket';
import { ehDonoDoBot } from '../permissoes';
import { renomearCanal } from '../util/canal-privado';
import { insistir, mandar, sumiu } from '../util/discord';
import { imagemDoFormulario, type ImagemEnviada } from '../util/links';
import { escreverData, lerHorario } from '../util/tempo';
import { Tentativas } from '../util/tentativas';
import { segundos } from '../util/texto';
import { comTrava } from '../util/trava';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	botao,
	campo,
	canalDeTexto,
	lerInteiro,
	container,
	linha,
	marcado,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type Painel,
	valorDoCampo,
	botaoLink,
} from '../util/ui';
import { mandarNaDm } from '../util/membros';
import { ErroDeUsuario, explicarErro, lerCorHex, lerEmoji } from '../util/validacao';
import {
	ESPERA_AVISAR,
	ESPERA_CHAMAR,
	abrirTicket,
	adicionarPessoas,
	alternarCall,
	assumirTicket,
	atualizarAbertura,
	cargosQueAtendem,
	chamarEquipe,
	ehDaEquipe,
	estaFechando,
	fecharTicket,
	guardarAvaliacaoPostada,
	iaDisponivel,
	largarTicket,
	mudarAssunto,
	mudarTicket,
	nomesPara,
	pararIa,
	problemaParaAbrir,
	registrarComentario,
	registrarNota,
	tirarPessoa,
	type ResultadoDaAbertura,
} from './atendimento';
import {
	MAX_BOTOES,
	MAX_OPCOES,
	MAX_PAINEIS,
	MAX_PERGUNTAS,
	acharOpcao,
	acharPainel,
	lerTickets,
	mudarTickets,
	novoIdCurto,
	novoIdDePainel,
	numeroDoTicket,
	opcaoPadrao,
	painelPadrao,
	salvarTickets,
	slug,
	verTickets,
	type DadosTickets,
	type ImagemDoPainel,
	type OpcaoDeTicket,
	type PainelDeTicket,
	type Ticket,
	type TicketFechado,
} from './dados';
import { agendarRespostaDaIa } from './eventos';
import { ACAO, ID_IAC, ID_TKC, ID_TKT, ID_TKTDM, IMAGEM_DO_TICKET, MODAL_TKT, OPCOES_DO_TICKET } from './ids';
import { avaliacaoNoCanal, avaliacaoRecebida, avisoNoTicket, dmDoProduto, ehFalaDaIa, mensagemDoPainel, painelDaEquipe, painelDoCliente } from './mensagens';
import { apagarMensagemDoPainel, atualizarPainelEmBreve, atualizarPaineisEmBreve, enviarPainel, iaNoPainel } from './paineis';
import {
	aviso,
	CAMPOS_DO_FORMULARIO,
	licoesOrdenadas,
	modalAparencia,
	modalBloqueados,
	modalCanalDaConfig,
	modalCanalDoPainel,
	modalCargosDaOpcao,
	modalCategoriaDaOpcao,
	modalChaveDaIa,
	modalDuvidas,
	modalEnsinar,
	modalEstilo,
	modalHorario,
	modalImagemDaOpcao,
	modalImagemDoPainel,
	modalLicao,
	modalLimites,
	modalLimitesDaIa,
	modalMemoria,
	modalModelo,
	modalPergunta,
	modalTextosDaOpcao,
	painelTickets,
	SUMIU,
	SUMIU_OPCAO,
	telaApagarLicao,
	telaApagarPainel,
	telaConfig,
	telaDaOpcao,
	telaDoPainel,
	telaEquipe,
	telaIa,
	telaLicao,
	telaLicoes,
	telaLimpar,
	telaMemoria,
	telaRemoverOpcao,
	telaRestaurarMemoria,
	telaZerar,
} from './painel';
import { lerConversa, montarTranscript } from './transcript';

export { painelTickets } from './painel';

/**
 * Os botões, menus e formulários dos tickets:
 * - `tkt:` o painel no canal (abrir) e os botões de dentro do ticket (qualquer um clica; o bot
 *   confere se é o cliente ou a equipe);
 * - `tkc:` e `iac:` as telas de configuração (/painel → Tickets), com a permissão conferida antes.
 */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	const prefixo = i.customId.split(':')[0];
	if (prefixo === 'tkt') {
		if (i.isModalSubmit()) await tratarModalDoTicket(i);
		else await tratarTicket(i);
		return true;
	}
	if (prefixo === 'tkc') {
		if (i.isModalSubmit()) await tratarModalDaConfig(i);
		else await tratarConfig(i);
		return true;
	}
	if (prefixo === 'iac') {
		if (i.isModalSubmit()) await tratarModalDaIa(i);
		else await tratarIa(i);
		return true;
	}
	return false;
}

const sucesso = (mensagem: string) => `${icone('sucesso')} ${mensagem}`;
/** Uma resposta curta só para quem clicou. */
const soParaVoce = (conteudo: string, ...extras: ReturnType<typeof linha>[]): Painel => painel(container([texto(conteudo)], corDoTema()), ...extras);
const responder = (i: Componente | ModalSubmitInteraction<'cached'>, p: Painel) => i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });

const opcaoDoTicket = (guildId: string, t: Pick<Ticket, 'painelId' | 'opcaoId'>) => {
	const d = verTickets(guildId) as DadosTickets | undefined;
	return d ? acharOpcao(acharPainel(d, t.painelId), t.opcaoId) : undefined;
};

const linkDoCanal = (guildId: string, canalId: string) => `https://discord.com/channels/${guildId}/${canalId}`;

// ---------- Abrir ----------

/** Os painéis com mais de 5 opções (ou no estilo menu) usam o menu. */
const usaMenu = (p: PainelDeTicket) => p.estilo === 'menu' || p.opcoes.length > MAX_BOTOES;

/** O menu do painel volta a ficar sem nada escolhido (o Discord deixa marcado o último escolhido). */
function painelSemEscolha(guild: Guild, p: PainelDeTicket) {
	const d = verTickets(guild.id);
	return { components: mensagemDoPainel(p, d!.config.horario, iaNoPainel(guild.id, p), guild).components, allowedMentions: { parse: [] as [] } };
}

function respostaDaAbertura(guildId: string, r: ResultadoDaAbertura): Painel {
	if ('erro' in r) return soParaVoce(aviso(`não abri o ticket: ${r.erro}`));
	return soParaVoce(sucesso(`Seu ticket foi aberto: ${r.canal}. A equipe responde por lá.`), linha(botaoLink('Ir para o ticket', linkDoCanal(guildId, r.canal.id))));
}

/**
 * Quem já confirmou o e-mail num ticket anterior não responde de novo: o ticket começa com as compras dele. Com a
 * integração do site, ninguém responde: o bot reconhece a pessoa pelo Discord.
 */
const pedeEmail = (o: OpcaoDeTicket, guildId: string, userId: string) => identifica(guildId, o) && !integracaoAqui(guildId) && o.perguntas.length < MAX_PERGUNTAS && !emailCadastrado(guildId, userId);

/** O que o cliente escreveu no formulário que não passou. */
const aberturas = new Tentativas<Record<string, string>>();

function modalDeAbertura(p: PainelDeTicket, o: OpcaoDeTicket, guildId: string, userId: string, escrito?: Record<string, string>) {
	const titulo = o.nome.replace(/\s+/g, ' ').trim();
	const m = new ModalBuilder().setCustomId(`${ID_TKT.form}:${p.id}:${o.id}`).setTitle(titulo.length > 45 ? `${titulo.slice(0, 44)}…` : titulo || 'Abrir ticket');
	// O e-mail da compra entra no formulário quando sobra lugar (sem lugar, o cartão no ticket pede)
	if (pedeEmail(o, guildId, userId)) {
		m.addLabelComponents(
			rotulo(lerConfig(guildId).textos.pergunta.slice(0, 45), 'Vazio se não for sobre uma compra. Depois de confirmado, não pergunto de novo.').setTextInputComponent(campo(CAMPO_DO_EMAIL, { max: 200, dica: 'voce@exemplo.com', valor: escrito?.[CAMPO_DO_EMAIL] })),
		);
	}
	for (const q of o.perguntas.slice(0, MAX_PERGUNTAS)) {
		m.addLabelComponents(rotulo(q.titulo.slice(0, 45)).setTextInputComponent(campo(q.id, { longo: q.longo, dica: q.dica || undefined, max: q.longo ? 1000 : 200, obrigatorio: q.obrigatorio, valor: escrito?.[q.id] })));
	}
	return m;
}

async function pedirAbertura(i: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, painelId: string, opcaoId: string) {
	const d = verTickets(i.guildId) as DadosTickets | undefined;
	const p = d && acharPainel(d, painelId);
	const o = acharOpcao(p, opcaoId);
	// No menu, o painel é atualizado (para tirar a escolha) e a resposta vem depois, só para a pessoa
	const pelaLista = i.isStringSelectMenu() && p;
	const avisar = async (painelDaResposta: Painel) => {
		if (pelaLista) {
			await i.update(painelSemEscolha(i.guild, p));
			return i.followUp({ ...painelDaResposta, flags: FLAGS_PAINEL_NOVO });
		}
		return responder(i, painelDaResposta);
	};
	if (!p || !o) return avisar(soParaVoce(aviso('essa opção não existe mais: avise a equipe')));
	const problema = problemaParaAbrir(i.guild, i.user.id);
	if (problema) return avisar(soParaVoce(aviso(`não dá para abrir um ticket: ${problema}`)));
	if (o.gamepass && recebeAqui(i.guildId)) {
		// Primeiro o pedido: a loja pode demorar, então respondo antes de perguntar a ela
		if (pelaLista) {
			await i.update(painelSemEscolha(i.guild, p));
			return i.followUp({ ...(await telaDosPedidos(i.member, p.id, o.id)), flags: FLAGS_PAINEL_NOVO });
		}
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		return i.editReply({ ...(await telaDosPedidos(i.member, p.id, o.id)), flags: FLAGS_PAINEL });
	}
	if (o.perguntas.length || pedeEmail(o, i.guildId, i.user.id)) return i.showModal(modalDeAbertura(p, o, i.guildId, i.user.id, aberturas.pegar(i, o.id)));
	// Sem perguntas, mas com a compra: a pessoa já tem o e-mail cadastrado
	const abrir = async () => {
		const r = await abrirTicket(i.member, p.id, o.id, []);
		if ('canal' in r && identifica(i.guildId, o)) void iniciarIdentificacao(i.guild, r.canal.id, null);
		return respostaDaAbertura(i.guildId, r);
	};
	if (pelaLista) {
		await i.update(painelSemEscolha(i.guild, p));
		return i.followUp({ ...(await abrir()), flags: FLAGS_PAINEL_NOVO });
	}
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	return i.editReply({ ...(await abrir()), flags: FLAGS_PAINEL });
}

async function abrirPeloFormulario(i: ModalSubmitInteraction<'cached'>, painelId: string, opcaoId: string) {
	const d = verTickets(i.guildId) as DadosTickets | undefined;
	const p = d && acharPainel(d, painelId);
	const o = acharOpcao(p, opcaoId);
	if (!p || !o) return responder(i, soParaVoce(aviso('essa opção não existe mais: avise a equipe')));
	const respostas = o.perguntas
		.map((q) => ({ pergunta: q.titulo, resposta: valorDoCampo(i, q.id).trim().slice(0, 1000) }))
		.filter((r) => r.resposta);
	const perguntou = pedeEmail(o, i.guildId, i.user.id);
	const email = perguntou ? valorDoCampo(i, CAMPO_DO_EMAIL).trim() : '';
	// O formulário abre de novo com tudo o que a pessoa já escreveu
	const corrigir = (erro: string) => {
		aberturas.guardar(i, o.id, { ...Object.fromEntries(o.perguntas.map((q) => [q.id, valorDoCampo(i, q.id)])), [CAMPO_DO_EMAIL]: email });
		return responder(i, soParaVoce(aviso(erro), linha(botao(`${ID_TKT.abrir}:${p.id}:${o.id}`, 'Corrigir', { estilo: ButtonStyle.Primary, emoji: icone('editar') }))));
	};
	const falta = o.perguntas.find((q) => q.obrigatorio && !respostas.some((r) => r.pergunta === q.titulo));
	if (falta) return corrigir(`responda “${trecho(falta.titulo, 45)}” para abrir o ticket`);
	const comEmail = !!email || !!emailCadastrado(i.guildId, i.user.id) || integracaoAqui(i.guildId);
	// Antes de abrir: assim a pessoa corrige o e-mail sem gastar um ticket
	if (email && !lerEmail(email)) return corrigir('esse e-mail não parece certo. Corrija, ou deixe vazio se não for sobre uma compra');
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	// O menu do painel volta a ficar sem nada escolhido
	if (usaMenu(p) && i.isFromMessage()) void i.message.edit(painelSemEscolha(i.guild, p)).catch(() => {});
	const r = await abrirTicket(i.member, p.id, o.id, respostas);
	const comCompra = 'canal' in r && identifica(i.guildId, o);
	// O cartão das compras chega no ticket sozinho: a loja pode demorar, e a resposta não espera
	if (comCompra) void iniciarIdentificacao(i.guild, r.canal.id, perguntou ? email : null);
	// Com o formulário respondido, a IA já começa o atendimento (com a compra, ela espera a escolha)
	if (!(comCompra && comEmail) && 'canal' in r && r.ticket.ia.ligada && respostas.length) agendarRespostaDaIa(i.guild, r.canal.id, 1500);
	return i.editReply({ ...respostaDaAbertura(i.guildId, r), flags: FLAGS_PAINEL });
}

// ---------- Dentro do ticket ----------

function modalFechar() {
	return new ModalBuilder()
		.setCustomId(ID_TKT.fecharMotivo)
		.setTitle('Fechar ticket')
		.addLabelComponents(
			rotulo('Motivo', 'Opcional. Vai no registro e na DM do cliente.').setTextInputComponent(campo('motivo', { max: 300, dica: 'Ex: Pedido entregue, dúvida resolvida...' })),
		);
}

function modalRenomear(nomeAtual: string) {
	return new ModalBuilder()
		.setCustomId(MODAL_TKT.renomear)
		.setTitle('Renomear ticket')
		.addLabelComponents(
			rotulo('Nome do canal', 'Letras e números. Ex: pedido-1234, reembolso-joao').setTextInputComponent(campo('nome', { max: 40, obrigatorio: true, valor: nomeAtual })),
		);
}

function modalEntregar() {
	return new ModalBuilder()
		.setCustomId(MODAL_TKT.entregar)
		.setTitle('Entregar produto na DM')
		.addTextDisplayComponents(
			texto('O cliente recebe na DM o produto e o que você escrever. O conteúdo vai só para ele: não fica no ticket, no transcript, nos registros nem guardado no bot.'),
		)
		.addLabelComponents(
			rotulo('Produto', 'O nome do que está sendo entregue.').setTextInputComponent(campo('produto', { max: 100, obrigatorio: true, dica: 'Ex: Conta Minecraft Full Acesso' })),
			rotulo('Conteúdo', 'Login, senha, código, link de download...').setTextInputComponent(campo('conteudo', { longo: true, max: 3000, obrigatorio: true })),
			rotulo('Observação', 'Opcional. Ex: troque a senha assim que entrar.').setTextInputComponent(campo('observacao', { longo: true, max: 500 })),
		);
}

/** O cliente chama a equipe (uma vez a cada 10 minutos). */
async function chamarPeloTicket(i: Componente, t: Ticket) {
	const espera = t.chamouEm + ESPERA_CHAMAR - Date.now();
	if (espera > 0) return responder(i, soParaVoce(`${icone('relogio')} A equipe já foi chamada. Se ninguém responder, você pode chamar de novo <t:${segundos(t.chamouEm + ESPERA_CHAMAR)}:R>.`));
	mudarTicket(i.guildId, t.canalId, (x) => {
		x.chamouEm = Date.now();
	});
	await responder(i, soParaVoce(sucesso('Chamei a equipe. Alguém vai continuar o seu atendimento aqui.')));
	await chamarEquipe(i.guild, t.canalId, 'pediu-humano', `<@${i.user.id}> pediu para falar com a equipe.`);
}

/** A equipe avisa o cliente na DM que há resposta. Devolve o que aconteceu. */
async function avisarCliente(i: Componente, t: Ticket, o: OpcaoDeTicket | undefined): Promise<string> {
	if (Date.now() - t.notificouEm < ESPERA_AVISAR) return aviso(`o cliente já foi avisado há pouco: dá para avisar de novo <t:${segundos(t.notificouEm + ESPERA_AVISAR)}:R>`);
	const dm = {
		...soParaVoce(
			`### ${icone('notificar')} Você tem uma resposta no seu ticket\n**${trecho(i.guild.name, 80)}** · Ticket #${numeroDoTicket(t.numero)}${o ? ` · ${trecho(o.nome, 60)}` : ''}\n-# A equipe está esperando você responder lá.`,
			linha(botaoLink('Abrir o ticket', linkDoCanal(i.guild.id, t.canalId))),
		),
		flags: MessageFlags.IsComponentsV2 as const,
	};
	// Marcado antes de mandar: dois toques seguidos não mandam duas DMs
	const ultimo = t.notificouEm;
	const marcar = (em: number) => mudarTicket(i.guild.id, t.canalId, (x) => void (x.notificouEm = em));
	marcar(Date.now());
	const foi = await mandarNaDm(i.client, t.donoId, dm);
	if (foi !== 'ok') marcar(ultimo);
	if (foi === 'fechada') return aviso('não consegui mandar DM para o cliente (as DMs dele estão fechadas)');
	if (foi === 'falhou') return aviso('o Discord não respondeu agora: tente avisar de novo em instantes');
	return sucesso('Avisei o cliente na DM.');
}

async function tratarTicket(i: Componente) {
	const partes = i.customId.split(':');
	switch (`tkt:${partes[1]}`) {
		case ID_TKT.abrir:
			if (i.isButton()) return pedirAbertura(i, partes[2], partes[3]);
			return;
		case ID_TKT.menu:
			if (i.isStringSelectMenu()) return pedirAbertura(i, partes[2], i.values[0]);
			return;
	}

	// Daqui para baixo, só dentro de um ticket aberto
	const t = verTickets(i.guildId)?.abertos[i.channelId ?? ''];
	if (!t || estaFechando(t.canalId)) return responder(i, soParaVoce(aviso('este ticket já foi fechado')));
	const o = opcaoDoTicket(i.guildId, t);
	const daEquipe = ehDaEquipe(i.member, o);

	switch (i.customId) {
		case ID_TKT.fechar:
			if (daEquipe) return i.isButton() ? i.showModal(modalFechar()) : undefined;
			if (i.user.id !== t.donoId) return responder(i, soParaVoce(aviso('só quem abriu o ticket ou a equipe pode fechar')));
			return responder(
				i,
				soParaVoce(
					`### ${icone('cadeado')} Fechar o ticket?\nSe ainda precisa de ajuda, deixe aberto.${verTickets(i.guildId)!.config.transcriptNaDm ? ' Você recebe a conversa inteira na DM.' : ''}`,
					linha(
						botao(ID_TKT.fecharSim, 'Fechar ticket', { estilo: ButtonStyle.Danger, emoji: icone('cadeado') }),
						botao(ID_TKT.fecharNao, 'Deixar aberto', { emoji: icone('voltar') }),
					),
				),
			);
		case ID_TKT.fecharSim:
			if (!daEquipe && i.user.id !== t.donoId) return responder(i, soParaVoce(aviso('só quem abriu o ticket ou a equipe pode fechar')));
			await i.update({ ...soParaVoce(`${icone('cadeado')} Fechando o ticket…`), flags: FLAGS_PAINEL });
			return fecharEResponder(i, t.canalId, i.user.id === t.donoId ? 'Fechado por quem abriu' : '');
		case ID_TKT.fecharNao:
			return i.update({ ...soParaVoce(`${icone('check')} Tudo bem, o ticket continua aberto.`), flags: FLAGS_PAINEL });

		case ID_TKT.assumir: {
			if (!daEquipe) return responder(i, soParaVoce(`${icone('cadeado')} Só a equipe assume tickets.`));
			if (t.assumidoPor === i.user.id) return responder(i, soParaVoce(`${icone('info')} Você já está atendendo este ticket.`));
			if (t.assumidoPor) return responder(i, soParaVoce(`${icone('info')} <@${t.assumidoPor}> já está atendendo. Para passar para você, use **Painel Staff → Passar para outro**.`));
			await i.deferUpdate();
			await assumirEContar(i.guild, t, i.user.id);
			return;
		}

		case ID_TKT.chamar: {
			if (daEquipe && i.user.id !== t.donoId) return responder(i, soParaVoce(`${icone('info')} Você é da equipe: é só responder o cliente aqui.`));
			return chamarPeloTicket(i, t as Ticket);
		}

		case ID_TKT.notificar:
			// Para quem abriu, chama a equipe; para a equipe, avisa quem abriu
			if (!daEquipe || i.user.id === t.donoId) return chamarPeloTicket(i, t as Ticket);
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			return i.editReply({ ...soParaVoce(await avisarCliente(i, t as Ticket, o)), flags: FLAGS_PAINEL });

		case ID_TKT.opcoes: {
			if (!i.isStringSelectMenu()) return;
			const equipe = i.values[0] === OPCOES_DO_TICKET.equipe;
			const p =
				equipe && !daEquipe
					? soParaVoce(`${icone('cadeado')} O Painel Staff é só da equipe. As suas opções ficam no **Painel Membro**.`)
					: equipe
						? painelDaEquipe(i.guild, t as Ticket, o, iaDisponivel(i.guildId))
						: painelDoCliente(t as Ticket, o, { iaAtende: t.ia.ligada && iaDisponivel(i.guildId), codigos: emailsEmUso(i.guildId) });
			await i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
			// O menu volta a ficar sem nada escolhido
			return atualizarAbertura(i.guild, t.canalId);
		}

		case ID_TKT.gerenciar:
			if (!daEquipe) return responder(i, soParaVoce(`${icone('cadeado')} Só a equipe gerencia o ticket.`));
			return i.reply({ ...painelDaEquipe(i.guild, t as Ticket, o, iaDisponivel(i.guildId)), flags: FLAGS_PAINEL_NOVO });
	}

	if (partes[1] === 'g') {
		if (!daEquipe) return responder(i, soParaVoce(`${icone('cadeado')} Só a equipe gerencia o ticket.`));
		return acaoDaEquipe(i, t as Ticket, o, partes[2]);
	}
}

/** O registro de algo que a equipe fez num ticket. */
const registrarNoTicket = (guild: Guild, evento: 'assumido' | 'entregue' | 'mudou', t: Pick<Ticket, 'numero' | 'canalId' | 'donoId'>, porId: string, titulo: string, linhas: Registro['linhas'] = []) =>
	void registrarEvento(guild, `tickets.${evento}`, { titulo, por: porId, linhas: [['Ticket', `#${numeroDoTicket(t.numero)} · <#${t.canalId}>`], ['Cliente', `<@${t.donoId}>`], ...linhas] });

/** Assume o ticket, registra e conta no canal dele. false se ele já é de outra pessoa (ou fechou). */
export async function assumirEContar(guild: Guild, t: Pick<Ticket, 'numero' | 'canalId' | 'donoId'>, quem: string): Promise<boolean> {
	if (!(await assumirTicket(guild, t.canalId, quem))) return false;
	registrarNoTicket(guild, 'assumido', t, quem, 'Ticket assumido');
	await canalDeTexto(guild, t.canalId)?.send(avisoNoTicket(`${icone('suporte')} <@${quem}> assumiu o atendimento.`)).catch(() => {});
	return true;
}

/** A IA resume a conversa do ticket para a equipe. null = ainda não há conversa. Lança se o Discord ou a IA não responderem. */
export async function resumoDoTicket(guild: Guild, t: Readonly<Ticket>): Promise<string | null> {
	const canal = canalDeTexto(guild, t.canalId);
	const meuId = guild.client.user.id;
	const clientes = new Set([t.donoId, ...t.adicionados]);
	const linhas = (canal ? await lerConversa(canal, 300) : [])
		.filter((m) => m.content.trim() && (m.author.id !== meuId || ehFalaDaIa(m)))
		.map((m) => {
			const quem = m.author.id === meuId ? 'Assistente virtual' : clientes.has(m.author.id) ? 'Cliente' : `Equipe (${m.member?.displayName ?? m.author.username})`;
			return `${quem}: ${m.content.replace(/\n-# .*$/s, '').slice(0, 1500)}`;
		});
	if (!linhas.length) return null;
	const conversa = linhas.join('\n');
	contarPedido(guild.id);
	return resumirParaAEquipe(guild.id, guild.name, conversa.length > 30_000 ? `(…)\n${conversa.slice(-30_000)}` : conversa);
}

/** Uma tela pequena dentro do painel da equipe: um texto, um menu e o Voltar. */
const telinha = (conteudo: string, menu: StringSelectMenuBuilder | UserSelectMenuBuilder): Painel =>
	painel(container([texto(conteudo), linha(menu)], corDoTema()), linha(botao(`${ID_TKT.acao}:${ACAO.voltar}`, 'Voltar', { emoji: icone('voltar') })));

/** Fecha o ticket e, se não deu, troca o "Fechando…" pelo motivo. */
async function fecharEResponder(i: Interacao, canalId: string, motivo: string) {
	const problema = await fecharTicket(i.guild, canalId, { porId: i.user.id, porNome: i.member.displayName, motivo });
	if (problema) await i.editReply({ ...soParaVoce(aviso(`não fechei o ticket: ${problema}`)), flags: FLAGS_PAINEL });
}

/** As ações que falam com o Discord antes de responder: ele só espera 3 segundos por um sinal do bot. */
const DEMORAM: ReadonlySet<string> = new Set([ACAO.assumir, ACAO.liberar, ACAO.transferirPara, ACAO.notificar, ACAO.adicionarQuem, ACAO.remover, ACAO.removerQuem, ACAO.moverPara, ACAO.call, ACAO.ia]);

async function acaoDaEquipe(i: Componente, t: Ticket, o: OpcaoDeTicket | undefined, acao: string) {
	const guild = i.guild;
	const canal = canalDeTexto(guild, t.canalId);
	const trocar = (p: Painel) => (i.deferred || i.replied ? i.editReply({ ...p, flags: FLAGS_PAINEL }) : i.update({ ...p, flags: FLAGS_PAINEL }));
	const voltar = (avisoNoTopo?: string) => {
		const atual = verTickets(guild.id)?.abertos[t.canalId];
		return trocar(atual ? painelDaEquipe(guild, atual as Ticket, opcaoDoTicket(guild.id, atual), iaDisponivel(guild.id), avisoNoTopo) : soParaVoce(aviso('este ticket já foi fechado')));
	};
	if (DEMORAM.has(acao)) await i.deferUpdate();
	const noTicket = (conteudo: string, marcar: { users?: string[]; roles?: string[] } = {}) => canal?.send(avisoNoTicket(conteudo, marcar)).catch(() => {});

	switch (acao) {
		case ACAO.voltar:
			return voltar();
		case ACAO.assumir:
			// O painel pode estar aberto há tempo: nesse meio, outra pessoa pode ter assumido
			if (!(await assumirEContar(guild, t, i.user.id))) {
				const de = verTickets(guild.id)?.abertos[t.canalId]?.assumidoPor;
				return voltar(de ? aviso(`<@${de}> já está atendendo este ticket. Para trocar, use **Passar para outro**`) : undefined);
			}
			return voltar(sucesso('Você assumiu o ticket.'));
		case ACAO.liberar:
			if (await largarTicket(guild, t.canalId)) registrarNoTicket(guild, 'assumido', t, i.user.id, 'Atendimento largado');
			await noTicket(`-# ${icone('cadeado_aberto')} <@${i.user.id}> largou o atendimento: outra pessoa da equipe pode assumir.`);
			return voltar(sucesso('Você largou o ticket.'));

		case ACAO.transferir:
			return i.update({
				...telinha(`### ${icone('setas')} Passar o ticket para quem?\n-# Só alguém da equipe. A pessoa é marcada no ticket.`, new UserSelectMenuBuilder().setCustomId(`${ID_TKT.acao}:${ACAO.transferirPara}`).setPlaceholder('Escolha a pessoa')),
				flags: FLAGS_PAINEL,
			});
		case ACAO.transferirPara: {
			if (!i.isUserSelectMenu()) return;
			const membro = i.members.first();
			if (!membro || membro.user.bot) return voltar(aviso('escolha uma pessoa da equipe'));
			if (!ehDaEquipe(membro, o)) return voltar(aviso(`${membro.displayName} não é da equipe que atende este ticket`));
			mudarTicket(guild.id, t.canalId, (x) => {
				x.assumidoPor = membro.id;
				if (x.ia.ligada) {
					x.ia.ligada = false;
					x.ia.parou = { tipo: 'equipe', em: Date.now() };
				}
			});
			await atualizarAbertura(guild, t.canalId);
			await noTicket(`${icone('setas')} <@${membro.id}> agora atende este ticket (passado por <@${i.user.id}>).`, { users: [membro.id] });
			registrarNoTicket(guild, 'assumido', t, i.user.id, 'Ticket passado para outra pessoa', [['Agora atende', `<@${membro.id}>`]]);
			return voltar(sucesso(`Ticket passado para <@${membro.id}>.`));
		}

		case ACAO.notificar:
			return voltar(await avisarCliente(i, t, o));

		case ACAO.renomear:
			if (!i.isButton()) return;
			return i.showModal(modalRenomear((canal?.name ?? '').replace(/^[^・]*・/, '')));

		case ACAO.adicionar:
			return i.update({
				...telinha(
					`### ${icone('mais')} Adicionar ao ticket\n-# A pessoa passa a ver e escrever no ticket (e na call, se tiver). Até 10 de uma vez.`,
					new UserSelectMenuBuilder().setCustomId(`${ID_TKT.acao}:${ACAO.adicionarQuem}`).setMinValues(1).setMaxValues(10).setPlaceholder('Escolha quem adicionar'),
				),
				flags: FLAGS_PAINEL,
			});
		case ACAO.adicionarQuem: {
			if (!i.isUserSelectMenu()) return;
			const ids = i.users.filter((u) => !u.bot).map((u) => u.id);
			const entraram = await adicionarPessoas(guild, t.canalId, ids);
			if (!entraram.length) return voltar(aviso('ninguém foi adicionado (já estavam no ticket ou faltou permissão ao bot)'));
			await noTicket(`${icone('mais')} ${entraram.map((id) => `<@${id}>`).join(', ')} ${entraram.length === 1 ? 'foi adicionado' : 'foram adicionados'} ao ticket por <@${i.user.id}>.`, { users: entraram });
			registrarNoTicket(guild, 'mudou', t, i.user.id, 'Pessoas adicionadas ao ticket', [['Quem', entraram.map((id) => `<@${id}>`).join(' ')]]);
			return voltar(sucesso(`${entraram.length === 1 ? 'Pessoa adicionada' : `${entraram.length} pessoas adicionadas`}.`));
		}
		case ACAO.remover: {
			if (!t.adicionados.length) return voltar(aviso('ninguém foi adicionado a este ticket'));
			const membros = await guild.members.fetch({ user: t.adicionados }).catch(() => null);
			const menu = new StringSelectMenuBuilder()
				.setCustomId(`${ID_TKT.acao}:${ACAO.removerQuem}`)
				.setPlaceholder('Escolha quem tirar')
				.addOptions(t.adicionados.slice(0, 25).map((id) => opcao(id, membros?.get(id)?.displayName ?? id, { emoji: icone('usuario') })));
			return trocar(telinha(`### ${icone('expulsar')} Tirar do ticket\n-# A pessoa deixa de ver o ticket. O cliente que abriu não sai.`, menu));
		}
		case ACAO.removerQuem: {
			if (!i.isStringSelectMenu()) return;
			const id = i.values[0];
			if (!(await tirarPessoa(guild, t.canalId, id))) return voltar(aviso('não consegui tirar essa pessoa'));
			await noTicket(`-# ${icone('expulsar')} <@${id}> foi tirado do ticket por <@${i.user.id}>.`);
			registrarNoTicket(guild, 'mudou', t, i.user.id, 'Pessoa tirada do ticket', [['Quem', `<@${id}>`]]);
			return voltar(sucesso(`<@${id}> saiu do ticket.`));
		}

		case ACAO.mover: {
			const d = verTickets(guild.id)!;
			const destinos = d.paineis.flatMap((p) => p.opcoes.filter((x) => !(p.id === t.painelId && x.id === t.opcaoId)).map((x) => ({ p, o: x }))).slice(0, 25);
			if (!destinos.length) return voltar(aviso('não há outro assunto para mudar: crie mais opções nos painéis'));
			const menu = new StringSelectMenuBuilder()
				.setCustomId(`${ID_TKT.acao}:${ACAO.moverPara}`)
				.setPlaceholder('Escolha o novo assunto')
				.addOptions(destinos.map(({ p, o: x }) => opcao(`${p.id}:${x.id}`, x.nome, { emoji: icone('tag'), descricao: `Painel ${p.nome}` })));
			return i.update({ ...telinha(`### ${icone('tag')} Mudar o assunto\n-# Os cargos que atendem e a categoria passam a ser os do novo assunto.`, menu), flags: FLAGS_PAINEL });
		}
		case ACAO.moverPara: {
			if (!i.isStringSelectMenu()) return;
			const [painelId, opcaoId] = i.values[0].split(':');
			const nova = await mudarAssunto(guild, t.canalId, painelId, opcaoId).catch((e) => {
				console.warn(`Não consegui mudar o assunto do ticket #${t.numero}:`, explicarErro(e));
				return null;
			});
			if (!nova) return voltar(aviso('não consegui mudar o assunto (confira as permissões do bot no canal)'));
			// Os mesmos cargos que o ticket marca quando abre (sem cargos próprios, os Cargos de Suporte)
			const roles = nova.marcarEquipe ? cargosQueAtendem(guild, nova) : [];
			await noTicket(`${icone('tag')} Assunto mudou para **${trecho(nova.nome, 80)}** (por <@${i.user.id}>).${roles.length ? ` ${roles.map((id) => `<@&${id}>`).join(' ')}` : ''}`, { roles });
			registrarNoTicket(guild, 'mudou', t, i.user.id, 'Assunto do ticket mudado', [['Assunto', `${trecho(o?.nome ?? '—', 80)} → ${trecho(nova.nome, 80)}`]]);
			return voltar(sucesso(`Assunto mudou para **${trecho(nova.nome, 80)}**.`));
		}

		case ACAO.call: {
			const r = await alternarCall(guild, t.canalId).catch((e) => {
				console.warn(`Não consegui mexer na call do ticket #${t.numero}:`, explicarErro(e));
				return null;
			});
			if (!r) return voltar(aviso('não consegui criar a call (o bot precisa da permissão Gerenciar canais)'));
			registrarNoTicket(guild, 'mudou', t, i.user.id, `Call do ticket ${r}`);
			if (r === 'apagada') {
				await noTicket(`-# ${icone('call')} A call do ticket foi apagada por <@${i.user.id}>.`);
				return voltar(sucesso('Call apagada.'));
			}
			const callId = verTickets(guild.id)?.abertos[t.canalId]?.callId;
			await noTicket(`${icone('call')} <@${t.donoId}>, <@${i.user.id}> abriu uma call para este atendimento: ${callId ? `<#${callId}>` : 'veja na lista de canais'}.`, { users: [t.donoId] });
			return voltar(sucesso('Call criada: só o cliente, quem foi adicionado e a equipe entram.'));
		}

		case ACAO.entregar:
			if (!i.isButton()) return;
			return i.showModal(modalEntregar());

		case ACAO.resumo: {
			if (!iaDisponivel(guild.id)) return voltar(aviso('a IA não está disponível (sem chave ou desligada neste servidor)'));
			if (!dentroDoLimiteDiario(guild.id)) return voltar(aviso('a IA chegou ao limite de pedidos de hoje'));
			if (!canal) return voltar(aviso('não achei o canal do ticket'));
			await i.deferUpdate();
			try {
				const resumo = await resumoDoTicket(guild, t);
				return voltar(resumo ? `${icone('cerebro')} **Resumo da IA**\n${resumo}` : aviso('o ticket ainda não tem conversa para resumir'));
			} catch (e) {
				return voltar(aviso(`a IA não conseguiu resumir: ${traduzirErro(e).message}`));
			}
		}

		case ACAO.ia: {
			if (t.ia.ligada) {
				pararIa(guild.id, t.canalId, 'desligada');
				await atualizarAbertura(guild, t.canalId);
				return voltar(sucesso('A IA parou de responder neste ticket.'));
			}
			if (!iaDisponivel(guild.id)) return voltar(aviso('a IA não está disponível (sem chave ou desligada neste servidor)'));
			mudarTicket(guild.id, t.canalId, (x) => {
				x.ia.ligada = true;
				x.ia.parou = null;
				x.ia.ligadaEm = Date.now();
			});
			await atualizarAbertura(guild, t.canalId);
			return voltar(sucesso('A IA voltou a responder neste ticket: ela responde a próxima mensagem do cliente.'));
		}

		case ACAO.transcript: {
			if (!canal) return voltar(aviso('não achei o canal do ticket'));
			await i.deferUpdate();
			let mensagens: Message[];
			try {
				mensagens = await lerConversa(canal);
			} catch (e) {
				return voltar(aviso(`não consegui ler a conversa agora (${explicarErro(e)}): tente de novo daqui a pouco`));
			}
			const nome = `ticket-${numeroDoTicket(t.numero)}.html`;
			const arquivo = montarTranscript(
				mensagens,
				{
					servidor: guild.name,
					icone: guild.iconURL({ size: 128, extension: 'png' }),
					titulo: `Ticket #${numeroDoTicket(t.numero)} · ${o?.nome ?? 'Ticket'}`,
					linhas: [
						['Cliente', t.donoId],
						['Assunto', o?.nome ?? '—'],
						['Aberto em', escreverData(t.abertoEm, 'dataEHora')],
						['Copiado em', escreverData(Date.now(), 'dataEHora')],
						['Copiado por', i.member.displayName],
					],
				},
				nomesPara(guild, mensagens),
			);
			await i.followUp({
				components: [container([texto(`${icone('arquivo')} **Transcript até agora** · ${mensagens.length} mensagens`), new FileBuilder().setURL(`attachment://${nome}`)], corDoTema())],
				files: [{ attachment: arquivo, name: nome }],
				flags: FLAGS_PAINEL_NOVO,
				allowedMentions: { parse: [] },
			});
			return voltar();
		}

		case ACAO.fechar:
			if (!i.isButton()) return;
			return i.showModal(modalFechar());
	}
}

async function tratarModalDoTicket(i: ModalSubmitInteraction<'cached'>) {
	const partes = i.customId.split(':');
	if (`tkt:${partes[1]}` === ID_TKT.form) return abrirPeloFormulario(i, partes[2], partes[3]);

	const t = verTickets(i.guildId)?.abertos[i.channelId ?? ''];
	if (!t || estaFechando(t.canalId)) return responder(i, soParaVoce(aviso('este ticket já foi fechado')));
	const o = opcaoDoTicket(i.guildId, t);
	if (!ehDaEquipe(i.member, o)) return responder(i, soParaVoce(`${icone('cadeado')} Só a equipe faz isso.`));
	const canal = canalDeTexto(i.guild, t.canalId);
	// Os formulários abertos pelo painel da equipe voltam para ele; os outros respondem só para quem enviou
	const voltar = async (avisoNoTopo?: string) => {
		const atual = verTickets(i.guildId)?.abertos[t.canalId];
		const p = atual ? painelDaEquipe(i.guild, atual as Ticket, opcaoDoTicket(i.guildId, atual), iaDisponivel(i.guildId), avisoNoTopo) : soParaVoce(avisoNoTopo ?? aviso('este ticket já foi fechado'));
		if (i.deferred || i.replied) return i.editReply({ ...p, flags: FLAGS_PAINEL });
		if (i.isFromMessage() && i.message.flags.has('Ephemeral')) return i.update({ ...p, flags: FLAGS_PAINEL });
		return i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
	};

	switch (i.customId) {
		case ID_TKT.fecharMotivo: {
			const motivo = valorDoCampo(i, 'motivo').trim();
			await i.reply({ ...soParaVoce(`${icone('cadeado')} Fechando o ticket…`), flags: FLAGS_PAINEL_NOVO });
			return fecharEResponder(i, t.canalId, motivo);
		}

		case MODAL_TKT.renomear: {
			if (!canal) return voltar(aviso('não achei o canal do ticket'));
			const nome = `🎫・${slug(valorDoCampo(i, 'nome'), 40)}`;
			if (i.isFromMessage() && i.message.flags.has('Ephemeral')) await i.deferUpdate();
			else await i.deferReply({ flags: MessageFlags.Ephemeral });
			const resultado = await renomearCanal(canal, nome, `Renomeado por ${i.user.username}`);
			if (resultado === 'ok' || resultado === 'demorou') registrarNoTicket(i.guild, 'mudou', t, i.user.id, 'Ticket renomeado', [['Nome', trecho(nome, 60)]]);
			if (resultado === 'ok') return voltar(sucesso(`Canal renomeado para **${trecho(nome, 50)}**.`));
			if (resultado === 'demorou') return voltar(`${icone('relogio')} O Discord só deixa renomear um canal 2 vezes a cada 10 minutos: o nome muda assim que liberar.`);
			return voltar(aviso(`não consegui renomear: ${resultado}`));
		}

		case MODAL_TKT.entregar: {
			const produto = valorDoCampo(i, 'produto').trim();
			const conteudo = valorDoCampo(i, 'conteudo').trim();
			const observacao = valorDoCampo(i, 'observacao').trim();
			if (!produto || !conteudo) return voltar(aviso('preencha o produto e o conteúdo'));
			if (i.isFromMessage() && i.message.flags.has('Ephemeral')) await i.deferUpdate();
			else await i.deferReply({ flags: MessageFlags.Ephemeral });
			// O conteúdo vai só na DM: nunca é guardado nem registrado (nem no erro)
			const foi = await mandarNaDm(i.client, t.donoId, dmDoProduto(i.guild.name, t.numero, produto, conteudo, observacao, i.member.displayName));
			if (foi === 'falhou') return voltar(aviso('o Discord não respondeu na hora do envio: confira com o cliente se chegou antes de mandar de novo'));
			if (foi === 'fechada') return voltar(aviso('não consegui mandar na DM do cliente (as DMs dele estão fechadas). Nada foi enviado: peça para ele abrir as DMs e tente de novo'));
			await canal
				?.send(avisoNoTicket(`${icone('pacote')} <@${t.donoId}>, <@${i.user.id}> entregou **${trecho(produto, 100)}** na sua DM. Confira lá!`, { users: [t.donoId] }))
				.catch(() => {});
			registrarNoTicket(i.guild, 'entregue', t, i.user.id, 'Entrega no ticket', [['Produto', trecho(produto, 100)]]);
			return voltar(sucesso('Produto entregue na DM do cliente. O conteúdo não fica guardado no bot.'));
		}
	}
}

// ---------- Avaliação na DM ----------

function modalComentario(guildId: string, numero: number) {
	return new ModalBuilder()
		.setCustomId(`${ID_TKTDM.modal}:${guildId}:${numero}`)
		.setTitle('Comentário sobre o atendimento')
		.addLabelComponents(rotulo('Comentário', 'O que foi bom e o que pode melhorar.').setTextInputComponent(campo('comentario', { longo: true, max: 1000, obrigatorio: true })));
}

/** Posta a avaliação, ou atualiza a que já saiu (o comentário chega depois da nota). Uma vez por ticket: nunca duas. */
const postarAvaliacao = (guild: Guild, numero: number) =>
	comTrava(`avaliacao:${guild.id}:${numero}`, async () => {
		const d = verTickets(guild.id);
		const f = d?.fechados.find((x) => x.numero === numero) as TicketFechado | undefined;
		const canal = canalDeTexto(guild, d?.config.avaliacoesId ?? null);
		if (!f || !canal) return;
		const antiga = f.avaliacao && canalDeTexto(guild, f.avaliacao.canalId);
		if (antiga) {
			try {
				return void (await insistir(() => antiga.messages.edit(f.avaliacao!.mensagemId, avaliacaoNoCanal(f, f.opcao))));
			} catch (e) {
				// Só posto outra se apagaram a primeira
				if (!sumiu(e)) throw e;
			}
		}
		const msg = await mandar(canal, avaliacaoNoCanal(f, f.opcao));
		guardarAvaliacaoPostada(guild.id, numero, canal.id, msg.id);
	}).catch((e) => console.warn(`Não consegui postar a avaliação do ticket #${numero}:`, explicarErro(e)));

/** Os botões e o formulário da avaliação, que chegam na DM do cliente (fora do servidor). */
export async function tratarDm(i: ButtonInteraction | ModalSubmitInteraction) {
	const [, acao, guildId, numeroTexto, notaTexto] = i.customId.split(':');
	const numero = Number(numeroTexto);
	const guild = i.client.guilds.cache.get(guildId);
	const erro = (mensagem: string) => i.reply({ ...soParaVoce(aviso(mensagem)), flags: FLAGS_PAINEL_NOVO });
	if (!Number.isSafeInteger(numero)) return;

	if (acao === 'nota' && i.isButton()) {
		const r = registrarNota(guildId, numero, i.user.id, Number(notaTexto));
		if ('erro' in r) return erro(r.erro);
		await i.update(avaliacaoRecebida(guildId, r.fechado));
		if (guild) await postarAvaliacao(guild, r.fechado.numero);
		return;
	}
	if (acao === 'coment' && i.isButton()) return i.showModal(modalComentario(guildId, numero));
	if (acao === 'mc' && i.isModalSubmit()) {
		const r = registrarComentario(guildId, numero, i.user.id, valorDoCampo(i, 'comentario'));
		if ('erro' in r) return erro(r.erro);
		if (i.isFromMessage()) await i.update(avaliacaoRecebida(guildId, r.fechado));
		else await i.reply({ ...avaliacaoRecebida(guildId, r.fechado) });
		if (guild) await postarAvaliacao(guild, r.fechado.numero);
	}
}

// ---------- Configuração (tkc:) ----------

async function tratarConfig(i: Componente) {
	const guild = i.guild;
	switch (i.customId) {
		case ID_TKC.inicio:
			return mostrar(i, painelTickets(guild));
		case ID_TKC.config:
			return mostrar(i, telaConfig(guild));
		case ID_TKC.equipe:
			return mostrar(i, telaEquipe(guild));
		case ID_TKC.zerar:
			return mostrar(i, telaZerar());
		case ID_TKC.zerarSim: {
			const d = lerTickets(guild.id);
			d.config.equipe = {};
			salvarTickets(guild.id, d);
			return mostrar(i, telaEquipe(guild, sucesso('Ranking zerado.')));
		}
		case ID_TKC.criar: {
			const d = lerTickets(guild.id);
			if (d.paineis.length >= MAX_PAINEIS) return mostrar(i, painelTickets(guild, aviso(`dá para ter até ${MAX_PAINEIS} painéis`)));
			const p = painelPadrao(novoIdDePainel(d), d.paineis.length ? `Painel ${d.paineis.length + 1}` : 'Atendimento');
			d.paineis.push(p);
			salvarTickets(guild.id, d);
			return mostrar(i, telaDoPainel(guild, p.id, sucesso('Painel criado com uma opção de exemplo. Escolha o canal, ajuste os textos e toque em **Enviar painel**.')));
		}
		case ID_TKC.paineis:
			if (!i.isStringSelectMenu()) return;
			return mostrar(i, telaDoPainel(guild, i.values[0]));
	}

	const [, tipo, acao, painelId, opcaoId] = i.customId.split(':');
	if (`tkc:${tipo}` === ID_TKC.painel) return tratarPainelDeTicket(i, acao, painelId);
	if (`tkc:${tipo}` === ID_TKC.opcao) return tratarOpcao(i, acao, painelId, opcaoId);
	if (`tkc:${tipo}` === ID_TKC.cfg) return tratarConfiguracao(i, acao);
}

/** Guarda o canal dos registros ou o das avaliações. */
export function definirCanalDosTickets(guildId: string, qual: 'logsId' | 'avaliacoesId', id: string | null): string {
	mudarTickets(guildId, (d) => (d.config[qual] = id));
	return sucesso(id ? `Canal salvo: <#${id}>.` : 'Canal tirado.');
}

/** Guarda o canal de um painel de tickets. Se ele já estava no ar, a mensagem sai do canal de antes e vai para o novo. */
export async function definirCanalDoPainel(guild: Guild, painelId: string, canalId: string): Promise<string> {
	const antes = acharPainel(lerTickets(guild.id), painelId);
	if (!antes) return SUMIU();
	if (antes.canalId === canalId && antes.mensagemId) return `${icone('info')} O painel já está em <#${canalId}>.`;
	const { canalId: canalAntigo, mensagemId: mensagemAntiga } = antes;
	mudarPainel(guild.id, painelId, (y) => {
		y.canalId = canalId;
		y.mensagemId = null;
	});
	if (!mensagemAntiga) return sucesso(`Canal escolhido: <#${canalId}>. Toque em **Enviar painel** no painel de Tickets.`);
	const r = await enviarPainel(guild, painelId);
	if ('erro' in r) {
		// O painel antigo continua no lugar e funcionando
		mudarPainel(guild.id, painelId, (y) => {
			if (y.canalId !== canalId || y.mensagemId) return;
			y.canalId = canalAntigo;
			y.mensagemId = mensagemAntiga;
		});
		return aviso(`o painel continua em <#${canalAntigo}>: ${r.erro}`);
	}
	await apagarMensagemDoPainel(guild, { canalId: canalAntigo, mensagemId: mensagemAntiga });
	return sucesso(`Painel mudou para <#${canalId}>.`);
}

/** Guarda quem atende uma opção de ticket, ou a categoria onde os tickets dela abrem. */
export function definirDaOpcao(guild: Guild, painelId: string, opcaoId: string, mudou: { cargos: string[] } | { categoriaId: string | null }): string {
	let achou = false;
	mudarPainel(guild.id, painelId, (y) => {
		const x = acharOpcao(y, opcaoId);
		if (x) achou = !!Object.assign(x, mudou);
	});
	if (!achou) return SUMIU();
	if ('cargos' in mudou) return sucesso(mudou.cargos.length ? 'Cargos salvos. Valem para os tickets novos.' : 'Sem cargos: atende o Cargo de Suporte.');
	const categoria = guild.channels.cache.get(mudou.categoriaId ?? '');
	return sucesso(categoria ? `Os tickets novos abrem na categoria **${trecho(categoria.name, 50)}**.` : 'Sem categoria.');
}

/** Guarda os canais de dúvidas da IA ou o canal que ela cita. */
export function definirDasDuvidas(guildId: string, mudou: { canais: string[] } | { citarId: string | null }): string {
	const c = lerIa(guildId);
	c.duvidas = { ...c.duvidas, ...mudou };
	salvarIa(guildId, c);
	if ('citarId' in mudou) return sucesso(mudou.citarId ? `A IA manda abrir ticket em <#${mudou.citarId}>.` : 'A IA não cita nenhum canal.');
	return sucesso(mudou.canais.length ? `A IA responde as dúvidas em ${mudou.canais.map((id) => `<#${id}>`).join(' ')}.` : 'Sem canais de dúvidas.');
}

/** Muda um painel e salva (devolve o painel mudado, ou undefined se ele não existe mais). */
function mudarPainel(guildId: string, painelId: string, mudar: (p: PainelDeTicket, d: DadosTickets) => void): PainelDeTicket | undefined {
	const d = lerTickets(guildId);
	const p = acharPainel(d, painelId);
	if (!p) return undefined;
	mudar(p, d);
	salvarTickets(guildId, d);
	return p;
}

async function tratarPainelDeTicket(i: Componente, acao: string, painelId: string) {
	const guild = i.guild;
	const p = acharPainel(lerTickets(guild.id), painelId);
	if (!p) return mostrar(i, painelTickets(guild, SUMIU()));
	const enviado = !!(p.mensagemId && canalDeTexto(guild, p.canalId));
	const depois = (avisoNoTopo?: string) => {
		atualizarPainelEmBreve(guild, painelId);
		return mostrar(i, telaDoPainel(guild, painelId, avisoNoTopo));
	};
	switch (acao) {
		case 'ver':
			return mostrar(i, telaDoPainel(guild, painelId));
		case 'aparencia':
			if (!i.isButton()) return;
			return i.showModal(modalAparencia(tentativa(i, `aparencia:${painelId}`, p)));
		case 'imagem':
			if (!i.isButton()) return;
			return i.showModal(modalImagemDoPainel(p));
		case 'canal':
			if (!i.isButton()) return;
			return i.showModal(modalCanalDoPainel(guild, p));
		case 'estilo': {
			mudarPainel(guild.id, painelId, (x) => {
				x.estilo = x.estilo === 'botoes' ? 'menu' : 'botoes';
			});
			return depois(enviado ? `${icone('sucesso')} Estilo trocado: a mensagem no canal já foi atualizada.` : undefined);
		}
		case 'opcao':
			if (!i.isStringSelectMenu()) return;
			return mostrar(i, telaDaOpcao(guild, painelId, i.values[0]));
		case 'addopcao': {
			let nova: OpcaoDeTicket | undefined;
			const x = mudarPainel(guild.id, painelId, (y) => {
				if (y.opcoes.length >= MAX_OPCOES) return;
				nova = opcaoPadrao(`Opção ${y.opcoes.length + 1}`);
				nova.descricao = '';
				y.opcoes.push(nova);
			});
			if (!x || !nova) return mostrar(i, telaDoPainel(guild, painelId, aviso(`dá para ter até ${MAX_OPCOES} opções em cada painel`)));
			atualizarPainelEmBreve(guild, painelId);
			return mostrar(i, telaDaOpcao(guild, painelId, nova.id, sucesso('Opção criada. Toque em **Editar** para dar um nome a ela.')));
		}
		case 'enviar': {
			await i.deferUpdate();
			const r = await enviarPainel(guild, painelId);
			if ('erro' in r) return mostrar(i, telaDoPainel(guild, painelId, aviso(`não enviei: ${r.erro}`)));
			return mostrar(i, telaDoPainel(guild, painelId, sucesso(r.nova ? `Painel enviado em <#${r.canalId}>!` : `Painel atualizado em <#${r.canalId}>.`)));
		}
		case 'apagar':
			return mostrar(i, telaApagarPainel(guild, painelId));
		case 'apagarsim': {
			const d = lerTickets(guild.id);
			const x = acharPainel(d, painelId);
			if (!x) return mostrar(i, painelTickets(guild, SUMIU()));
			d.paineis = d.paineis.filter((y) => y.id !== painelId);
			salvarTickets(guild.id, d);
			await i.deferUpdate();
			await apagarMensagemDoPainel(guild, x);
			return mostrar(i, painelTickets(guild, `${icone('lixeira')} Painel “${trecho(x.nome, 50)}” apagado.`));
		}
	}
}

async function tratarOpcao(i: Componente, acao: string, painelId: string, opcaoId: string) {
	const guild = i.guild;
	const p = acharPainel(lerTickets(guild.id), painelId);
	const o = acharOpcao(p, opcaoId);
	if (!p) return mostrar(i, painelTickets(guild, SUMIU()));
	if (!o) return mostrar(i, telaDoPainel(guild, painelId, SUMIU_OPCAO()));
	const mudar = (fn: (x: OpcaoDeTicket, y: PainelDeTicket) => void, avisoNoTopo?: string) => {
		mudarPainel(guild.id, painelId, (y) => {
			const x = acharOpcao(y, opcaoId);
			if (x) fn(x, y);
		});
		atualizarPainelEmBreve(guild, painelId);
		return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, avisoNoTopo));
	};
	switch (acao) {
		case 'ver':
			return mostrar(i, telaDaOpcao(guild, painelId, opcaoId));
		case 'textos':
			if (!i.isButton()) return;
			return i.showModal(modalTextosDaOpcao(painelId, tentativaDaOpcao(i, `textos:${painelId}:${opcaoId}`, o)));
		case 'cargos':
			if (!i.isButton()) return;
			return i.showModal(modalCargosDaOpcao(guild, painelId, o));
		case 'categoria':
			if (!i.isButton()) return;
			return i.showModal(modalCategoriaDaOpcao(guild, painelId, o));
		case 'imagem':
			if (!i.isButton()) return;
			return i.showModal(modalImagemDaOpcao(painelId, o));
		case 'pergunta':
			if (!i.isButton()) return;
			if (o.perguntas.length >= MAX_PERGUNTAS) return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, aviso(`o formulário tem no máximo ${MAX_PERGUNTAS} perguntas`)));
			return i.showModal(modalPergunta(painelId, opcaoId));
		case 'perguntas': {
			if (!i.isStringSelectMenu()) return;
			const q = o.perguntas.find((x) => x.id === i.values[0]);
			if (!q) return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, aviso('essa pergunta não existe mais')));
			return i.showModal(modalPergunta(painelId, opcaoId, q));
		}
		case 'ia':
			return mudar((x) => {
				x.ia = !x.ia;
			});
		case 'marcar':
			return mudar((x) => {
				x.marcarEquipe = !x.marcarEquipe;
			});
		// Uma opção ou pede o pedido de Gamepass, ou identifica a compra: os dois perguntariam a mesma coisa
		case 'gamepass':
			return mudar((x) => {
				x.gamepass = !x.gamepass;
				if (x.gamepass) x.compras = false;
			});
		case 'compras':
			return mudar((x) => {
				x.compras = !x.compras;
				if (x.compras) x.gamepass = false;
			});
		case 'subir':
		case 'descer':
			return mudar((x, y) => {
				const k = y.opcoes.indexOf(x);
				const destino = acao === 'subir' ? k - 1 : k + 1;
				if (destino < 0 || destino >= y.opcoes.length) return;
				[y.opcoes[k], y.opcoes[destino]] = [y.opcoes[destino], y.opcoes[k]];
			});
		case 'remover': {
			if (p.opcoes.length <= 1) return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, aviso('o painel precisa de pelo menos uma opção')));
			return mostrar(i, telaRemoverOpcao(guild, painelId, opcaoId) ?? telaDoPainel(guild, painelId, SUMIU_OPCAO()));
		}
		case 'removersim': {
			if (p.opcoes.length <= 1) return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, aviso('o painel precisa de pelo menos uma opção')));
			mudarPainel(guild.id, painelId, (y) => {
				y.opcoes = y.opcoes.filter((x) => x.id !== opcaoId);
			});
			atualizarPainelEmBreve(guild, painelId);
			return mostrar(i, telaDoPainel(guild, painelId, `${icone('lixeira')} Opção “${trecho(o.nome, 50)}” removida. Os tickets dela que estão abertos continuam.`));
		}
	}
}

async function tratarConfiguracao(i: Componente, acao: string) {
	const guild = i.guild;
	const alternarCampo = (campoDaConfig: 'transcriptNaDm' | 'avaliar' | 'assumirAoResponder') => {
		const d = lerTickets(guild.id);
		d.config[campoDaConfig] = !d.config[campoDaConfig];
		salvarTickets(guild.id, d);
		return mostrar(i, telaConfig(guild));
	};
	switch (acao) {
		case 'logs':
		case 'avaliacoes':
			if (!i.isButton()) return;
			return i.showModal(modalCanalDaConfig(guild, acao));
		case 'limites':
			if (!i.isButton()) return;
			return i.showModal(modalLimites(guild));
		case 'horario':
			if (!i.isButton()) return;
			return i.showModal(modalHorario(guild));
		case 'bloqueados':
			if (!i.isButton()) return;
			return i.showModal(modalBloqueados(guild));
		case 'transcript':
			return alternarCampo('transcriptNaDm');
		case 'avaliar':
			return alternarCampo('avaliar');
		case 'assumir':
			return alternarCampo('assumirAoResponder');
	}
}

// ---------- O que foi escrito num formulário com erro (para não perder) ----------

const tentativas = new Tentativas<Record<string, string>>();
/** O painel com o que a pessoa tinha escrito no formulário com erro (para preencher de novo). */
function tentativa(i: Interacao, formulario: string, p: PainelDeTicket): PainelDeTicket {
	const t = tentativas.pegar(i, formulario);
	if (!t) return p;
	return { ...p, nome: t.nome ?? p.nome, titulo: t.titulo ?? p.titulo, descricao: t.descricao ?? p.descricao, textoDoMenu: t.menu ?? p.textoDoMenu };
}
function tentativaDaOpcao(i: Interacao, formulario: string, o: OpcaoDeTicket): OpcaoDeTicket {
	const t = tentativas.pegar(i, formulario);
	if (!t) return o;
	return { ...o, nome: t.nome ?? o.nome, descricao: t.descricao ?? o.descricao, emoji: t.emoji ?? o.emoji, boasVindas: t.boasvindas ?? o.boasVindas };
}

// ---------- Formulários da configuração ----------

/** A imagem do formulário com a frase para mostrar (null = a pessoa não pôs nenhuma), ou o erro pronto para mostrar. */
async function lerImagemDosTickets(i: ModalSubmitInteraction<'cached'>): Promise<{ imagem: ImagemEnviada; mensagem: string } | { erro: string } | null> {
	try {
		const imagem = await imagemDoFormulario(i);
		return imagem && { imagem, mensagem: sucesso(`Imagem salva${'nome' in imagem ? `: **${trecho(imagem.nome, 60)}**` : ''}.`) };
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar a imagem dos tickets:', e);
		return { erro: aviso(`não consegui usar a imagem: ${explicarErro(e)}`) };
	}
}

async function salvarImagemDoPainel(i: ModalSubmitInteraction<'cached'>, painelId: string) {
	const guild = i.guild;
	const nova = marcado(i, 'tirar') ? { imagem: null, mensagem: `${icone('proibido')} Imagem tirada: o painel fica sem imagem.` } : await lerImagemDosTickets(i);
	if (!nova) return mostrar(i, telaDoPainel(guild, painelId));
	if ('erro' in nova) return mostrar(i, telaDoPainel(guild, painelId, nova.erro));
	if (!mudarPainel(guild.id, painelId, (y) => void (y.imagem = nova.imagem))) return mostrar(i, painelTickets(guild, SUMIU()));
	atualizarPainelEmBreve(guild, painelId);
	return mostrar(i, telaDoPainel(guild, painelId, nova.mensagem));
}

/** A imagem do começo do ticket: uma própria, a mesma do painel ou nenhuma. */
async function salvarImagemDoTicket(i: ModalSubmitInteraction<'cached'>, painelId: string, opcaoId: string) {
	const guild = i.guild;
	const tela = (mensagem?: string) => mostrar(i, telaDaOpcao(guild, painelId, opcaoId, mensagem));
	const atual = acharOpcao(acharPainel(lerTickets(guild.id), painelId), opcaoId)?.imagem;
	const qual = i.fields.getStringSelectValues('qual')[0];
	const link = valorDoCampo(i, 'link').trim();
	const pos = !!i.fields.getUploadedFiles('arquivo')?.size || (!!link && link !== (atual && 'url' in atual ? atual.url : ''));
	const salvar = (imagem: ImagemDoPainel | undefined, mensagem: string) => {
		mudarPainel(guild.id, painelId, (y) => {
			const x = acharOpcao(y, opcaoId);
			if (!x) return;
			if (imagem === undefined) delete x.imagem;
			else x.imagem = imagem;
		});
		return tela(mensagem);
	};
	// Quem pôs uma imagem nova quer usar ela, mesmo sem mudar a lista
	if (pos || (qual === IMAGEM_DO_TICKET.propria && link)) {
		const nova = await lerImagemDosTickets(i);
		if (nova && 'erro' in nova) return tela(nova.erro);
		if (nova) return salvar(nova.imagem, `${nova.mensagem} Aparece nos próximos tickets.`);
	}
	if (qual === IMAGEM_DO_TICKET.nenhuma) return salvar(null, sucesso('Os próximos tickets começam sem imagem.'));
	if (qual === IMAGEM_DO_TICKET.painel) return salvar(undefined, sucesso('Os próximos tickets usam a imagem do painel.'));
	return tela(atual ? undefined : aviso('envie a imagem ou cole o link dela'));
}

async function tratarModalDaConfig(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const guild = i.guild;
	const [, , tipo, painelId, opcaoId, perguntaId] = i.customId.split(':');

	switch (tipo) {
		case 'logs':
		case 'avaliacoes': {
			const canal = i.fields.getSelectedChannels('canal', false, [ChannelType.GuildText, ChannelType.GuildAnnouncement])?.first();
			return mostrar(i, telaConfig(guild, definirCanalDosTickets(guild.id, tipo === 'logs' ? 'logsId' : 'avaliacoesId', canal?.id ?? null)));
		}
		case 'limites': {
			const limite = lerInteiro(valorDoCampo(i, 'limite'), 1, 5);
			const espera = lerInteiro(valorDoCampo(i, 'espera'), 0, 1440);
			const inativo = lerInteiro(valorDoCampo(i, 'inativo'), 0, 720);
			const lembrar = lerInteiro(valorDoCampo(i, 'lembrar'), 0, 168);
			const erro =
				limite === null
					? 'os tickets por pessoa vão de 1 a 5'
					: espera === null
						? 'a espera vai de 0 a 1440 minutos (um dia)'
						: inativo === null
							? 'o fechamento automático vai de 0 a 720 horas (30 dias)'
							: lembrar === null
								? 'o lembrete da equipe vai de 0 a 168 horas (7 dias)'
								: null;
			if (erro) return mostrar(i, telaConfig(guild, aviso(`não salvei: ${erro}`)));
			const d = lerTickets(guild.id);
			Object.assign(d.config, { limitePorPessoa: limite!, espera: espera!, fecharInativo: inativo!, lembrarEquipe: lembrar! });
			salvarTickets(guild.id, d);
			return mostrar(i, telaConfig(guild, sucesso('Limites salvos.')));
		}
		case 'horario': {
			const inicio = lerHorario(valorDoCampo(i, 'inicio'));
			const fim = lerHorario(valorDoCampo(i, 'fim'));
			let dias: number[] = [];
			try {
				dias = i.fields.getStringSelectValues('dias').map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
			} catch {
				/* sem o menu: mantém os dias */
			}
			if (inicio === null || fim === null) return mostrar(i, telaConfig(guild, aviso('não salvei: escreva os horários assim: 09:00 e 18:00')));
			if (inicio === fim) return mostrar(i, telaConfig(guild, aviso('não salvei: o começo e o fim não podem ser iguais')));
			const d = lerTickets(guild.id);
			d.config.horario = { ligado: marcado(i, 'ligado'), inicio, fim, dias: dias.length ? [...new Set(dias)].sort() : d.config.horario.dias };
			salvarTickets(guild.id, d);
			atualizarPaineisEmBreve(guild);
			return mostrar(i, telaConfig(guild, sucesso(d.config.horario.ligado ? 'Horário salvo: aparece nos painéis e nos tickets.' : 'Horário salvo (desligado).')));
		}
		case 'bloqueados': {
			const pessoas = i.fields.getSelectedUsers('pessoas', false);
			const d = lerTickets(guild.id);
			d.config.bloqueados = [...(pessoas?.filter((u) => !u.bot).keys() ?? [])].slice(0, 25);
			salvarTickets(guild.id, d);
			return mostrar(i, telaConfig(guild, sucesso(d.config.bloqueados.length ? `${d.config.bloqueados.length} bloqueado(s).` : 'Ninguém bloqueado.')));
		}

		case 'aparencia': {
			const valores = { nome: valorDoCampo(i, 'nome'), titulo: valorDoCampo(i, 'titulo'), descricao: valorDoCampo(i, 'descricao'), menu: valorDoCampo(i, 'menu') };
			const corDigitada = valorDoCampo(i, 'cor').trim();
			const corLida = corDigitada ? lerCorHex(corDigitada) : null;
			const erro = !valores.nome.trim() || !valores.titulo.trim() || !valores.descricao.trim() ? 'o nome, o título e o texto não podem ficar vazios' : corDigitada && corLida === null ? `“${trecho(corDigitada, 10)}” não é uma cor: use um código como #895CF5` : null;
			if (erro) {
				tentativas.guardar(i, `aparencia:${painelId}`, valores);
				return mostrar(i, telaDoPainel(guild, painelId, `${aviso(`não salvei: ${erro}`)}\n-# Toque em **Editar** de novo: o que você escreveu continua lá.`));
			}
			const x = mudarPainel(guild.id, painelId, (y) => {
				y.nome = valores.nome.replace(/\s+/g, ' ').trim();
				y.titulo = valores.titulo.trim();
				y.descricao = valores.descricao.trim();
				y.textoDoMenu = valores.menu.trim() || 'Escolha o assunto do atendimento';
				y.cor = corLida;
			});
			if (!x) return mostrar(i, painelTickets(guild, SUMIU()));
			atualizarPainelEmBreve(guild, painelId);
			return mostrar(i, telaDoPainel(guild, painelId, sucesso(x.mensagemId ? 'Textos salvos: a mensagem no canal já foi atualizada.' : 'Textos salvos.')));
		}
		case 'imagem':
			return salvarImagemDoPainel(i, painelId);
		case 'imagemdoticket':
			return salvarImagemDoTicket(i, painelId, opcaoId);
		case 'canal': {
			const canal = i.fields.getSelectedChannels('canal', true, [ChannelType.GuildText, ChannelType.GuildAnnouncement]).first();
			if (!canal) return mostrar(i, telaDoPainel(guild, painelId));
			const antes = acharPainel(lerTickets(guild.id), painelId);
			if (!antes) return mostrar(i, painelTickets(guild, SUMIU()));
			if (antes.canalId === canal.id) return mostrar(i, telaDoPainel(guild, painelId));
			await i.deferUpdate();
			return mostrar(i, telaDoPainel(guild, painelId, await definirCanalDoPainel(guild, painelId, canal.id)));
		}

		case 'textos': {
			const valores = { nome: valorDoCampo(i, 'nome'), descricao: valorDoCampo(i, 'descricao'), emoji: valorDoCampo(i, 'emoji'), boasvindas: valorDoCampo(i, 'boasvindas') };
			let emoji: string | null = null;
			let erro: string | null = !valores.nome.trim() || !valores.boasvindas.trim() ? 'o nome e a mensagem de boas-vindas não podem ficar vazios' : null;
			if (!erro && valores.emoji.trim()) {
				const r = lerEmoji(valores.emoji, guild);
				if ('erro' in r) erro = r.erro;
				else emoji = r.emoji;
			}
			if (erro) {
				tentativas.guardar(i, `textos:${painelId}:${opcaoId}`, valores);
				return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, `${aviso(`não salvei: ${erro}`)}\n-# Toque em **Editar** de novo: o que você escreveu continua lá.`));
			}
			mudarPainel(guild.id, painelId, (y) => {
				const x = acharOpcao(y, opcaoId);
				if (!x) return;
				x.nome = valores.nome.replace(/\s+/g, ' ').trim();
				x.descricao = valores.descricao.replace(/\s+/g, ' ').trim();
				x.emoji = emoji;
				x.boasVindas = valores.boasvindas.trim();
			});
			atualizarPainelEmBreve(guild, painelId);
			return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, sucesso('Textos salvos.')));
		}
		case 'cargos': {
			const cargos = [...(i.fields.getSelectedRoles('cargos', false)?.keys() ?? [])].filter((id) => id !== guild.id).slice(0, 10);
			return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, definirDaOpcao(guild, painelId, opcaoId, { cargos })));
		}
		case 'categoria': {
			const categoria = i.fields.getSelectedChannels('categoria', false, [ChannelType.GuildCategory])?.first();
			return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, definirDaOpcao(guild, painelId, opcaoId, { categoriaId: categoria?.id ?? null })));
		}
		case 'pergunta': {
			const titulo = valorDoCampo(i, 'titulo').replace(/\s+/g, ' ').trim();
			const dica = valorDoCampo(i, 'dica').replace(/\s+/g, ' ').trim();
			if (!titulo) return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, aviso('a pergunta não pode ficar vazia')));
			let mensagem = '';
			const x = mudarPainel(guild.id, painelId, (y) => {
				const o = acharOpcao(y, opcaoId);
				if (!o) return;
				if (perguntaId) {
					const k = o.perguntas.findIndex((q) => q.id === perguntaId);
					if (k < 0) return;
					if (marcado(i, 'apagar')) {
						o.perguntas.splice(k, 1);
						mensagem = `${icone('lixeira')} Pergunta apagada.`;
						return;
					}
					o.perguntas[k] = { ...o.perguntas[k], titulo, dica, longo: marcado(i, 'longo'), obrigatorio: marcado(i, 'obrigatorio') };
					mensagem = sucesso('Pergunta salva.');
					return;
				}
				if (o.perguntas.length >= MAX_PERGUNTAS) return;
				o.perguntas.push({ id: novoIdCurto(), titulo, dica, longo: marcado(i, 'longo'), obrigatorio: marcado(i, 'obrigatorio') });
				mensagem = sucesso('Pergunta adicionada: o cliente responde antes de o ticket abrir.');
			});
			if (!x) return mostrar(i, painelTickets(guild, SUMIU()));
			return mostrar(i, telaDaOpcao(guild, painelId, opcaoId, mensagem || aviso('não salvei a pergunta')));
		}
	}
}

// ---------- IA (iac:) ----------

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) mexe na chave e no modelo da IA: eles valem para o bot inteiro.`;
const CHAVE_NO_ENV = (p: ProvedorDaIa) =>
	`${icone('info')} A chave do ${PROVEDORES[p].nome} em uso está no .env (${PROVEDORES[p].env}) e vale mais que a do painel. Para trocar, mude ela lá e reinicie o bot.`;
/** Os painéis de ticket de todos os servidores (o aviso de que a IA atende primeiro muda). */
const atualizarTodosOsPaineis = (client: ModalSubmitInteraction['client']) => {
	for (const g of client.guilds.cache.values()) atualizarPaineisEmBreve(g);
};

/** Lê o site de novo e mostra o resultado no painel (se ele ainda estiver aberto). */
function lerSiteDeNovo(i: Componente | ModalSubmitInteraction<'cached'>, antes = '') {
	const junto = (msg: string) => (antes ? `${antes}\n${msg}` : msg);
	atualizarBase()
		.then((b) =>
			i
				.editReply({ ...telaIa(i.guild, junto(sucesso(`Site lido: ${b.produtos} produtos, ${b.posts} posts do blog e ${b.paginas} páginas.`))), flags: FLAGS_PAINEL })
				.catch(() => {}),
		)
		.catch((e) => i.editReply({ ...telaIa(i.guild, junto(aviso(`não consegui ler o site: ${explicarErro(e)}`))), flags: FLAGS_PAINEL }).catch(() => {}));
}

async function tratarIa(i: Componente) {
	const guild = i.guild;
	const [, acao, a, b] = i.customId.split(':');
	switch (`iac:${acao}`) {
		case ID_IAC.inicio:
			return mostrar(i, telaIa(guild));
		case ID_IAC.ligar:
		case ID_IAC.aprender:
		case ID_IAC.todas: {
			const c = lerIa(guild.id);
			if (`iac:${acao}` === ID_IAC.ligar) c.ligada = !c.ligada;
			else if (`iac:${acao}` === ID_IAC.todas) c.duvidas.todas = !c.duvidas.todas;
			else c.aprender = !c.aprender;
			salvarIa(guild.id, c);
			if (`iac:${acao}` === ID_IAC.ligar) atualizarPaineisEmBreve(guild);
			return mostrar(i, telaIa(guild));
		}
		case ID_IAC.ensinar:
			if (!i.isButton()) return;
			return i.showModal(modalEnsinar(guild.id));
		case ID_IAC.duvidas:
			if (!i.isButton()) return;
			return i.showModal(modalDuvidas(guild));
		case ID_IAC.limites:
			if (!i.isButton()) return;
			return i.showModal(modalLimitesDaIa(guild.id));
		case ID_IAC.base:
			await i.deferUpdate();
			await mostrar(i, telaIa(guild, `${icone('globo')} Lendo o site da loja… o resultado aparece aqui.`));
			lerSiteDeNovo(i);
			return;
		case ID_IAC.chave:
			if (!i.isButton()) return;
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, telaIa(guild, SO_O_DONO()));
			return i.showModal(modalChaveDaIa());
		case ID_IAC.chaveTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, telaIa(guild, SO_O_DONO()));
			const p: ProvedorDaIa = a === 'groq' ? 'groq' : 'claude';
			if (origemDaChave(p) !== 'painel') return mostrar(i, telaIa(guild));
			desconectar(p);
			atualizarTodosOsPaineis(i.client);
			const agora = provedorDaIa();
			if (agora !== p && temChave(agora)) return mostrar(i, telaIa(guild, `${icone('cor_vermelho')} Chave do ${PROVEDORES[p].nome} apagada: agora quem atende é o ${PROVEDORES[agora].nome}.`));
			return mostrar(i, telaIa(guild, `${icone('cor_vermelho')} IA desconectada: só a equipe atende até a IA ser conectada de novo.`));
		}
		case ID_IAC.modelo:
			if (!i.isButton()) return;
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, telaIa(guild, SO_O_DONO()));
			return i.showModal(modalModelo());

		case ID_IAC.licoes:
			return mostrar(i, telaLicoes(guild, Number(a) || 0));
		case ID_IAC.licao:
			if (!i.isStringSelectMenu()) return;
			return mostrar(i, telaLicao(guild, i.values[0], Number(a) || 0));
		case ID_IAC.ver:
			return mostrar(i, telaLicao(guild, a, Number(b) || 0));
		case ID_IAC.editar: {
			if (!i.isButton()) return;
			const l = lerIa(guild.id).licoes.find((x) => x.id === a);
			if (!l) return mostrar(i, telaLicoes(guild, Number(b) || 0, aviso('essa lição não existe mais')));
			return i.showModal(modalLicao(l, Number(b) || 0));
		}
		case ID_IAC.apagar:
			return mostrar(i, telaApagarLicao(guild, a, Number(b) || 0));
		case ID_IAC.apagarSim: {
			mudarMemoria(guild.id, i.user.id, 'apagou uma regra da equipe', (c) => {
				c.licoes = c.licoes.filter((x) => x.id !== a);
			});
			return mostrar(i, telaLicoes(guild, Number(b) || 0, `${icone('lixeira')} Lição apagada.`));
		}
		case ID_IAC.memoria:
			return mostrar(i, telaMemoria(guild));
		case ID_IAC.memPersonalidade:
		case ID_IAC.memAtendimento:
			if (!i.isButton()) return;
			return i.showModal(modalMemoria(guild.id, acao as keyof typeof CAMPOS_DO_FORMULARIO));
		case ID_IAC.memVer: {
			const c = verIa(guild.id);
			const tudo = `Nome: ${c.nome}\n\n${textoPermanente(guild.id, c).texto || '(a equipe ainda não escreveu nada)'}\n`;
			await i.reply({
				content: 'Isto vai inteiro em toda resposta da IA:',
				files: [new AttachmentBuilder(Buffer.from(tudo, 'utf8'), { name: 'memoria-permanente.txt' })],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		case ID_IAC.memVersao:
			if (!i.isStringSelectMenu()) return;
			return mostrar(i, telaRestaurarMemoria(guild, i.values[0]));
		case ID_IAC.memRestaurar:
			return mostrar(i, telaMemoria(guild, restaurarMemoria(guild.id, a, i.user.id) ? sucesso('Versão restaurada.') : aviso('essa versão não existe mais')));
		case ID_IAC.adicionar:
			if (!i.isButton()) return;
			return i.showModal(modalLicao());
		case ID_IAC.estilo:
			if (!i.isButton()) return;
			return i.showModal(modalEstilo(guild.id));
		case ID_IAC.limpar:
			return mostrar(i, telaLimpar());
		case ID_IAC.limparSim: {
			const c = lerIa(guild.id);
			// As escritas pela equipe são da memória permanente: ficam
			c.licoes = c.licoes.filter((l) => l.origem === 'manual');
			c.estilo = '';
			c.exemplos = [];
			salvarIa(guild.id, c);
			return mostrar(i, telaLicoes(guild, 0, `${icone('lixeira')} O que a IA aprendeu sozinha foi apagado. O que a equipe escreveu continua.`));
		}
	}
}

async function tratarModalDaIa(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const guild = i.guild;
	const [, , tipo, licaoId, pagina] = i.customId.split(':');
	switch (tipo) {
		case 'ensinar': {
			mudarMemoria(guild.id, i.user.id, 'Ensinar a IA', (c) => {
				for (const campoDaInfo of ['regras', 'pagamento', 'entrega', 'extras'] as const) c.informacoes[campoDaInfo] = valorDoCampo(i, campoDaInfo).trim().slice(0, MAX_INFORMACAO);
			});
			return mostrar(i, telaIa(guild, sucesso('Pronto: a IA já usa essas informações nas próximas respostas.')));
		}
		case 'mempers':
		case 'mematend': {
			const mudou = mudarMemoria(guild.id, i.user.id, tipo === 'mempers' ? 'personalidade' : 'atendimento', (_, m) => {
				for (const id of CAMPOS_DO_FORMULARIO[tipo]) m.instrucoes[id] = valorDoCampo(i, id).trim().slice(0, CAMPOS_DA_MEMORIA.find((f) => f.id === id)!.max);
			});
			return mostrar(i, telaMemoria(guild, mudou ? sucesso('Salvo: já vale na próxima resposta.') : `${icone('info')} Nada mudou.`));
		}
		case 'duvidas': {
			const tipos = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;
			const canais = [...(i.fields.getSelectedChannels('canais', false, tipos)?.keys() ?? [])].slice(0, 5);
			const citar = i.fields.getSelectedChannels('citar', false, tipos)?.first();
			const espera = lerInteiro(valorDoCampo(i, 'espera'), 0, 600);
			if (espera === null) return mostrar(i, telaIa(guild, aviso('não salvei: a espera vai de 0 a 600 segundos')));
			const c = lerIa(guild.id);
			c.duvidas = { ...c.duvidas, citarId: citar?.id ?? null, espera };
			salvarIa(guild.id, c);
			const salvos = definirDasDuvidas(guild.id, { canais });
			const semChave = !iaConfigurada() ? `\n-# ${icone('info')} A IA ainda não tem chave: ela começa a responder quando o dono do bot conectar.` : '';
			return mostrar(i, telaIa(guild, `${salvos}${semChave}`));
		}
		case 'limites': {
			const nome = valorDoCampo(i, 'nome').replace(/\s+/g, ' ').trim();
			const porTicket = lerInteiro(valorDoCampo(i, 'porticket'), 1, 100);
			const porDia = lerInteiro(valorDoCampo(i, 'pordia'), 10, 5000);
			const erro = !nome ? 'o nome não pode ficar vazio' : porTicket === null ? 'as respostas por ticket vão de 1 a 100' : porDia === null ? 'os pedidos por dia vão de 10 a 5.000' : null;
			if (erro) return mostrar(i, telaIa(guild, aviso(`não salvei: ${erro}`)));
			mudarMemoria(guild.id, i.user.id, 'nome', (x) => {
				x.nome = nome.slice(0, 32);
			});
			const c = lerIa(guild.id);
			c.limites = { porTicket: porTicket!, porDia: porDia! };
			salvarIa(guild.id, c);
			return mostrar(i, telaIa(guild, sucesso('Salvo.')));
		}
		case 'chave': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, telaIa(guild, SO_O_DONO()));
			const chave = valorDoCampo(i, 'chave').trim();
			let escolhida = '';
			try {
				escolhida = i.fields.getStringSelectValues('provedor')[0] ?? '';
			} catch {
				/* sem o menu: vale a IA de agora */
			}
			const atual = provedorDaIa();
			const pedida: ProvedorDaIa | null = escolhida === 'claude' || escolhida === 'groq' ? escolhida : null;
			if (!chave) {
				const p = pedida ?? atual;
				// Escolheu a outra IA: troca, se ela já tiver chave
				if (p !== atual) {
					if (!temChave(p)) return mostrar(i, telaIa(guild, aviso(`cole a chave do ${PROVEDORES[p].nome} para usar ele`)));
					usarProvedor(p);
					atualizarTodosOsPaineis(i.client);
					return mostrar(i, telaIa(guild, sucesso(`Pronto: agora quem atende é o ${PROVEDORES[p].nome} (${nomeDoModelo()}).`)));
				}
				// A mesma IA, sem chave: desconecta (a do .env não sai pelo painel)
				const origem = origemDaChave(p);
				if (origem === 'env') return mostrar(i, telaIa(guild, CHAVE_NO_ENV(p)));
				if (origem !== 'painel') return mostrar(i, telaIa(guild, aviso(`cole a chave da API do ${PROVEDORES[p].nome} para conectar a IA`)));
				return mostrar(
					i,
					painelConfirmar({
						emoji: icone('chave'),
						titulo: `Apagar a chave do ${PROVEDORES[p].nome}?`,
						linhas: ['A IA para de atender com essa chave: sem outra IA conectada, só a equipe responde os tickets e as dúvidas.', '-# A memória, as regras e as configurações da IA continuam salvas.'],
						sim: { id: `${ID_IAC.chaveTirar}:${p}`, rotulo: 'Apagar chave' },
						nao: { id: ID_IAC.inicio },
						emojiVoltar: icone('voltar'),
					}),
				);
			}
			if (/\s/.test(chave)) return mostrar(i, telaIa(guild, aviso('a chave não tem espaços: copie de novo, só a chave')));
			// A cara da chave diz de qual IA ela é (sk-ant-… ou gsk_…); senão, vale a escolhida
			const p = provedorDaChave(chave) ?? pedida ?? atual;
			if (origemDaChave(p) === 'env') return mostrar(i, telaIa(guild, CHAVE_NO_ENV(p)));
			await i.deferUpdate();
			try {
				await conectar(p, chave);
			} catch (e) {
				return mostrar(i, telaIa(guild, aviso(`não consegui conectar: ${traduzirErro(e).message}`)));
			}
			atualizarTodosOsPaineis(i.client);
			const conectada = sucesso(`IA conectada (${nomeDoModelo()})!`);
			if (baseDoSite()) return mostrar(i, telaIa(guild, conectada));
			await mostrar(i, telaIa(guild, `${conectada} Lendo o site da loja agora…`));
			lerSiteDeNovo(i, conectada);
			return;
		}
		case 'modelo': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, telaIa(guild, SO_O_DONO()));
			let modelo = '';
			try {
				modelo = i.fields.getStringSelectValues('modelo')[0] ?? '';
			} catch {
				/* sem escolha */
			}
			if (!escolherModelo(modelo)) return mostrar(i, telaIa(guild, aviso('escolha um dos modelos da lista')));
			return mostrar(i, telaIa(guild, sucesso(`Modelo trocado para ${nomeDoModelo()}.`)));
		}
		case 'licao': {
			const problema = valorDoCampo(i, 'problema').replace(/\s+/g, ' ').trim();
			const solucao = valorDoCampo(i, 'solucao').trim();
			const p = Number(pagina) || 0;
			if (!problema || !solucao) return mostrar(i, telaLicoes(guild, p, aviso('preencha o problema e como resolver')));
			const c = lerIa(guild.id);
			if (licaoId) {
				const l = c.licoes.find((x) => x.id === licaoId);
				if (!l) return mostrar(i, telaLicoes(guild, p, aviso('essa lição não existe mais')));
				// Mexida pela equipe, ela vira uma lição da equipe (nunca sai sozinha)
				mudarMemoria(guild.id, i.user.id, 'editou uma regra da equipe', (x) => {
					Object.assign(x.licoes.find((y) => y.id === licaoId)!, { problema, solucao, origem: 'manual', em: Date.now() });
				});
				return mostrar(i, telaLicao(guild, l.id, p, sucesso('Lição salva.')));
			}
			// As da equipe nunca saem sozinhas: com o limite cheio delas, a nova não entra
			if (c.licoes.filter((x) => x.origem === 'manual').length >= MAX_LICOES) return mostrar(i, telaLicoes(guild, 0, aviso(`já são ${MAX_LICOES} lições da equipe: apague uma antes`)));
			mudarMemoria(guild.id, i.user.id, 'escreveu uma regra da equipe', (x) => {
				x.licoes.push({ id: novoIdDeLicao(), problema, solucao, origem: 'manual', em: Date.now() });
			});
			return mostrar(i, telaLicoes(guild, 0, sucesso('Lição salva: a IA já usa nas próximas respostas.')));
		}
		case 'estilo': {
			const c = lerIa(guild.id);
			c.estilo = valorDoCampo(i, 'estilo').trim().slice(0, MAX_ESTILO);
			c.exemplos = valorDoCampo(i, 'exemplos')
				.split('\n')
				.map((l) => l.trim().slice(0, MAX_EXEMPLO))
				.filter((l) => l.length >= 2)
				.slice(-MAX_EXEMPLOS);
			salvarIa(guild.id, c);
			return mostrar(i, telaLicoes(guild, 0, sucesso('Jeito de escrever salvo.')));
		}
	}
}

// ---------- Painel principal ----------

/** Para o painel principal: "2 abertos · 1 painel · IA ligada". */
export function resumoTickets(guild: Guild): string {
	const d = verTickets(guild.id);
	if (!d?.paineis.length) return 'nenhum painel ainda';
	const abertos = Object.keys(d.abertos).length;
	const ia = iaConfigurada() && verIa(guild.id).ligada;
	return `${abertos} ${abertos === 1 ? 'aberto' : 'abertos'} · ${d.paineis.length} ${d.paineis.length === 1 ? 'painel' : 'painéis'}${ia ? ' · IA ligada' : ''}`;
}

/** Só para os testes: as licões ordenadas e o painel sem escolha. */
export const _paraTestes = { licoesOrdenadas, painelSemEscolha };
