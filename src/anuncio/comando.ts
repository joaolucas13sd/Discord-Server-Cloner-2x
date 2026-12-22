import {
	ButtonStyle,
	ChannelType,
	InteractionContextType,
	SlashCommandBuilder,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
} from 'discord.js';
import { randomBytes } from 'node:crypto';
import { registrarMudanca, reprogramar } from '../agendamentos/agendador';
import { guardarTentativa, lerModalHorario, modalHorario, pegarTentativa as pegarTentativaHorario, valoresDoAgendamento } from '../agendamentos/modal';
import { painelDetalhe } from '../agendamentos/painel';
import {
	LIMITE_AGENDAMENTOS,
	apagarModelo,
	apagarRascunho,
	atualizarAgendamento,
	criarAgendamento,
	guardarImagem,
	listarAgendamentos,
	listarModelos,
	marcarComoEnviado,
	obterAgendamento,
	obterEnviado,
	obterRascunho,
	salvarModelo,
	salvarRascunho,
} from '../armazenamento';
import { icone, recarregarEmojisDoApp } from '../emojis';
import { escrito, registrarEvento, verMensagem } from '../logs/registrar';
import type { Funcao } from '../permissoes';
import type { Agendamento, AnuncioComEnvio, Formato, PosicaoImagem, Rascunho, TipoMencao } from '../tipos';
import { COR_ATENCAO, FLAGS_PAINEL, FLAGS_PAINEL_NOVO, TIPOS_DE_CANAL, canalDeTexto, painelConfirmar, trecho, type Interacao, type Painel } from '../util/ui';
import {
	ErroDeUsuario,
	LIMITE_IMAGEM_MB,
	baixarImagem,
	ehAnexoDoDiscord,
	ehLinkDeImagem,
	explicarErro,
	lerCorHex,
	lerEmoji,
	lerLink,
} from '../util/validacao';
import { CORES, FORMATOS, ID, MAX_BOTOES, MODAL, extrairAnuncio, rascunhoVazio, temConteudo, temDivisoria, temOEssencial } from './base';
import { enviarNoCanal, enviarPrevia, publicarMensagem } from './envio';
import { montarMensagem } from './mensagem';
import {
	modalAparencia,
	modalApagarModelo,
	modalBotao,
	modalEnvio,
	modalImagem,
	modalSalvarModelo,
	modalTexto,
	modalVideo,
	type Tentativa,
} from './modais';
import { baixarVideo, dadosDoYoutube, ehLinkDoYoutube, formatarTamanho, lerYoutube, limiteDeVideo, tipoDeVideo } from './video';
import { agendamentoEmEdicao, painelAgendado, painelEditor, painelEnviado, painelIcones, painelInicio, pendencias } from './painel';

export const data = new SlashCommandBuilder()
	.setName('anúncio')
	.setDescription('Cria, pré-visualiza e envia um anúncio')
	.setContexts(InteractionContextType.Guild);

/** Quem pode usar: Gerenciar mensagens ou o Cargo de Administrador do bot (conferido ao usar). */
export const funcao: Funcao = 'anuncios';

type Componente = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type Qualquer = Componente | ModalSubmitInteraction<'cached'>;

const rascunhoAtual = (i: Qualquer) => obterRascunho(i.guildId, i.user.id) ?? rascunhoVazio();
const ctx = (i: Qualquer, aviso?: string) => ({ guild: i.guild, member: i.member, aviso });
const inicio = (i: Qualquer, aviso?: string) =>
	painelInicio({
		rascunho: obterRascunho(i.guildId, i.user.id),
		modelos: listarModelos(i.guildId),
		agendamentos: listarAgendamentos(i.guildId).length,
		aviso,
	});

const atualizar = (i: Componente, p: Painel) => i.update({ ...p, flags: FLAGS_PAINEL });
const editar = (i: Qualquer, p: Painel) => i.editReply({ ...p, flags: FLAGS_PAINEL });

/** O que a pessoa digitou em um formulário que deu erro (para preencher na próxima vez). */
const tentativas = new Map<string, Tentativa>();
const chaveTentativa = (i: Qualquer, formulario: string) => `${i.guildId}:${i.user.id}:${formulario}`;
function pegarTentativa(i: Qualquer, formulario: string) {
	const t = tentativas.get(chaveTentativa(i, formulario));
	tentativas.delete(chaveTentativa(i, formulario));
	return t;
}

