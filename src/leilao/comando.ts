import type { ButtonInteraction, Guild, ModalSubmitInteraction } from 'discord.js';
import { guardarImagem } from '../armazenamento';
import { icone } from '../emojis';
import { painelSemPermissao, podeUsar } from '../permissoes';
import { FLAGS_PAINEL_NOVO, marcado, mostrar, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { ErroDeUsuario, LIMITE_IMAGEM_MB, baixarImagem, ehAnexoDoDiscord, ehLinkDeImagem, explicarErro, lerLink } from '../util/validacao';
import {
	MAX_DURACAO,
	MAX_VALOR,
	MIN_DURACAO,
	brl,
	descreverDuracao,
	lerDuracao,
	lerLeiloes,
	lerValor,
	precisaConfirmar,
	proximoMinimo,
	salvarLeiloes,
	type ImagemDoLeilao,
	type Leilao,
} from './dados';
import { ID_LEI, ID_LEILAO, MODAL_LEI } from './ids';
import {
	apagarLeilao,
	atualizarMensagemEmBreve,
	cancelarLeilao,
	criarRascunho,
	depoisDoLance,
	encerrarLeilao,
	enviarLeilao,
	iniciarDole,
	leiloesAcontecendo,
	mudarLeilao,
	pararDole,
	problemaParaDarLance,
	prorrogarLeilao,
	reenviarLeilao,
	registrarLance,
	removerUltimoLance,
	type InfoDoLeilao,
} from './leiloeiro';
import { painelHistorico } from './mensagem';
import {
	modalImagem,
	modalLance,
	modalLeilao,
	modalProrrogar,
	modalRegras,
	painelAvisoDoLance,
	painelConfigLeiloes,
	painelConfigurar,
	painelConfirmarApagar,
	painelConfirmarCancelar,
	painelConfirmarEncerrar,
	painelConfirmarLance,
	painelConfirmarRemover,
	painelDetalhe,
	painelGerenciar,
	painelLanceAceito,
	painelLeiloes,
	valoresDoLeilao,
	type ValoresLeilao,
} from './painel';

export { painelLeiloes } from './painel';

/** O que a pessoa escreveu num formulário com erro (para preencher de novo). */
const tentativas = new Map<string, ValoresLeilao>();
const chave = (i: Interacao, formulario: string) => `${i.guildId}:${i.user.id}:${formulario}`;
function pegarTentativa(i: Interacao, formulario: string) {
	const t = tentativas.get(chave(i, formulario));
	tentativas.delete(chave(i, formulario));
	return t;
}

/** Botões, menus e formulários do painel de leilões ("lei:") e da mensagem do leilão ("leilao:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('leilao:')) {
		if (i.isModalSubmit()) await tratarModalPublico(i);
		else if (i.isButton()) await tratarPublico(i);
		return true;
	}
	if (!i.customId.startsWith('lei:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

// ---------- A mensagem do leilão (qualquer membro) ----------

const leilaoDe = (guildId: string, id: string | undefined): Leilao | undefined => lerLeiloes(guildId).leiloes[id ?? ''];
const responder = (i: ButtonInteraction<'cached'> | ModalSubmitInteraction<'cached'>, p: Painel) => i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
const aviso = (mensagem: string) => `${icone('aviso')} ${mensagem[0].toUpperCase()}${mensagem.slice(1)}.`;

async function tratarPublico(i: ButtonInteraction<'cached'>) {
	const [, acao, id, extra] = i.customId.split(':');
	const l = leilaoDe(i.guildId, id);
	const daEquipe = podeUsar(i.member, 'leiloes', i.memberPermissions);

	switch (`leilao:${acao}`) {
		case ID_LEILAO.lance: {
			const problema = problemaParaDarLance(l, i.member);
			if (problema) return responder(i, painelAvisoDoLance(aviso(`não dá para dar lance: ${problema}`), l));
			return i.showModal(modalLance(l!));
		}
		case ID_LEILAO.historico:
			if (!l || l.status === 'rascunho') return responder(i, painelAvisoDoLance(aviso('esse leilão não existe mais')));
			return responder(i, painelHistorico(l));
		case ID_LEILAO.config:
			if (!daEquipe) return responder(i, painelSemPermissao('leiloes'));
			if (!l) return responder(i, painelAvisoDoLance(aviso('esse leilão não existe mais')));
			return responder(i, painelDetalhe(l, i.guild));
		case ID_LEILAO.dole: {
			if (!daEquipe) return responder(i, painelAvisoDoLance(`${icone('cadeado')} Só a equipe do servidor dá o dole.`, l));
			if (!l) return responder(i, painelAvisoDoLance(aviso('esse leilão não existe mais')));
			if (l.dole) {
				const r = pararDole(i.guild, l.id);
				return responder(i, painelAvisoDoLance('erro' in r ? aviso(`não parei a contagem: ${r.erro}`) : `${icone('pausar')} Contagem parada. Toque em **Dar dole** para começar de novo.`, l));
			}
			const r = iniciarDole(i.guild, l.id, i.user.id);
			if ('erro' in r) return responder(i, painelAvisoDoLance(aviso(`não comecei a contagem: ${r.erro}`), l));
			const passo = lerLeiloes(i.guildId).config.dole;
			return responder(
				i,
				painelAvisoDoLance(
					`${icone('martelo')} **Dou-lhe uma…** A contagem começou: se ninguém cobrir em ${passo * 3} segundos, o item é vendido para quem está na frente.\n-# Qualquer lance novo para a contagem. Toque em **Parar dole** para parar.`,
					l,
				),
			);
		}
		case ID_LEILAO.confirmar: {
			const valor = Number(extra);
			if (!Number.isSafeInteger(valor) || valor <= 0) return;
			const r = registrarLance(i.member, id, valor);
			if ('erro' in r) return i.update({ ...painelAvisoDoLance(aviso(`o lance não entrou: ${r.erro}`), l, true), flags: FLAGS_PAINEL_NOVO });
			await i.update({ ...painelLanceAceito(r.l, valor, r.prorrogou, lerLeiloes(i.guildId).config.avisarSuperado), flags: FLAGS_PAINEL_NOVO });
			return depoisDoLance(i.guild, r, i.user.id);
		}
		case ID_LEILAO.desistir:
			return i.update({ ...painelAvisoDoLance(`${icone('voltar')} Tudo bem, nenhum lance foi dado.`, l, true), flags: FLAGS_PAINEL_NOVO });
	}
}

async function tratarModalPublico(i: ModalSubmitInteraction<'cached'>) {
	const [, , tipo, id] = i.customId.split(':');
	if (tipo !== 'lance') return;
	const l = leilaoDe(i.guildId, id);
	const digitado = i.fields.getTextInputValue('valor');
	const valor = lerValor(digitado);
	if (valor === null || valor <= 0) {
		return responder(i, painelAvisoDoLance(aviso(`“${trecho(digitado, 20)}” não é um valor: use algo como ${l ? brl(proximoMinimo(l)).slice(3) : '2,50'}`), l, true));
	}
	const problema = problemaParaDarLance(l, i.member);
	if (problema) return responder(i, painelAvisoDoLance(aviso(`não dá para dar lance: ${problema}`), l));
	const minimo = proximoMinimo(l!);
	if (valor < minimo) return responder(i, painelAvisoDoLance(aviso(`o lance mínimo agora é ${brl(minimo)} (você digitou ${brl(valor)})`), l, true));
	if (valor > MAX_VALOR) return responder(i, painelAvisoDoLance(aviso(`o lance máximo é ${brl(MAX_VALOR)}`), l, true));
	if (precisaConfirmar(l!, valor)) return responder(i, painelConfirmarLance(l!, valor));

	const r = registrarLance(i.member, id, valor);
	if ('erro' in r) return responder(i, painelAvisoDoLance(aviso(`o lance não entrou: ${r.erro}`), l, true));
	await responder(i, painelLanceAceito(r.l, valor, r.prorrogou, lerLeiloes(i.guildId).config.avisarSuperado));
	await depoisDoLance(i.guild, r, i.user.id);
}

// ---------- Painel da equipe ----------

/** Guarda o canal que já vem escolhido nos leilões novos. */
export function definirCanalDosLeiloes(guild: Guild, id: string | null): string {
	const d = lerLeiloes(guild.id);
	d.config.canalId = id;
	salvarLeiloes(guild.id, d);
	return id ? `${icone('canal')} Os leilões novos já vêm com <#${id}>.` : `${icone('canal')} Sem canal padrão: escolha em cada leilão.`;
}

async function tratarPainel(i: Componente) {
	switch (i.customId) {
		case ID_LEI.inicio:
			return mostrar(i, painelLeiloes(i.guild));
		case ID_LEI.gerenciar:
			return mostrar(i, painelGerenciar(i.guild));
		case ID_LEI.config:
			return mostrar(i, painelConfigLeiloes(i.guild));
		case ID_LEI.criar:
			if (!i.isButton()) return;
			return i.showModal(modalLeilao(MODAL_LEI.criar, pegarTentativa(i, 'criar')));
		case ID_LEI.escolher: {
			if (!i.isStringSelectMenu()) return;
			const l = leilaoDe(i.guildId, i.values[0]);
			if (!l) return mostrar(i, painelGerenciar(i.guild, aviso('esse leilão não existe mais')));
			return mostrar(i, l.status === 'rascunho' ? painelConfigurar(l, i.guild) : painelDetalhe(l, i.guild));
		}
		case ID_LEI.canalPadrao: {
			if (!i.isChannelSelectMenu()) return;
			return mostrar(i, painelConfigLeiloes(i.guild, definirCanalDosLeiloes(i.guild, i.values[0] ?? null)));
		}
		case ID_LEI.regras:
			if (!i.isButton()) return;
			return i.showModal(modalRegras(lerLeiloes(i.guildId).config));
		case ID_LEI.avisos:
		case ID_LEI.topico: {
			const d = lerLeiloes(i.guildId);
			if (i.customId === ID_LEI.avisos) d.config.avisarSuperado = !d.config.avisarSuperado;
			else d.config.topico = !d.config.topico;
			salvarLeiloes(i.guildId, d);
			return mostrar(i, painelConfigLeiloes(i.guild));
		}
	}

	const [, acao, id] = i.customId.split(':');
	const l = leilaoDe(i.guildId, id);
	if (!l) return mostrar(i, painelGerenciar(i.guild, aviso('esse leilão não existe mais')));
	// Canal, vendedor, cargos e imagem só mudam antes do envio
	const soNoRascunho: string[] = [ID_LEI.canal, ID_LEI.vendedor, ID_LEI.cargos, ID_LEI.imagem, ID_LEI.enviar];
	if (l.status !== 'rascunho' && soNoRascunho.includes(`lei:${acao}`)) {
		return mostrar(i, painelDetalhe(l, i.guild, `${icone('info')} Esse leilão já foi enviado: o canal, quem vende, quem pode dar lance e a imagem não mudam mais.`));
	}

	switch (`lei:${acao}`) {
		case ID_LEI.ver:
			return mostrar(i, l.status === 'rascunho' ? painelConfigurar(l, i.guild) : painelDetalhe(l, i.guild));

		case ID_LEI.canal: {
			if (!i.isChannelSelectMenu()) return;
			const x = mudarLeilao(i.guildId, l.id, (y) => {
				y.canalId = i.values[0] ?? null;
			})!;
			return mostrar(i, painelConfigurar(x, i.guild));
		}
		case ID_LEI.vendedor: {
			if (!i.isUserSelectMenu()) return;
			const escolhido = i.users.first();
			if (escolhido?.bot) return mostrar(i, painelConfigurar(l, i.guild, aviso('quem vende precisa ser uma pessoa, não um bot')));
			const x = mudarLeilao(i.guildId, l.id, (y) => {
				y.vendedorId = escolhido?.id ?? i.user.id;
			})!;
			return mostrar(i, painelConfigurar(x, i.guild));
		}
		case ID_LEI.cargos: {
			if (!i.isRoleSelectMenu()) return;
			const x = mudarLeilao(i.guildId, l.id, (y) => {
				y.cargos = i.values.filter((c) => c !== i.guildId);
			})!;
			return mostrar(i, painelConfigurar(x, i.guild));
		}

		case ID_LEI.editar:
			if (!i.isButton()) return;
			if (l.status !== 'rascunho' && l.status !== 'ativo') return mostrar(i, painelDetalhe(l, i.guild, `${icone('info')} O leilão já terminou: não dá mais para editar.`));
			return i.showModal(modalLeilao(`${MODAL_LEI.editar}:${l.id}`, pegarTentativa(i, `editar:${l.id}`) ?? valoresDoLeilao(l), l.status === 'ativo'));
		case ID_LEI.imagem:
			if (!i.isButton()) return;
			return i.showModal(modalImagem(l));
		case ID_LEI.prorrogar:
			if (!i.isButton()) return;
			if (l.status !== 'ativo') return mostrar(i, painelDetalhe(l, i.guild));
			return i.showModal(modalProrrogar(l));

		case ID_LEI.enviar: {
			await i.deferUpdate();
			const r = await enviarLeilao(i.guild, l.id);
			if ('erro' in r) return mostrar(i, painelConfigurar(leilaoDe(i.guildId, l.id) ?? l, i.guild, aviso(`não enviei: ${r.erro}`)));
			return mostrar(i, painelDetalhe(r.l, i.guild, `${icone('sucesso')} Leilão enviado em <#${r.l.canalId}>! Termina <t:${Math.floor(r.l.terminaEm! / 1000)}:R>.`));
		}
		case ID_LEI.encerrar:
			return mostrar(i, l.status === 'ativo' ? painelConfirmarEncerrar(l) : painelDetalhe(l, i.guild));
		case ID_LEI.encerrarSim: {
			if (l.status !== 'ativo') return mostrar(i, painelDetalhe(l, i.guild));
			await i.deferUpdate();
			const r = await encerrarLeilao(i.guildId, l.id, i.guild);
			const atual = leilaoDe(i.guildId, l.id) ?? l;
			if ('erro' in r) return mostrar(i, painelDetalhe(atual, i.guild, aviso(`não encerrei: ${r.erro}`)));
			return mostrar(
				i,
				painelDetalhe(
					atual,
					i.guild,
					r.l.vencedor ? `${icone('trofeu')} Leilão encerrado: <@${r.l.vencedor.userId}> arrematou por ${brl(r.l.vencedor.valor)}.` : `${icone('info')} Leilão encerrado sem vencedor.`,
				),
			);
		}
		case ID_LEI.parar: {
			const r = pararDole(i.guild, l.id);
			return mostrar(i, painelDetalhe(leilaoDe(i.guildId, l.id) ?? l, i.guild, 'erro' in r ? aviso(`não parei: ${r.erro}`) : `${icone('pausar')} Contagem parada.`));
		}
		case ID_LEI.remover:
			return mostrar(i, painelConfirmarRemover(l));
		case ID_LEI.removerSim: {
			const r = removerUltimoLance(i.guild, l.id);
			if ('erro' in r) return mostrar(i, painelDetalhe(l, i.guild, aviso(`não tirei: ${r.erro}`)));
			return mostrar(i, painelDetalhe(r.l, i.guild, `${icone('lixeira')} Tirei o lance de <@${r.removido.userId}> (${brl(r.removido.valor)}).`));
		}
		case ID_LEI.cancelar:
			if (l.status !== 'ativo') return mostrar(i, painelDetalhe(l, i.guild));
			return mostrar(i, painelConfirmarCancelar(l));
		case ID_LEI.cancelarSim: {
			await i.deferUpdate();
			const r = await cancelarLeilao(i.guild, l.id);
			const atual = leilaoDe(i.guildId, l.id) ?? l;
			return mostrar(i, painelDetalhe(atual, i.guild, 'erro' in r ? aviso(`não cancelei: ${r.erro}`) : `${icone('proibido')} Leilão cancelado.`));
		}
		case ID_LEI.reenviar: {
			await i.deferUpdate();
			const r = await reenviarLeilao(i.guild, l.id);
			if ('erro' in r) return mostrar(i, painelDetalhe(leilaoDe(i.guildId, l.id) ?? l, i.guild, aviso(`não reenviei: ${r.erro}`)));
			return mostrar(i, painelDetalhe(r.l, i.guild, `${icone('enviar')} Mensagem do leilão enviada de novo em <#${r.l.canalId}>.`));
		}
		case ID_LEI.apagar:
			if (l.status === 'ativo') return mostrar(i, painelDetalhe(l, i.guild, aviso('cancele ou encerre o leilão antes de apagar')));
			return mostrar(i, painelConfirmarApagar(l));
		case ID_LEI.apagarSim: {
			const r = apagarLeilao(i.guildId, l.id);
			if ('erro' in r) return mostrar(i, painelDetalhe(l, i.guild, aviso(`não apaguei: ${r.erro}`)));
			return mostrar(i, painelGerenciar(i.guild, `${icone('lixeira')} “${trecho(l.titulo, 60)}” foi apagado.`));
		}
	}
}

// ---------- Formulários da equipe ----------

/** Lê o formulário de criar/editar. Num leilão que já começou só vêm o nome, a descrição e o incremento. */
function lerFormulario(i: ModalSubmitInteraction<'cached'>, comecou: boolean): { info: Partial<InfoDoLeilao> } | { erro: string; valores: ValoresLeilao } {
	const valores: ValoresLeilao = {
		titulo: i.fields.getTextInputValue('titulo'),
		descricao: i.fields.getTextInputValue('descricao'),
		incremento: i.fields.getTextInputValue('incremento'),
		...(comecou ? {} : { inicial: i.fields.getTextInputValue('inicial'), duracao: i.fields.getTextInputValue('duracao') }),
	};
	const erro = (e: string) => ({ erro: e, valores });
	const titulo = valores.titulo!.replace(/\s+/g, ' ').trim();
	if (!titulo) return erro('o item precisa de um nome');
	const incremento = lerValor(valores.incremento!);
	if (incremento === null || incremento < 1) return erro('o incremento precisa ser um valor como 1,00 (pelo menos R$ 0,01)');
	if (incremento > MAX_VALOR) return erro(`o incremento pode ser até ${brl(MAX_VALOR)}`);
	const info: Partial<InfoDoLeilao> = { titulo, descricao: valores.descricao!.trim(), incremento };
	if (!comecou) {
		const inicial = lerValor(valores.inicial!);
		if (inicial === null || inicial < 1) return erro('o lance inicial precisa ser um valor como 1,00 (pelo menos R$ 0,01)');
		if (inicial > MAX_VALOR) return erro(`o lance inicial pode ser até ${brl(MAX_VALOR)}`);
		const duracao = lerDuracao(valores.duracao!);
		if (duracao === null) return erro('não entendi a duração: use algo como 30 minutos, 2 horas ou 1 dia');
		if (duracao < MIN_DURACAO) return erro('o leilão precisa durar pelo menos 1 minuto');
		if (duracao > MAX_DURACAO) return erro('o leilão pode durar até 30 dias');
		Object.assign(info, { inicial, duracao });
	}
	return { info };
}

/** O banner: um arquivo enviado (ou um anexo do Discord, que expira) fica guardado no bot; um link direto, só o link. */
async function salvarImagem(i: ModalSubmitInteraction<'cached'>, l: Leilao) {
	const link = i.fields.getTextInputValue('link').trim();
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	// Guarda e salva em seguida (sem esperar nada no meio), para o arquivo não ser apagado como sobra
	const aplicar = (imagem: ImagemDoLeilao, mensagem: string) => {
		const x = mudarLeilao(i.guildId, l.id, (y) => {
			y.imagem = imagem;
		});
		return mostrar(i, x ? painelConfigurar(x, i.guild, mensagem) : painelGerenciar(i.guild, aviso('esse leilão não existe mais')));
	};
	if (marcado(i, 'tirar')) return aplicar(null, `${icone('proibido')} Imagem tirada: o leilão sai sem imagem.`);
	try {
		if (arquivo) {
			if (arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) throw new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);
			await i.deferUpdate();
			const { dados, extensao } = await baixarImagem(arquivo.url);
			return aplicar({ arquivo: guardarImagem(dados, extensao), nome: arquivo.name }, `${icone('imagem')} Imagem salva: **${trecho(arquivo.name, 60)}**.`);
		}
		if (!link) return mostrar(i, painelConfigurar(l, i.guild));
		const url = lerLink(link);
		if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
		if (ehAnexoDoDiscord(url)) {
			// Links de anexos do Discord expiram: baixa e guarda a imagem
			await i.deferUpdate();
			const { dados, extensao } = await baixarImagem(url.toString());
			return aplicar({ arquivo: guardarImagem(dados, extensao), nome: url.pathname.split('/').pop() || 'imagem' }, `${icone('imagem')} Imagem salva.`);
		}
		if (!ehLinkDeImagem(url)) throw new ErroDeUsuario('use um link direto que termine em .png, .jpg, .gif ou .webp, ou envie o arquivo');
		return aplicar({ url: url.href }, `${icone('imagem')} Imagem salva.`);
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar a imagem do leilão:', e);
		return mostrar(i, painelConfigurar(leilaoDe(i.guildId, l.id) ?? l, i.guild, aviso(`não consegui usar a imagem: ${explicarErro(e)}`)));
	}
}

