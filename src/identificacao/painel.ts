import { ButtonStyle, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { integracaoAqui } from '../clientes/dados';
import { resumoDaIntegracao } from '../clientes/painel';
import { icone } from '../emojis';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { ID_LOG } from '../logs/ids';
import { buscarComprasPorEmail, buscarLoja, conferirPedidos, lojaConfigurada } from '../loja/ereemby';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { verTickets } from '../tickets/dados';
import { segundos, bom, ruim, voltarPara } from '../util/texto';
import { COR_ATENCAO, botao, campo, container, lerInteiro, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { ICONE_DO_STATUS } from './cartao';
import { NOME_PADRAO, STATUS, STATUS_PADRAO, TEXTOS_PADRAO, lerConfig, mudarConfig, quantosCadastrados, type TextoDoSistema } from './dados';
import { SERVICOS_DE_ENVIO, conferirEnvio, ehServico, enviarEmail, envioDeEmail, salvarEnvio, textoDoCodigo, type ServicoDeEnvio } from './envio';
import { falhaDaIdentificacao, motivoDaFalha, nomeDoCanal, semFalha } from './fluxo';
import { ID_IDC } from './ids';
import { lerEmail } from './verificacao';

/** Sistema de Compras (/painel → Configurações → Sistema de Compras): tudo o que dá para ajustar na identificação das compras. */

const SO_DONO = () => `${icone('cadeado')} Só o dono do bot mexe no serviço de envio: a chave vale para o bot inteiro.`;

const opcoesQueUsam = (guildId: string) => (verTickets(guildId)?.paineis ?? []).flatMap((p) => p.opcoes.filter((o) => o.compras));

/** O que impede de funcionar (vazio = tudo pronto). */
export function oQueFalta(guildId: string): string[] {
	// Com a API do site, as compras vêm dela: a loja e o e-mail viram uma segunda forma
	if (integracaoAqui(guildId)) return [];
	return [
		...(lojaConfigurada() ? [] : ['conecte a loja em **Produtos → Conectar loja**, com uma chave que tenha a permissão `orders:read`']),
		...(envioDeEmail() || lerConfig(guildId).discordVale ? [] : ['conecte o serviço que envia o código em **E-mail de verificação**']),
	];
}

export function resumoDaIdentificacao(guildId: string): string {
	if (!lerConfig(guildId).ativo) return 'desligado';
	return oQueFalta(guildId).length ? 'ligado, mas falta configurar' : opcoesQueUsam(guildId).length ? 'ligado' : 'ligado, sem nenhuma opção de ticket usando';
}

export function painelIdentificacao(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const envio = envioDeEmail();
	const falta = oQueFalta(guild.id);
	const usam = opcoesQueUsam(guild.id);
	const falha = falhaDaIdentificacao(guild.id);
	return painel(
		container([
			texto([`## ${icone('carrinho')} Sistema de Compras`, '-# O cliente confirma o e-mail da compra no ticket, escolhe o pedido, e a equipe vê o produto, o valor e a entrega registrada na loja.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(c.ativo ? (falta.length ? 'aviso' : 'ligar') : 'pausar')} **Identificação automática** · ${c.ativo ? 'ligada' : 'desligada'}`,
					...falta.map((f) => `-# ${icone('info')} Falta: ${f}.`),
					`${icone(lojaConfigurada() ? 'cor_verde' : 'cor_vermelho')} **Integração com o site** · ${lojaConfigurada() ? 'loja conectada' : 'loja não conectada'}`,
					`${icone(integracaoAqui(guild.id) ? 'cor_verde' : 'cor_cinza')} **Discord ligado ao site** · ${resumoDaIntegracao(guild.id)} · ajuste em Configurações → Rei dos Nitros`,
					`${icone(envio ? 'cor_verde' : 'cor_vermelho')} **E-mail de verificação** · ${envio ? `pela ${SERVICOS_DE_ENVIO[envio.servico].nome}` : 'não conectado'}${c.discordVale ? ' · o Discord ligado na loja também vale' : ''}`,
					`${icone('ticket')} **Opções de ticket** · ${usam.length ? trecho(usam.map((o) => o.nome).join(', '), 200) : 'nenhuma: ligue **Identificação da compra** em Tickets → painel → opção'}`,
					`${icone('usuario')} **E-mails cadastrados** · ${quantosCadastrados(guild.id)}\n-# Quem já confirmou o e-mail num ticket não informa de novo. Cada cliente muda ou apaga o seu no próprio ticket.`,
					...(falha ? [`${icone('aviso')} **Última falha** <t:${segundos(falha.em)}:R> · ${trecho(falha.motivo, 250)}`] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('canal')} **Nome do canal** · \`${c.nomeDoCanal}\`\n-# Ex.: ${nomeDoCanal(c.nomeDoCanal, { produto: '3 Meses de Nitrox', numero: 42, cliente: 'maria' })}`,
					`${icone('regras')} **Compras por página** · ${c.porPagina}`,
					`${icone('cargo')} **Quem consulta e troca a compra** · ${c.cargos.length ? c.cargos.map((id) => `<@&${id}>`).join(', ') : 'quem atende o ticket'}`,
				].join('\n'),
			),
		]),
		linha(
			botao(ID_IDC.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_IDC.testar, 'Testar o site', { emoji: icone('teste'), desativado: !lojaConfigurada() }),
			botao(ID_IDC.email, 'E-mail de verificação', { emoji: icone('email') }),
			botao(ID_IDC.cargos, 'Cargos', { emoji: icone('cargo') }),
		),
		linha(
			botao(ID_IDC.textos, 'Mensagens', { emoji: icone('texto') }),
			botao(ID_IDC.status, 'Status da entrega', { emoji: icone('entrega') }),
			botao(ID_IDC.canal, 'Canal e lista', { emoji: icone('canal') }),
			botao(`${ID_LOG.ver}:identificacao`, 'Registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- E-mail de verificação ----------

function painelEmail(guild: Guild, dono: boolean, aviso?: string): Painel {
	const e = envioDeEmail();
	const { discordVale } = lerConfig(guild.id);
	return painel(
		container([
			texto([`## ${icone('email')} E-mail de verificação`, '-# O bot manda um código para o e-mail da compra. Sem o código, ninguém vê as compras: digitar o e-mail de outra pessoa não basta.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(e ? 'cor_verde' : 'cor_vermelho')} **Serviço de envio** · ${e ? `${SERVICOS_DE_ENVIO[e.servico].nome}, como **${trecho(e.nome, 60)}** (\`${e.remetente}\`)` : 'nenhum'}`,
					...(['brevo', 'resend'] as const).map((s) => `-# **${SERVICOS_DE_ENVIO[s].nome}:** ${SERVICOS_DE_ENVIO[s].comoPegar}`),
					...(dono ? [] : [`-# ${SO_DONO()}`]),
					`${icone(discordVale ? 'ligar' : 'pausar')} **Aceitar o Discord ligado na loja** · ${discordVale ? 'sim' : 'não'}\n-# Se o cliente ligou este Discord à conta dele no site, a compra aparece sem o código. A chave da loja precisa de \`customers:read\`.`,
				].join('\n'),
			),
		]),
		linha(lista(ID_IDC.servico, ...(['brevo', 'resend'] as const).map((s) => opcao(s, `${e?.servico === s ? 'Trocar a chave da' : 'Conectar a'} ${SERVICOS_DE_ENVIO[s].nome}`, { emoji: icone('chave'), descricao: 'A chave fica cifrada e não aparece mais' }))).setPlaceholder('Conectar um serviço de envio').setDisabled(!dono)),
		linha(
			botao(ID_IDC.testarEmail, 'Enviar teste', { estilo: ButtonStyle.Primary, emoji: icone('enviar'), desativado: !e || !dono }),
			botao(ID_IDC.discord, discordVale ? 'Exigir sempre o código' : 'Aceitar o Discord', { emoji: icone(discordVale ? 'cadeado' : 'link') }),
			...(e ? [botao(ID_IDC.desconectar, 'Desconectar', { estilo: ButtonStyle.Danger, emoji: icone('sem_link'), desativado: !dono })] : []),
			voltarPara(ID_IDC.inicio),
		),
	);
}

const modalEnvio = (s: ServicoDeEnvio) => {
	const e = envioDeEmail();
	return new ModalBuilder()
		.setCustomId(`${ID_IDC.modal}:envio:${s}`)
		.setTitle(`Conectar a ${SERVICOS_DE_ENVIO[s].nome}`)
		.addLabelComponents(
			rotulo('Chave da API', 'Fica cifrada e não aparece mais.').setTextInputComponent(campo('chave', { obrigatorio: true, max: 300 })),
			rotulo('E-mail do remetente', s === 'brevo' ? 'Precisa estar ativo em Senders, na Brevo.' : 'Precisa ser do domínio verificado na Resend.').setTextInputComponent(campo('remetente', { obrigatorio: true, max: 200, dica: 'suporte@sualoja.com', valor: e?.remetente })),
			rotulo('Nome do remetente', 'O nome que aparece para o cliente.').setTextInputComponent(campo('nome', { obrigatorio: true, max: 60, dica: 'Rei dos Nitros', valor: e?.nome })),
		);
};
const modalTeste = () =>
	new ModalBuilder()
		.setCustomId(`${ID_IDC.modal}:teste`)
		.setTitle('Enviar um e-mail de teste')
		.addLabelComponents(rotulo('Para qual e-mail?', 'Mando um código de exemplo. O endereço não fica guardado.').setTextInputComponent(campo('email', { obrigatorio: true, max: 200, dica: 'voce@exemplo.com' })));

// ---------- Textos, status, canal e cargos ----------

const CAMPOS_DE_TEXTO: Record<TextoDoSistema, { titulo: string; dica: string; max: number; longo?: boolean }> = {
	pergunta: { titulo: 'Pergunta do e-mail', dica: 'Aparece no formulário. Até 45 letras.', max: 45 },
	encontradasTitulo: { titulo: 'Título da lista de compras', dica: 'Vazio volta ao texto original.', max: 100 },
	encontradasTexto: { titulo: 'Texto da lista de compras', dica: '{quantidade} e {cliente} são trocados sozinhos.', max: 800, longo: true },
	selecionadoTitulo: { titulo: 'Título do pedido escolhido', dica: 'Vazio volta ao texto original.', max: 100 },
	selecionadoTexto: { titulo: 'Pedido para explicar o problema', dica: '{cliente}, {produto} e {pedido} são trocados sozinhos.', max: 800, longo: true },
};
const nomesDosTextos = Object.keys(CAMPOS_DE_TEXTO) as TextoDoSistema[];

function modalTextos(guildId: string) {
	const { textos } = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_IDC.modal}:textos`)
		.setTitle('Mensagens do Sistema de Compras')
		.addLabelComponents(...nomesDosTextos.map((k) => rotulo(CAMPOS_DE_TEXTO[k].titulo, CAMPOS_DE_TEXTO[k].dica).setTextInputComponent(campo(k, { max: CAMPOS_DE_TEXTO[k].max, longo: CAMPOS_DE_TEXTO[k].longo, valor: textos[k] }))));
}
function modalStatus(guildId: string) {
	const { status } = lerConfig(guildId);
	const quando = {
		entregue: 'Quando a loja registrou a entrega do produto.',
		aguardando: 'Pago, mas sem entrega registrada.',
		pendencia: 'Uma parte da compra foi entregue, e este produto não.',
		cancelado: 'Cancelado ou reembolsado.',
	};
	return new ModalBuilder()
		.setCustomId(`${ID_IDC.modal}:status`)
		.setTitle('Status da entrega')
		.addLabelComponents(...STATUS.map((s) => rotulo(STATUS_PADRAO[s], quando[s]).setTextInputComponent(campo(s, { max: 50, valor: status[s] }))));
}
function modalCanal(guildId: string) {
	const c = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_IDC.modal}:canal`)
		.setTitle('Canal e lista de compras')
		.addLabelComponents(
			rotulo('Nome do canal depois da escolha', 'Use {produto}, {numero} e {cliente}. Vazio volta ao original.').setTextInputComponent(campo('nome', { max: 60, dica: NOME_PADRAO, valor: c.nomeDoCanal })),
			rotulo('Compras por página', 'De 5 a 25, sempre das mais novas para as mais antigas.').setTextInputComponent(campo('pagina', { obrigatorio: true, max: 2, valor: String(c.porPagina) })),
		);
}

/** Quem consulta, por aqui ou por Configurações → Cargos. Devolve o aviso. */
export function definirCargos(guild: Guild, ids: string[]): string {
	mudarConfig(guild.id, (c) => void (c.cargos = ids.filter((id) => id !== guild.id).slice(0, 10)));
	return bom(ids.length ? `${ids.map((id) => `<@&${id}>`).join(', ')} consulta e troca a compra nos tickets.` : 'Quem atende o ticket consulta e troca a compra.');
}
function painelCargos(guild: Guild, aviso?: string): Painel {
	const { cargos } = lerConfig(guild.id);
	const menu = new RoleSelectMenuBuilder().setCustomId(ID_IDC.escolherCargos).setPlaceholder('Escolha os cargos').setMinValues(0).setMaxValues(10);
	const existem = cargos.filter((id) => guild.roles.cache.has(id));
	if (existem.length) menu.setDefaultRoles(existem);
	return painel(
		container([texto([`## ${icone('cargo')} Quem consulta e troca a compra`, '-# Nos tickets, estes cargos procuram um pedido pelo ID, ligam ele ao atendimento e trocam a compra escolhida. Sem nenhum cargo aqui, vale para quem atende o ticket.', ...(aviso ? [aviso] : [])].join('\n'))]),
		linha(menu),
		linha(voltarPara(ID_IDC.inicio)),
	);
}

// ---------- Cliques ----------

async function tratarBotao(i: Componente) {
	const { guild } = i;
	const inicio = (aviso?: string) => mostrar(i, painelIdentificacao(i.member, aviso));
	const dono = () => ehDonoDoBot(i.client, i.user.id);
	switch (i.customId) {
		case ID_IDC.inicio:
			return inicio();
		case ID_IDC.ligar: {
			const { ativo } = lerConfig(guild.id);
			const falta = oQueFalta(guild.id);
			if (!ativo && falta.length) return inicio(ruim(`ainda não dá para ligar: ${falta.join('; ')}`));
			mudarConfig(guild.id, (c) => void (c.ativo = !ativo));
			return inicio(bom(ativo ? 'Identificação desligada: os tickets abrem como antes. Os que já estão abertos continuam.' : opcoesQueUsam(guild.id).length ? 'Identificação ligada.' : 'Identificação ligada. Agora escolha onde usar: Tickets → painel → opção → **Identificação da compra**.'));
		}
		case ID_IDC.testar: {
			await i.deferUpdate();
			try {
				await conferirPedidos();
				// Uma busca de verdade, com um endereço que não existe: confirma que a consulta por e-mail é aceita
				await buscarComprasPorEmail('teste-do-bot@example.invalid', 1);
			} catch (e) {
				return inicio(ruim(`o site não respondeu bem: ${motivoDaFalha(e)}`));
			}
			semFalha(guild.id);
			return inicio(bom('O site respondeu, e a chave lê os pedidos.'));
		}
		case ID_IDC.email:
			return mostrar(i, painelEmail(guild, await dono()));
		case ID_IDC.servico: {
			const s = i.isStringSelectMenu() ? i.values[0] : undefined;
			if (!(await dono())) return mostrar(i, painelEmail(guild, false, SO_DONO()));
			return ehServico(s) ? i.showModal(modalEnvio(s)) : undefined;
		}
		case ID_IDC.testarEmail:
			return (await dono()) ? i.showModal(modalTeste()) : mostrar(i, painelEmail(guild, false, SO_DONO()));
		case ID_IDC.discord:
			mudarConfig(guild.id, (c) => void (c.discordVale = !c.discordVale));
			return mostrar(i, painelEmail(guild, await dono(), bom(lerConfig(guild.id).discordVale ? 'O Discord ligado na loja confirma o e-mail. Quem não ligou recebe o código.' : 'Todo cliente confirma o e-mail com o código.')));
		case ID_IDC.desconectar:
			if (!(await dono())) return mostrar(i, painelEmail(guild, false, SO_DONO()));
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Desconectar o serviço de envio?',
					emoji: icone('sem_link'),
					emojiVoltar: icone('voltar'),
					linhas: ['Apago a chave guardada. Sem ela, os clientes não recebem o código para confirmar o e-mail.'],
					sim: { id: ID_IDC.desconectarSim, rotulo: 'Desconectar', emoji: icone('sem_link') },
					nao: { id: ID_IDC.email },
					cor: COR_ATENCAO,
				}),
			);
		case ID_IDC.desconectarSim:
			if (!(await dono())) return mostrar(i, painelEmail(guild, false, SO_DONO()));
			salvarEnvio(null);
			void registrarEvento(guild, 'identificacao.conexao', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [['O que mudou', 'o serviço de envio foi desconectado']] });
			return mostrar(i, painelEmail(guild, true, bom('Serviço de envio desconectado.')));
		case ID_IDC.textos:
			return i.showModal(modalTextos(guild.id));
		case ID_IDC.status:
			return i.showModal(modalStatus(guild.id));
		case ID_IDC.canal:
			return i.showModal(modalCanal(guild.id));
		case ID_IDC.cargos:
			return mostrar(i, painelCargos(guild));
		case ID_IDC.escolherCargos:
			return i.isRoleSelectMenu() ? mostrar(i, painelCargos(guild, definirCargos(guild, i.values))) : undefined;
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	const [, , qual, servico] = i.customId.split(':');
	const valor = (id: string) => i.fields.getTextInputValue(id).trim();
	const inicio = (aviso: string) => mostrar(i, painelIdentificacao(i.member, aviso));
	switch (qual) {
		case 'textos':
			mudarConfig(guild.id, (c) => {
				for (const k of nomesDosTextos) c.textos[k] = valor(k) || TEXTOS_PADRAO[k];
			});
			return inicio(bom('Mensagens salvas: valem para os próximos cartões.'));
		case 'status':
			mudarConfig(guild.id, (c) => {
				for (const s of STATUS) c.status[s] = valor(s).replace(/\s+/g, ' ') || STATUS_PADRAO[s];
			});
			return inicio(bom(`Status salvos: ${STATUS.map((s) => `${icone(ICONE_DO_STATUS[s])} ${trecho(lerConfig(guild.id).status[s], 50)}`).join(' · ')}`));
		case 'canal': {
			const nome = valor('nome').replace(/\s+/g, ' ') || NOME_PADRAO;
			const pagina = lerInteiro(valor('pagina'), 5, 25);
			if (!/\{(produto|numero|cliente)\}/i.test(nome)) return inicio(ruim('não salvei: o nome do canal precisa ter {produto}, {numero} ou {cliente}'));
			if (pagina === null) return inicio(ruim('não salvei: as compras por página vão de 5 a 25'));
			mudarConfig(guild.id, (c) => {
				c.nomeDoCanal = nome;
				c.porPagina = pagina;
			});
			return inicio(bom('Salvo.'));
		}
	}
	// O que segue usa a chave que vale para o bot inteiro
	if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelEmail(guild, false, SO_DONO()));
	const email = (aviso: string) => mostrar(i, painelEmail(guild, true, aviso));
	if (qual === 'envio' && ehServico(servico)) {
		const chave = valor('chave');
		const remetente = lerEmail(valor('remetente'));
		const nome = valor('nome').replace(/[<>"\r\n]+/g, ' ').trim();
		if (!/^[\x21-\x7e]{16,300}$/.test(chave)) return email(ruim('essa chave não parece certa: copie ela inteira, sem espaços'));
		if (!remetente) return email(ruim('o e-mail do remetente não parece certo'));
		if (!nome) return email(ruim('escreva o nome do remetente'));
		await i.deferUpdate();
		const envio = { servico, chave, remetente, nome };
		try {
			const problema = await conferirEnvio(envio);
			if (problema) return email(ruim(`não salvei: ${problema}`));
		} catch (e) {
			return email(ruim(`não salvei: ${motivoDaFalha(e)}`));
		}
		salvarEnvio(envio);
		semFalha(guild.id);
		void registrarEvento(guild, 'identificacao.conexao', { por: i.user.id, cor: COR_DO_LOG.bom, linhas: [['O que mudou', `o código passa a ser enviado pela ${SERVICOS_DE_ENVIO[servico].nome}`]] });
		return email(bom(`${SERVICOS_DE_ENVIO[servico].nome} conectada. Use **Enviar teste** para ver o e-mail chegar.`));
	}
	if (qual === 'teste') {
		const e = envioDeEmail();
		const para = lerEmail(valor('email'));
		if (!e) return email(ruim('conecte um serviço de envio primeiro'));
		if (!para) return email(ruim('esse e-mail não parece certo'));
		await i.deferUpdate();
		try {
			const loja = await buscarLoja().then(
				(l) => l.name,
				() => e.nome,
			);
			const m = textoDoCodigo(loja, '000000', 10);
			await enviarEmail(e, para, `[Teste] ${m.assunto}`, m.puro, m.html);
		} catch (x) {
			return email(ruim(`o teste não saiu: ${motivoDaFalha(x)}`));
		}
		semFalha(guild.id);
		return email(bom(`A ${SERVICOS_DE_ENVIO[e.servico].nome} aceitou o e-mail. Confira a caixa de entrada e o spam.`));
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('idc:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarBotao(i));
	return true;
}
