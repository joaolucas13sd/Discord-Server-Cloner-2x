import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { enderecoValido } from '../site/fila';
import { saudeDoRestock, saudeEmTexto } from '../restock/saude';
import { plural, bom, ruim, voltarPara, segundos } from '../util/texto';
import { COR_ATENCAO, botao, campo, canalDeTexto, container, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { api } from './api';
import { ICONE_DO_CANAL, NOME_DO_CANAL, avisarJa, porAvisar, problemaDoCanalDePedido, testesPostados, ultimoErroDosAvisos } from './canal';
import { ENDERECO_DA_LOJA, canalDe, conexaoDosPedidos, emAberto, estaLigado, ligarCanal, mudarFrasesVariadas, premiosCuidam, recebeAqui, receberNesteServidor, salvarCanal, salvarConexao, servidorDosPedidos, usaFrasesVariadas, verPedidos } from './dados';
import { CANAIS, type CanalDePedido, type Categoria } from './evento';
import { ID_PLJ, ID_PLP } from './ids';
import { esquecerLeitura, leituraDosPedidos, lerPedidosDaLoja } from './leitura';
import { textoDoErro } from './ticket';

/**
 * Logs de produtos (/painel → Configurações → Pedidos do site): os cinco canais e a conexão com o serviço
 * de pedidos da loja. A conexão vale para o bot inteiro, então só o dono do bot mexe nela.
 */

const SO_DONO = () => `${icone('cadeado')} Só o dono do bot conecta a loja: essa conexão vale para o bot inteiro.`;
const ehCanal = (t: string | undefined): t is CanalDePedido => CANAIS.includes(t as CanalDePedido);
/** Os Prêmios já cuidam deste canal? (o de entregas é de todos) */
const dosPremios = (q: CanalDePedido) => q !== 'entregas' && premiosCuidam(q as Categoria);
const DOS_PREMIOS = 'o módulo Prêmios está ligado e já avisa essas compras; desligue o reconhecimento lá para usar este';

export function resumoDosPedidos(guildId: string): string {
	if (!recebeAqui(guildId)) return 'loja não conectada';
	const n = emAberto();
	return n ? plural(n, 'pedido em aberto', 'pedidos em aberto') : 'nenhum pedido em aberto';
}

function situacao(guild: Guild): [icone: 'cor_verde' | 'cor_vermelho' | 'cor_amarelo', texto: string] {
	if (!conexaoDosPedidos()) return ['cor_vermelho', 'não conectada'];
	if (servidorDosPedidos() !== guild.id) return ['cor_amarelo', servidorDosPedidos() ? 'conectada, mas os pedidos vão para outro servidor' : 'conectada, mas falta escolher o servidor que recebe'];
	const l = leituraDosPedidos();
	if (!l) return ['cor_amarelo', 'conectada · ainda não li os pedidos'];
	return l.motivo ? ['cor_vermelho', `com problema <t:${segundos(l.em)}:R>: ${trecho(l.motivo, 200)}`] : ['cor_verde', `funcionando · última leitura <t:${segundos(l.em)}:R>`];
}

function linhaDoCanal(guild: Guild, q: CanalDePedido): string {
	const ligado = estaLigado(guild.id, q);
	const canal = canalDeTexto(guild, canalDe(guild.id, q));
	const problema = ligado && !dosPremios(q) ? problemaDoCanalDePedido(guild, q) : null;
	return [`${icone(ligado && !dosPremios(q) ? (problema ? 'aviso' : 'ligar') : 'pausar')} **${NOME_DO_CANAL[q]}** · ${dosPremios(q) ? 'com o módulo Prêmios' : `${canal ?? 'nenhum canal'}${ligado ? '' : ' · desligado'}`}`, ...(problema && canal ? [`-# ${ruim(problema)}`] : [])].join('\n');
}

export function painelPedidos(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const [cor, loja] = situacao(guild);
	const esperando = recebeAqui(guild.id) ? porAvisar() : 0;
	const erro = ultimoErroDosAvisos();
	const saude = saudeDoRestock();
	return painel(
		container([
			texto([`## ${icone('loja')} Logs de produtos`, '-# Os pedidos de Robux, Gamepass, Roleta e Raspadinha do site: eu aviso no canal de cada um e a equipe cuida da entrega.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto([`${icone(cor)} **Loja** · ${loja}`, ...(esperando ? [`-# ${icone('info')} ${plural(esperando, 'aviso ainda não saiu', 'avisos ainda não saíram')}${erro ? `: ${trecho(erro.motivo, 250)}` : '; tento sozinho em instantes'}.`] : [])].join('\n')),
			separador(),
			texto([...CANAIS.map((q) => linhaDoCanal(guild, q)), `${icone('chat')} **Frases** · ${usaFrasesVariadas(guild.id) ? 'variadas: cada compra e cada entrega tem um título e uma frase diferentes' : 'fixas: o texto padrão da Rei dos Nitros'}`].join('\n')),
			...(recebeAqui(guild.id) && saude ? [separador(), texto(`${icone('reestoque')} **Avisos de restock** · ${saudeEmTexto(saude)}\n-# Contado pelo site <t:${segundos(saude.em)}:R>`)] : []),
		]),
		linha(lista(ID_PLJ.canais, ...CANAIS.map((q) => opcao(q, NOME_DO_CANAL[q], { emoji: icone(ICONE_DO_CANAL[q]), descricao: dosPremios(q) ? 'Com o módulo Prêmios' : estaLigado(guild.id, q) ? 'Ligado' : 'Desligado' }))).setPlaceholder('Escolher, desligar ou testar um canal')),
		linha(
			botao(`${ID_PLP.lista}:todas`, 'Pedidos', { estilo: ButtonStyle.Primary, emoji: icone('pedido'), desativado: !recebeAqui(guild.id) }),
			botao(ID_PLJ.conexao, 'Conexão com a loja', { emoji: icone('link') }),
			botao(ID_PLJ.frases, usaFrasesVariadas(guild.id) ? 'Usar frases fixas' : 'Usar frases variadas', { emoji: icone('chat') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

const O_QUE_CHEGA: Record<CanalDePedido, string> = {
	robux: 'Cada compra de Robux paga, com o usuário do Roblox.',
	gamepass: 'Cada compra de Gamepass paga, com o jogo e o link.',
	roleta: 'Cada participação paga na Roleta Robux e o resultado do giro.',
	raspadinha: 'Cada compra da Raspadinha Pix e o prêmio. A chave Pix sai inteira: quem vê o canal vê a chave.',
	entregas: 'As mudanças de entrega, os tickets de Gamepass, os cancelamentos e os reembolsos de todos.',
};

function painelCanal(guild: Guild, q: CanalDePedido, aviso?: string): Painel {
	const ligado = estaLigado(guild.id, q);
	const canal = canalDeTexto(guild, canalDe(guild.id, q));
	const menu = new ChannelSelectMenuBuilder().setCustomId(`${ID_PLJ.canal}:${q}`).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder('Escolha o canal (só da equipe)').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	const problema = ligado ? problemaDoCanalDePedido(guild, q) : null;
	return painel(
		container([
			texto([`## ${icone(ICONE_DO_CANAL[q])} ${NOME_DO_CANAL[q]}`, `-# ${O_QUE_CHEGA[q]}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(ligado ? 'ligar' : 'pausar')} **Avisos** · ${ligado ? 'ligados' : 'desligados: os pedidos continuam chegando, sem mensagem no canal'}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}`,
					...(dosPremios(q) ? [`-# ${ruim(DOS_PREMIOS)}`] : problema ? [`-# ${ruim(problema)}`] : []),
					...(q === 'roleta' || q === 'raspadinha' ? [`-# ${icone('info')} É o mesmo canal do módulo Prêmios: trocar aqui troca lá.`] : []),
				].join('\n'),
			),
		]),
		linha(menu),
		linha(
			botao(`${ID_PLJ.ligar}:${q}`, ligado ? 'Desligar' : 'Ligar', { estilo: ligado ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(ligado ? 'pausar' : 'ligar') }),
			botao(`${ID_PLJ.testar}:${q}`, 'Enviar teste', { emoji: icone('teste'), desativado: !ligado || !canal || !recebeAqui(guild.id) }),
			voltarPara(ID_PLJ.inicio),
		),
	);
}

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. Devolve o aviso. */
export function definirCanal(guild: Guild, q: CanalDePedido, id: string | null): string {
	salvarCanal(guild.id, q, id);
	if (!id) return bom(`Tirei o canal ${NOME_DO_CANAL[q]}. Os avisos esperam até você escolher outro.`);
	const problema = problemaDoCanalDePedido(guild, q);
	if (problema) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: ${problema}`);
	if (recebeAqui(guild.id)) void avisarJa(guild);
	return bom(`${NOME_DO_CANAL[q]} avisa em <#${id}>.`);
}

// ---------- Conexão ----------

function painelConexao(guild: Guild, dono: boolean, aviso?: string): Painel {
	const c = conexaoDosPedidos();
	const [cor, loja] = situacao(guild);
	const ultimo = verPedidos().ultimoEvento;
	const daqui = servidorDosPedidos() === guild.id;
	return painel(
		container([
			texto([`## ${icone('link')} Conexão com a loja`, '-# Busco os pedidos no serviço da loja a cada 15 segundos, com tudo assinado por um segredo que só nós dois sabemos. Só confirmo o que já guardei.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(cor)} **Situação** · ${loja}`,
					...(c ? [`${icone('globo')} **Endereço** · \`${trecho(new URL(c.url).host, 100)}\`${c.origem === 'env' ? ' (das variáveis de ambiente)' : ''}`] : ['-# Falta o segredo: o mesmo BOT_SEGREDO do serviço de pedidos, na variável de ambiente BOT_SEGREDO do bot ou no botão Conectar.']),
					...(daqui && ultimo ? [`${icone('historico')} **Último pedido** · <t:${segundos(ultimo)}:R>`] : []),
					...(dono ? [] : [`-# ${SO_DONO()}`]),
				].join('\n'),
			),
		]),
		linha(
			botao(ID_PLJ.conectar, c ? 'Trocar' : 'Conectar', { estilo: ButtonStyle.Primary, emoji: icone('chave'), desativado: !dono || c?.origem === 'env' }),
			botao(ID_PLJ.conferir, 'Conferir agora', { emoji: icone('teste'), desativado: !c }),
			...(c && daqui ? [botao(ID_PLJ.reenviar, 'Reenviar falhas', { emoji: icone('repetir') })] : []),
			...(c && !daqui ? [botao(ID_PLJ.aqui, 'Receber neste servidor', { estilo: ButtonStyle.Success, emoji: icone('entrada'), desativado: !dono })] : []),
			...(c?.origem === 'painel' ? [botao(ID_PLJ.desconectar, 'Desconectar', { estilo: ButtonStyle.Danger, emoji: icone('sem_link'), desativado: !dono })] : []),
		),
		linha(voltarPara(ID_PLJ.inicio)),
	);
}

const modalConectar = () =>
	new ModalBuilder()
		.setCustomId(`${ID_PLJ.modal}:conectar`)
		.setTitle('Conectar a loja')
		.addLabelComponents(
			rotulo('Endereço do serviço de pedidos', 'O Worker da Cloudflare. Começa com https://').setTextInputComponent(campo('url', { obrigatorio: true, max: 200, dica: 'https://….workers.dev', valor: conexaoDosPedidos()?.url ?? ENDERECO_DA_LOJA })),
			rotulo('Segredo', 'O BOT_SEGREDO do serviço. Fica cifrado e não aparece mais.').setTextInputComponent(campo('segredo', { obrigatorio: true, max: 200 })),
		);

/** O quanto espero o teste chegar (os testes encurtam). */
export const esperaDoTeste = { vezes: 3, ms: 1500 };

/** Pede um teste à loja e espera ele voltar pela fila, como um pedido de verdade. */
async function testar(i: Componente, q: CanalDePedido): Promise<string> {
	const { guild } = i;
	const c = recebeAqui(guild.id) ? conexaoDosPedidos() : null;
	if (!c) return ruim('conecte a loja primeiro');
	if (!estaLigado(guild.id, q)) return ruim('ligue os avisos deste canal primeiro');
	if (dosPremios(q)) return ruim(DOS_PREMIOS);
	const problema = problemaDoCanalDePedido(guild, q);
	if (problema) return ruim(`o teste não sairia: ${problema}`);
	const inicio = Date.now();
	try {
		await api.teste(c, q === 'entregas' ? 'robux' : q, q === 'entregas');
	} catch (e) {
		return ruim(`a loja não mandou o teste: ${textoDoErro(e)}`);
	}
	for (let n = 0; n < esperaDoTeste.vezes; n++) {
		if (n) await new Promise((r) => setTimeout(r, esperaDoTeste.ms));
		await lerPedidosDaLoja(i.client);
		await avisarJa(guild);
		if ((testesPostados.get(q) ?? 0) >= inicio) return bom(`O teste passou pela loja e saiu em <#${canalDe(guild.id, q)}>.`);
	}
	const l = leituraDosPedidos();
	return l?.motivo ? ruim(`a loja aceitou o teste, mas não consegui ler: ${l.motivo}`) : `${icone('ampulheta')} A loja aceitou o teste. Ele ainda não chegou: olhe <#${canalDe(guild.id, q)}> daqui a pouco.`;
}

async function tratarBotao(i: Componente) {
	const { guild } = i;
	const [, acao, qual] = i.customId.split(':');
	const inicio = (aviso?: string) => mostrar(i, painelPedidos(i.member, aviso));
	const dono = () => ehDonoDoBot(i.client, i.user.id);
	const conexao = async (aviso?: string) => mostrar(i, painelConexao(guild, await dono(), aviso));
	const registrar = (oQue: string, cor?: number) => void registrarEvento(guild, 'pedidos.conexao', { por: i.user.id, cor, linhas: [['O que mudou', oQue]] });

	switch (acao) {
		case 'inicio':
			return inicio();
		case 'canais': {
			const q = i.isStringSelectMenu() ? i.values[0] : undefined;
			return ehCanal(q) ? mostrar(i, painelCanal(guild, q)) : undefined;
		}
		case 'canal':
			return ehCanal(qual) && i.isChannelSelectMenu() ? mostrar(i, painelCanal(guild, qual, definirCanal(guild, qual, i.values[0] ?? null))) : undefined;
		case 'ligar': {
			if (!ehCanal(qual)) return;
			const ligar = !estaLigado(guild.id, qual);
			ligarCanal(guild.id, qual, ligar);
			if (ligar && recebeAqui(guild.id)) void avisarJa(guild);
			return mostrar(i, painelCanal(guild, qual, bom(ligar ? 'Avisos ligados: valem para o que chegar a partir de agora.' : 'Avisos desligados. Os pedidos continuam sendo registrados.')));
		}
		case 'frases': {
			const variar = !usaFrasesVariadas(guild.id);
			mudarFrasesVariadas(guild.id, variar);
			return mostrar(i, painelPedidos(i.member, bom(variar ? 'As próximas mensagens têm frases variadas.' : 'As próximas mensagens usam o texto padrão.')));
		}
		case 'testar':
			if (!ehCanal(qual)) return;
			await i.deferUpdate();
			return mostrar(i, painelCanal(guild, qual, await testar(i, qual)));
		case 'conexao':
			return conexao();
		case 'conferir': {
			const c = conexaoDosPedidos();
			if (!c) return conexao();
			await i.deferUpdate();
			try {
				await api.saude(c);
			} catch (e) {
				return conexao(ruim(textoDoErro(e)));
			}
			// Já que conferi, trago o que estiver esperando
			if (recebeAqui(guild.id)) {
				await lerPedidosDaLoja(i.client);
				await avisarJa(guild);
			}
			return conexao(bom('A loja respondeu e aceitou o segredo.'));
		}
		case 'reenviar': {
			const c = recebeAqui(guild.id) ? conexaoDosPedidos() : null;
			if (!c) return conexao();
			await i.deferUpdate();
			try {
				await api.reenviar(c);
			} catch (e) {
				return conexao(ruim(`não consegui: ${textoDoErro(e)}`));
			}
			await lerPedidosDaLoja(i.client);
			await avisarJa(guild);
			return conexao(bom('Os eventos que falharam voltaram para a fila e chegam de novo. O que eu já tinha não se repete.'));
		}
		case 'conectar':
			return (await dono()) ? i.showModal(modalConectar()) : conexao(SO_DONO());
		case 'aqui':
			if (!(await dono())) return conexao(SO_DONO());
			receberNesteServidor(guild.id);
			esquecerLeitura();
			registrar('os pedidos da loja passaram a chegar neste servidor');
			return conexao(bom('Os pedidos da loja chegam neste servidor.'));
		case 'desconectar':
			if (!(await dono())) return conexao(SO_DONO());
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Desconectar a loja?',
					emoji: icone('sem_link'),
					emojiVoltar: icone('voltar'),
					linhas: ['Paro de receber os pedidos e de mudar os status. A loja continua com tudo e tenta mandar os eventos por cerca de 4 dias.'],
					sim: { id: ID_PLJ.desconectarSim, rotulo: 'Desconectar', emoji: icone('sem_link') },
					nao: { id: ID_PLJ.conexao },
					cor: COR_ATENCAO,
				}),
			);
		case 'desconectarsim':
			if (!(await dono())) return conexao(SO_DONO());
			salvarConexao(null, null);
			esquecerLeitura();
			registrar('a loja foi desconectada', COR_DO_LOG.atencao);
			return conexao(bom('Loja desconectada.'));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelConexao(guild, false, SO_DONO()));
	const url = i.fields.getTextInputValue('url').trim().replace(/\/+$/, '');
	const segredo = i.fields.getTextInputValue('segredo').trim();
	if (!enderecoValido(url)) return mostrar(i, painelConexao(guild, true, ruim('o endereço precisa começar com https://, sem nada depois do domínio')));
	if (segredo.length < 32 || /\s/.test(segredo)) return mostrar(i, painelConexao(guild, true, ruim('o segredo precisa ter pelo menos 32 caracteres, sem espaços')));
	await i.deferUpdate();
	try {
		await api.saude({ url, segredo });
	} catch (e) {
		return mostrar(i, painelConexao(guild, true, ruim(`não salvei: ${textoDoErro(e)}`)));
	}
	salvarConexao({ url, segredo }, guild.id);
	esquecerLeitura();
	void registrarEvento(guild, 'pedidos.conexao', { por: i.user.id, cor: COR_DO_LOG.bom, linhas: [['O que mudou', 'a loja foi conectada'], ['Endereço', escrito(new URL(url).host, 100)]] });
	await lerPedidosDaLoja(i.client);
	await avisarJa(guild);
	return mostrar(i, painelConexao(guild, true, bom('Loja conectada: os pedidos chegam neste servidor. Agora escolha os canais em **Logs de produtos**.')));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('plj:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarBotao(i));
	return true;
}