/** Já tem um anúncio começado: pergunto antes de trocar ele por outro. */
function vaiPerderORascunho(i: Qualquer): boolean {
	const r = obterRascunho(i.guildId, i.user.id);
	return !!r && temConteudo(r);
}
const confirmarTroca = (titulo: string, simId: string, rotulo: string) =>
	painelConfirmar({
		emoji: icone('aviso'),
		titulo,
		linhas: ['O anúncio que você estava montando é apagado.', '-# Para guardar ele, volte, toque em **Continuar** e depois em **Salvar modelo**.'],
		sim: { id: simId, rotulo, emoji: icone('lixeira') },
		nao: { id: ID.voltar },
		emojiVoltar: icone('voltar'),
	});

/** Evita enviar o mesmo anúncio duas vezes com um clique duplo. */
const enviando = new Set<string>();

/** O rascunho sem a marca de "editando mensagem automática" (para guardar como último enviado). */
function semEdicao(r: Rascunho): Rascunho {
	const copia = { ...r };
	delete copia.agendamentoId;
	return copia;
}

/** A primeira tela do /anúncio (também aberta pelo botão Anúncios do /painel). */
export function telaInicial(guild: Guild, member: GuildMember): Painel {
	const rascunho = obterRascunho(guild.id, member.id);
	const modelos = listarModelos(guild.id);
	// Sem rascunho e sem modelos não há o que escolher no início: abre direto o editor
	return (!rascunho || !temConteudo(rascunho)) && modelos.length === 0
		? painelEditor(rascunho ?? rascunhoVazio(), { guild, member })
		: painelInicio({ rascunho, modelos, agendamentos: listarAgendamentos(guild.id).length });
}

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	await i.reply({ ...telaInicial(i.guild, i.member), flags: FLAGS_PAINEL_NOVO });
}

