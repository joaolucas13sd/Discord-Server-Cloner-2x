import { ButtonStyle, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_ENC } from '../encomendas/ids';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { buscarCatalogo, lojaConfigurada } from '../loja/ereemby';
import { itensDaLoja, temEstoque } from '../loja/itens';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { ErroDaFila, conexaoDoSite, servidorDoSite } from '../site/fila';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, caber, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, botaoLink, campo, container, encurtar, lerInteiro, linha, lista, mostrar, opcao, painel, rotulo, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { LIMITES, PADRAO_DA_MENSAGEM, contar, lerRestock, mudarRestock, verFila, type EstadoDoEvento, type EventoDeRestock } from './dados';
import { falhaDoRestock, recomecar, rodadaDoRestock, tentarDeNovo } from './envio';
import { itensAcompanhados } from './estoque';
import { ID_RST } from './ids';
import { VARIAVEIS, dmDeRestock } from './mensagem';
import { buscarFicha, buscarResumo, criarLinkDoPainel, resumoGuardado, type FichaDoItem, type ItemDaEspera, type Prioridade, type ResumoDaEspera } from './site';

/** Notificações de restock e Lista de espera (/painel → Configurações → Restock). Os números vêm do banco do site. */

const PRIORIDADE: Record<Prioridade, string> = { alta: '🔴 Alta', media: '🟡 Média', baixa: '🟢 Baixa' };
const SENTIDO = { subindo: '↑ subindo', caindo: '↓ caindo', estavel: '→ estável' } as const;
const ESTADO: Record<EstadoDoEvento, string> = { buscar: 'buscando os clientes', enviando: 'enviando', feito: 'concluída', vencido: 'sem aviso', recusado: 'recusada' };
const POR_PAGINA = 10;

/** O que falta para funcionar (vazio = pronto). */
export function oQueFaltaNoRestock(guildId: string): string[] {
	return [
		...(conexaoDoSite() ? [] : ['conectar o site, em **Encomendas** → **Conexão com o site** (é a mesma conexão)']),
		...(conexaoDoSite() && servidorDoSite() !== guildId ? ['receber o que vem do site neste servidor, em **Encomendas** → **Conexão com o site**'] : []),
		...(lojaConfigurada() ? [] : ['conectar a loja da Ereemby']),
	];
}

export function resumoDoRestock(guildId: string): string {
	if (!lerRestock(guildId).ativo) return 'desligadas (falta a parte do site)';
	if (oQueFaltaNoRestock(guildId).length) return 'ligadas, mas falta configurar';
	return falhaDoRestock() ? 'ligadas, mas com problema' : 'ligadas';
}

const quando = (em: number) => `<t:${segundos(em)}:R>`;
const estoqueEmTexto = (i: Pick<ItemDaEspera, 'estoque' | 'disponivel'>) => (i.disponivel ? (i.estoque === null ? 'em estoque' : `${i.estoque.toLocaleString('pt-BR')} em estoque`) : 'esgotado');
const MEDALHAS = ['🥇', '🥈', '🥉'];

function numerosDaFila() {
	const n = { enviada: 0, falhou: 0, pendente: 0 };
	for (const e of verFila()) {
		const c = contar(e);
		n.enviada += c.enviada;
		n.falhou += c.falhou;
		n.pendente += c.pendente;
	}
	return n;
}
const doEvento = (e: Readonly<EventoDeRestock>) => {
	const n = contar(e);
	const partes = [`${n.enviada} enviadas`, n.falhou && `${n.falhou} com falha`, n.pendente && `${n.pendente} pendentes`].filter(Boolean);
	return `**${trecho(e.nome, 70)}** · ${quando(e.em)}\n-# ${ESTADO[e.estado]}${e.entregas.length || e.numeros ? ` · ${partes.join(', ')}` : e.motivo ? ` · ${trecho(e.motivo, 120)}` : ''}`;
};

