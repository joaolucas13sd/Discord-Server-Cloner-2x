import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { conexaoDoSite, enderecoValido, leituraDaFila, lerFila, receberNesteServidor, salvarConexaoDoSite, servidorDoSite, testarConexaoDoSite, ultimoItemDoSite } from '../site/fila';
import {
	COR_ATENCAO,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	lista,
	maiuscula,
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
import { ICONE_DA_SITUACAO, NOME_DA_SITUACAO, botoesDaEncomenda, camposDoPedido, limparEncomendas, mandarTeste, mudarSituacao, problemaParaAvisar, repostar, semAviso, situacaoDa, tentarDeNovo, jaMudou } from './canal';
import { SITUACOES, clienteDa, codigoDaEncomenda, ehSituacao, lerEncomendas, mudarEncomendas, verEncomendas, type Encomenda, type Situacao } from './dados';
import { ID_ENC } from './ids';

/**
 * Encomendas do site (/painel → Configurações → Encomendas, ou Canais → Logs de encomendas → Abrir
 * módulo). Quem tem a função "encomendas" escolhe o canal, liga e atende; a conexão com o Worker do
 * site vale para o bot inteiro, então só o dono do bot mexe.
 */

const POR_PAGINA = 10;
const DIAS = { min: 1, max: 365 };
const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const bom = (t: string) => `${icone('sucesso')} ${t}`;
const ruim = (t: string) => `${icone('aviso')} ${maiuscula(t)}${/[.!?]$/.test(t) ? '' : '.'}`;
const SO_DONO = () => `${icone('cadeado')} Só o dono do bot conecta o site: essa conexão vale para o bot inteiro.`;
const voltarPara = (id: string) => botao(id, 'Voltar', { emoji: icone('voltar') });
const hostDe = (url: string) => new URL(url).host;

type Filtro = Situacao | 'todas';
const lerFiltro = (t: string | undefined): Filtro => (t && ehSituacao(t) ? t : 'todas');

// ---------- Início ----------

/** O estado da integração com o site, numa linha. */
function situacaoDoSite(guild: Guild): [icone: 'cor_verde' | 'cor_vermelho' | 'cor_amarelo', texto: string] {
	if (!conexaoDoSite()) return ['cor_vermelho', 'não conectado'];
	if (servidorDoSite() !== guild.id) return ['cor_amarelo', servidorDoSite() ? 'conectado, mas os pedidos vão para outro servidor' : 'conectado, mas falta escolher o servidor que recebe'];
	if (!lerEncomendas(guild.id).ativo) return ['cor_amarelo', 'conectado · leitura parada (avisos desligados)'];
	const l = leituraDaFila();
	if (!l) return ['cor_amarelo', 'conectado · ainda não li a fila'];
	return l.motivo ? ['cor_vermelho', `com problema <t:${segundos(l.em)}:R>: ${trecho(l.motivo, 160)}`] : ['cor_verde', `funcionando · última leitura <t:${segundos(l.em)}:R>`];
}

export function resumoDasEncomendas(guildId: string): string {
	const d = verEncomendas(guildId);
	if (!d?.ativo) return 'avisos desligados';
	const abertas = d.lista.filter((e) => e.situacao === 'aguardando').length;
	return abertas ? plural(abertas, 'aguardando atendimento', 'aguardando atendimento') : 'nenhuma esperando';
}

export function painelEncomendas(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const d = lerEncomendas(guild.id);
	const canal = canalDeTexto(guild, d.canalId);
	const problema = d.canalId || d.ativo ? problemaParaAvisar(guild, d.canalId) : null;
	const [cor, site] = situacaoDoSite(guild);
	const esperando = semAviso(guild.id);
	const contar = (s: Situacao) => d.lista.filter((e) => e.situacao === s).length;
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_ENC.canal).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder('Escolha o canal das encomendas (só da equipe)').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	return painel(
		container([
			texto([`## ${icone('pedido')} Encomendas do site`, '-# Cada pedido do formulário **Sob encomenda** do site chega aqui sozinho e é avisado no canal da equipe.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(d.ativo ? 'ligar' : 'pausar')} **Avisos** · ${d.ativo ? 'ligados' : 'desligados'}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}`,
					...(problema ? [`-# ${ruim(problema)}`] : []),
					`${icone(cor)} **Site** · ${site}`,
					`${icone('ampulheta')} **Aguardando** · ${contar('aguardando')} · ${icone('suporte')} **Em atendimento** · ${contar('atendendo')}`,
					...(d.ativo && esperando ? [`-# ${icone('info')} ${plural(esperando, 'pedido ainda não saiu', 'pedidos ainda não saíram')} no canal${d.ultimoErro ? `: ${trecho(d.ultimoErro.motivo, 200)}` : '; tento sozinho em instantes'}.`] : []),
					`-# ${icone('cadeado')} O nome e o WhatsApp ficam cifrados e são apagados depois de ${plural(d.dias, 'dia', 'dias')}.`,
				].join('\n'),
			),
		]),
		linha(menu),
		linha(
			botao(ID_ENC.ligar, d.ativo ? 'Desligar avisos' : 'Ligar avisos', { estilo: d.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(d.ativo ? 'pausar' : 'ligar') }),
			botao(ID_ENC.testar, 'Enviar teste', { emoji: icone('teste'), desativado: !d.canalId }),
			botao(`${ID_ENC.lista}:todas:0`, 'Encomendas', { estilo: ButtonStyle.Primary, emoji: icone('pedido') }),
		),
		linha(
			botao(ID_ENC.conexao, 'Conexão com o site', { emoji: icone('link') }),
			botao(ID_ENC.prazo, 'Prazo dos dados', { emoji: icone('relogio') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. Devolve o aviso. */
export function definirCanal(guild: Guild, id: string | null): string {
	mudarEncomendas(guild.id, (d) => {
		d.canalId = id;
		d.ultimoErro = null;
	});
	if (!id) return bom('Tirei o canal das encomendas. Os pedidos ficam guardados até você escolher outro.');
	const problema = problemaParaAvisar(guild, id);
	if (problema) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: ${problema}`);
	const { ativo } = lerEncomendas(guild.id);
	if (ativo) tentarDeNovo(guild);
	return bom(`As encomendas do site chegam em <#${id}>.${ativo ? '' : ' Agora ligue os avisos em Configurações → Encomendas.'}`);
}

// ---------- As encomendas ----------

function painelLista(guild: Guild, filtro: Filtro, pagina: number, aviso?: string): Painel {
	const todas = lerEncomendas(guild.id).lista;
	const escolhidas = todas.filter((e) => filtro === 'todas' || e.situacao === filtro).reverse();
	const paginas = Math.max(1, Math.ceil(escolhidas.length / POR_PAGINA));
	const p = Math.min(paginas - 1, Math.max(0, pagina || 0));
	const aqui = escolhidas.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const jogoDe = (e: Encomenda) => clienteDa(e)?.jogo ?? 'dados apagados';
	const itens: ItemDoContainer[] = [
		texto([`## ${icone('pedido')} Encomendas${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`, `-# ${filtro === 'todas' ? 'Todas' : NOME_DA_SITUACAO[filtro]}: ${escolhidas.length}. As mais novas primeiro.`, ...(aviso ? [aviso] : [])].join('\n')),
		separador(),
		texto(aqui.length ? aqui.map((e) => `${icone(ICONE_DA_SITUACAO[e.situacao])} **${codigoDaEncomenda(e.numero)}** · ${escrito(jogoDe(e), 40)} · <t:${segundos(e.recebidaEm)}:R>`).join('\n') : `${icone('info')} ${filtro === 'todas' ? 'Nenhum pedido chegou ainda.' : 'Nenhuma encomenda assim.'}`),
	];
	const situacoes = lista(
		`${ID_ENC.filtro}`,
		opcao('todas', `Todas (${todas.length})`, { emoji: icone('pedido'), padrao: filtro === 'todas' }),
		...SITUACOES.map((s) => opcao(s, `${NOME_DA_SITUACAO[s]} (${todas.filter((e) => e.situacao === s).length})`, { emoji: icone(ICONE_DA_SITUACAO[s]), padrao: filtro === s })),
	);
	return painel(
		container(itens),
		...(aqui.length
			? [linha(lista(`${ID_ENC.abrir}:${filtro}:${p}`, ...aqui.map((e) => opcao(String(e.numero), trecho(`${codigoDaEncomenda(e.numero)} · ${jogoDe(e)}`, 90), { descricao: NOME_DA_SITUACAO[e.situacao], emoji: icone(ICONE_DA_SITUACAO[e.situacao]) }))).setPlaceholder('Abrir uma encomenda'))]
			: []),
		linha(situacoes),
		linha(
			botao(`${ID_ENC.lista}:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${ID_ENC.lista}:${filtro}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			voltarPara(ID_ENC.inicio),
		),
	);
}

function painelEncomenda(guild: Guild, numero: number, aviso?: string): Painel {
	const e = verEncomendas(guild.id)?.lista.find((x) => x.numero === numero);
	if (!e) return painelLista(guild, 'todas', 0, ruim('essa encomenda não está mais na lista'));
	const c = clienteDa(e);
	const canal = canalDeTexto(guild, e.canalId);
	const onde = e.mensagemId && canal ? `[mensagem em #${canal.name}](https://discord.com/channels/${guild.id}/${canal.id}/${e.mensagemId})` : e.avisada ? 'saiu pela webhook de reserva' : 'ainda não saiu no canal';
	return painel(
		container([
			texto([`## ${icone('pedido')} ${codigoDaEncomenda(e.numero)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			...(c ? camposDoPedido(c) : [texto(`-# ${icone('cadeado')} Os dados do cliente foram apagados: passou do prazo de guarda.`)]),
			separador(),
			texto([`**Data:** <t:${segundos(e.recebidaEm)}:f>`, `**Status:** ${situacaoDa(e)}`, `**Aviso:** ${onde}`].join('\n')),
		]),
		linha(...botoesDaEncomenda(e, c, ID_ENC.mudar)),
		linha(...(c ? [botao(`${ID_ENC.reenviar}:${e.numero}`, 'Postar no canal', { emoji: icone('enviar') })] : []), voltarPara(`${ID_ENC.lista}:todas:0`)),
	);
}

// ---------- A conexão com o site ----------

function painelConexao(guild: Guild, dono: boolean, aviso?: string): Painel {
	const c = conexaoDoSite();
	const [cor, site] = situacaoDoSite(guild);
	const ultimo = ultimoItemDoSite();
	const daqui = servidorDoSite() === guild.id;
	return painel(
		container([
			texto(
				[
					`## ${icone('link')} Conexão com o site`,
					'-# O formulário manda o pedido para o Worker de pedidos (na sua conta da Cloudflare), que confere e guarda. Eu busco a cada 5 segundos, com um segredo que só nós dois sabemos, e o Worker apaga o que já guardei.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone(cor)} **Situação** · ${site}`,
					...(c ? [`${icone('globo')} **Endereço** · \`${trecho(hostDe(c.url), 100)}\`${c.origem === 'env' ? ' (do .env)' : ''}`] : []),
					...(daqui && ultimo ? [`${icone('historico')} **Último pedido** · <t:${segundos(ultimo)}:R>`] : []),
					...(c ? [] : ['-# Falta publicar o Worker novo e colar aqui o endereço e o segredo. O passo a passo está em tools/worker-pedidos/README.md.']),
					...(dono ? [] : [`-# ${SO_DONO()}`]),
				].join('\n'),
			),
		]),
		linha(
			botao(ID_ENC.conectar, c ? 'Trocar' : 'Conectar', { estilo: ButtonStyle.Primary, emoji: icone('chave'), desativado: !dono || c?.origem === 'env' }),
			botao(ID_ENC.conferir, 'Conferir agora', { emoji: icone('teste'), desativado: !c }),
			...(c && !daqui ? [botao(ID_ENC.aqui, 'Receber neste servidor', { estilo: ButtonStyle.Success, emoji: icone('entrada'), desativado: !dono })] : []),
			...(c && c.origem === 'painel' ? [botao(ID_ENC.desconectar, 'Desconectar', { estilo: ButtonStyle.Danger, emoji: icone('sem_link'), desativado: !dono })] : []),
		),
		linha(voltarPara(ID_ENC.inicio)),
	);
}

const modalConectar = () =>
	new ModalBuilder()
		.setCustomId(`${ID_ENC.modal}:conectar`)
		.setTitle('Conectar o site')
		.addLabelComponents(
			rotulo('Endereço do Worker', 'O mesmo que o formulário do site usa. Começa com https://').setTextInputComponent(campo('url', { obrigatorio: true, max: 200, dica: 'https://….workers.dev' })),
			rotulo('Segredo do bot', 'O SEGREDO_BOT que você gravou na Cloudflare. Fica cifrado e não aparece mais.').setTextInputComponent(campo('segredo', { obrigatorio: true, max: 200 })),
		);

const modalPrazo = (dias: number) =>
	new ModalBuilder()
		.setCustomId(`${ID_ENC.modal}:prazo`)
		.setTitle('Prazo dos dados')
		.addLabelComponents(
			rotulo('Dias que guardo os dados do cliente', `De ${DIAS.min} a ${DIAS.max}. Depois, apago nome, WhatsApp e descrição daqui e do canal.`).setTextInputComponent(campo('dias', { obrigatorio: true, max: 3, valor: String(dias) })),
		);

// ---------- Interações ----------

async function tratarBotao(i: Componente) {
	const { guild } = i;
	const [, acao, a, b] = i.customId.split(':');
	const inicio = (aviso?: string) => mostrar(i, painelEncomendas(i.member, aviso));
	const dono = () => ehDonoDoBot(i.client, i.user.id);
	const conexao = async (aviso?: string) => mostrar(i, painelConexao(guild, await dono(), aviso));

	switch (acao) {
		case 'inicio':
			return inicio();
		case 'canal':
			return i.isChannelSelectMenu() ? inicio(definirCanal(guild, i.values[0] ?? null)) : undefined;
		case 'ligar': {
			const d = lerEncomendas(guild.id);
			if (d.ativo) {
				mudarEncomendas(guild.id, (x) => void (x.ativo = false));
				return inicio(bom('Avisos desligados. Os pedidos novos esperam na fila do site e chegam quando você ligar de novo.'));
			}
			const problema = problemaParaAvisar(guild, d.canalId);
			if (problema) return inicio(ruim(`não liguei: ${problema}`));
			mudarEncomendas(guild.id, (x) => void (x.ativo = true));
			tentarDeNovo(guild);
			return inicio(conexaoDoSite() ? bom('Avisos ligados.') : `${icone('info')} Avisos ligados. Falta conectar o site em **Conexão com o site**.`);
		}
		case 'testar': {
			await i.deferUpdate();
			const falha = await mandarTeste(guild, i.user.id);
			return inicio(falha ? ruim(`o teste não saiu: ${falha}`) : bom(`Mandei o teste em <#${lerEncomendas(guild.id).canalId}>.`));
		}
		case 'lista':
			return mostrar(i, painelLista(guild, lerFiltro(a), Number(b)));
		case 'filtro':
			return i.isStringSelectMenu() ? mostrar(i, painelLista(guild, lerFiltro(i.values[0]), 0)) : undefined;
		case 'abrir':
			return i.isStringSelectMenu() ? mostrar(i, painelEncomenda(guild, Number(i.values[0]))) : undefined;
		case 'mudar': {
			if (!ehSituacao(b ?? '')) return;
			await i.deferUpdate();
			const r = await mudarSituacao(guild, i.user.id, Number(a), b as Situacao);
			const aviso = r === 'sumiu' ? undefined : r === 'igual' ? `${icone('info')} Ela já está assim.` : r === 'mudou' ? ruim(jaMudou(guild, Number(a))) : r.falha ? ruim(`mudei a situação, mas não atualizei o aviso no canal: ${r.falha}`) : bom(`${NOME_DA_SITUACAO[b as Situacao]}.`);
			return mostrar(i, painelEncomenda(guild, Number(a), aviso));
		}
		case 'reenviar': {
			await i.deferUpdate();
			const falha = await repostar(guild, Number(a));
			return mostrar(i, painelEncomenda(guild, Number(a), falha ? ruim(falha) : bom('Postei no canal.')));
		}
		case 'prazo':
			return i.showModal(modalPrazo(lerEncomendas(guild.id).dias));
		case 'conexao':
			return conexao();
		case 'conferir': {
			const c = conexaoDoSite();
			if (!c) return conexao();
			await i.deferUpdate();
			const falha = await testarConexaoDoSite(c);
			// Já que conferi, trago o que estiver esperando
			if (!falha && servidorDoSite() === guild.id && lerEncomendas(guild.id).ativo) await lerFila(i.client);
			return conexao(falha ? ruim(falha) : bom('O Worker do site respondeu e aceitou o segredo.'));
		}
		case 'conectar':
			return (await dono()) ? i.showModal(modalConectar()) : conexao(SO_DONO());
		case 'aqui':
			if (!(await dono())) return conexao(SO_DONO());
			receberNesteServidor(guild.id);
			void registrarEvento(guild, 'encomendas.conexao', { por: i.user.id, linhas: [['O que mudou', 'os pedidos do site passaram a chegar neste servidor']] });
			return conexao(bom('Os pedidos do site chegam neste servidor.'));
		case 'desconectar':
			if (!(await dono())) return conexao(SO_DONO());
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Desconectar o site?',
					emoji: icone('sem_link'),
					emojiVoltar: icone('voltar'),
					linhas: ['Paro de receber os pedidos novos. Eles ficam na fila do Worker por até 30 dias, e as encomendas que já chegaram continuam aqui.'],
					sim: { id: ID_ENC.desconectarSim, rotulo: 'Desconectar', emoji: icone('sem_link') },
					nao: { id: ID_ENC.conexao },
					cor: COR_ATENCAO,
				}),
			);
		case 'desconectarsim':
			if (!(await dono())) return conexao(SO_DONO());
			salvarConexaoDoSite(null, null);
			void registrarEvento(guild, 'encomendas.conexao', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [['O que mudou', 'o site foi desconectado']] });
			return conexao(bom('Site desconectado.'));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	switch (i.customId.split(':')[2]) {
		case 'prazo': {
			const dias = lerInteiro(i.fields.getTextInputValue('dias'), DIAS.min, DIAS.max);
			if (dias === null) return mostrar(i, painelEncomendas(i.member, ruim(`o prazo precisa ser um número de ${DIAS.min} a ${DIAS.max}`)));
			mudarEncomendas(guild.id, (d) => void (d.dias = dias));
			await i.deferUpdate();
			await limparEncomendas(guild);
			return mostrar(i, painelEncomendas(i.member, bom(`Os dados dos clientes são apagados depois de ${plural(dias, 'dia', 'dias')}.`)));
		}
		case 'conectar': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelConexao(guild, false, SO_DONO()));
			const url = i.fields.getTextInputValue('url').trim().replace(/\/+$/, '');
			const segredo = i.fields.getTextInputValue('segredo').trim();
			if (!enderecoValido(url)) return mostrar(i, painelConexao(guild, true, ruim('o endereço precisa começar com https://, sem nada depois do domínio')));
			if (segredo.length < 32 || /\s/.test(segredo)) return mostrar(i, painelConexao(guild, true, ruim('o segredo precisa ter pelo menos 32 caracteres, sem espaços')));
			await i.deferUpdate();
			const falha = await testarConexaoDoSite({ url, segredo });
			if (falha) return mostrar(i, painelConexao(guild, true, ruim(`não salvei: ${falha}`)));
			salvarConexaoDoSite({ url, segredo }, guild.id);
			void registrarEvento(guild, 'encomendas.conexao', { por: i.user.id, cor: COR_DO_LOG.bom, linhas: [['O que mudou', 'o site foi conectado'], ['Endereço', escrito(hostDe(url), 100)]] });
			const { ativo } = lerEncomendas(guild.id);
			if (ativo) await lerFila(i.client);
			return mostrar(i, painelConexao(guild, true, bom(`Site conectado: os pedidos chegam neste servidor.${ativo ? '' : ' Agora escolha o canal e ligue os avisos.'}`)));
		}
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('enc:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarBotao(i);
	return true;
}
