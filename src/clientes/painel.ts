import { ButtonStyle, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { lerConfig } from '../identificacao/dados';
import { ID_IDC } from '../identificacao/ids';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { verTickets } from '../tickets/dados';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { COR_ATENCAO, botao, campo, container, lerInteiro, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { ErroDoSite, clientesNaMemoria, esquecerClientes, falhaDoSite, testarConexao } from './api';
import { LIMITES, SEM_API, chaveNoEnv, conexao, integracaoAqui, lerEndereco, lerIntegracao, lerPagina, mudarIntegracao, salvarConexao, urlNoEnv, type SemApi } from './dados';
import { ID_RDN } from './ids';

/** Integração com a Rei dos Nitros (/painel → Configurações → Rei dos Nitros): a API de clientes do site. */

const SO_DONO = () => `${icone('cadeado')} Só o dono do bot conecta e liga a integração: ela dá acesso aos dados dos clientes da loja.`;
const NOME_DO_SEM_API: Record<SemApi, string> = { email: 'usa a última consulta ou o e-mail da compra', equipe: 'segue direto com a equipe' };

/** O que falta para reconhecer os clientes nos tickets (vazio = pronto). */
export function oQueFalta(guildId: string): string[] {
	const opcoes = (verTickets(guildId)?.paineis ?? []).some((p) => p.opcoes.some((o) => o.compras));
	return [
		...(conexao() ? [] : ['a URL da API e a credencial, em **Conexão**']),
		...(lerIntegracao().paginaDeConexao ? [] : ['a página do site em que o cliente conecta o Discord, em **Conexão** (sem ela, o cartão não mostra o botão **Conectar Discord**)']),
		...(lerConfig(guildId).ativo ? [] : ['ligar o **Sistema de Compras**, que mostra as compras no ticket']),
		...(opcoes ? [] : ['ligar **Identificação da compra** em Tickets → painel → opção']),
	];
}

export function resumoDaIntegracao(guildId: string): string {
	const d = lerIntegracao();
	if (d.ativo && d.guildId && d.guildId !== guildId) return 'usada em outro servidor';
	if (!integracaoAqui(guildId)) return conexao() ? 'desligada' : 'não conectada';
	return falhaDoSite() ? 'ligada, mas a API falhou' : oQueFalta(guildId).length ? 'ligada, mas falta configurar' : 'ligada';
}

export function painelIntegracao(member: GuildMember, dono: boolean, aviso?: string): Painel {
	const { guild } = member;
	const d = lerIntegracao();
	const c = conexao();
	const ligada = integracaoAqui(guild.id);
	const noutro = d.ativo && !!d.guildId && d.guildId !== guild.id;
	const falta = noutro ? [] : oQueFalta(guild.id);
	const falha = ligada ? falhaDoSite() : null;
	const daqui = !noutro;
	return painel(
		container([
			texto([`## ${icone('verificado')} INTEGRAÇÃO COM A REI DOS NITROS`, '-# Quem ligou o Discord à conta do site é reconhecido ao abrir o ticket e já vê as compras dele, sem informar e-mail nem código.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(ligada ? (falta.length || falha ? 'aviso' : 'ligar') : 'pausar')} **Integração** · ${ligada ? 'ligada' : noutro ? 'ligada em outro servidor: os dados dos clientes não aparecem aqui' : 'desligada'}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					`${icone(c ? 'cor_verde' : 'cor_vermelho')} **API do site** · ${c && daqui ? `\`${c.url.replace('https://', '')}\` · credencial ${c.origem === 'env' ? 'do arquivo .env' : 'guardada cifrada'}` : c ? 'conectada' : 'não conectada'}`,
					...(d.paginaDeConexao && daqui ? [`${icone('link')} **Página de conexão** · ${trecho(d.paginaDeConexao, 150)}`] : []),
					...(falha ? [`${icone('aviso')} **Última falha** <t:${segundos(falha.em)}:R> · ${trecho(falha.motivo, 250)}`] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('cronometro')} **Cache** · ${plural(d.cache, 'minuto', 'minutos')}${ligada ? ` · ${plural(clientesNaMemoria(), 'cliente', 'clientes')} na memória` : ''}\n-# O status de uma compra é sempre conferido na hora em que ela é aberta.`,
					`${icone('ampulheta')} **Espera e tentativas** · até ${plural(d.espera, 'segundo', 'segundos')}, ${plural(d.tentativas, 'tentativa', 'tentativas')}`,
					`${icone('aviso')} **Com a API fora do ar** · ${NOME_DO_SEM_API[d.semApi]}\n-# O ticket abre de qualquer jeito.`,
				].join('\n'),
			),
		]),
		linha(
			lista(
				ID_RDN.semApi,
				opcao('email', 'Usar a última consulta ou o e-mail da compra', { emoji: icone('email'), descricao: 'O cliente ainda consegue mostrar a compra', padrao: d.semApi === 'email' }),
				opcao('equipe', 'Seguir direto com a equipe', { emoji: icone('suporte'), descricao: 'O bot não pergunta nada sobre a compra', padrao: d.semApi === 'equipe' }),
			)
				.setPlaceholder('Quando a API estiver fora do ar')
				.setDisabled(!daqui),
		),
		linha(
			botao(ID_RDN.ligar, ligada ? 'Desligar' : 'Ligar', { estilo: ligada ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(ligada ? 'pausar' : 'ligar'), desativado: !dono || noutro }),
			botao(ID_RDN.conexao, 'Conexão', { emoji: icone('chave'), desativado: !dono || noutro }),
			botao(ID_RDN.testar, 'Testar', { emoji: icone('teste'), desativado: !c || noutro }),
			botao(ID_RDN.ajustes, 'Cache e espera', { emoji: icone('cronometro'), desativado: noutro }),
			botao(ID_RDN.limpar, 'Limpar o cache', { emoji: icone('repetir'), desativado: !ligada }),
		),
		linha(
			...(d.url || d.chave || d.paginaDeConexao ? [botao(ID_RDN.desconectar, 'Desconectar', { estilo: ButtonStyle.Danger, emoji: icone('sem_link'), desativado: !dono || noutro })] : []),
			botao(`${ID_LOG.ver}:clientes`, 'Canal de registros', { emoji: icone('logs') }),
			botao(ID_IDC.inicio, 'Sistema de Compras', { emoji: icone('carrinho') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

function modalConexao() {
	const d = lerIntegracao();
	const url = conexao()?.url ?? d.url;
	return new ModalBuilder()
		.setCustomId(`${ID_RDN.modal}:conexao`)
		.setTitle('Conexão com o site')
		.addLabelComponents(
			rotulo('URL da API', urlNoEnv() ? 'Vale a do arquivo .env (RDN_API_URL).' : 'O endereço do site, com https:// e sem /api no fim.').setTextInputComponent(campo('url', { obrigatorio: !urlNoEnv(), max: 200, dica: 'https://seusite.com.br', valor: url ?? undefined })),
			rotulo('Credencial de integração', chaveNoEnv() ? 'Vale a do arquivo .env (RDN_API_KEY).' : d.chave ? 'Vazio mantém a guardada. Fica cifrada e não aparece mais.' : 'Fica cifrada e não aparece mais.').setTextInputComponent(campo('chave', { obrigatorio: !chaveNoEnv() && !d.chave, max: 500 })),
			rotulo('Página "Conectar Discord"', 'A página oficial do site em que o cliente liga o Discord à conta.').setTextInputComponent(campo('pagina', { max: 400, dica: 'https://seusite.com.br/…', valor: d.paginaDeConexao ?? undefined })),
		);
}
function modalAjustes() {
	const d = lerIntegracao();
	const de = ([a, b]: readonly [number, number] | readonly number[]) => `De ${a} a ${b}.`;
	return new ModalBuilder()
		.setCustomId(`${ID_RDN.modal}:ajustes`)
		.setTitle('Cache e espera')
		.addLabelComponents(
			rotulo('Cache (minutos)', `${de(LIMITES.cache)} Por quanto tempo reaproveito uma consulta.`).setTextInputComponent(campo('cache', { obrigatorio: true, max: 2, valor: String(d.cache) })),
			rotulo('Espera por resposta (segundos)', de(LIMITES.espera)).setTextInputComponent(campo('espera', { obrigatorio: true, max: 2, valor: String(d.espera) })),
			rotulo('Tentativas', `${de(LIMITES.tentativas)} Só repito quando o site não responde.`).setTextInputComponent(campo('tentativas', { obrigatorio: true, max: 1, valor: String(d.tentativas) })),
		);
}

const registrarMudanca = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'clientes.conexao', { por, cor, linhas: [['O que mudou', oQue]] });

async function testar(discordId: string): Promise<string> {
	const c = conexao();
	if (!c) return ruim('falta a URL da API ou a credencial');
	try {
		const r = await testarConexao(c, discordId);
		return bom(`O site respondeu e aceitou a credencial. ${r === 'com conta' ? 'O seu Discord está ligado a uma conta.' : 'O site não achou uma conta ligada ao seu Discord. Se você já conectou, confira no site se o Discord ID é o mesmo.'}`);
	} catch (e) {
		return ruim(`o teste não passou: ${e instanceof ErroDoSite ? e.message : 'erro inesperado'}`);
	}
}

async function tratarBotao(i: Componente) {
	const { guild } = i;
	const dono = await ehDonoDoBot(i.client, i.user.id);
	const inicio = (aviso?: string) => mostrar(i, painelIntegracao(i.member, dono, aviso));
	const d = lerIntegracao();
	if (i.customId !== ID_RDN.inicio && d.ativo && d.guildId && d.guildId !== guild.id) return inicio(ruim('a integração está ligada em outro servidor'));
	switch (i.customId) {
		case ID_RDN.inicio:
			return inicio();
		case ID_RDN.ligar: {
			if (!dono) return inicio(SO_DONO());
			const ligada = integracaoAqui(guild.id);
			if (!ligada && !conexao()) return inicio(ruim('falta a URL da API ou a credencial: abra **Conexão**'));
			mudarIntegracao((x) => {
				x.ativo = !ligada;
				x.guildId = guild.id;
			});
			esquecerClientes();
			registrarMudanca(guild, i.user.id, ligada ? 'integração desligada' : 'integração ligada', ligada ? COR_DO_LOG.atencao : COR_DO_LOG.bom);
			return inicio(bom(ligada ? 'Integração desligada: os tickets voltam a identificar pelo e-mail.' : 'Integração ligada: quem conectou o Discord no site é reconhecido nos tickets.'));
		}
		case ID_RDN.conexao:
			return dono ? i.showModal(modalConexao()) : inicio(SO_DONO());
		case ID_RDN.ajustes:
			return i.showModal(modalAjustes());
		case ID_RDN.semApi: {
			const v = i.isStringSelectMenu() ? (i.values[0] as SemApi) : undefined;
			if (!v || !SEM_API.includes(v)) return;
			mudarIntegracao((x) => void (x.semApi = v));
			registrarMudanca(guild, i.user.id, `com a API fora do ar: ${NOME_DO_SEM_API[v]}`);
			return inicio(bom('Salvo.'));
		}
		case ID_RDN.testar:
			await i.deferUpdate();
			return inicio(await testar(i.user.id));
		case ID_RDN.limpar:
			esquecerClientes();
			return inicio(bom('Cache limpo: a próxima consulta vai direto ao site.'));
		case ID_RDN.desconectar:
			if (!dono) return inicio(SO_DONO());
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Desconectar a API do site?',
					emoji: icone('sem_link'),
					emojiVoltar: icone('voltar'),
					linhas: ['Apago a URL, a credencial e a página guardadas, e a integração desliga. Os tickets voltam a identificar pelo e-mail.', ...(chaveNoEnv() ? ['-# A credencial do arquivo .env continua lá: apague **RDN_API_KEY** na hospedagem.'] : [])],
					sim: { id: ID_RDN.desconectarSim, rotulo: 'Desconectar', emoji: icone('sem_link') },
					nao: { id: ID_RDN.inicio },
					cor: COR_ATENCAO,
				}),
			);
		case ID_RDN.desconectarSim:
			if (!dono) return inicio(SO_DONO());
			salvarConexao(null, guild.id);
			esquecerClientes();
			registrarMudanca(guild, i.user.id, 'API do site desconectada', COR_DO_LOG.atencao);
			return inicio(bom('API do site desconectada.'));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	const dono = await ehDonoDoBot(i.client, i.user.id);
	const valor = (id: string) => i.fields.getTextInputValue(id).trim();
	const inicio = (aviso: string) => mostrar(i, painelIntegracao(i.member, dono, aviso));
	const d = lerIntegracao();
	if (d.ativo && d.guildId && d.guildId !== guild.id) return inicio(ruim('a integração está ligada em outro servidor'));
	if (i.customId === `${ID_RDN.modal}:ajustes`) {
		const [cache, espera, tentativas] = (['cache', 'espera', 'tentativas'] as const).map((k) => lerInteiro(valor(k), LIMITES[k][0], LIMITES[k][1]));
		if (cache === null || espera === null || tentativas === null) return inicio(ruim(`não salvei: o cache vai de ${LIMITES.cache.join(' a ')} minutos, a espera de ${LIMITES.espera.join(' a ')} segundos e as tentativas de ${LIMITES.tentativas.join(' a ')}`));
		mudarIntegracao((x) => Object.assign(x, { cache, espera, tentativas }));
		registrarMudanca(guild, i.user.id, `cache de ${cache} min, espera de ${espera} s, ${tentativas} tentativa(s)`);
		return inicio(bom('Salvo.'));
	}
	if (i.customId !== `${ID_RDN.modal}:conexao`) return;
	if (!dono) return inicio(SO_DONO());
	const url = lerEndereco(valor('url')) ?? (urlNoEnv() ? conexao()?.url : null);
	const chave = valor('chave') || null;
	const pagina = valor('pagina');
	if (!url) return inicio(ruim('não salvei: a URL da API precisa começar com https:// e ser só o endereço do site'));
	if (chave && !/^[\x21-\x7e]{8,500}$/.test(chave)) return inicio(ruim('não salvei: essa credencial não parece certa. Copie ela inteira, sem espaços'));
	if (!chave && !chaveNoEnv() && !d.chave) return inicio(ruim('não salvei: falta a credencial'));
	// A credencial guardada nunca vai para um endereço diferente do que ela foi criada
	if (!chave && !chaveNoEnv() && d.url && lerEndereco(d.url) !== url) return inicio(ruim('não salvei: ao trocar a URL, cole a credencial de novo'));
	if (pagina && !lerPagina(pagina)) return inicio(ruim('não salvei: a página de conexão precisa ser um endereço https:// completo'));
	await i.deferUpdate();
	salvarConexao({ url, chave, pagina: lerPagina(pagina) }, guild.id);
	esquecerClientes();
	registrarMudanca(guild, i.user.id, `conexão salva (${new URL(url).host})${chave ? ', com uma credencial nova' : ''}`, COR_DO_LOG.bom);
	return inicio(`${bom('Conexão salva.')}\n${await testar(i.user.id)}`);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('rdn:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarBotao(i));
	return true;
}
