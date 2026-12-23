import { randomBytes } from 'node:crypto';
import { ButtonStyle, MessageFlags, escapeMarkdown, type ButtonInteraction, type ModalSubmitInteraction } from 'discord.js';
import { LIMITE_SORTEIOS, apagarSorteio, atualizarSorteio, criarSorteio, obterSorteio } from '../armazenamento';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { Sorteio, UnidadeDeTempo } from '../tipos';
import { insistir, mandar } from '../util/discord';
import { Tentativas } from '../util/tentativas';
import { comTrava } from '../util/trava';
import { botao, canalDeTexto, container, lerInteiro, linha, marcado, mostrar, painel, texto, type Componente, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ID_PUBLICO, ID_SRT, MODAL_SRT } from './ids';
import { linhasDoEnviado, mensagemDoSorteio, totalDeParticipantes } from './mensagem';
import {
	modalPremio,
	modalSorteio,
	painelConfigurar,
	painelConfirmarApagar,
	painelConfirmarCancelar,
	painelConfirmarEncerrar,
	painelDetalhe,
	painelGerenciar,
	painelSorteios,
	pendenciasDoSorteio,
	valoresDoSorteio,
	type ValoresSorteio,
} from './painel';
import { atualizarMensagem, atualizarMensagemEmBreve, encerrarSorteio, entregarPremios, reprogramarSorteios, sortearOutro } from './sorteador';
import { ehUnidade, fimDoSorteio, problemaDaDuracao } from './tempo';

export { painelSorteios } from './painel';

const MAX_VENCEDORES = 50;

/** O que a pessoa escreveu num formulário com erro (para preencher de novo). */
const tentativas = new Tentativas<ValoresSorteio>();

function novoId(): string {
	let id: string;
	do id = randomBytes(4).toString('hex');
	while (obterSorteio(id));
	return id;
}