/** Lê um número com até uma casa depois da vírgula ("2,5"), entre min e max. */
function lerNumero(texto: string, min: number, max: number, casas = 0): number | null {
	const t = texto.trim().replace(',', '.');
	if (!(casas ? /^\d{1,3}(\.\d)?$/ : /^\d{1,3}$/).test(t)) return null;
	const n = Number(t);
	return n >= min && n <= max ? n : null;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const [, , tipo, id] = i.customId.split(':');

	if (i.customId === MODAL_LEI.criar) {
		const r = lerFormulario(i, false);
		if ('erro' in r) {
			tentativas.set(chave(i, 'criar'), r.valores);
			return mostrar(i, painelLeiloes(i.guild, `${aviso(`não criei o leilão: ${r.erro}`)}\n-# Toque em **Criar leilão** de novo: o que você escreveu continua lá.`));
		}
		const criado = criarRascunho(i.guild, i.user.id, r.info as InfoDoLeilao);
		if ('erro' in criado) return mostrar(i, painelLeiloes(i.guild, aviso(`não criei o leilão: ${criado.erro}`)));
		return mostrar(i, painelConfigurar(criado.l, i.guild, `${icone('sucesso')} Rascunho criado. Escolha o canal e envie.`));
	}

	if (i.customId === MODAL_LEI.regras) {
		const porcento = lerNumero(i.fields.getTextInputValue('porcento'), 0, 50, 1);
		const minimo = lerValor(i.fields.getTextInputValue('minimo'));
		const prorrogar = lerNumero(i.fields.getTextInputValue('prorrogar'), 0, 60);
		const dole = lerNumero(i.fields.getTextInputValue('dole'), 5, 120);
		const erro =
			porcento === null
				? 'a taxa precisa ser uma porcentagem de 0 a 50, como 10 ou 2,5'
				: minimo === null || minimo > 100_000
					? 'a taxa mínima precisa ser um valor como 0,50 (até R$ 1.000,00)'
					: prorrogar === null
						? 'a prorrogação precisa ser de 0 a 60 minutos'
						: dole === null
							? 'o tempo do dou-lhe precisa ser de 5 a 120 segundos'
							: null;
		if (erro) return mostrar(i, painelConfigLeiloes(i.guild, aviso(`não salvei: ${erro}`)));
		const d = lerLeiloes(i.guildId);
		d.config.taxa = { porcento: porcento!, minimo: minimo! };
		d.config.prorrogar = prorrogar!;
		d.config.dole = dole!;
		salvarLeiloes(i.guildId, d);
		// A taxa e a prorrogação aparecem na mensagem dos leilões que estão acontecendo
		for (const l of Object.values(d.leiloes)) if (l.status === 'ativo') atualizarMensagemEmBreve(i.guild, l.id);
		return mostrar(i, painelConfigLeiloes(i.guild, `${icone('sucesso')} Regras salvas.`));
	}

	const l = leilaoDe(i.guildId, id);
	if (!l) return mostrar(i, painelGerenciar(i.guild, aviso('esse leilão não existe mais')));

	switch (tipo) {
		case 'editar': {
			const comecou = l.status !== 'rascunho';
			if (comecou && l.status !== 'ativo') return mostrar(i, painelDetalhe(l, i.guild, `${icone('info')} O leilão já terminou: não dá mais para editar.`));
			const r = lerFormulario(i, comecou);
			if ('erro' in r) {
				tentativas.set(chave(i, `editar:${l.id}`), r.valores);
				const msg = `${aviso(`não salvei: ${r.erro}`)}\n-# Toque em **Editar** de novo: o que você escreveu continua lá.`;
				return mostrar(i, comecou ? painelDetalhe(l, i.guild, msg) : painelConfigurar(l, i.guild, msg));
			}
			const x = mudarLeilao(i.guildId, l.id, (y) => {
				Object.assign(y, r.info);
			})!;
			if (x.status === 'ativo') {
				atualizarMensagemEmBreve(i.guild, x.id);
				return mostrar(i, painelDetalhe(x, i.guild, `${icone('sucesso')} Informações salvas: a mensagem do leilão foi atualizada.`));
			}
			return mostrar(i, painelConfigurar(x, i.guild, `${icone('sucesso')} Informações salvas.`));
		}
		case 'imagem':
			if (l.status !== 'rascunho') return mostrar(i, painelDetalhe(l, i.guild));
			return salvarImagem(i, l);
		case 'prorrogar': {
			const tempo = lerDuracao(i.fields.getTextInputValue('tempo'));
			if (tempo === null || tempo < 60_000) return mostrar(i, painelDetalhe(l, i.guild, aviso('não entendi o tempo: use algo como 10 minutos, 1 hora ou 1 dia')));
			const r = prorrogarLeilao(i.guild, l.id, tempo);
			if ('erro' in r) return mostrar(i, painelDetalhe(l, i.guild, aviso(`não prorroguei: ${r.erro}`)));
			return mostrar(i, painelDetalhe(r.l, i.guild, `${icone('cronometro')} Prorrogado em ${descreverDuracao(tempo)}: agora termina <t:${Math.floor(r.l.terminaEm! / 1000)}:R>.`));
		}
	}
}

/** Para o painel principal: "2 acontecendo · o próximo termina em 5 minutos". */
export function resumoLeiloes(guildId: string): string {
	const ativos = leiloesAcontecendo(guildId).filter((l) => l.terminaEm);
	if (!ativos.length) return 'nenhum acontecendo';
	const proximo = Math.min(...ativos.map((l) => l.terminaEm!));
	return `${ativos.length} acontecendo · o próximo termina <t:${Math.floor(proximo / 1000)}:R>`;
}