export function painelRestock(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cfg = lerRestock(guild.id);
	const falta = oQueFaltaNoRestock(guild.id);
	const falha = cfg.ativo ? falhaDoRestock() : null;
	const r = resumoGuardado();
	const fila = numerosDaFila();
	const eventos = verFila().slice(-3).reverse();
	const pronto = !falta.length;
	return painel(
		container([
			texto([`## ${icone('reestoque')} NOTIFICAÇÕES DE RESTOCK`, '-# Quem pediu o aviso no site recebe uma DM quando o produto volta ao estoque.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!cfg.ativo ? 'pausar' : falta.length || falha ? 'aviso' : 'ligar')} **Notificações** · ${cfg.ativo ? 'ligadas' : 'desligadas'}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(falha ? [`-# ${icone('aviso')} ${trecho(falha.motivo, 250)} · ${quando(falha.em)}`] : []),
					...(cfg.ativo && pronto ? [`${icone('estoque')} **Produtos monitorados** · ${itensAcompanhados().toLocaleString('pt-BR')}`] : []),
				].join('\n'),
			),
			separador(),
			texto(
				r
					? [
							`${icone('usuarios')} **Clientes aguardando** · ${r.esperando.toLocaleString('pt-BR')} em ${plural(r.produtos, 'produto', 'produtos')}`,
							`${icone('sucesso')} **Notificações enviadas** · ${r.enviadas.toLocaleString('pt-BR')}`,
							`${icone('aviso')} **Falhas no envio** · ${r.falhas.toLocaleString('pt-BR')}`,
							`${icone('ampulheta')} **Na fila agora** · ${fila.pendente.toLocaleString('pt-BR')}`,
							`-# Contado ${quando(r.em)}`,
						].join('\n')
					: `${icone('ampulheta')} **Na fila agora** · ${fila.pendente.toLocaleString('pt-BR')}\n-# Toque em **Atualizar** para buscar os números do site.`,
			),
			...(r?.ranking.length ? [separador(), texto(`### Mais procurados\n${r.ranking.slice(0, 3).map((i, n) => `${MEDALHAS[n]} **${trecho(i.nome, 70)}** · ${plural(i.espera, 'cliente', 'clientes')}`).join('\n')}`)] : []),
			...(eventos.length ? [separador(), texto(`### Últimas reposições\n${eventos.map(doEvento).join('\n')}`)] : []),
		]),
		linha(
			botao(ID_RST.ligar, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(ID_RST.espera, 'Lista de espera', { estilo: ButtonStyle.Primary, emoji: icone('painel'), desativado: !pronto }),
			botao(ID_RST.eventos, 'Reposições', { emoji: icone('reestoque'), desativado: !verFila().length }),
			botao(ID_RST.mensagem, 'Mensagem', { emoji: icone('email') }),
			botao(ID_RST.envio, 'Envio', { emoji: icone('cronometro') }),
		),
		linha(
			botao(ID_RST.atualizar, 'Atualizar', { emoji: icone('repetir'), desativado: !pronto }),
			botao(`${ID_LOG.ver}:restock`, 'Canal de registros', { emoji: icone('logs') }),
			...(podeUsar(member, 'encomendas') ? [botao(ID_ENC.conexao, 'Conexão com o site', { emoji: icone('link') })] : []),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Reposições ----------

function painelEventos(aviso?: string): Painel {
	const eventos = verFila().slice(-10).reverse();
	return painel(
		container([texto([`## ${icone('reestoque')} Reposições`, '-# As últimas que chegaram com alguém esperando.', ...(aviso ? [aviso] : [])].join('\n')), separador(), texto(eventos.map(doEvento).join('\n') || 'Nenhuma reposição chegou ainda.')]),
		...(eventos.length ? [linha(lista(ID_RST.abrirEvento, ...eventos.map((e) => opcao(e.id, encurtar(e.nome, 100), { descricao: ESTADO[e.estado] }))).setPlaceholder('Ver uma reposição'))] : []),
		linha(voltarPara(ID_RST.inicio)),
	);
}

function painelEvento(id: string, aviso?: string): Painel {
	const e = verFila().find((x) => x.id === id);
	if (!e) return painelEventos(ruim('essa reposição não está mais na fila'));
	const n = contar(e);
	const motivos = new Map<string, number>();
	for (const x of e.entregas) if (x.estado === 'falhou') motivos.set(x.motivo ?? 'erro', (motivos.get(x.motivo ?? 'erro') ?? 0) + 1);
	const daPraRepetir = e.estado === 'recusado' || e.entregas.some((x) => x.estado === 'falhou' && !x.sumiu);
	return painel(
		container([
			texto([`## ${icone('reestoque')} ${trecho(e.nome, 150)}`, `-# Reposto <t:${segundos(e.em)}:f> · ${e.quantidade === null ? 'sem limite de estoque' : plural(e.quantidade, 'unidade', 'unidades')} · ${ESTADO[e.estado]}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('usuarios')} **Aguardavam** · ${e.interessados}`,
					`${icone('sucesso')} **Enviadas** · ${n.enviada}`,
					`${icone('aviso')} **Falharam** · ${n.falhou}`,
					`${icone('ampulheta')} **Pendentes** · ${n.pendente}`,
					...(n.cancelada ? [`${icone('fechar')} **Cancelaram antes** · ${n.cancelada}`] : []),
					...(e.repetidos ? [`${icone('repetir')} **Repetições ignoradas** · ${e.repetidos}`] : []),
					...(e.motivo ? [`${icone('info')} ${trecho(e.motivo, 300)}`] : []),
				].join('\n'),
			),
			...(motivos.size ? [separador(), texto(`### Por que falharam\n${caber([...motivos].map(([m, q]) => `• ${trecho(m, 200)} · ${q}`), 1500).join('\n')}`)] : []),
		]),
		linha(botao(`${ID_RST.denovo}:${e.id}`, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('repetir'), desativado: !daPraRepetir }), botao(`${ID_RST.evento}:${e.id}`, 'Atualizar', { emoji: icone('repetir') }), voltarPara(ID_RST.eventos)),
	);
}

// ---------- Lista de espera ----------

function painelEspera(r: ResumoDaEspera | null, aviso?: string): Painel {
	const lugar = (n: number) => MEDALHAS[n] ?? `**${n + 1}.**`;
	const corpo = !r
		? '-# Não consegui buscar os números agora.'
		: r.ranking.length
			? r.ranking
					.slice(0, POR_PAGINA)
					.map((i, n) => `${lugar(n)} **${trecho(i.nome, 80)}** · ${plural(i.espera, 'cliente', 'clientes')}\n-# ${i.prioridade ? `Prioridade ${PRIORIDADE[i.prioridade]}` : estoqueEmTexto(i)}${i.sentido ? ` · ${SENTIDO[i.sentido]}` : ''}`)
					.join('\n')
			: 'Ninguém está esperando por um produto agora.';
	return painel(
		container([
			texto(
				[
					`## ${icone('painel')} LISTA DE ESPERA`,
					...(r ? [`${plural(r.esperando, 'pedido', 'pedidos')} de ${plural(r.pessoas, 'cliente', 'clientes')} · prioridade 🔴 ${r.prioridades.alta} · 🟡 ${r.prioridades.media} · 🟢 ${r.prioridades.baixa}`] : []),
					'-# A tabela completa, os filtros, os gráficos e os critérios da prioridade ficam no painel do navegador.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(corpo),
		]),
		...(r?.ranking.length ? [linha(lista(ID_RST.abrirItem, ...r.ranking.slice(0, 25).map((i) => opcao(i.id, encurtar(i.nome, 100), { descricao: plural(i.espera, 'cliente esperando', 'clientes esperando') }))).setPlaceholder('Ver um produto e quem espera por ele'))] : []),
		linha(botao(ID_RST.navegador, 'Abrir no navegador', { estilo: ButtonStyle.Primary, emoji: icone('globo') }), botao(ID_RST.espera, 'Atualizar', { emoji: icone('repetir') }), voltarPara(ID_RST.inicio)),
	);
}

function painelItem(f: FichaDoItem, pagina: number): Painel {
	const { item: i } = f;
	const paginas = Math.max(1, Math.ceil(i.espera / POR_PAGINA));
	return painel(
		container([
			texto(`## ${trecho(i.nome, 150)}\n-# ${trecho(i.categoria ?? 'Sem categoria', 80)} · ${estoqueEmTexto(i)}${!i.disponivel && i.esgotadoEm ? ` ${quando(i.esgotadoEm)}` : ''}`),
			separador(),
			texto(
				[
					`${icone('usuarios')} **Esperando** · ${i.espera} (${plural(i.total, 'pedido', 'pedidos')} no total)`,
					`${icone('sucesso')} **Avisos enviados** · ${i.enviadas} · com falha: ${i.falhas}`,
					`${icone('reestoque')} **Reposições** · ${i.reposicoes}`,
					`${icone('estrela')} **Prioridade** · ${i.prioridade ? PRIORIDADE[i.prioridade] : 'não se aplica'}\n-# ${trecho(i.motivo, 250)}`,
					`${icone('grafico')} **Tendência** · ${i.sentido ? SENTIDO[i.sentido] : 'sem dados suficientes'}\n-# ${trecho(i.tendencia, 200)}`,
				].join('\n'),
			),
			separador(),
			texto(`### Clientes esperando\n${f.interessados.map((x) => `• <@${x.pessoa}> · \`${x.pessoa}\` · pediu ${quando(x.em)}${x.falhou ? `\n-# O último aviso falhou: ${trecho(x.falhou, 120)}` : ''}`).join('\n') || 'Ninguém nesta página.'}`),
			...(f.eventos.length ? [separador(), texto(`### Últimas reposições\n${f.eventos.map((e) => `• <t:${segundos(e.em)}:d> · ${e.quantidade === null ? 'sem limite' : plural(e.quantidade, 'unidade', 'unidades')} · ${plural(e.enviadas, 'aviso enviado', 'avisos enviados')}, ${plural(e.falhas, 'falha', 'falhas')}`).join('\n')}`)] : []),
		]),
		linha(
			botao(`${ID_RST.item}:${i.id}:${pagina - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: pagina <= 0 }),
			botao(`${ID_RST.item}:${i.id}:${pagina + 1}`, `Próxima (${pagina + 1}/${paginas})`, { emoji: icone('seta_direita'), desativado: pagina + 1 >= paginas }),
			voltarPara(ID_RST.espera),
		),
	);
}

// ---------- Mensagem e envio ----------

function painelMensagem(guild: Guild, aviso?: string): Painel {
	const c = lerRestock(guild.id);
	return painel(
		container([
			texto([`## ${icone('email')} Mensagem do aviso`, `-# Você pode usar ${VARIAVEIS.map((v) => `\`${v}\``).join(', ')}.`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`**Título**\n${trecho(c.titulo, 150)}`),
			texto(`**Texto**\n${c.texto.replace(/^/gm, '> ')}`),
			texto(`**Botão** · ${trecho(c.botao, 80)}, com o link do produto\n**Imagem do produto** · ${c.imagens ? 'ligada' : 'desligada'}\n-# A disponibilidade e a quantidade entram sozinhas, embaixo do texto.`),
		]),
		linha(
			botao(ID_RST.editar, 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(ID_RST.imagem, c.imagens ? 'Tirar a imagem' : 'Mostrar a imagem', { emoji: icone('imagem') }),
			botao(ID_RST.testar, 'Testar na minha DM', { emoji: icone('teste') }),
			botao(ID_RST.padrao, 'Voltar ao padrão', { emoji: icone('repetir') }),
			voltarPara(ID_RST.inicio),
		),
	);
}

const modalMensagem = (guildId: string) => {
	const c = lerRestock(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_RST.modal}:mensagem`)
		.setTitle('Mensagem do aviso')
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { obrigatorio: true, max: 150, valor: c.titulo })),
			rotulo('Texto', 'Variáveis: {SAUDACAO}, {USUARIO}, {NOME_DO_PRODUTO} e {QUANTIDADE}.').setTextInputComponent(campo('texto', { obrigatorio: true, max: 1500, longo: true, valor: c.texto })),
			rotulo('Texto do botão').setTextInputComponent(campo('botao', { obrigatorio: true, max: 60, valor: c.botao })),
		);
};
const modalEnvio = (guildId: string) => {
	const c = lerRestock(guildId);
	const de = ([a, b]: readonly [number, number] | readonly number[]) => `De ${a} a ${b}.`;
	return new ModalBuilder()
		.setCustomId(`${ID_RST.modal}:envio`)
		.setTitle('Envio dos avisos')
		.addLabelComponents(
			rotulo('Tentativas por cliente', `${de(LIMITES.tentativas)} Só repito quando o Discord falha.`).setTextInputComponent(campo('tentativas', { obrigatorio: true, max: 2, valor: String(c.tentativas) })),
			rotulo('Intervalo entre tentativas (minutos)', `${de(LIMITES.intervalo)} Dobra a cada tentativa.`).setTextInputComponent(campo('intervalo', { obrigatorio: true, max: 3, valor: String(c.intervalo) })),
			rotulo('Pausa entre uma DM e outra (segundos)', `${de(LIMITES.pausa)} Evita o bloqueio por spam do Discord.`).setTextInputComponent(campo('pausa', { obrigatorio: true, max: 2, valor: String(c.pausa) })),
			rotulo('Validade da reposição (horas)', `${de(LIMITES.validade)} Depois disso, não aviso mais.`).setTextInputComponent(campo('validade', { obrigatorio: true, max: 2, valor: String(c.validade) })),
			rotulo('Outros sites aceitos nos links', 'O da loja já vale. Separe por vírgula: loja2.com.br').setTextInputComponent(campo('dominios', { max: 300, valor: c.dominios.join(', ') })),
		);
};

/** "loja.com.br, https://outra.com/x" → os endereços; null se algum não serve. */
function lerDominios(t: string): string[] | null {
	const partes = t.split(/[\s,;]+/).filter(Boolean).map((x) => x.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''));
	return partes.length <= 5 && partes.every((x) => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(x)) ? [...new Set(partes)] : null;
}

/** Manda a DM para quem está mexendo no painel, com um produto de verdade da loja. */
async function testar(i: Interacao): Promise<string> {
	try {
		const itens = itensDaLoja(await buscarCatalogo());
		const item = itens.find((x) => temEstoque(x) && x.imagem) ?? itens.find(temEstoque) ?? itens[0];
		if (!item) return ruim('a loja não tem nenhum produto para mostrar no teste');
		const m = dmDeRestock(lerRestock(i.guildId), { nome: item.nome, imagem: item.imagem, link: item.url, quantidade: item.qtd }, i.user, await dadosDaLoja(), { teste: true });
		let simples = false;
		await comVersaoSimples(m.completa, () => ((simples = true), m.simples()), (x) => i.user.send(x));
		return bom(`Mandei na sua DM um teste com **${trecho(item.nome, 80)}**.${simples ? ' O Discord recusou a imagem, e foi a versão simples.' : ''}`);
	} catch (e) {
		return ruim(naoRecebeDm(e) ? 'não consegui: a sua DM está fechada para mim' : `o teste não saiu: ${explicarErro(e)}`);
	}
}

const motivoDe = (e: unknown) => (e instanceof ErroDaFila ? e.message : explicarErro(e));
const registrarMudanca = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'restock.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

async function tratarComponenteDaqui(i: Componente) {
	const { guild } = i;
	const [prefixo, id, ...resto] = i.customId.split(':');
	const acao = `${prefixo}:${id}`;
	const inicio = (aviso?: string) => mostrar(i, painelRestock(i.member, aviso));
	const espera = async (aviso?: string) => {
		const r = await buscarResumo().catch((e: unknown) => ((aviso = ruim(`não consegui falar com o site: ${motivoDe(e)}`)), null));
		return mostrar(i, painelEspera(r ?? resumoGuardado(), aviso));
	};
	const escolhido = i.isStringSelectMenu() ? i.values[0] : '';
	switch (acao) {
		case ID_RST.inicio:
		case ID_RST.atualizar: {
			if (oQueFaltaNoRestock(guild.id).length) return inicio();
			const recente = resumoGuardado();
			if (acao === ID_RST.inicio && recente && Date.now() - recente.em < 60_000) return inicio();
			await i.deferUpdate();
			return inicio(await buscarResumo().then(() => undefined, (e: unknown) => ruim(`não consegui buscar os números: ${motivoDe(e)}`)));
		}
		case ID_RST.ligar: {
			const ligar = !lerRestock(guild.id).ativo;
			const falta = oQueFaltaNoRestock(guild.id);
			if (ligar && falta.length) return inicio(ruim(`não liguei: falta ${falta[0]}`));
			await i.deferUpdate();
			// Antes de ligar, confiro se o site já tem a Lista de espera: sem ela, nada chegaria
			if (ligar) {
				try {
					await buscarResumo();
				} catch (e) {
					return inicio(ruim(`não liguei: ${motivoDe(e)}`));
				}
			}
			mudarRestock(guild.id, (c) => void (c.ativo = ligar));
			recomecar();
			registrarMudanca(guild, i.user.id, ligar ? 'notificações ligadas' : 'notificações desligadas', ligar ? COR_DO_LOG.bom : COR_DO_LOG.atencao);
			if (ligar) void rodadaDoRestock(i.client);
			return inicio(bom(ligar ? 'Notificações ligadas: a loja começou a ser contada agora.' : 'Notificações desligadas. Os pedidos continuam guardados no site.'));
		}
		case ID_RST.eventos:
			return mostrar(i, painelEventos());
		case ID_RST.abrirEvento:
			return mostrar(i, painelEvento(escolhido));
		case ID_RST.evento:
			return mostrar(i, painelEvento(resto[0]));
		case ID_RST.denovo: {
			const n = tentarDeNovo(resto[0], lerRestock(guild.id).validade);
			if (typeof n === 'string') return mostrar(i, painelEvento(resto[0], ruim(`não dá para tentar de novo: ${n}`)));
			registrarMudanca(guild, i.user.id, n ? `mandou tentar de novo ${plural(n, 'aviso', 'avisos')}` : 'mandou conferir uma reposição de novo');
			void rodadaDoRestock(i.client);
			return mostrar(i, painelEvento(resto[0], bom(n ? `${plural(n, 'aviso voltou', 'avisos voltaram')} para a fila.` : 'Vou conferir de novo.')));
		}
		case ID_RST.espera:
			await i.deferUpdate();
			return espera();
		case ID_RST.abrirItem:
		case ID_RST.item: {
			const item = acao === ID_RST.item ? resto[0] : escolhido;
			const pagina = acao === ID_RST.item ? Math.max(0, Number(resto[1]) || 0) : 0;
			await i.deferUpdate();
			try {
				return await mostrar(i, painelItem(await buscarFicha(item, pagina), pagina));
			} catch (e) {
				return espera(ruim(`não consegui abrir o produto: ${motivoDe(e)}`));
			}
		}
		case ID_RST.navegador: {
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			let resposta: Painel;
			try {
				const { link, minutos } = await criarLinkDoPainel(guild, i.user.id, i.member.displayName);
				registrarMudanca(guild, i.user.id, 'pediu um link do painel da Lista de espera');
				resposta = painel(container([texto(`### ${icone('globo')} Lista de espera no navegador\nO link é só seu, abre uma vez e vale por ${plural(minutos, 'minuto', 'minutos')}. Não passe para ninguém.`), linha(botaoLink('Abrir o painel', link))]));
			} catch (e) {
				resposta = painel(container([texto(ruim(`não consegui criar o link: ${motivoDe(e)}`))]));
			}
			return i.editReply({ ...resposta, flags: FLAGS_PAINEL_NOVO & ~MessageFlags.Ephemeral });
		}
		case ID_RST.mensagem:
			return mostrar(i, painelMensagem(guild));
		case ID_RST.editar:
			return i.showModal(modalMensagem(guild.id));
		case ID_RST.envio:
			return i.showModal(modalEnvio(guild.id));
		case ID_RST.imagem: {
			const { imagens } = mudarRestock(guild.id, (c) => void (c.imagens = !c.imagens));
			registrarMudanca(guild, i.user.id, `imagem do produto ${imagens ? 'ligada' : 'desligada'}`);
			return mostrar(i, painelMensagem(guild, bom('Salvo.')));
		}
		case ID_RST.padrao:
			mudarRestock(guild.id, (c) => void Object.assign(c, PADRAO_DA_MENSAGEM));
			registrarMudanca(guild, i.user.id, 'mensagem de volta ao padrão');
			return mostrar(i, painelMensagem(guild, bom('A mensagem voltou ao padrão.')));
		case ID_RST.testar:
			await i.deferUpdate();
			return mostrar(i, painelMensagem(guild, await testar(i)));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	const valor = (id: string) => i.fields.getTextInputValue(id).trim();
	if (i.customId === `${ID_RST.modal}:mensagem`) {
		const nova = { titulo: encurtar(valor('titulo'), 150), texto: valor('texto'), botao: encurtar(valor('botao'), 60) };
		if (!nova.titulo || !nova.texto || !nova.botao) return mostrar(i, painelMensagem(guild, ruim('não salvei: o título, o texto e o botão não podem ficar vazios')));
		mudarRestock(guild.id, (c) => void Object.assign(c, nova));
		registrarMudanca(guild, i.user.id, `mensagem do aviso: ${escrito(nova.titulo, 150)}`);
		return mostrar(i, painelMensagem(guild, bom('Mensagem salva.')));
	}
	if (i.customId !== `${ID_RST.modal}:envio`) return;
	const nomes = ['tentativas', 'intervalo', 'pausa', 'validade'] as const;
	const [tentativas, intervalo, pausa, validade] = nomes.map((k) => lerInteiro(valor(k), LIMITES[k][0], LIMITES[k][1]));
	const dominios = lerDominios(valor('dominios'));
	if (tentativas === null || intervalo === null || pausa === null || validade === null) return mostrar(i, painelRestock(i.member, ruim(`não salvei: ${nomes.map((k) => `${k} de ${LIMITES[k].join(' a ')}`).join(', ')}`)));
	if (!dominios) return mostrar(i, painelRestock(i.member, ruim('não salvei: nos outros sites, escreva só o endereço (loja2.com.br), até 5')));
	mudarRestock(guild.id, (c) => void Object.assign(c, { tentativas, intervalo, pausa, validade, dominios }));
	registrarMudanca(guild, i.user.id, `${plural(tentativas, 'tentativa', 'tentativas')}, ${intervalo} min entre elas, ${pausa} s entre as DMs, validade de ${validade} h${dominios.length ? `, links também de ${dominios.join(', ')}` : ''}`);
	return mostrar(i, painelRestock(i.member, bom('Salvo.')));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('rst:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarComponenteDaqui(i));
	return true;
}