/** Trata botões, menus e formulários do /anúncio. Devolve false se a interação não for daqui. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('anu:')) return false;
	if (i.isButton()) await tratarBotao(i);
	else if (i.isStringSelectMenu()) await tratarLista(i);
	else if (i.isModalSubmit()) await tratarModal(i);
	return true;
}

async function tratarBotao(i: ButtonInteraction<'cached'>) {
	const r = rascunhoAtual(i);

	if (i.customId.startsWith(`${ID.botaoEditar}:`)) {
		const indice = Number(i.customId.split(':')[2]);
		if (!r.botoes[indice]) return atualizar(i, painelEditor(r, ctx(i)));
		return i.showModal(modalBotao(r, indice, pegarTentativa(i, `botao:${indice}`)));
	}
	if (i.customId.startsWith(`${ID.usarModeloSim}:`)) return usarModelo(i, i.customId.slice(ID.usarModeloSim.length + 1));

	switch (i.customId) {
		case ID.voltar:
			return atualizar(i, inicio(i));
		case ID.novo:
			if (vaiPerderORascunho(i)) return atualizar(i, confirmarTroca('Começar outro anúncio?', ID.novoSim, 'Começar outro'));
			return atualizar(i, painelEditor(rascunhoVazio(), ctx(i)));
		case ID.novoSim:
			apagarRascunho(i.guildId, i.user.id);
			return atualizar(i, painelEditor(rascunhoVazio(), ctx(i)));
		case ID.continuar:
			return atualizar(i, painelEditor(r, ctx(i)));
		case ID.descartar:
			return atualizar(i, confirmarTroca('Descartar o rascunho?', ID.descartarSim, 'Descartar'));
		case ID.descartarSim:
			apagarRascunho(i.guildId, i.user.id);
			return atualizar(i, painelEditor(rascunhoVazio(), ctx(i, `${icone('lixeira')} Rascunho descartado. Começando do zero.`)));
		case ID.reaproveitar:
		case ID.reaproveitarSim: {
			const enviado = obterEnviado(i.guildId, i.user.id);
			if (enviado && i.customId === ID.reaproveitar && vaiPerderORascunho(i)) {
				return atualizar(i, confirmarTroca('Trocar pelo último enviado?', ID.reaproveitarSim, 'Trocar'));
			}
			if (!enviado) return atualizar(i, inicio(i, `${icone('aviso')} Não encontrei o último anúncio enviado.`));
			const copia = semEdicao(structuredClone(enviado));
			salvarRascunho(i.guildId, i.user.id, copia);
			return atualizar(i, painelEditor(copia, ctx(i, `${icone('copiar')} Anúncio carregado. Mude o que quiser e envie de novo.`)));
		}
		case ID.apagarModelo: {
			const modelos = listarModelos(i.guildId);
			if (!modelos.length) return atualizar(i, inicio(i));
			return i.showModal(modalApagarModelo(modelos));
		}
		case ID.texto:
			return i.showModal(modalTexto(r));
		case ID.imagem:
			return i.showModal(modalImagem(r, pegarTentativa(i, 'imagem')));
		case ID.video:
			return i.showModal(modalVideo(r, limiteDeVideo(i), pegarTentativa(i, 'video')));
		case ID.aparencia:
			return i.showModal(modalAparencia(r));
		case ID.linha:
			// No Só vídeo e botões a linha antes dos botões liga e desliga direto, sem formulário
			r.divisoria = !temDivisoria(r);
			salvarRascunho(i.guildId, i.user.id, r);
			return atualizar(i, painelEditor(r, ctx(i)));
		case ID.botaoNovo:
			if (r.botoes.length >= MAX_BOTOES) return atualizar(i, painelEditor(r, ctx(i)));
			return i.showModal(modalBotao(r, undefined, pegarTentativa(i, 'botao')));
		case ID.envio:
			return i.showModal(modalEnvio(r, i.guild));
		case ID.salvarModelo:
			return i.showModal(modalSalvarModelo(r));
		case ID.previa:
			return mostrarPrevia(i, r);
		case ID.enviar:
			// Avisa todo mundo de uma vez, e não dá para desfazer
			if ((r.mencao === 'everyone' || r.mencao === 'here') && !pendencias(r, i.guild, i.member).length) {
				return atualizar(
					i,
					painelConfirmar({
						emoji: icone('sino'),
						titulo: `Enviar marcando @${r.mencao}?`,
						linhas: [`O anúncio sai agora em <#${r.canalId}> e avisa ${r.mencao === 'everyone' ? 'todo mundo do servidor' : 'todo mundo que está online'}.`],
						sim: { id: ID.enviarSim, rotulo: 'Enviar agora', emoji: icone('enviar'), estilo: ButtonStyle.Success },
						nao: { id: ID.continuar },
						emojiVoltar: icone('voltar'),
						cor: COR_ATENCAO,
					}),
				);
			}
			return enviar(i, r);
		case ID.enviarSim:
			return enviar(i, r);
		case ID.icones:
			return i.reply({ ...painelIcones(), flags: FLAGS_PAINEL_NOVO });
		case ID.agendar: {
			if (pendencias(r, i.guild, i.member).length) return atualizar(i, painelEditor(r, ctx(i)));
			const emEdicao = agendamentoEmEdicao(r, i.guild);
			const valores = pegarTentativaHorario(chaveTentativa(i, 'agendar')) ?? valoresDoAgendamento(emEdicao);
			return i.showModal(modalHorario(MODAL.agendar, valores, emEdicao ? 'Salvar mensagem automática' : 'Agendar mensagem'));
		}
		case ID.cancelarEdicao: {
			const emEdicao = agendamentoEmEdicao(r, i.guild);
			apagarRascunho(i.guildId, i.user.id);
			if (emEdicao) return atualizar(i, painelDetalhe(emEdicao, i.guild, i.member, `${icone('fechar')} Edição cancelada. Nada mudou.`));
			return atualizar(i, inicio(i));
		}
	}
}

async function tratarLista(i: StringSelectMenuInteraction<'cached'>) {
	const valor = i.values[0];
	if (i.customId === ID.formato) {
		const r = rascunhoAtual(i);
		if (valor in FORMATOS) {
			r.formato = valor as Formato;
			salvarRascunho(i.guildId, i.user.id, r);
		}
		return atualizar(i, painelEditor(r, ctx(i)));
	}
	if (i.customId === ID.usarModelo) {
		if (vaiPerderORascunho(i)) return atualizar(i, confirmarTroca(`Trocar pelo modelo “${trecho(valor)}”?`, `${ID.usarModeloSim}:${valor}`, 'Trocar'));
		return usarModelo(i, valor);
	}
}

function usarModelo(i: Componente, nome: string) {
	const modelo = listarModelos(i.guildId).find((m) => m.nome === nome);
	if (!modelo) return atualizar(i, inicio(i, `${icone('aviso')} Esse modelo não existe mais.`));
	const r: Rascunho = { ...rascunhoVazio(), ...extrairAnuncio(modelo.anuncio), modelo: modelo.nome };
	salvarRascunho(i.guildId, i.user.id, r);
	return atualizar(i, painelEditor(r, ctx(i, `${icone('modelo')} Modelo “${trecho(modelo.nome)}” carregado.`)));
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	await i.deferUpdate();
	const [, , formulario, extra] = i.customId.split(':');
	const r = rascunhoAtual(i);
	const salvarEMostrar = (aviso?: string) => {
		salvarRascunho(i.guildId, i.user.id, r);
		return editar(i, painelEditor(r, ctx(i, aviso)));
	};

	switch (`anu:m:${formulario}`) {
		case MODAL.texto:
			r.titulo = i.fields.getTextInputValue('titulo').trim();
			r.descricao = i.fields.getTextInputValue('descricao').trim();
			return salvarEMostrar();

		case MODAL.imagem:
			return salvarImagem(i);

		case MODAL.video:
			return salvarVideo(i);

		case MODAL.aparencia: {
			const cor = i.fields.getStringSelectValues('cor')[0];
			let aviso: string | undefined;
			if (cor === 'sem') r.cor = null;
			else if (cor === 'personalizada') {
				const valor = lerCorHex(i.fields.getTextInputValue('hex'));
				if (valor === null) aviso = `${icone('aviso')} Cor personalizada inválida: use um código como #FF8800. A cor não mudou.`;
				else r.cor = valor;
			} else {
				r.cor = CORES.find((c) => c.id === cor)?.valor ?? r.cor;
			}
			r.rodape = i.fields.getTextInputValue('rodape').trim();
			r.divisoria = i.fields.getCheckbox('divisoria');
			r.mostrarData = i.fields.getCheckbox('data');
			return salvarEMostrar(aviso);
		}

		case MODAL.botao: {
			const indice = extra === undefined ? undefined : Number(extra);
			const existe = indice !== undefined && r.botoes[indice] !== undefined;
			if (existe && i.fields.getCheckbox('remover')) {
				r.botoes.splice(indice!, 1);
				return salvarEMostrar(`${icone('lixeira')} Botão removido.`);
			}
			const digitado = {
				texto: i.fields.getTextInputValue('texto').trim(),
				link: i.fields.getTextInputValue('link').trim(),
				emoji: i.fields.getTextInputValue('emoji').trim(),
			};
			let erro: string | undefined;
			let emoji: string | undefined;
			if (!digitado.texto) erro = 'escreva o texto do botão';
			else if (!lerLink(digitado.link)) erro = 'o link precisa ser um endereço completo, começando com https://';
			else if (digitado.emoji) {
				let lido = lerEmoji(digitado.emoji, i.guild);
				if ('naoAchou' in lido) {
					// Pode ser um emoji que acabou de ser enviado ao aplicativo no Developer Portal
					await recarregarEmojisDoApp().catch(() => {});
					lido = lerEmoji(digitado.emoji, i.guild);
				}
				if ('erro' in lido) erro = lido.erro;
				else emoji = lido.emoji;
			}
			if (!erro && !existe && r.botoes.length >= MAX_BOTOES) erro = `o anúncio já tem ${MAX_BOTOES} botões`;
			if (erro) {
				tentativas.set(chaveTentativa(i, existe ? `botao:${indice}` : 'botao'), digitado);
				return editar(
					i,
					painelEditor(r, ctx(i, `${icone('aviso')} Botão não salvo: ${erro}. Toque nele de novo: o que você escreveu foi guardado.`)),
				);
			}
			const novo = { texto: digitado.texto, url: digitado.link, ...(emoji ? { emoji } : {}) };
			if (existe) r.botoes[indice!] = novo;
			else r.botoes.push(novo);
			return salvarEMostrar();
		}

		case MODAL.envio: {
			const canal = i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first();
			const mencao = i.fields.getStringSelectValues('mencao')[0] as TipoMencao;
			const cargo = i.fields.getSelectedRoles('cargo')?.first();
			r.canalId = canal?.id ?? null;
			r.mencao = ['ninguem', 'everyone', 'here', 'cargo'].includes(mencao) ? mencao : 'ninguem';
			r.cargoId = cargo?.id ?? null;
			r.publicar = i.fields.getCheckbox('publicar');
			const naoEhAnuncios =
				r.publicar && canal && canal.type !== ChannelType.GuildAnnouncement
					? `${icone('info')} "Publicar para quem segue o canal" só funciona em canais de anúncios.`
					: undefined;
			return salvarEMostrar(naoEhAnuncios);
		}

		case MODAL.salvarModelo: {
			const nome = i.fields.getTextInputValue('nome').replace(/\s+/g, ' ').trim();
			if (!nome) return editar(i, painelEditor(r, ctx(i, `${icone('aviso')} Dê um nome para o modelo.`)));
			const resultado = salvarModelo(i.guildId, {
				nome,
				anuncio: extrairAnuncio(r),
				autorId: i.user.id,
				atualizadoEm: Date.now(),
			});
			if (resultado === 'limite') {
				return editar(
					i,
					painelEditor(r, ctx(i, `${icone('aviso')} O servidor já tem 25 modelos. Apague um no início do /anúncio para salvar outro.`)),
				);
			}
			void registrarEvento(i.guild, 'anuncios.modelo', { titulo: `Modelo ${resultado}`, por: i.user.id, linhas: [['Modelo', escrito(nome)]] });
			r.modelo = nome;
			return salvarEMostrar(
				resultado === 'criado'
					? `${icone('modelo')} Modelo “${trecho(nome)}” salvo. Ele aparece no início do /anúncio.`
					: `${icone('modelo')} Modelo “${trecho(nome)}” atualizado.`,
			);
		}

		case MODAL.apagarModelo: {
			const nome = i.fields.getStringSelectValues('modelo')[0];
			const apagou = apagarModelo(i.guildId, nome);
			if (apagou) void registrarEvento(i.guild, 'anuncios.modelo', { titulo: 'Modelo apagado', por: i.user.id, linhas: [['Modelo', escrito(nome)]] });
			return editar(
				i,
				inicio(i, apagou ? `${icone('lixeira')} Modelo “${trecho(nome)}” apagado.` : `${icone('aviso')} Esse modelo já tinha sido apagado.`),
			);
		}

		case MODAL.agendar:
			return agendar(i, r);
	}
}

async function salvarImagem(i: ModalSubmitInteraction<'cached'>) {
	const posicao = i.fields.getStringSelectValues('posicao')[0];
	const link = i.fields.getTextInputValue('link').trim();
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();

	const aplicar = (mudar: (r: Rascunho) => void, aviso?: string) => {
		// Lê o rascunho de novo: ele pode ter mudado enquanto a imagem baixava
		const r = rascunhoAtual(i);
		mudar(r);
		salvarRascunho(i.guildId, i.user.id, r);
		return editar(i, painelEditor(r, ctx(i, aviso)));
	};

	if (posicao === 'sem') return aplicar((r) => (r.imagem = null), `${icone('proibido')} Imagem removida.`);
	const pos: PosicaoImagem = posicao === 'miniatura' ? 'miniatura' : 'grande';

	try {
		if (arquivo) {
			if (arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) {
				throw new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);
			}
			const { dados, extensao } = await baixarImagem(arquivo.url);
			return aplicar((r) => {
				r.imagem = { posicao: pos, arquivo: guardarImagem(dados, extensao), nome: arquivo.name };
			});
		}
		if (link) {
			const url = lerLink(link);
			if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
			if (ehAnexoDoDiscord(url)) {
				// Links de anexos do Discord expiram: baixa e guarda a imagem
				const { dados, extensao } = await baixarImagem(url.toString());
				const nome = decodeURIComponent(url.pathname.split('/').pop() ?? 'imagem');
				return aplicar((r) => {
					r.imagem = { posicao: pos, arquivo: guardarImagem(dados, extensao), nome };
				});
			}
			if (!ehLinkDeImagem(url)) {
				throw new ErroDeUsuario('use um link direto que termine em .png, .jpg, .gif ou .webp, ou envie o arquivo');
			}
			return aplicar((r) => (r.imagem = { posicao: pos, url: link }));
		}
		// Nada novo: mantém o arquivo atual (só muda a posição) ou tira a imagem de link
		return aplicar((r) => {
			r.imagem = r.imagem?.arquivo ? { ...r.imagem, posicao: pos } : null;
		});
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar imagem:', e);
		tentativas.set(chaveTentativa(i, 'imagem'), { link });
		return editar(i, painelEditor(rascunhoAtual(i), ctx(i, `${icone('aviso')} Não consegui usar a imagem: ${explicarErro(e)}.`)));
	}
}

async function salvarVideo(i: ModalSubmitInteraction<'cached'>) {
	const link = i.fields.getTextInputValue('link').trim();
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	let tirar = false;
	try {
		tirar = i.fields.getCheckbox('tirar');
	} catch {
		/* o campo só aparece quando já existe um vídeo */
	}
	const limite = limiteDeVideo(i);

	const aplicar = (mudar: (r: Rascunho) => void, aviso?: string) => {
		// Lê o rascunho de novo: ele pode ter mudado enquanto o vídeo baixava
		const r = rascunhoAtual(i);
		mudar(r);
		salvarRascunho(i.guildId, i.user.id, r);
		return editar(i, painelEditor(r, ctx(i, aviso)));
	};
	const avisarDownload = (tamanho?: number) =>
		editar(
			i,
			painelEditor(
				rascunhoAtual(i),
				ctx(i, `${icone('download')} Baixando o vídeo${tamanho ? ` (${formatarTamanho(tamanho)})` : ''}… pode levar alguns segundos.`),
			),
		);

	if (tirar) return aplicar((r) => (r.video = null), `${icone('proibido')} Vídeo removido.`);

	try {
		if (arquivo) {
			if (!tipoDeVideo(arquivo.contentType, arquivo.name)) throw new ErroDeUsuario('o arquivo não é um vídeo MP4, MOV ou WEBM');
			if (arquivo.size > limite) {
				throw new ErroDeUsuario(`o vídeo tem ${formatarTamanho(arquivo.size)} e o limite de envio deste servidor é ${formatarTamanho(limite)}`);
			}
			await avisarDownload(arquivo.size);
			const { arquivo: guardado, tamanho } = await baixarVideo(arquivo.url, limite);
			return aplicar(
				(r) => (r.video = { arquivo: guardado, nome: arquivo.name, tamanho }),
				`${icone('sucesso')} Vídeo adicionado. Toque em **Pré-visualizar** para ver como ficou.`,
			);
		}
		if (link) {
			const url = lerLink(link);
			if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
			const youtube = lerYoutube(url);
			if (youtube) {
				const dados = await dadosDoYoutube(youtube);
				return aplicar((r) => (r.video = { youtube: dados }), `${icone('sucesso')} Vídeo do YouTube adicionado.`);
			}
			if (ehLinkDoYoutube(url)) throw new ErroDeUsuario('esse link do YouTube não é de um vídeo; abra o vídeo e copie o link dele');
			await avisarDownload();
			const { arquivo: guardado, tamanho } = await baixarVideo(url.toString(), limite);
			const nome = decodeURIComponent(url.pathname.split('/').pop() || 'video');
			return aplicar(
				(r) => (r.video = { arquivo: guardado, nome, tamanho }),
				`${icone('sucesso')} Vídeo adicionado. Toque em **Pré-visualizar** para ver como ficou.`,
			);
		}
		// Nada novo: mantém o arquivo atual; o vídeo do YouTube sai se o link foi apagado
		return aplicar((r) => {
			if (!r.video?.arquivo) r.video = null;
		});
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar vídeo:', e);
		tentativas.set(chaveTentativa(i, 'video'), { link });
		return editar(i, painelEditor(rascunhoAtual(i), ctx(i, `${icone('aviso')} Não consegui usar o vídeo: ${explicarErro(e)}.`)));
	}
}