/** Botões, menus e formulários do painel de sorteios ("srt:") e da mensagem do sorteio ("sorteio:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('sorteio:')) {
		if (i.isButton()) await tratarPublico(i);
		return true;
	}
	if (!i.customId.startsWith('srt:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	switch (i.customId) {
		case ID_SRT.inicio:
			return mostrar(i, painelSorteios(i.guild));
		case ID_SRT.gerenciar:
			return mostrar(i, painelGerenciar(i.guild));
		case ID_SRT.criar:
			if (!i.isButton()) return;
			return i.showModal(modalSorteio(MODAL_SRT.criar, tentativas.pegar(i, 'criar')));
		case ID_SRT.escolher: {
			if (!i.isStringSelectMenu()) return;
			const s = obterSorteio(i.values[0], i.guildId);
			if (!s) return mostrar(i, painelGerenciar(i.guild, `${icone('aviso')} Esse sorteio não existe mais.`));
			return mostrar(i, s.status === 'rascunho' ? painelConfigurar(s, i.guild) : painelDetalhe(s, i.guild));
		}
	}

	const [, acao, id] = i.customId.split(':');
	const s = obterSorteio(id ?? '', i.guildId);
	if (!s) return mostrar(i, painelGerenciar(i.guild, `${icone('aviso')} Esse sorteio não existe mais.`));
	const rascunho = s.status === 'rascunho';
	// Os menus e botões de configuração só valem enquanto o sorteio não foi enviado
	const soNoRascunho = [ID_SRT.canal, ID_SRT.cargos, ID_SRT.duplos, ID_SRT.editar, ID_SRT.enviar, ID_SRT.configurar] as string[];
	if (!rascunho && soNoRascunho.includes(`srt:${acao}`)) {
		return mostrar(i, painelDetalhe(s, i.guild, `${icone('info')} Esse sorteio já foi enviado: não dá mais para mudar a configuração.`));
	}

	switch (`srt:${acao}`) {
		case ID_SRT.ver:
			return mostrar(i, rascunho ? painelConfigurar(s, i.guild) : painelDetalhe(s, i.guild));
		case ID_SRT.configurar:
			return mostrar(i, painelConfigurar(s, i.guild));

		case ID_SRT.canal: {
			if (!i.isChannelSelectMenu()) return;
			const atualizado = atualizarSorteio(s.id, (x) => {
				x.canalId = i.values[0] ?? null;
			})!;
			return mostrar(i, painelConfigurar(atualizado, i.guild));
		}
		case ID_SRT.cargos:
		case ID_SRT.duplos: {
			if (!i.isRoleSelectMenu()) return;
			const cargos = i.values.filter((c) => c !== i.guildId);
			const atualizado = atualizarSorteio(s.id, (x) => {
				if (acao === 'cargos') x.cargosPermitidos = cargos;
				else x.cargosDuplos = cargos;
			})!;
			return mostrar(i, painelConfigurar(atualizado, i.guild));
		}

		case ID_SRT.editar:
			if (!i.isButton()) return;
			return i.showModal(modalSorteio(`${MODAL_SRT.editar}:${s.id}`, tentativas.pegar(i, `editar:${s.id}`) ?? valoresDoSorteio(s)));
		case ID_SRT.premio:
			if (!i.isButton()) return;
			if (s.status !== 'rascunho' && s.status !== 'ativo') {
				return mostrar(i, painelDetalhe(s, i.guild, `${icone('info')} O sorteio já terminou: o prêmio não muda mais.`));
			}
			return i.showModal(modalPremio(s));

		case ID_SRT.enviar:
			await i.deferUpdate();
			// Um envio por vez: dois cliques seguidos não mandam duas mensagens
			return comTrava(`sorteio:${s.id}`, () => enviar(i, s.id));

		case ID_SRT.encerrar:
			return mostrar(i, s.status === 'ativo' ? painelConfirmarEncerrar(s) : painelDetalhe(s, i.guild));
		case ID_SRT.confirmarEncerrar: {
			if (s.status !== 'ativo') return mostrar(i, painelDetalhe(s, i.guild));
			await i.deferUpdate();
			const r = await encerrarSorteio(s.id);
			const atual = obterSorteio(s.id) ?? s;
			return mostrar(
				i,
				painelDetalhe(
					atual,
					i.guild,
					'erro' in r
						? `${icone('aviso')} Não consegui encerrar: ${r.erro}.`
						: r.ganhadores.length
							? `${icone('trofeu')} Sorteio encerrado. ${r.ganhadores.length === 1 ? 'Ganhador' : 'Ganhadores'}: ${r.ganhadores.map((g) => `<@${g}>`).join(', ')}`
							: `${icone('info')} Sorteio encerrado sem ganhador: ninguém pôde ganhar.`,
				),
			);
		}

		case ID_SRT.cancelar:
			if (s.status !== 'ativo') return mostrar(i, painelDetalhe(s, i.guild));
			return mostrar(i, painelConfirmarCancelar(s));
		case ID_SRT.confirmarCancelar: {
			if (s.status !== 'ativo') return mostrar(i, painelDetalhe(s, i.guild));
			await i.deferUpdate();
			let cancelou = false;
			const cancelado = atualizarSorteio(s.id, (x) => {
				if (x.status !== 'ativo') return;
				x.status = 'cancelado';
				x.encerradoEm = Date.now();
				cancelou = true;
			});
			if (!cancelado) return mostrar(i, painelGerenciar(i.guild, `${icone('aviso')} Esse sorteio não existe mais.`));
			if (!cancelou) return mostrar(i, painelDetalhe(cancelado, i.guild, `${icone('info')} Não cancelei: o sorteio terminou enquanto você decidia.`));
			reprogramarSorteios();
			void registrarEvento(i.guild, 'sorteios.cancelado', { cor: COR_DO_LOG.ruim, por: i.user.id, linhas: [['Prêmio', escrito(s.titulo)], ['Participantes', totalDeParticipantes(cancelado)], ['Canal', s.canalId && `<#${s.canalId}>`]] });
			const editou = await insistir(() => atualizarMensagem(cancelado, i.guild), 1).then(
				() => true,
				() => false,
			);
			return mostrar(
				i,
				painelDetalhe(
					cancelado,
					i.guild,
					`${icone('proibido')} Sorteio cancelado.${editou ? '' : ' Não consegui marcar a mensagem no canal como cancelada.'}`,
				),
			);
		}

		case ID_SRT.sortearOutro: {
			await i.deferUpdate();
			const r = await sortearOutro(s.id, i.guild);
			const atual = obterSorteio(s.id) ?? s;
			return mostrar(
				i,
				painelDetalhe(
					atual,
					i.guild,
					'erro' in r
						? `${icone('aviso')} Não consegui sortear: ${r.erro}.`
						: r.ganhador
							? `${icone('dado')} Novo ganhador: <@${r.ganhador}>. Avisei no canal.`
							: `${icone('info')} Não sobrou ninguém para sortear.`,
				),
			);
		}

		case ID_SRT.reentregar: {
			if (s.status !== 'encerrado' || !s.premio) return mostrar(i, painelDetalhe(s, i.guild));
			await i.deferUpdate();
			const falhas = s.ganhadores.filter((g) => s.entregas[g] && !s.entregas[g].ok);
			const entregues = await entregarPremios(s.id, i.guild, falhas);
			return mostrar(
				i,
				painelDetalhe(obterSorteio(s.id) ?? s, i.guild, `${icone('presente')} Reenviei: ${entregues} de ${falhas.length} prêmio(s) chegaram.`),
			);
		}

		case ID_SRT.apagar:
			if (s.status !== 'ativo') return mostrar(i, painelConfirmarApagar(s));
			return mostrar(i, painelDetalhe(s, i.guild, `${icone('aviso')} Encerre ou cancele o sorteio antes de apagar.`));
		case ID_SRT.confirmarApagar:
			if (s.status === 'ativo') return mostrar(i, painelDetalhe(s, i.guild, `${icone('aviso')} Encerre ou cancele o sorteio antes de apagar.`));
			apagarSorteio(s.id);
			return mostrar(
				i,
				rascunho ? painelSorteios(i.guild, `${icone('lixeira')} Rascunho apagado.`) : painelGerenciar(i.guild, `${icone('lixeira')} Sorteio apagado do histórico.`),
			);
	}
}

async function enviar(i: Componente, id: string) {
	const s = obterSorteio(id);
	if (!s) return mostrar(i, painelSorteios(i.guild, `${icone('aviso')} Esse sorteio não existe mais.`));
	if (s.status !== 'rascunho') return mostrar(i, painelDetalhe(s, i.guild));
	if (pendenciasDoSorteio(s, i.guild).length) return mostrar(i, painelConfigurar(s, i.guild));
	const canal = canalDeTexto(i.guild, s.canalId)!;
	const agora = Date.now();
	// Calcula o fim antes de enviar para a mensagem já sair com o horário certo
	const ativo: Sorteio = { ...s, status: 'ativo', enviadoEm: agora, terminaEm: fimDoSorteio(s.duracao, agora), participantes: {} };
	try {
		const msg = await mandar(canal, mensagemDoSorteio(ativo, i.guild), { vezes: 1 });
		const salvo = atualizarSorteio(s.id, (x) => {
			Object.assign(x, { status: 'ativo', enviadoEm: agora, terminaEm: ativo.terminaEm, participantes: {}, mensagemId: msg.id });
		});
		if (!salvo) {
			await msg.delete().catch(() => {});
			return mostrar(i, painelSorteios(i.guild, `${icone('aviso')} O rascunho foi apagado enquanto eu enviava.`));
		}
		reprogramarSorteios();
		void registrarEvento(i.guild, 'sorteios.enviado', { por: i.user.id, linhas: linhasDoEnviado(salvo) });
		console.log(`Sorteio "${s.titulo}" enviado em #${canal.name} ("${i.guild.name}") por ${i.user.tag}.`);
		return mostrar(i, painelDetalhe(salvo, i.guild, `${icone('sucesso')} Sorteio enviado em ${canal}. Termina <t:${Math.floor(ativo.terminaEm! / 1000)}:R>.`));
	} catch (e) {
		console.warn('Erro ao enviar sorteio:', explicarErro(e));
		return mostrar(i, painelConfigurar(s, i.guild, `${icone('aviso')} Não consegui enviar: ${explicarErro(e)}.`));
	}
}

// ---------- Formulários ----------

/** Lê e confere o formulário de criar/editar. */
function lerFormulario(i: ModalSubmitInteraction<'cached'>): { valores: ValoresSorteio; erro?: string; dados?: Pick<Sorteio, 'titulo' | 'descricao' | 'vencedores' | 'duracao'> } {
	const unidade = i.fields.getStringSelectValues('unidade')[0];
	const valores: ValoresSorteio = {
		titulo: i.fields.getTextInputValue('titulo').replace(/\s+/g, ' ').trim(),
		descricao: i.fields.getTextInputValue('descricao').trim(),
		vencedores: i.fields.getTextInputValue('vencedores').trim(),
		duracao: i.fields.getTextInputValue('duracao').trim(),
		unidade: ehUnidade(unidade) ? unidade : undefined,
	};
	if (!valores.titulo) return { valores, erro: 'escreva o título' };
	if (!valores.descricao) return { valores, erro: 'escreva a descrição' };
	const vencedores = lerInteiro(valores.vencedores ?? '', 1, MAX_VENCEDORES);
	if (vencedores === null) return { valores, erro: `o número de vencedores precisa ser de 1 a ${MAX_VENCEDORES}` };
	if (!valores.unidade) return { valores, erro: 'escolha a unidade da duração' };
	const duracao = lerInteiro(valores.duracao ?? '', 0, 999_999);
	const problema = problemaDaDuracao(duracao, valores.unidade as UnidadeDeTempo);
	if (problema) return { valores, erro: problema };
	return { valores, dados: { titulo: valores.titulo, descricao: valores.descricao, vencedores, duracao: { valor: duracao!, unidade: valores.unidade } } };
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;

	if (i.customId === MODAL_SRT.criar) {
		const lido = lerFormulario(i);
		if (!lido.dados) {
			tentativas.guardar(i, 'criar', lido.valores);
			return mostrar(i, painelSorteios(i.guild, `${icone('aviso')} Não criei o sorteio: ${lido.erro}. Toque em **Realizar sorteio** de novo: o que você escreveu foi guardado.`));
		}
		const s: Sorteio = {
			id: novoId(),
			guildId: i.guildId,
			...lido.dados,
			canalId: null,
			cargosPermitidos: [],
			cargosDuplos: [],
			premio: null,
			status: 'rascunho',
			participantes: {},
			mensagemId: null,
			terminaEm: null,
			ganhadores: [],
			entregas: {},
			autorId: i.user.id,
			criadoEm: Date.now(),
			enviadoEm: null,
			encerradoEm: null,
		};
		if (!criarSorteio(s)) {
			return mostrar(i, painelSorteios(i.guild, `${icone('aviso')} O servidor já tem ${LIMITE_SORTEIOS} sorteios em andamento ou sendo configurados. Encerre ou apague algum em **Gerenciar sorteios**.`));
		}
		return mostrar(i, painelConfigurar(s, i.guild, `${icone('sucesso')} Sorteio criado. Agora escolha o canal e quem pode participar.`));
	}

	const [, , formulario, id] = i.customId.split(':');
	const s = obterSorteio(id ?? '', i.guildId);
	if (!s) return mostrar(i, painelGerenciar(i.guild, `${icone('aviso')} Esse sorteio não existe mais.`));

	if (`srt:m:${formulario}` === MODAL_SRT.editar) {
		if (s.status !== 'rascunho') return mostrar(i, painelDetalhe(s, i.guild));
		const lido = lerFormulario(i);
		if (!lido.dados) {
			tentativas.guardar(i, `editar:${s.id}`, lido.valores);
			return mostrar(i, painelConfigurar(s, i.guild, `${icone('aviso')} Nada mudou: ${lido.erro}. Toque em **Editar informações** de novo: o que você escreveu foi guardado.`));
		}
		const atualizado = atualizarSorteio(s.id, (x) => Object.assign(x, lido.dados))!;
		return mostrar(i, painelConfigurar(atualizado, i.guild, `${icone('editar')} Informações atualizadas.`));
	}

	if (`srt:m:${formulario}` === MODAL_SRT.premio) {
		if (s.status !== 'rascunho' && s.status !== 'ativo') return mostrar(i, painelDetalhe(s, i.guild));
		const textoPremio = i.fields.getTextInputValue('premio').trim();
		const porLinha = marcado(i, 'por_linha');
		const atualizado = atualizarSorteio(s.id, (x) => {
			x.premio = textoPremio ? { texto: textoPremio, porLinha, usadas: 0 } : null;
		})!;
		const aviso = textoPremio
			? `${icone('presente')} Prêmio salvo: ${porLinha ? 'cada vencedor recebe uma linha diferente' : 'todos os vencedores recebem o mesmo texto'} na DM.`
			: `${icone('proibido')} Sem prêmio na DM.`;
		if (atualizado.status === 'ativo') {
			await atualizarMensagem(atualizado, i.guild).catch(() => {});
			return mostrar(i, painelDetalhe(atualizado, i.guild, aviso));
		}
		return mostrar(i, painelConfigurar(atualizado, i.guild, aviso));
	}
}