async function mostrarPrevia(i: ButtonInteraction<'cached'>, r: Rascunho) {
	if (!temOEssencial(r)) return atualizar(i, painelEditor(r, ctx(i)));
	try {
		await enviarPrevia(i, montarMensagem(r, { previa: true, guild: i.guild }));
	} catch (e) {
		console.error('Erro na pré-visualização:', e);
		const p = painelEditor(r, ctx(i, `${icone('aviso')} O Discord recusou a prévia: ${explicarErro(e)}.`));
		if (i.deferred) await editar(i, p);
		else if (!i.replied) await atualizar(i, p);
	}
}

async function enviar(i: ButtonInteraction<'cached'>, r: Rascunho) {
	const chave = `${i.guildId}:${i.user.id}`;
	if (enviando.has(chave)) return i.deferUpdate();
	if (pendencias(r, i.guild, i.member).length) return atualizar(i, painelEditor(r, ctx(i)));

	enviando.add(chave);
	let enviado: Parameters<typeof painelEnviado>[0];
	try {
		await i.deferUpdate();
		const canal = canalDeTexto(i.guild, r.canalId)!;
		const msg = await enviarNoCanal(canal, montarMensagem(r, { guild: i.guild }), i.id);

		let publicado: boolean | null = null;
		if (r.publicar && canal.type === ChannelType.GuildAnnouncement) {
			publicado = await publicarMensagem(canal, msg.id).then(
				() => true,
				() => false,
			);
		}
		marcarComoEnviado(i.guildId, i.user.id, semEdicao(r));
		enviado = { url: msg.url, canalId: canal.id, publicado };
		void registrarEvento(i.guild, 'anuncios.enviado', {
			por: i.user.id,
			linhas: [['Onde', `${canal} · ${verMensagem(i.guildId, canal.id, msg.id)}`], ['Marcou', r.mencao === 'cargo' ? `<@&${r.cargoId}>` : r.mencao === 'ninguem' ? 'ninguém' : `@${r.mencao}`], ['Publicado para outros servidores', publicado ? 'sim' : null]],
		});
	} catch (e) {
		console.error('Erro ao enviar anúncio:', e);
		await editar(i, painelEditor(r, ctx(i, `${icone('aviso')} Não consegui enviar: ${explicarErro(e)}.`)));
		return;
	} finally {
		enviando.delete(chave);
	}
	// O anúncio já saiu: se só o painel não atualizar, não digo que o envio falhou
	await editar(i, painelEnviado(enviado)).catch((e) => console.warn('O anúncio saiu, mas não consegui atualizar o painel:', explicarErro(e)));
}