// ---------- Mensagem do sorteio (qualquer membro) ----------

/** Responde só para quem clicou. Na mensagem só dela (o "Sair do sorteio"), troca a resposta em vez de mandar outra. */
function responder(i: ButtonInteraction<'cached'>, conteudo: string, cor: number | null, sair?: string) {
	const itens = [texto(conteudo), ...(sair ? [linha(botao(`${ID_PUBLICO.sair}:${sair}`, 'Sair do sorteio', { estilo: ButtonStyle.Danger, emoji: icone('saida') }))] : [])];
	const p = painel(container(itens, cor));
	if (i.message.flags.has(MessageFlags.Ephemeral)) return i.update({ ...p, flags: MessageFlags.IsComponentsV2 });
	return i.reply({ ...p, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

async function tratarPublico(i: ButtonInteraction<'cached'>) {
	const [, acao, id] = i.customId.split(':');
	const s = obterSorteio(id ?? '', i.guildId);
	const segundos = (ms: number) => Math.floor(ms / 1000);
	if (!s || s.status !== 'ativo' || (s.terminaEm !== null && s.terminaEm <= Date.now())) {
		return responder(i, `${icone('info')} Esse sorteio já terminou.`, null);
	}
	const fim = s.terminaEm ? ` · termina <t:${segundos(s.terminaEm)}:R>` : '';

	if (`sorteio:${acao}` === ID_PUBLICO.sair) {
		if (!s.participantes[i.user.id]) return responder(i, `${icone('info')} Você não está participando de **${escapeMarkdown(s.titulo)}**.`, null);
		atualizarSorteio(s.id, (x) => delete x.participantes[i.user.id], { logo: false });
		atualizarMensagemEmBreve(s.id, i.guild);
		return responder(i, `${icone('saida')} Você saiu do sorteio **${escapeMarkdown(s.titulo)}**.\n-# Para voltar, toque em **Participar** de novo${fim}.`, null);
	}

	if (s.participantes[i.user.id]) {
		const chances = s.participantes[i.user.id] >= 2 ? ' com **2 chances**' : '';
		return responder(i, `${icone('participar')} Você já está participando${chances} de **${escapeMarkdown(s.titulo)}**.\n-# ${totalDeParticipantes(s)} participantes${fim}`, 0x57f287, s.id);
	}
	if (s.cargosPermitidos.length && !s.cargosPermitidos.some((c) => i.member.roles.cache.has(c))) {
		return responder(
			i,
			`${icone('cadeado')} Só quem tem ${s.cargosPermitidos.length === 1 ? 'o cargo' : 'um destes cargos'} ${s.cargosPermitidos.map((c) => `<@&${c}>`).join(', ')} pode participar.`,
			0xed4245,
		);
	}
	const dupla = s.cargosDuplos.find((c) => i.member.roles.cache.has(c));
	const atualizado = atualizarSorteio(s.id, (x) => (x.participantes[i.user.id] = dupla ? 2 : 1), { logo: false });
	atualizarMensagemEmBreve(s.id, i.guild);
	const extra = dupla ? `\n${icone('estrela')} Você tem **2 chances** por causa do cargo <@&${dupla}>.` : '';
	return responder(
		i,
		`### ${icone('participar')} Você está participando!\n**${escapeMarkdown(s.titulo)}**${extra}\n-# ${totalDeParticipantes(atualizado ?? s)} participantes${fim}${s.premio ? ' · se ganhar, o prêmio chega na sua DM' : ''}`,
		0x57f287,
		s.id,
	);
}