function novoIdDeAgendamento(): string {
	let id: string;
	do id = randomBytes(5).toString('hex');
	while (obterAgendamento(id));
	return id;
}

/** Formulário "Agendar" (ou "Salvar", ao editar uma mensagem automática). */
async function agendar(i: ModalSubmitInteraction<'cached'>, r: Rascunho) {
	const lido = lerModalHorario(i);
	if ('erro' in lido) {
		guardarTentativa(chaveTentativa(i, 'agendar'), lido.valores);
		return editar(
			i,
			painelEditor(r, ctx(i, `${icone('aviso')} Não agendei: ${lido.erro}. Toque no botão de novo: o que você escreveu foi guardado.`)),
		);
	}
	if (pendencias(r, i.guild, i.member).length) return editar(i, painelEditor(r, ctx(i)));

	const mensagem: AnuncioComEnvio = {
		...extrairAnuncio(r),
		canalId: r.canalId,
		mencao: r.mencao,
		cargoId: r.cargoId,
		publicar: r.publicar,
	};
	const agora = Date.now();
	const emEdicao = agendamentoEmEdicao(r, i.guild);
	let agendamento: Agendamento | undefined;
	if (emEdicao) {
		agendamento = atualizarAgendamento(emEdicao.id, (a) => {
			Object.assign(a, lido.horario);
			a.mensagem = mensagem;
			a.apagarAnterior = lido.apagarAnterior;
			a.proximoEnvio = lido.proximo;
			a.novaTentativa = null;
			a.ativo = true;
			a.atualizadoEm = agora;
		});
	}
	if (!agendamento) {
		const novo: Agendamento = {
			id: novoIdDeAgendamento(),
			guildId: i.guildId,
			mensagem,
			...lido.horario,
			ativo: true,
			apagarAnterior: lido.apagarAnterior,
			proximoEnvio: lido.proximo,
			ultimoEnvio: null,
			ultimoErro: null,
			autorId: i.user.id,
			criadoEm: agora,
			atualizadoEm: agora,
		};
		if (!criarAgendamento(novo)) {
			return editar(
				i,
				painelEditor(
					r,
					ctx(i, `${icone('aviso')} O servidor já tem ${LIMITE_AGENDAMENTOS} mensagens automáticas. Apague uma em **Mensagens automáticas** para criar outra.`),
				),
			);
		}
		agendamento = novo;
	}
	marcarComoEnviado(i.guildId, i.user.id, semEdicao(r));
	reprogramar();
	registrarMudanca(i.guild, agendamento, emEdicao ? 'editada' : 'criada', i.user.id);
	return editar(i, painelAgendado(agendamento, Boolean(emEdicao)));
}
