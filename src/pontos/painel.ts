import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	UserSelectMenuBuilder,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
} from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { botaoPainel } from '../painel/ids';
import { ErroDaLoja, buscarPedidoParaPontos, formatarPreco, lojaConfigurada } from '../loja/ereemby';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { ehDonoDoBot } from '../permissoes';
import {
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { corHex } from '../util/validacao';
import { curto } from '../vendas/catalogo';
import {
	MAX_RECOMPENSAS,
	PADRAO_TEXTOS_DA_LOJA,
	ErroDosPontos,
	auditoriaDosPontos,
	carteiraDe,
	configDosPontos,
	extratoDe,
	formatarPontos,
	lojaDe,
	lojaNaTransacao,
	pontos,
	todosOsMovimentos,
	transacao,
	type Entrega,
	type PedidoProcessado,
	type Recompensa,
	type Resgate,
	type StatusDoPedido,
} from './banco';
import { linhaDoMovimento, topDoServidor } from './cliente';
import { KPA } from './ids';
import { lerPontosAgora } from './iniciar';
import { agendarAtualizacaoDaLoja, atualizarTodasAsLojas, iconeDaEntrega, pendenciasDaLoja, publicarLoja, recompensasNaLoja, tirarLoja } from './loja';
import {
	LIMITES,
	adicionarCodigos,
	conferirDados,
	criarExemplos,
	criarRecompensa,
	estoqueDe,
	lerCodigos,
	lerPremios,
	premiosEmTexto,
	problemaDaRecompensa,
	recompensaNaTransacao,
	chance,
} from './recompensas';
import { ABERTOS, ICONES_DOS_STATUS, NOMES_DOS_STATUS, abrirAtendimento, agirNoResgate, cargosParados, problemaDoTopico, semAtendimento, statusEmTexto } from './resgates';
import { aplicarPedido, esperandoAte, leituraDosClientes, leituraDosPedidos } from './sincronizar';
import { apiDoSite, leituraDoSite, testarApiDoSite, urlValida } from './vinculos';
import { mandarAvisos } from './iniciar';

/** Kiro Points: o painel "Loja de Pontos" (no /painel). Toda ação da equipe fica na auditoria. */

const POR_PAGINA = 10;
/** As carteiras são pelo ID do Discord (um snowflake). */
const ehIdDoDiscord = (id: string | undefined): id is string => !!id && /^\d{17,20}$/.test(id);

/** As linhas que cabem em `max` caracteres (sem cortar uma linha no meio), com um aviso do que sobrou. */
function caber(linhas: string[], max: number, resto = (n: number) => `-# … e mais ${n}.`): string {
	const saida: string[] = [];
	let usado = 0;
	for (const [n, l] of linhas.entries()) {
		const aviso = resto(linhas.length - n);
		const ultima = n === linhas.length - 1;
		if (usado + l.length + 1 > max || (!ultima && usado + l.length + 1 + aviso.length + 1 > max)) {
			saida.push(aviso);
			break;
		}
		saida.push(l);
		usado += l.length + 1;
	}
	return saida.join('\n');
}
const s = (ms: number) => Math.floor(ms / 1000);
const maiuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const corDe = (guildId: string) => lojaDe(guildId).cor ?? corDoTema();
const erroEmTexto = (e: unknown) => `${icone('aviso')} ${maiuscula(e instanceof ErroDosPontos ? e.message : e instanceof Error ? e.message : String(e))}.`;
const ok = (t: string) => `${icone('sucesso')} ${t}`;
const voltarAoInicio = () => botao(`${KPA}:inicio`, 'Voltar', { emoji: icone('voltar') });

/**
 * As carteiras valem para todos os servidores do bot: a configuração geral e os saldos só mudam no
 * servidor onde os pontos foram ligados (ou pelo dono do bot).
 */
async function podeMudarGeral(i: Interacao): Promise<boolean> {
	const principal = configDosPontos().servidorPrincipal;
	if (!principal || principal === i.guildId) return true;
	return ehDonoDoBot(i.client, i.user.id);
}
const SO_NO_PRINCIPAL = () => `${icone('cadeado')} A configuração geral e os saldos só mudam no servidor principal dos pontos (onde eles foram ligados) ou pelo dono do bot.`;
const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) configura a API de vínculos: ela vale para o bot inteiro.`;

const NOMES_DAS_ACOES: Record<string, string> = {
	ligou: 'ligou os pontos',
	desligou: 'desligou os pontos',
	config: 'mudou a configuração',
	textos: 'mudou os textos',
	canal: 'escolheu o canal da loja',
	canal_resgates: 'escolheu o canal dos resgates',
	suporte: 'mudou quem atende os resgates',
	publicou: 'publicou a loja',
	tirou: 'tirou a loja do canal',
	recompensa_criada: 'criou uma recompensa',
	recompensa_editada: 'editou uma recompensa',
	recompensa_excluida: 'excluiu uma recompensa',
	recompensa_ativada: 'ativou uma recompensa',
	recompensa_desativada: 'desativou uma recompensa',
	recompensa_modo: 'mudou o modo de uma recompensa',
	recompensa_entrega: 'mudou a entrega de uma recompensa',
	recompensa_codigos: 'mudou os códigos de uma recompensa',
	recompensa_roleta: 'mudou os prêmios da roleta',
	recompensa_regras: 'mudou as regras de uma recompensa',
	exemplos: 'criou as recompensas de exemplo',
	ajuste: 'ajustou pontos',
	resgate_aprovado: 'aprovou um resgate',
	resgate_recusado: 'recusou um resgate',
	resgate_entregue: 'marcou um resgate como entregue',
	site: 'mudou a API de vínculos',
	consulta_pedido: 'consultou um pedido',
	correcao_automatica: 'corrigiu saldos pelo extrato',
	restaurou: 'restaurou a loja com o backup do servidor',
};

// ---------- Tela principal ----------

function linhaDaLeitura(): string {
	const l = leituraDosPedidos();
	if (!l) return '-# Ainda não li os pedidos.';
	const espera = esperandoAte() > Date.now() ? ` A Ereemby pediu para esperar até <t:${s(esperandoAte())}:t>.` : '';
	return l.ok ? `-# Última leitura <t:${s(l.em)}:R>: ${l.lidos === 1 ? '1 pedido' : `${l.lidos} pedidos`} lidos.${espera}` : `-# ${icone('aviso')} Problema na leitura <t:${s(l.em)}:R>: ${trecho(l.motivo ?? 'erro', 160)}.${espera}`;
}

export function painelPontos(guild: Guild, aviso?: string): Painel {
	const cfg = configDosPontos();
	const loja = lojaDe(guild.id);
	const conectada = lojaConfigurada();
	const site = apiDoSite();
	const topo = [
		`## ${icone('moedas')} Loja de Pontos`,
		'-# Kiro Points: cada compra aprovada no site vale pontos, e o cliente troca os pontos por recompensas aqui no servidor. O bot lê os pedidos direto na Ereemby; o site só manda o vínculo da conta do Discord.',
	];
	if (aviso) topo.push(aviso);
	const status = cfg.ativo
		? [`${icone('cor_verde')} **Kiro Points ligados** · cada compra aprovada vale **${formatarPontos(cfg.pontosPorCompra)}** · leitura a cada ${cfg.intervaloMin} min`, linhaDaLeitura()]
		: [`${icone('cor_vermelho')} **Kiro Points desligados**`, '-# Ligue para começar: só as compras aprovadas depois disso ganham pontos.'];
	status.push(
		conectada ? `${icone('loja')} **Loja da Ereemby:** conectada` : `${icone('aviso')} **Loja da Ereemby:** não conectada (o dono do bot conecta em **Produtos → Conectar loja**)`,
		cfg.semClientes || leituraDosClientes()?.ok === false
			? `${icone('aviso')} **Discord da conta da loja:** a chave não tem **customers:read**; os pontos dependem do vínculo do site`
			: `${icone('usuarios')} **Discord da conta da loja:** ${cfg.ativo && leituraDosClientes()?.ok ? 'lido (customers:read)' : 'lido nas leituras (precisa de customers:read)'}`,
		`${icone('link')} **Vínculos do site:** ${site ? `configurado${leituraDoSite() ? (leituraDoSite()!.ok ? ` · leitura <t:${s(leituraDoSite()!.em)}:R>` : ` · ${icone('aviso')} ${trecho(leituraDoSite()!.motivo ?? 'erro', 80)}`) : ''}` : 'não configurado'}`,
	);
	if (cfg.servidorPrincipal && cfg.servidorPrincipal !== guild.id) status.push(`-# ${icone('cadeado')} A configuração geral e os saldos só mudam no servidor principal dos pontos.`);

	for (const p of cargosParados(guild)) {
		status.push(
			`${icone('aviso')} Não consigo tirar o cargo <@&${p.cargoId}> de ${p.pessoas === 1 ? '1 pessoa' : `${p.pessoas} pessoas`} (o tempo do resgate venceu): preciso de **Gerenciar cargos** e do meu cargo acima dele. Tiro sozinho assim que der.`,
		);
	}

	const falta = pendenciasDaLoja(guild);
	const msg = loja.mensagem;
	const mensagem = msg
		? `${icone('cor_verde')} **Loja publicada** em <#${msg.canalId}> · [ver a mensagem](https://discord.com/channels/${guild.id}/${msg.canalId}/${msg.mensagemId})\n-# Ela se atualiza sozinha quando as recompensas mudam.`
		: `${icone('cor_vermelho')} **Loja não publicada**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Publicar loja**.'}`;
	const canal = new ChannelSelectMenuBuilder().setCustomId(`${KPA}:canal`).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal da loja');
	if (canalDeTexto(guild, loja.canalId)) canal.setDefaultChannels(loja.canalId!);

	const naLoja = recompensasNaLoja(loja).length;
	const abertos = Object.values(pontos().resgates).filter((x) => x.guildId === guild.id && (x.status === 'pendente' || x.status === 'aprovado')).length;
	const totalResgates = Object.values(pontos().resgates).filter((x) => x.guildId === guild.id).length;
	const carteiras = Object.values(pontos().carteiras);
	const circulando = carteiras.reduce((n, c) => n + c.saldo, 0);
	const pedidos = Object.values(pontos().pedidos);
	const creditados = pedidos.filter((p) => p.status === 'creditado').length;
	const aguardando = pedidos.filter((p) => p.status === 'aguardando').length;
	const textosMudados =
		loja.textos.titulo.trim() !== PADRAO_TEXTOS_DA_LOJA.titulo || loja.textos.descricao.trim() !== PADRAO_TEXTOS_DA_LOJA.descricao || loja.textos.comoFunciona.trim() !== PADRAO_TEXTOS_DA_LOJA.comoFunciona;

	const itens: ItemDoContainer[] = [
		texto([...topo, '', ...status].join('\n')),
		linha(
			botao(`${KPA}:ligar`, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(`${KPA}:ler`, 'Ler agora', { emoji: icone('restaurar'), desativado: !cfg.ativo || !conectada }),
			botao(`${KPA}:config`, 'Configurar', { emoji: icone('configuracoes') }),
			botao(`${KPA}:textos`, 'Textos e cor', { emoji: icone('aparencia') }),
		),
		separador(),
		texto(`${mensagem}${textosMudados ? '' : `\n-# Textos: os padrão. Cor: ${loja.cor === null ? 'a do tema' : `\`${corHex(loja.cor)}\``}.`}`),
		linha(
			botao(`${KPA}:publicar`, msg ? 'Atualizar loja' : 'Publicar loja', { estilo: ButtonStyle.Success, emoji: icone(msg ? 'repetir' : 'enviar'), desativado: falta.length > 0 }),
			botao(`${KPA}:publicar-novo`, 'Postar de novo', { emoji: icone('enviar'), desativado: !msg || falta.length > 0 }),
			botao(`${KPA}:tirar`, 'Tirar do canal', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !msg }),
		),
		linha(canal),
		separador(),
		secao(`${icone('presente')} **Recompensas:** ${loja.recompensas.length} de ${MAX_RECOMPENSAS} · ${naLoja} na loja`, botao(`${KPA}:recompensas`, 'Gerenciar', { estilo: ButtonStyle.Primary, emoji: icone('presente') })),
		secao(`${icone('pacote')} **Resgates:** ${abertos} esperando a equipe · ${totalResgates} no total`, botao(`${KPA}:resgates:abertos:0`, 'Ver', { emoji: icone('pacote') })),
		secao(`${icone('usuario')} **Clientes:** ${carteiras.length} carteiras · ${formatarPontos(circulando)} em circulação`, botao(`${KPA}:clientes`, 'Abrir', { emoji: icone('usuario') })),
		secao(`${icone('pedido')} **Pedidos:** ${creditados} creditados · ${aguardando} esperando o vínculo`, botao(`${KPA}:pedidos:todos:0`, 'Ver', { emoji: icone('pedido') })),
	];
	return painel(
		container(itens, corDe(guild.id)),
		linha(
			botaoPainel(),
			botao(`${KPA}:estat`, 'Estatísticas', { emoji: icone('grafico') }),
			botao(`${KPA}:audit:0`, 'Auditoria', { emoji: icone('logs') }),
			botao(`${KPA}:site`, 'Vínculos do site', { emoji: icone('link') }),
		),
	);
}

/** Uma linha para o resumo do /painel. */
export function resumoPontos(guild: Guild): string {
	const cfg = configDosPontos();
	const loja = lojaDe(guild.id);
	if (!cfg.ativo) return 'desligados';
	const abertos = Object.values(pontos().resgates).filter((x) => x.guildId === guild.id && (x.status === 'pendente' || x.status === 'aprovado')).length;
	const onde = loja.mensagem ? `loja em <#${loja.mensagem.canalId}>` : 'loja não publicada';
	return `ligados · ${onde}${abertos ? ` · ${abertos} ${abertos === 1 ? 'resgate esperando' : 'resgates esperando'}` : ''}`;
}

// ---------- Recompensas ----------

function resumoDaEntrega(guild: Guild, r: Recompensa): string {
	const e = r.entrega;
	switch (e.tipo) {
		case 'nenhuma':
			return 'a equipe entrega à mão';
		case 'cargo':
			return e.cargoId ? `cargo <@&${e.cargoId}>${e.horas ? ` por ${e.horas} h` : ''}` : `${icone('aviso')} falta escolher o cargo`;
		case 'codigo':
			return `códigos · ${e.codigos.length} ${e.codigos.length === 1 ? 'restante' : 'restantes'}`;
		case 'roleta':
			return `roleta · ${e.premios.length} ${e.premios.length === 1 ? 'prêmio' : 'prêmios'}`;
	}
}

function iconeDaSituacao(r: Recompensa, todas: readonly Recompensa[]) {
	if (!r.ativo) return icone('cor_cinza');
	if (problemaDaRecompensa(r, todas)) return icone('aviso');
	const estoque = estoqueDe(r);
	if (estoque !== null && estoque <= 0) return icone('cor_amarelo');
	return icone('cor_verde');
}

export function painelRecompensas(guild: Guild, aviso?: string): Painel {
	const loja = lojaDe(guild.id);
	const rs = loja.recompensas;
	const topo = [`## ${icone('presente')} Recompensas`, `-# Até ${MAX_RECOMPENSAS}. Na loja só aparecem as ativas, prontas e com estoque.`];
	if (aviso) topo.push(aviso);
	const linhas = rs.map((r) => {
		const estoque = estoqueDe(r);
		return `${iconeDaSituacao(r, rs)} \`${r.id}\` **${trecho(r.nome, 50)}** — ${formatarPontos(r.custo)} · ${r.modo === 'automatico' ? 'automático' : 'manual'} · ${resumoDaEntrega(guild, r)} · estoque ${estoque === null ? '∞' : estoque} · ${r.resgatados} ${r.resgatados === 1 ? 'resgate' : 'resgates'}`;
	});
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(linhas.length ? caber(linhas, 3300, (n) => `-# … e mais ${n} no menu abaixo.`) : `${icone('info')} Nenhuma recompensa ainda. Crie uma ou use os exemplos (cupons, cargo VIP, roleta, atendimento prioritário e vale-presente).`),
		texto(`-# ${icone('cor_verde')} na loja · ${icone('cor_amarelo')} sem estoque · ${icone('aviso')} falta configurar · ${icone('cor_cinza')} desativada`),
	];
	if (rs.length) {
		itens.push(
			linha(
				lista(
					`${KPA}:rec-escolher`,
					...rs.slice(0, 25).map((r) => opcao(r.id, curto(r.nome, 100), { emoji: icone(iconeDaEntrega(r)), descricao: `${formatarPontos(r.custo)} · ${r.ativo ? 'ativa' : 'desativada'} · ${r.modo === 'automatico' ? 'automático' : 'manual'}` })),
				).setPlaceholder('Escolha uma recompensa para editar'),
			),
		);
	}
	const botoes = [botao(`${KPA}:rec-nova`, 'Nova recompensa', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: rs.length >= MAX_RECOMPENSAS })];
	if (!rs.length) botoes.push(botao(`${KPA}:rec-exemplos`, 'Usar exemplos', { estilo: ButtonStyle.Primary, emoji: icone('brilho') }));
	itens.push(linha(...botoes));
	return painel(container(itens, corDe(guild.id)), linha(voltarAoInicio()));
}

const OPCOES_DE_ENTREGA: { valor: Entrega['tipo']; nome: string; descricao: string; emoji: Parameters<typeof icone>[0] }[] = [
	{ valor: 'nenhuma', nome: 'A equipe entrega à mão', descricao: 'Só no modo manual: a equipe aprova e entrega', emoji: 'presente' },
	{ valor: 'cargo', nome: 'Cargo', descricao: 'Dá um cargo (pode ser por algumas horas)', emoji: 'cargo' },
	{ valor: 'codigo', nome: 'Código', descricao: 'Entrega um código de uma lista (cupom, vale-presente)', emoji: 'chave' },
	{ valor: 'roleta', nome: 'Roleta', descricao: 'Sorteia pontos ou outra recompensa', emoji: 'dado' },
];

export function painelRecompensa(guild: Guild, id: string, aviso?: string): Painel {
	const loja = lojaDe(guild.id);
	const r = loja.recompensas.find((x) => x.id === id);
	if (!r) return painelRecompensas(guild, `${icone('aviso')} Essa recompensa não existe mais.`);
	const estoque = estoqueDe(r);
	const problema = problemaDaRecompensa(r, loja.recompensas);
	const regras: string[] = [];
	if (r.regras.limitePorPessoa !== null) regras.push(`${r.regras.limitePorPessoa} por pessoa`);
	if (r.regras.intervaloHoras !== null) regras.push(`uma vez a cada ${r.regras.intervaloHoras} h`);
	if (r.regras.cargoExigido) regras.push(`só para <@&${r.regras.cargoExigido}>`);
	const situacao = !r.ativo
		? `${icone('cor_cinza')} **Desativada:** não aparece na loja.`
		: problema
			? `${icone('aviso')} **Não aparece na loja:** ${problema}.`
			: r.entrega.tipo === 'codigo' && !r.entrega.codigos.length
				? `${icone('cor_amarelo')} **Sem códigos:** adicione códigos para ela aparecer na loja.`
				: estoque !== null && estoque <= 0
				? `${icone('cor_amarelo')} **Sem estoque:** volta à loja quando houver.`
				: `${icone('cor_verde')} **Na loja.**`;
	const linhas = [
		`## ${icone(iconeDaEntrega(r))} ${trecho(r.nome, 80)} · \`${r.id}\``,
		r.descricao ? trecho(r.descricao, 300) : '-# Sem descrição.',
		'',
		`${icone('moedas')} **Custo:** ${formatarPontos(r.custo)} · ${icone('estoque')} **Estoque:** ${estoque === null ? 'sem limite' : estoque.toLocaleString('pt-BR')} · ${icone('check')} **Resgates:** ${r.resgatados}`,
		`${icone('repetir')} **Modo:** ${r.modo === 'automatico' ? 'automático (confere, desconta e entrega na hora)' : 'manual (desconta e abre um atendimento privado para a equipe aprovar)'}`,
		`${icone('entrega')} **Entrega:** ${resumoDaEntrega(guild, r)}`,
		`${icone('regras')} **Regras:** ${regras.length ? regras.join(' · ') : 'nenhuma'}`,
		situacao,
	];
	if (r.entrega.tipo === 'roleta' && r.entrega.premios.length) {
		const premios = r.entrega.premios;
		linhas.push(`${icone('dado')} **Prêmios:** ${premios.map((p) => `${trecho(p.nome, 40)} (${chance(p, premios)})`).join(' · ')}`);
	}
	const itens: ItemDoContainer[] = [texto(aviso ? `${aviso}\n${linhas.join('\n')}` : linhas.join('\n')), separador()];
	itens.push(
		linha(
			botao(`${KPA}:rec-editar:${r.id}`, 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(`${KPA}:rec-modo:${r.id}`, r.modo === 'automatico' ? 'Passar para manual' : 'Passar para automático', { emoji: icone('repetir') }),
			botao(`${KPA}:rec-ativo:${r.id}`, r.ativo ? 'Desativar' : 'Ativar', { estilo: r.ativo ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone(r.ativo ? 'pausar' : 'ligar') }),
			botao(`${KPA}:rec-regras:${r.id}`, 'Regras', { emoji: icone('regras') }),
		),
		linha(
			lista(
				`${KPA}:rec-entrega:${r.id}`,
				...OPCOES_DE_ENTREGA.map((o) => opcao(o.valor, o.nome, { emoji: icone(o.emoji), descricao: o.descricao, padrao: r.entrega.tipo === o.valor })),
			).setPlaceholder('Como entregar'),
		),
	);
	if (r.entrega.tipo === 'cargo') {
		const cargos = new RoleSelectMenuBuilder().setCustomId(`${KPA}:rec-cargo:${r.id}`).setPlaceholder('Escolha o cargo da entrega');
		if (r.entrega.cargoId && guild.roles.cache.has(r.entrega.cargoId)) cargos.setDefaultRoles(r.entrega.cargoId);
		itens.push(linha(cargos), linha(botao(`${KPA}:rec-horas:${r.id}`, r.entrega.horas ? `Cargo por ${r.entrega.horas} h` : 'Cargo para sempre', { emoji: icone('relogio') })));
	}
	if (r.entrega.tipo === 'codigo') {
		itens.push(
			linha(
				botao(`${KPA}:rec-codigos:${r.id}`, 'Adicionar códigos', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
				botao(`${KPA}:rec-limpar:${r.id}`, 'Apagar os códigos', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !r.entrega.codigos.length }),
			),
		);
	}
	if (r.entrega.tipo === 'roleta') itens.push(linha(botao(`${KPA}:rec-roleta:${r.id}`, 'Editar prêmios', { estilo: ButtonStyle.Primary, emoji: icone('dado') })));
	return painel(
		container(itens, corDe(guild.id)),
		linha(botao(`${KPA}:recompensas`, 'Voltar', { emoji: icone('voltar') }), botao(`${KPA}:rec-excluir:${r.id}`, 'Excluir', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') })),
	);
}

function confirmarExclusao(guild: Guild, id: string): Painel {
	const r = lojaDe(guild.id).recompensas.find((x) => x.id === id);
	if (!r) return painelRecompensas(guild, `${icone('aviso')} Essa recompensa não existe mais.`);
	const abertos = Object.values(pontos().resgates).filter((x) => x.guildId === guild.id && x.recompensaId === id && ABERTOS.includes(x.status)).length;
	return painel(
		container(
			[
				texto(
					`## ${icone('lixeira')} Excluir ${trecho(r.nome, 60)}?\nEla sai da loja na hora. Os resgates já feitos continuam no histórico.${abertos ? `\n${icone('aviso')} Há ${abertos} ${abertos === 1 ? 'resgate aberto' : 'resgates abertos'} dela: a equipe ainda consegue aprovar ou recusar (recusar devolve os pontos).` : ''}${r.entrega.tipo === 'codigo' && r.entrega.codigos.length ? `\n${icone('aviso')} Os ${r.entrega.codigos.length} códigos que sobraram serão apagados.` : ''}`,
				),
				linha(
					botao(`${KPA}:rec-excluir-sim:${r.id}`, 'Excluir', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
					botao(`${KPA}:rec:${r.id}`, 'Cancelar', { emoji: icone('voltar') }),
				),
			],
			0xed4245,
		),
	);
}

function modalRecompensa(r?: Recompensa) {
	const modal = new ModalBuilder().setCustomId(r ? `${KPA}:m:rec-editar:${r.id}` : `${KPA}:m:rec-nova`).setTitle(r ? 'Editar recompensa' : 'Nova recompensa');
	modal.addLabelComponents(
		rotulo('Nome', `Até ${LIMITES.nome} caracteres.`).setTextInputComponent(campo('nome', { obrigatorio: true, max: LIMITES.nome, valor: r?.nome, dica: 'Ex: Cupom de 5%' })),
		rotulo('Descrição', 'Aparece na loja. Opcional.').setTextInputComponent(campo('descricao', { longo: true, max: LIMITES.descricao, valor: r?.descricao })),
		rotulo('Custo em pontos').setTextInputComponent(campo('custo', { obrigatorio: true, max: 10, valor: r ? String(r.custo) : undefined, dica: 'Ex: 100' })),
		rotulo('Quantidade disponível', 'Vazio = sem limite. Com códigos, nunca passa dos códigos que sobraram.').setTextInputComponent(
			campo('estoque', { max: 9, valor: r?.estoque !== null && r?.estoque !== undefined ? String(r.estoque) : undefined, dica: 'Vazio = sem limite' }),
		),
		rotulo('Modo de resgate').setStringSelectMenuComponent(
			lista(
				'modo',
				opcao('manual', 'Manual', { descricao: 'Desconta e abre um atendimento privado para a equipe aprovar', padrao: (r?.modo ?? 'manual') === 'manual' }),
				opcao('automatico', 'Automático', { descricao: 'Confere, desconta e entrega na hora', padrao: r?.modo === 'automatico' }),
			).setRequired(true),
		),
	);
	return modal;
}

function lerDadosDoModal(i: ModalSubmitInteraction) {
	const custo = lerInteiro(i.fields.getTextInputValue('custo'), 1, LIMITES.custoMax);
	if (custo === null) throw new ErroDosPontos(`o custo precisa ser um número de 1 a ${LIMITES.custoMax.toLocaleString('pt-BR')}`, 'invalido');
	const estoqueTexto = i.fields.getTextInputValue('estoque').trim();
	const estoque = estoqueTexto ? lerInteiro(estoqueTexto, 0, LIMITES.estoqueMax) : null;
	if (estoqueTexto && estoque === null) throw new ErroDosPontos(`a quantidade precisa ser um número de 0 a ${LIMITES.estoqueMax.toLocaleString('pt-BR')} (ou vazia)`, 'invalido');
	const modo = i.fields.getStringSelectValues('modo')[0] === 'automatico' ? 'automatico' : 'manual';
	return conferirDados({ nome: i.fields.getTextInputValue('nome'), descricao: i.fields.getTextInputValue('descricao'), custo, estoque, modo });
}

// ---------- Resgates ----------

type FiltroDeResgates = 'abertos' | 'todos' | 'entregues' | 'recusados';
const FILTROS_DE_RESGATES: Record<FiltroDeResgates, { nome: string; vale: (x: Resgate) => boolean }> = {
	abertos: { nome: 'Esperando', vale: (x) => ABERTOS.includes(x.status) },
	todos: { nome: 'Todos', vale: () => true },
	entregues: { nome: 'Entregues', vale: (x) => x.status === 'entregue' },
	recusados: { nome: 'Recusados e falhos', vale: (x) => x.status === 'recusado' || x.status === 'falhou' },
};

export function painelResgates(guild: Guild, filtro: FiltroDeResgates, pagina: number, aviso?: string): Painel {
	const loja = lojaDe(guild.id);
	const todos = Object.values(pontos().resgates)
		.filter((x) => x.guildId === guild.id)
		.sort((a, b) => b.numero - a.numero);
	const lista1 = todos.filter(FILTROS_DE_RESGATES[filtro].vale);
	const paginas = Math.max(1, Math.ceil(lista1.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const vez = lista1.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const topo = [`## ${icone('pacote')} Resgates${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`];
	if (aviso) topo.push(aviso);
	const linhas = vez.map((x) => `${icone(ICONES_DOS_STATUS[x.status])} \`${x.id}\` <@${x.userId}> · **${trecho(x.nome, 40)}** · ${x.custo ? formatarPontos(x.custo) : 'prêmio'} · ${NOMES_DOS_STATUS[x.status]} · <t:${s(x.criadoEm)}:R>`);
	const topico = problemaDoTopico(guild);
	const canalResgates = canalDeTexto(guild, loja.canalResgatesId);
	const atendimento = `${icone('chat')} **Atendimento dos manuais:** ${topico ? `${icone('aviso')} ${topico} (aí abro um canal privado)` : `tópico privado em ${canalResgates ?? (loja.canalId ? `<#${loja.canalId}>` : 'o canal da loja')}`}\n-# Entram o cliente e quem tem os Cargos de Administrador${loja.incluirSuporte ? ' e de Suporte' : ''} do bot.`;
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		linha(
			...(Object.keys(FILTROS_DE_RESGATES) as FiltroDeResgates[]).map((f) =>
				botao(`${KPA}:resgates:${f}:0`, f === 'abertos' ? `${FILTROS_DE_RESGATES[f].nome} (${todos.filter(FILTROS_DE_RESGATES.abertos.vale).length})` : FILTROS_DE_RESGATES[f].nome, {
					estilo: f === filtro ? ButtonStyle.Primary : ButtonStyle.Secondary,
				}),
			),
		),
		separador(),
		texto(linhas.length ? linhas.join('\n') : `${icone('info')} Nenhum resgate aqui.`),
	];
	if (vez.length) {
		itens.push(
			linha(
				lista(`${KPA}:resgate-escolher:${filtro}:${p}`, ...vez.map((x) => opcao(x.id, curto(`${x.id} · ${x.nome}`, 100), { emoji: icone(ICONES_DOS_STATUS[x.status]), descricao: NOMES_DOS_STATUS[x.status] }))).setPlaceholder(
					'Abrir um resgate',
				),
			),
		);
	}
	const canal = new ChannelSelectMenuBuilder().setCustomId(`${KPA}:canal-resgates`).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Canal dos atendimentos (vazio = o da loja)').setMinValues(0).setMaxValues(1);
	if (canalResgates) canal.setDefaultChannels(canalResgates.id);
	itens.push(
		separador(),
		secao(atendimento, botao(`${KPA}:suporte`, loja.incluirSuporte ? 'Tirar o Suporte' : 'Incluir o Suporte', { emoji: icone('suporte') })),
		linha(canal),
	);
	return painel(
		container(itens, corDe(guild.id)),
		linha(
			voltarAoInicio(),
			botao(`${KPA}:resgates:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${KPA}:resgates:${filtro}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		),
	);
}

export function painelResgate(guild: Guild, id: string, aviso?: string): Painel {
	const x = pontos().resgates[id];
	if (!x || x.guildId !== guild.id) return painelResgates(guild, 'abertos', 0, `${icone('aviso')} Esse resgate não existe.`);
	const linhas = [
		`## ${icone('pacote')} Resgate ${x.id}`,
		`${icone('usuario')} **Cliente:** <@${x.userId}> · \`${x.userId}\``,
		`${icone('presente')} **Recompensa:** ${trecho(x.nome, 80)} · ${x.modo === 'automatico' ? 'automático' : 'manual'}${x.origem === 'roleta' ? ' · prêmio da roleta' : ''}`,
		`${icone('moedas')} **Custo:** ${x.custo ? formatarPontos(x.custo) : 'nenhum (prêmio)'}`,
		`${icone('calendario')} **Pedido em:** <t:${s(x.criadoEm)}:f>`,
		`**Status:** ${statusEmTexto(x.status)}`,
	];
	if (x.canalId) linhas.push(`${icone('chat')} **Atendimento:** <#${x.canalId}>`);
	if (x.entrega?.codigo) linhas.push(`${icone('chave')} **Código:** ||${x.entrega.codigo}||`);
	if (x.entrega?.cargoId) linhas.push(`${icone('cargo')} **Cargo:** <@&${x.entrega.cargoId}>${x.entrega.expiraEm ? ` até <t:${s(x.entrega.expiraEm)}:f>` : ''}`);
	if (x.entrega?.premio) linhas.push(`${icone('dado')} **Prêmio:** ${trecho(x.entrega.premio, 80)}`);
	const historico = x.historico.slice(-8).map((h) => `-# <t:${s(h.em)}:f> ${h.por ? `<@${h.por}>` : 'bot'} ${h.acao}${h.nota ? `: ${trecho(h.nota, 120)}` : ''}`);
	const aberto = x.status === 'pendente' || x.status === 'aprovado';
	const itens: ItemDoContainer[] = [texto(aviso ? `${aviso}\n${linhas.join('\n')}` : linhas.join('\n'))];
	if (historico.length) itens.push(texto(historico.join('\n')));
	itens.push(
		separador(),
		linha(
			botao(`${KPA}:res-aprovar:${x.id}`, 'Aprovar', { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: x.status !== 'pendente' }),
			botao(`${KPA}:res-recusar:${x.id}`, 'Recusar', { estilo: ButtonStyle.Danger, emoji: icone('fechar'), desativado: !aberto }),
			botao(`${KPA}:res-entregue:${x.id}`, 'Marcar como entregue', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !aberto }),
			botao(`${KPA}:res-abrir:${x.id}`, 'Abrir atendimento', { emoji: icone('chat'), desativado: !semAtendimento(x) }),
		),
	);
	return painel(container(itens, corDe(guild.id)), linha(botao(`${KPA}:resgates:abertos:0`, 'Voltar', { emoji: icone('voltar') })));
}

// ---------- Clientes ----------

export async function painelClientes(guild: Guild, aviso?: string): Promise<Painel> {
	const top = await topDoServidor(guild, 10);
	const topo = [`## ${icone('usuario')} Clientes`, '-# Escolha alguém para ver o saldo, o extrato e ajustar pontos. As carteiras são pelo ID do Discord.'];
	if (aviso) topo.push(aviso);
	const linhas = top.map(([id, saldo], n) => `**${n + 1}.** <@${id}> · \`${id}\` — ${formatarPontos(saldo)}`);
	return painel(
		container(
			[
				texto(topo.join('\n')),
				separador(),
				texto(linhas.length ? `### ${icone('trofeu')} Maiores saldos aqui\n${linhas.join('\n')}` : `${icone('info')} Ninguém deste servidor tem pontos ainda.`),
				linha(new UserSelectMenuBuilder().setCustomId(`${KPA}:cliente-escolher`).setPlaceholder('Escolha um membro')),
			],
			corDe(guild.id),
		),
		linha(voltarAoInicio()),
	);
}

export function painelCliente(guild: Guild, userId: string, pagina: number, aviso?: string): Painel {
	const c = carteiraDe(userId);
	const { itens: movs, total } = extratoDe(userId, { pagina, porPagina: POR_PAGINA });
	const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const ligado = [
		Object.values(pontos().clientes).some((x) => x.discordId === userId) ? 'conta da loja (Ereemby)' : null,
		Object.values(pontos().vinculos).some((x) => x.discordId === userId) ? 'vínculo do site' : null,
	].filter(Boolean);
	const pendentes = Object.values(pontos().resgates).filter((x) => x.userId === userId && ABERTOS.includes(x.status)).length;
	const linhas = [
		`## ${icone('usuario')} <@${userId}>`,
		`-# ID do Discord: \`${userId}\`${c.clienteId ? ` · cliente da loja \`${c.clienteId}\`` : ''}`,
		`${icone('moedas')} **Saldo:** ${formatarPontos(c.saldo)} · ganhos ${c.ganhos.toLocaleString('pt-BR')} · gastos ${c.gastos.toLocaleString('pt-BR')}${c.devendo ? ` · ${icone('aviso')} devendo ${c.devendo.toLocaleString('pt-BR')}` : ''}`,
		`${icone('link')} **Ligado por:** ${ligado.length ? ligado.join(' e ') : 'nada ainda'} · ${icone('pacote')} **Resgates abertos:** ${pendentes}`,
	];
	const itens: ItemDoContainer[] = [
		texto(aviso ? `${aviso}\n${linhas.join('\n')}` : linhas.join('\n')),
		separador(),
		texto(`### ${icone('historico')} Extrato${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}\n${movs.length ? movs.map(linhaDoMovimento).join('\n') : 'Nenhum movimento.'}`),
		linha(
			botao(`${KPA}:cliente-add:${userId}`, 'Adicionar pontos', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(`${KPA}:cliente-rem:${userId}`, 'Remover pontos', { estilo: ButtonStyle.Danger, emoji: icone('limite'), desativado: c.saldo <= 0 }),
			botao(`${KPA}:cliente:${userId}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${KPA}:cliente:${userId}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		),
	];
	return painel(container(itens, corDe(guild.id)), linha(botao(`${KPA}:clientes`, 'Voltar', { emoji: icone('voltar') })));
}

// ---------- Pedidos ----------

type FiltroDePedidos = 'todos' | 'aguardando' | 'creditados' | 'outros';
const FILTROS_DE_PEDIDOS: Record<FiltroDePedidos, { nome: string; vale: (p: PedidoProcessado) => boolean }> = {
	todos: { nome: 'Todos', vale: () => true },
	aguardando: { nome: 'Esperando vínculo', vale: (p) => p.status === 'aguardando' },
	creditados: { nome: 'Creditados', vale: (p) => p.status === 'creditado' },
	outros: { nome: 'Estornados e outros', vale: (p) => p.status !== 'aguardando' && p.status !== 'creditado' },
};
const ICONES_DOS_PEDIDOS: Record<StatusDoPedido, Parameters<typeof icone>[0]> = {
	creditado: 'cor_verde',
	aguardando: 'relogio',
	ignorado: 'cor_cinza',
	estornado: 'restaurar',
	cancelado: 'fechar',
	expirado: 'ampulheta',
};

export function painelPedidos(guild: Guild, filtro: FiltroDePedidos, pagina: number, aviso?: string): Painel {
	const todos = Object.values(pontos().pedidos).sort((a, b) => b.processadoEm - a.processadoEm);
	const lista1 = todos.filter(FILTROS_DE_PEDIDOS[filtro].vale);
	const paginas = Math.max(1, Math.ceil(lista1.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const vez = lista1.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const topo = [`## ${icone('pedido')} Pedidos processados${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`, '-# Só pedidos pagos depois de ligar os pontos. Pendentes, expirados e cancelados nunca ganham.'];
	if (aviso) topo.push(aviso);
	const linhas = vez.map((x) => {
		const quem = x.userId ? `<@${x.userId}>` : 'sem Discord ligado';
		const valor = x.status === 'creditado' ? ` · +${x.pontos.toLocaleString('pt-BR')}` : x.status === 'estornado' ? ` · −${x.pontos.toLocaleString('pt-BR')}` : '';
		return `${icone(ICONES_DOS_PEDIDOS[x.status])} \`${x.id}\` · ${quem}${valor} · ${formatarPreco(x.total)} · <t:${s(x.processadoEm)}:d>${x.motivo && x.status !== 'creditado' ? `\n-# ${trecho(x.motivo, 100)}` : ''}`;
	});
	return painel(
		container(
			[
				texto(topo.join('\n')),
				linha(
					...(Object.keys(FILTROS_DE_PEDIDOS) as FiltroDePedidos[]).map((f) =>
						botao(`${KPA}:pedidos:${f}:0`, FILTROS_DE_PEDIDOS[f].nome, { estilo: f === filtro ? ButtonStyle.Primary : ButtonStyle.Secondary }),
					),
				),
				separador(),
				texto(linhas.length ? caber(linhas, 3300) : `${icone('info')} Nenhum pedido aqui ainda.`),
				linha(
					botao(`${KPA}:ler`, 'Ler agora', { emoji: icone('restaurar'), desativado: !configDosPontos().ativo || !lojaConfigurada() }),
					botao(`${KPA}:consultar`, 'Consultar pedido', { emoji: icone('pedido'), desativado: !lojaConfigurada() }),
				),
			],
			corDe(guild.id),
		),
		linha(
			voltarAoInicio(),
			botao(`${KPA}:pedidos:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${KPA}:pedidos:${filtro}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		),
	);
}

// ---------- Estatísticas e auditoria ----------

export function painelEstatisticas(guild: Guild): Painel {
	const e = pontos();
	const carteiras = Object.values(e.carteiras);
	const somar = (motivo: string) => todosOsMovimentos().reduce((n, m) => (m.motivo === motivo ? n + m.valor : n), 0);
	const pedidos = Object.values(e.pedidos);
	const conta = (st: StatusDoPedido) => pedidos.filter((p) => p.status === st).length;
	const resgates = Object.values(e.resgates).filter((x) => x.guildId === guild.id);
	const porStatus = (Object.keys(NOMES_DOS_STATUS) as Resgate['status'][]).map((st) => [st, resgates.filter((x) => x.status === st).length] as const).filter(([, n]) => n > 0);
	const top = [...lojaDe(guild.id).recompensas].sort((a, b) => b.resgatados - a.resgatados).slice(0, 5);
	const linhas = [
		`## ${icone('grafico')} Estatísticas dos Kiro Points`,
		`### ${icone('moedas')} Pontos`,
		`• **${carteiras.filter((c) => c.saldo > 0).length}** carteiras com saldo · **${formatarPontos(carteiras.reduce((n, c) => n + c.saldo, 0))}** em circulação${carteiras.some((c) => c.devendo) ? ` · ${carteiras.reduce((n, c) => n + c.devendo, 0).toLocaleString('pt-BR')} devendo` : ''}`,
		`• Entraram: **${somar('compra').toLocaleString('pt-BR')}** por compras · **${somar('roleta').toLocaleString('pt-BR')}** da roleta · **${somar('ajuste').toLocaleString('pt-BR')}** em ajustes`,
		`• Saíram: **${Math.abs(somar('resgate')).toLocaleString('pt-BR')}** em resgates (${somar('devolucao').toLocaleString('pt-BR')} devolvidos) · **${Math.abs(somar('estorno') + somar('divida')).toLocaleString('pt-BR')}** por reembolsos`,
		`### ${icone('pedido')} Pedidos`,
		`• ${conta('creditado')} creditados · ${conta('aguardando')} esperando o vínculo · ${conta('estornado')} estornados · ${conta('ignorado')} ignorados · ${conta('cancelado')} cancelados · ${conta('expirado')} expirados`,
		`### ${icone('pacote')} Resgates aqui`,
		`• ${porStatus.length ? porStatus.map(([st, n]) => `${n} ${NOMES_DOS_STATUS[st]}`).join(' · ') : 'nenhum ainda'}`,
	];
	if (top.some((r) => r.resgatados > 0)) linhas.push(`### ${icone('trofeu')} Mais resgatadas`, ...top.filter((r) => r.resgatados > 0).map((r, n) => `**${n + 1}.** ${trecho(r.nome, 50)} — ${r.resgatados}`));
	return painel(container([texto(caber(linhas, 3800))], corDe(guild.id)), linha(voltarAoInicio()));
}

export function painelAuditoria(guild: Guild, pagina: number): Painel {
	const { itens, total } = auditoriaDosPontos({ pagina, porPagina: POR_PAGINA, guildId: guild.id });
	const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = itens.map((a) => `-# <t:${s(a.em)}:f>\n${a.por ? `<@${a.por}>` : '**Bot**'} ${NOMES_DAS_ACOES[a.acao] ?? a.acao}${a.detalhes ? `: ${trecho(a.detalhes, 160)}` : ''}`);
	return painel(
		container([texto(`## ${icone('logs')} Auditoria${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}\n-# Cada ação da equipe nos Kiro Points, com quem fez e quando.`), separador(), texto(linhas.length ? linhas.join('\n') : `${icone('info')} Nada ainda.`)], corDe(guild.id)),
		linha(
			voltarAoInicio(),
			botao(`${KPA}:audit:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${KPA}:audit:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		),
	);
}

// ---------- Vínculos do site ----------

export function painelSite(guild: Guild, aviso?: string): Painel {
	const api = apiDoSite();
	const l = leituraDoSite();
	const host = api ? (() => { try { return new URL(api.url).host; } catch { return api.url; } })() : null;
	const linhas = [
		`## ${icone('link')} Vínculos do site`,
		'-# O site manda o vínculo da conta da loja com a conta do Discord (pelo login com o Discord) para a API de vínculos, um Worker da Cloudflare (tools/kiro-points-api). O bot lê os vínculos novos a cada leitura. O site nunca manda compras: elas vêm direto da Ereemby.',
	];
	if (aviso) linhas.push(aviso);
	linhas.push(
		'',
		api ? `${icone('cor_verde')} **Configurada** (${api.origem === 'env' ? 'pelo .env' : 'pelo painel'}) · \`${host}\`` : `${icone('cor_vermelho')} **Não configurada**`,
		l ? (l.ok ? `-# Última leitura <t:${s(l.em)}:R>: ${l.lidos} ${l.lidos === 1 ? 'mudança' : 'mudanças'}.` : `-# ${icone('aviso')} Problema <t:${s(l.em)}:R>: ${trecho(l.motivo ?? 'erro', 160)}`) : '-# Ainda não li a API.',
		`-# ${Object.keys(pontos().vinculos).length} vínculos guardados (só o hash do e-mail e o ID do Discord). A documentação para quem faz o site está em docs/kiro-points-site.md.`,
	);
	return painel(
		container(
			[
				texto(linhas.join('\n')),
				linha(
					botao(`${KPA}:site-config`, 'Configurar', { estilo: ButtonStyle.Primary, emoji: icone('chave') }),
					botao(`${KPA}:site-testar`, 'Testar', { emoji: icone('teste'), desativado: !api }),
					botao(`${KPA}:site-tirar`, 'Desconectar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !api || api.origem === 'env' }),
				),
			],
			corDe(guild.id),
		),
		linha(voltarAoInicio()),
	);
}

// ---------- Modais ----------

function modalConfig() {
	const c = configDosPontos();
	return new ModalBuilder()
		.setCustomId(`${KPA}:m:config`)
		.setTitle('Configurar os Kiro Points')
		.addLabelComponents(
			rotulo('Pontos por compra aprovada', 'De 1 a 100.000. Vale para as próximas compras.').setTextInputComponent(campo('pontos', { obrigatorio: true, max: 7, valor: String(c.pontosPorCompra) })),
			rotulo('Compra mínima para ganhar (R$)', 'Ex: 0,01 (toda compra paga) ou 10,00.').setTextInputComponent(campo('minimo', { obrigatorio: true, max: 10, valor: (c.valorMinimo / 100).toFixed(2).replace('.', ',') })),
			rotulo('Ler os pedidos a cada (minutos)', 'De 1 a 60. A Ereemby aceita 300 leituras por minuto.').setTextInputComponent(campo('intervalo', { obrigatorio: true, max: 2, valor: String(c.intervaloMin) })),
			rotulo('Dias esperando o vínculo do Discord', 'De 1 a 365. Depois disso a compra sem Discord ligado não ganha mais.').setTextInputComponent(campo('dias', { obrigatorio: true, max: 3, valor: String(c.diasAguardando) })),
			rotulo('Mandar DM quando ganhar ou perder pontos').setCheckboxComponent(new CheckboxBuilder().setCustomId('dm').setDefault(c.dmAoGanhar)),
		);
}

function modalTextos(guild: Guild) {
	const l = lojaDe(guild.id);
	return new ModalBuilder()
		.setCustomId(`${KPA}:m:textos`)
		.setTitle('Textos e cor da loja')
		.addTextDisplayComponents(texto('Use `{loja}` para o nome da loja e `{pontos}` para os pontos de cada compra. Vazio volta ao padrão.'))
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { max: 100, valor: l.textos.titulo, dica: PADRAO_TEXTOS_DA_LOJA.titulo })),
			rotulo('Descrição').setTextInputComponent(campo('descricao', { longo: true, max: 400, valor: l.textos.descricao, dica: PADRAO_TEXTOS_DA_LOJA.descricao })),
			rotulo('Como funciona').setTextInputComponent(campo('como', { longo: true, max: 700, valor: l.textos.comoFunciona })),
			rotulo('Cor da faixa', 'Em hexadecimal, como #5865F2. Vazio = a cor do tema.').setTextInputComponent(campo('cor', { max: 7, valor: l.cor === null ? undefined : corHex(l.cor) })),
		);
}

function modalAjuste(userId: string, tipo: 'add' | 'rem') {
	return new ModalBuilder()
		.setCustomId(`${KPA}:m:ajuste:${userId}:${tipo}`)
		.setTitle(tipo === 'add' ? 'Adicionar pontos' : 'Remover pontos')
		.addLabelComponents(
			rotulo('Quantos pontos', 'De 1 a 1.000.000.').setTextInputComponent(campo('valor', { obrigatorio: true, max: 9 })),
			rotulo('Motivo', 'Fica no extrato do cliente e na auditoria.').setTextInputComponent(campo('motivo', { obrigatorio: true, max: 200, dica: 'Ex: compra feita antes de ligar os pontos' })),
		);
}

// ---------- Rotas ----------

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith(`${KPA}:`)) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Abre o painel (do botão "Loja de Pontos" do /painel). */
export const abrirPainelPontos = (i: Componente) => mostrar(i, painelPontos(i.guild));

async function tratarPainel(i: Componente) {
	const guild = i.guild;
	const [, acao, a, b] = i.customId.split(':');
	const voltar = (aviso?: string) => mostrar(i, painelPontos(guild, aviso));
	const naRecompensa = (id: string, aviso?: string) => mostrar(i, painelRecompensa(guild, id, aviso));

	switch (acao) {
		case 'inicio':
			return voltar();

		case 'ligar': {
			if (!(await podeMudarGeral(i))) return voltar(SO_NO_PRINCIPAL());
			const ligar = !configDosPontos().ativo;
			transacao((t) => {
				const c = t.e.config;
				c.ativo = ligar;
				if (ligar && c.inicio === null) {
					// Só as compras aprovadas daqui para frente ganham pontos
					c.inicio = t.agora;
					c.marcas.pedidos = new Date(t.agora).toISOString();
					c.marcas.clientes = new Date(t.agora).toISOString();
				}
				if (ligar && !c.servidorPrincipal) c.servidorPrincipal = guild.id;
				t.auditar(guild.id, i.user.id, ligar ? 'ligou' : 'desligou', ligar ? `pontos por compra: ${c.pontosPorCompra}` : '');
			});
			atualizarTodasAsLojas(i.client);
			return voltar(ligar ? ok(`Kiro Points ligados. Cada compra aprovada a partir de agora vale ${formatarPontos(configDosPontos().pontosPorCompra)}.`) : ok('Kiro Points desligados: a leitura e os resgates param até ligar de novo (nada se perde).'));
		}

		case 'ler': {
			await i.deferUpdate();
			await lerPontosAgora(i.client).catch(() => {});
			const l = leituraDosPedidos();
			return mostrar(i, painelPontos(guild, l?.ok ? ok(`Li ${l.lidos === 1 ? '1 pedido' : `${l.lidos} pedidos`} agora.`) : `${icone('aviso')} ${maiuscula(l?.motivo ?? 'não consegui ler agora')}.`));
		}

		case 'config':
			if (!(await podeMudarGeral(i))) return voltar(SO_NO_PRINCIPAL());
			return i.showModal(modalConfig());
		case 'textos':
			return i.showModal(modalTextos(guild));

		case 'canal': {
			if (!i.isChannelSelectMenu()) return;
			const id = i.values[0] ?? null;
			const antes = lojaDe(guild.id).canalId;
			transacao((t) => {
				lojaNaTransacao(t, guild.id).canalId = id;
				t.auditar(guild.id, i.user.id, 'canal', id ? `<#${id}>` : 'nenhum');
			});
			const falta = pendenciasDaLoja(guild);
			if (falta.length) return voltar(`${icone('aviso')} Canal salvo, mas falta ${falta.join(' e ')}.`);
			// A loja já estava em outro canal: muda para o novo
			if (lojaDe(guild.id).mensagem && antes !== id) {
				await i.deferUpdate();
				const r = await publicarLoja(guild);
				return mostrar(i, painelPontos(guild, r.ok ? ok(`Loja movida para <#${id}>.`) : `${icone('aviso')} Canal salvo, mas não consegui mover a loja: ${r.erro}.`));
			}
			return voltar(ok(`Canal da loja: <#${id}>.`));
		}

		case 'publicar':
		case 'publicar-novo': {
			await i.deferUpdate();
			const r = await publicarLoja(guild, { novaMensagem: acao === 'publicar-novo' });
			if (r.ok) transacao((t) => t.auditar(guild.id, i.user.id, 'publicou', r.editada ? 'atualizou a mensagem' : 'postou a mensagem'));
			return mostrar(i, painelPontos(guild, r.ok ? ok(r.editada ? 'Loja atualizada.' : `Loja publicada: [ver a mensagem](${r.url}).`) : `${icone('aviso')} Não consegui publicar: ${r.erro}.`));
		}
		case 'tirar': {
			await i.deferUpdate();
			const tirou = await tirarLoja(guild);
			if (tirou) transacao((t) => t.auditar(guild.id, i.user.id, 'tirou', ''));
			return mostrar(i, painelPontos(guild, tirou ? ok('Loja tirada do canal.') : undefined));
		}

		// Recompensas
		case 'recompensas':
			return mostrar(i, painelRecompensas(guild));
		case 'rec-escolher':
			if (!i.isStringSelectMenu()) return;
			return naRecompensa(i.values[0] ?? '');
		case 'rec':
			return naRecompensa(a);
		case 'rec-nova':
			if (lojaDe(guild.id).recompensas.length >= MAX_RECOMPENSAS) return mostrar(i, painelRecompensas(guild, `${icone('aviso')} Cada loja tem no máximo ${MAX_RECOMPENSAS} recompensas.`));
			return i.showModal(modalRecompensa());
		case 'rec-exemplos': {
			try {
				const feitas = transacao((t) => {
					if (lojaNaTransacao(t, guild.id).recompensas.length) throw new ErroDosPontos('a loja já tem recompensas', 'invalido');
					const r = criarExemplos(t, guild.id);
					t.auditar(guild.id, i.user.id, 'exemplos', r.map((x) => x.nome).join(', '));
					return r;
				});
				agendarAtualizacaoDaLoja(guild);
				return mostrar(i, painelRecompensas(guild, ok(`Criei ${feitas.length} recompensas de exemplo. Revise custos e entregas antes de publicar: elas começam manuais (a equipe entrega).`)));
			} catch (e) {
				return mostrar(i, painelRecompensas(guild, erroEmTexto(e)));
			}
		}
		case 'rec-editar': {
			const r = lojaDe(guild.id).recompensas.find((x) => x.id === a);
			if (!r) return mostrar(i, painelRecompensas(guild, `${icone('aviso')} Essa recompensa não existe mais.`));
			return i.showModal(modalRecompensa(r));
		}
		case 'rec-modo':
		case 'rec-ativo': {
			try {
				const texto1 = transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (acao === 'rec-modo') {
						r.modo = r.modo === 'automatico' ? 'manual' : 'automatico';
						t.auditar(guild.id, i.user.id, 'recompensa_modo', `${r.id} · ${r.nome} → ${r.modo}`);
						return r.modo === 'automatico' ? 'Agora é automático: confere, desconta e entrega na hora.' : 'Agora é manual: desconta e abre um atendimento privado para a equipe.';
					}
					r.ativo = !r.ativo;
					t.auditar(guild.id, i.user.id, r.ativo ? 'recompensa_ativada' : 'recompensa_desativada', `${r.id} · ${r.nome}`);
					r.atualizadaEm = t.agora;
					return r.ativo ? 'Recompensa ativada.' : 'Recompensa desativada: saiu da loja.';
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(texto1));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-entrega': {
			if (!i.isStringSelectMenu()) return;
			const tipo = i.values[0] as Entrega['tipo'];
			try {
				transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (r.entrega.tipo === tipo) return t.descartar();
					if (r.entrega.tipo === 'codigo' && r.entrega.codigos.length) throw new ErroDosPontos(`apague os ${r.entrega.codigos.length} códigos antes de trocar a entrega`, 'invalido');
					r.entrega = tipo === 'cargo' ? { tipo, cargoId: null, horas: null } : tipo === 'codigo' ? { tipo, codigos: [] } : tipo === 'roleta' ? { tipo, premios: [] } : { tipo: 'nenhuma' };
					if (tipo === 'nenhuma') r.modo = 'manual';
					r.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_entrega', `${r.id} · ${r.nome} → ${tipo}`);
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(tipo === 'nenhuma' ? 'A equipe entrega à mão (o modo ficou manual).' : 'Entrega trocada: termine de configurar abaixo.'));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-cargo': {
			if (!i.isRoleSelectMenu()) return;
			const cargo = guild.roles.cache.get(i.values[0] ?? '');
			const problema = problemaDoCargoDeMembro(guild, cargo);
			if (problema || !cargo) {
				const nome = cargo ? cargo.toString() : 'o cargo';
				return naRecompensa(a, `${icone('aviso')} ${maiuscula(problema?.tipo === 'perigoso' ? `${nome} tem permissões de moderação (${problema.permissoes.join(', ')}), então não vou dar esse cargo como recompensa` : explicarProblemaDoCargo(problema ?? { tipo: 'apagado' }, nome))}.`);
			}
			try {
				transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (r.entrega.tipo !== 'cargo') throw new ErroDosPontos('a entrega dessa recompensa não é por cargo', 'invalido');
					r.entrega.cargoId = cargo.id;
					r.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_entrega', `${r.id} · ${r.nome} → cargo ${cargo.name}`);
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(`Cargo da entrega: ${cargo}.`));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-horas': {
			const r = lojaDe(guild.id).recompensas.find((x) => x.id === a);
			if (r?.entrega.tipo !== 'cargo') return naRecompensa(a);
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:rec-horas:${a}`)
					.setTitle('Tempo do cargo')
					.addLabelComponents(
						rotulo('Por quantas horas', `De 1 a ${LIMITES.horasMax.toLocaleString('pt-BR')}. Vazio = o cargo fica para sempre.`).setTextInputComponent(
							campo('horas', { max: 4, valor: r.entrega.horas ? String(r.entrega.horas) : undefined, dica: 'Ex: 24' }),
						),
					),
			);
		}
		case 'rec-codigos':
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:rec-codigos:${a}`)
					.setTitle('Adicionar códigos')
					.addTextDisplayComponents(texto('Um código por linha (vírgula também separa). Cada resgate entrega um código, e ele sai da lista. Crie os cupons na Ereemby antes: o bot não cria cupons.'))
					.addLabelComponents(rotulo('Códigos').setTextInputComponent(campo('codigos', { longo: true, obrigatorio: true, max: 4000 }))),
			);
		case 'rec-limpar': {
			const r = lojaDe(guild.id).recompensas.find((x) => x.id === a);
			if (r?.entrega.tipo !== 'codigo' || !r.entrega.codigos.length) return naRecompensa(a);
			const n = r.entrega.codigos.length;
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('lixeira'),
					titulo: `Apagar ${n === 1 ? 'o código' : `os ${n} códigos`} de ${trecho(r.nome, 60)}?`,
					linhas: ['Eles somem do bot e não dá para recuperar. A recompensa fica sem estoque até você adicionar outros.', '-# Os códigos que já foram entregues continuam no histórico dos resgates.'],
					sim: { id: `${KPA}:rec-limpar-sim:${a}`, rotulo: 'Sim, apagar' },
					nao: { id: `${KPA}:rec:${a}` },
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		case 'rec-limpar-sim': {
			try {
				const n = transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (r.entrega.tipo !== 'codigo') return 0;
					const qtd = r.entrega.codigos.length;
					r.entrega.codigos = [];
					r.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_codigos', `${r.id} · ${r.nome}: apagou ${qtd} códigos`);
					return qtd;
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(`Apaguei ${n} ${n === 1 ? 'código' : 'códigos'}.`));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-roleta': {
			const r = lojaDe(guild.id).recompensas.find((x) => x.id === a);
			if (r?.entrega.tipo !== 'roleta') return naRecompensa(a);
			const outras = lojaDe(guild.id).recompensas.filter((x) => x.id !== a && x.entrega.tipo !== 'roleta');
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:rec-roleta:${a}`)
					.setTitle('Prêmios da roleta')
					.addTextDisplayComponents(
						texto(
							`Um prêmio por linha: \`peso | 500 pontos\` ou \`peso | id da recompensa\`. O peso é a chance (pesos 40 e 10 = 80% e 20%).\n-# Recompensas: ${outras.length ? outras.map((x) => `\`${x.id}\` ${trecho(x.nome, 30)}`).join(' · ').slice(0, 900) : 'nenhuma ainda'}`,
						),
					)
					.addLabelComponents(rotulo('Prêmios').setTextInputComponent(campo('premios', { longo: true, obrigatorio: true, max: 1000, valor: premiosEmTexto(r.entrega.premios) || undefined, dica: '40 | 500 pontos\n25 | r1' }))),
			);
		}
		case 'rec-regras': {
			const r = lojaDe(guild.id).recompensas.find((x) => x.id === a);
			if (!r) return mostrar(i, painelRecompensas(guild));
			const cargo = new RoleSelectMenuBuilder().setCustomId('cargo').setPlaceholder('Todo mundo pode').setRequired(false).setMinValues(0).setMaxValues(1);
			if (r.regras.cargoExigido && guild.roles.cache.has(r.regras.cargoExigido)) cargo.setDefaultRoles(r.regras.cargoExigido);
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:rec-regras:${a}`)
					.setTitle('Regras da recompensa')
					.addLabelComponents(
						rotulo('Limite por pessoa', 'Vazio = sem limite.').setTextInputComponent(campo('limite', { max: 5, valor: r.regras.limitePorPessoa !== null ? String(r.regras.limitePorPessoa) : undefined })),
						rotulo('Horas entre dois resgates da mesma pessoa', 'Vazio = sem espera.').setTextInputComponent(campo('intervalo', { max: 4, valor: r.regras.intervaloHoras !== null ? String(r.regras.intervaloHoras) : undefined })),
						rotulo('Só quem tem este cargo', 'Vazio = todo mundo.').setRoleSelectMenuComponent(cargo),
					),
			);
		}
		case 'rec-excluir':
			return mostrar(i, confirmarExclusao(guild, a));
		case 'rec-excluir-sim': {
			try {
				const nome = transacao((t) => {
					const loja = lojaNaTransacao(t, guild.id);
					const r = recompensaNaTransacao(t, guild.id, a);
					loja.recompensas = loja.recompensas.filter((x) => x.id !== a);
					// Prêmios de roleta que eram essa recompensa saem da roleta
					for (const outra of loja.recompensas) if (outra.entrega.tipo === 'roleta') outra.entrega.premios = outra.entrega.premios.filter((p) => p.recompensaId !== a);
					t.auditar(guild.id, i.user.id, 'recompensa_excluida', `${r.id} · ${r.nome}`);
					return r.nome;
				});
				agendarAtualizacaoDaLoja(guild);
				return mostrar(i, painelRecompensas(guild, ok(`**${trecho(nome, 60)}** foi excluída.`)));
			} catch (e) {
				return mostrar(i, painelRecompensas(guild, erroEmTexto(e)));
			}
		}

		// Resgates
		case 'resgates':
			return mostrar(i, painelResgates(guild, (a in FILTROS_DE_RESGATES ? a : 'abertos') as FiltroDeResgates, Number(b) || 0));
		case 'resgate-escolher':
			if (!i.isStringSelectMenu()) return;
			return mostrar(i, painelResgate(guild, i.values[0] ?? ''));
		case 'resgate':
			return mostrar(i, painelResgate(guild, a));
		case 'res-aprovar':
		case 'res-entregue': {
			await i.deferUpdate();
			try {
				const x = await agirNoResgate(guild, a, acao === 'res-aprovar' ? 'aprovar' : 'entregue', i.user.id, null, corDe(guild.id));
				agendarAtualizacaoDaLoja(guild);
				return mostrar(i, painelResgate(guild, a, ok(`Resgate ${x.id}: ${NOMES_DOS_STATUS[x.status]}.`)));
			} catch (e) {
				return mostrar(i, painelResgate(guild, a, erroEmTexto(e)));
			}
		}
		case 'res-recusar':
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:res-recusar:${a}`)
					.setTitle(`Recusar o resgate ${a}`.slice(0, 45))
					.addLabelComponents(rotulo('Motivo (o cliente recebe por DM)', 'Opcional. Os pontos voltam ao cliente na hora.').setTextInputComponent(campo('motivo', { longo: true, max: 300 }))),
			);
		case 'res-abrir': {
			await i.deferUpdate();
			const r = await abrirAtendimento(guild, a, corDe(guild.id));
			return mostrar(i, painelResgate(guild, a, r.ok ? ok('Atendimento aberto.') : `${icone('aviso')} Não consegui abrir o atendimento: ${r.motivo ?? 'erro'}.`));
		}
		case 'canal-resgates': {
			if (!i.isChannelSelectMenu()) return;
			const id = i.values[0] ?? null;
			transacao((t) => {
				lojaNaTransacao(t, guild.id).canalResgatesId = id;
				t.auditar(guild.id, i.user.id, 'canal_resgates', id ? `<#${id}>` : 'o canal da loja');
			});
			return mostrar(i, painelResgates(guild, 'abertos', 0, ok(id ? `Os atendimentos abrem em <#${id}>.` : 'Os atendimentos abrem no canal da loja.')));
		}
		case 'suporte': {
			const incluir = transacao((t) => {
				const l = lojaNaTransacao(t, guild.id);
				l.incluirSuporte = !l.incluirSuporte;
				t.auditar(guild.id, i.user.id, 'suporte', l.incluirSuporte ? 'Cargos de Suporte também atendem' : 'só os Cargos de Administrador');
				return l.incluirSuporte;
			});
			return mostrar(i, painelResgates(guild, 'abertos', 0, ok(incluir ? 'Os Cargos de Suporte também atendem os resgates.' : 'Só os Cargos de Administrador atendem os resgates.')));
		}

		// Clientes
		case 'clientes':
			await i.deferUpdate();
			return mostrar(i, await painelClientes(guild));
		case 'cliente-escolher': {
			if (!i.isUserSelectMenu()) return;
			const u = i.users.first();
			if (!u) return mostrar(i, await painelClientes(guild));
			if (u.bot) return mostrar(i, await painelClientes(guild, `${icone('aviso')} Bots não têm Kiro Points.`));
			return mostrar(i, painelCliente(guild, u.id, 0));
		}
		case 'cliente':
			if (!ehIdDoDiscord(a)) return mostrar(i, await painelClientes(guild));
			return mostrar(i, painelCliente(guild, a, Number(b) || 0));
		case 'cliente-add':
		case 'cliente-rem':
			if (!ehIdDoDiscord(a)) return mostrar(i, await painelClientes(guild));
			if (!(await podeMudarGeral(i))) return mostrar(i, painelCliente(guild, a, 0, SO_NO_PRINCIPAL()));
			return i.showModal(modalAjuste(a, acao === 'cliente-add' ? 'add' : 'rem'));

		// Pedidos
		case 'pedidos':
			return mostrar(i, painelPedidos(guild, (a in FILTROS_DE_PEDIDOS ? a : 'todos') as FiltroDePedidos, Number(b) || 0));
		case 'consultar':
			if (!(await podeMudarGeral(i))) return mostrar(i, painelPedidos(guild, 'todos', 0, SO_NO_PRINCIPAL()));
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${KPA}:m:consultar`)
					.setTitle('Consultar um pedido')
					.addTextDisplayComponents(texto('Busco o pedido na Ereemby e aplico as regras agora (sem repetir pontos já dados).'))
					.addLabelComponents(rotulo('ID do pedido', 'Começa com ord_').setTextInputComponent(campo('id', { obrigatorio: true, max: 80, dica: 'ord_...' }))),
			);

		case 'estat':
			return mostrar(i, painelEstatisticas(guild));
		case 'audit':
			return mostrar(i, painelAuditoria(guild, Number(a) || 0));

		// Vínculos do site (só o dono do bot)
		case 'site':
		case 'site-config':
		case 'site-testar':
		case 'site-tirar':
		case 'site-tirar-sim': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (acao === 'site') return mostrar(i, painelSite(guild));
			if (acao === 'site-config') {
				return i.showModal(
					new ModalBuilder()
						.setCustomId(`${KPA}:m:site`)
						.setTitle('API de vínculos do site')
						.addTextDisplayComponents(texto('O endereço do Worker e o segredo do bot (KIRO_SEGREDO_BOT no Worker). O segredo nunca aparece de novo aqui.'))
						.addLabelComponents(
							rotulo('Endereço do Worker', 'Ex: https://kiro-points-api.seu-usuario.workers.dev').setTextInputComponent(campo('url', { obrigatorio: true, max: 200, valor: configDosPontos().site.url ?? undefined })),
							rotulo('Segredo do bot').setTextInputComponent(campo('segredo', { obrigatorio: true, max: 200 })),
						),
				);
			}
			if (acao === 'site-testar') {
				await i.deferUpdate();
				const r = await testarApiDoSite();
				return mostrar(i, painelSite(guild, r.ok ? ok('A API de vínculos respondeu e aceitou o segredo do bot.') : `${icone('aviso')} ${maiuscula(r.motivo ?? 'erro')}.`));
			}
			if (acao === 'site-tirar') {
				return mostrar(
					i,
					painelConfirmar({
						emoji: icone('aviso'),
						titulo: 'Desconectar a API de vínculos?',
						linhas: ['Eu esqueço o endereço e o segredo, e paro de receber os vínculos novos do site. Para ligar de novo, você precisa colar o segredo outra vez.', '-# Os vínculos que já chegaram continuam valendo.'],
						sim: { id: `${KPA}:site-tirar-sim`, rotulo: 'Sim, desconectar', emoji: icone('lixeira') },
						nao: { id: `${KPA}:site` },
						emojiVoltar: icone('voltar'),
					}),
				);
			}
			transacao((t) => {
				t.e.config.site.url = null;
				t.e.config.site.segredo = null;
				t.auditar(guild.id, i.user.id, 'site', 'desconectou a API de vínculos');
			});
			return mostrar(i, painelSite(guild, ok('API de vínculos desconectada (os vínculos já lidos continuam valendo).')));
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const guild = i.guild;
	const [, , tipo, a, b] = i.customId.split(':');
	const naRecompensa = (id: string, aviso?: string) => mostrar(i, painelRecompensa(guild, id, aviso));
	switch (tipo) {
		case 'config': {
			if (!(await podeMudarGeral(i))) return mostrar(i, painelPontos(guild, SO_NO_PRINCIPAL()));
			const pontosPorCompra = lerInteiro(i.fields.getTextInputValue('pontos'), 1, 100_000);
			const minimoTexto = i.fields.getTextInputValue('minimo').trim().replace(/\s|R\$/gi, '').replace(/\./g, '').replace(',', '.');
			const minimo = /^\d{1,7}(\.\d{1,2})?$/.test(minimoTexto) ? Math.round(Number(minimoTexto) * 100) : null;
			const intervalo = lerInteiro(i.fields.getTextInputValue('intervalo'), 1, 60);
			const dias = lerInteiro(i.fields.getTextInputValue('dias'), 1, 365);
			const erros = [
				pontosPorCompra === null && 'pontos por compra: de 1 a 100.000',
				(minimo === null || minimo < 1) && 'compra mínima: de R$ 0,01 para cima',
				intervalo === null && 'intervalo: de 1 a 60 minutos',
				dias === null && 'dias esperando: de 1 a 365',
			].filter(Boolean);
			if (erros.length) return mostrar(i, painelPontos(guild, `${icone('aviso')} Não salvei: ${erros.join('; ')}.`));
			const dm = (() => {
				try {
					return i.fields.getCheckbox('dm');
				} catch {
					return false;
				}
			})();
			transacao((t) => {
				const c = t.e.config;
				const antes = `${c.pontosPorCompra}/${c.valorMinimo}/${c.intervaloMin}/${c.diasAguardando}/${c.dmAoGanhar}`;
				c.pontosPorCompra = pontosPorCompra!;
				c.valorMinimo = minimo!;
				c.intervaloMin = intervalo!;
				c.diasAguardando = dias!;
				c.dmAoGanhar = dm;
				t.auditar(guild.id, i.user.id, 'config', `${antes} → ${c.pontosPorCompra}/${c.valorMinimo}/${c.intervaloMin}/${c.diasAguardando}/${c.dmAoGanhar} (pontos/mínimo em centavos/intervalo/dias/DM)`);
			});
			atualizarTodasAsLojas(i.client);
			return mostrar(i, painelPontos(guild, ok('Configuração salva.')));
		}
		case 'textos': {
			const corTexto = i.fields.getTextInputValue('cor').trim();
			let cor: number | null = null;
			if (corTexto) {
				const m = /^#?([0-9a-f]{6})$/i.exec(corTexto);
				if (!m) return mostrar(i, painelPontos(guild, `${icone('aviso')} A cor precisa ser hexadecimal, como #5865F2.`));
				cor = parseInt(m[1], 16);
			}
			transacao((t) => {
				const l = lojaNaTransacao(t, guild.id);
				l.textos = {
					titulo: i.fields.getTextInputValue('titulo').trim().slice(0, 100) || PADRAO_TEXTOS_DA_LOJA.titulo,
					descricao: i.fields.getTextInputValue('descricao').trim().slice(0, 400) || PADRAO_TEXTOS_DA_LOJA.descricao,
					comoFunciona: i.fields.getTextInputValue('como').trim().slice(0, 700) || PADRAO_TEXTOS_DA_LOJA.comoFunciona,
				};
				l.cor = cor;
				t.auditar(guild.id, i.user.id, 'textos', `título: ${l.textos.titulo.slice(0, 60)}${cor !== null ? ` · cor ${corHex(cor)}` : ''}`);
			});
			agendarAtualizacaoDaLoja(guild, 500);
			return mostrar(i, painelPontos(guild, ok('Textos salvos. A mensagem da loja se atualiza em instantes.')));
		}
		case 'rec-nova':
		case 'rec-editar': {
			try {
				const dados = lerDadosDoModal(i);
				const r = transacao((t) => {
					if (tipo === 'rec-nova') {
						const nova = criarRecompensa(t, guild.id, dados);
						t.auditar(guild.id, i.user.id, 'recompensa_criada', `${nova.id} · ${nova.nome} · ${nova.custo} pontos · ${nova.modo}`);
						return nova;
					}
					const x = recompensaNaTransacao(t, guild.id, a);
					const antes = `${x.nome} · ${x.custo} · ${x.estoque ?? '∞'} · ${x.modo}`;
					Object.assign(x, dados, { atualizadaEm: t.agora });
					if (x.modo === 'automatico' && x.entrega.tipo === 'nenhuma') x.modo = 'manual';
					t.auditar(guild.id, i.user.id, 'recompensa_editada', `${x.id}: ${antes} → ${x.nome} · ${x.custo} · ${x.estoque ?? '∞'} · ${x.modo}`);
					return x;
				});
				agendarAtualizacaoDaLoja(guild);
				const aviso = r.modo === 'manual' && dados.modo === 'automatico' ? `${icone('info')} Ficou manual: para ser automático, escolha a entrega (cargo, código ou roleta) e depois troque o modo.` : ok(tipo === 'rec-nova' ? 'Recompensa criada. Escolha como entregar abaixo.' : 'Recompensa salva.');
				return naRecompensa(r.id, aviso);
			} catch (e) {
				return tipo === 'rec-nova' ? mostrar(i, painelRecompensas(guild, erroEmTexto(e))) : naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-horas': {
			const textoHoras = i.fields.getTextInputValue('horas').trim();
			const horas = textoHoras ? lerInteiro(textoHoras, 1, LIMITES.horasMax) : null;
			if (textoHoras && horas === null) return naRecompensa(a, `${icone('aviso')} As horas vão de 1 a ${LIMITES.horasMax.toLocaleString('pt-BR')} (ou vazio, para sempre).`);
			try {
				transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (r.entrega.tipo !== 'cargo') throw new ErroDosPontos('a entrega dessa recompensa não é por cargo', 'invalido');
					r.entrega.horas = horas;
					t.auditar(guild.id, i.user.id, 'recompensa_entrega', `${r.id} · ${r.nome} → cargo ${horas ? `por ${horas} h` : 'para sempre'}`);
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(horas ? `O cargo sai sozinho depois de ${horas} h.` : 'O cargo fica para sempre.'));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-codigos': {
			const { codigos, invalidos, repetidos: repetidosNoTexto } = lerCodigos(i.fields.getTextInputValue('codigos'));
			try {
				const r = transacao((t) => {
					const x = recompensaNaTransacao(t, guild.id, a);
					const res = adicionarCodigos(x, codigos);
					x.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_codigos', `${x.id} · ${x.nome}: +${res.adicionados} códigos (${res.repetidos} repetidos, ${res.sobrando} acima do limite)`);
					return res;
				});
				agendarAtualizacaoDaLoja(guild);
				const repetidos = r.repetidos + repetidosNoTexto;
				const extras = [
					repetidos && `${repetidos} ${repetidos === 1 ? 'repetido ignorado' : 'repetidos ignorados'}`,
					r.sobrando && `${r.sobrando} ${r.sobrando === 1 ? 'passou' : 'passaram'} do limite`,
					invalidos && `${invalidos} ${invalidos === 1 ? 'inválido' : 'inválidos'} (grande demais ou com caracteres proibidos)`,
				].filter(Boolean);
				return naRecompensa(a, ok(`${r.adicionados} ${r.adicionados === 1 ? 'código adicionado' : 'códigos adicionados'}${extras.length ? ` · ${extras.join(' · ')}` : ''}.`));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-roleta': {
			const todas = lojaDe(guild.id).recompensas;
			const { premios, erros } = lerPremios(i.fields.getTextInputValue('premios'), todas, a);
			if (erros.length) return naRecompensa(a, `${icone('aviso')} Não salvei: ${erros.slice(0, 4).join('; ')}.`);
			try {
				transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					if (r.entrega.tipo !== 'roleta') throw new ErroDosPontos('a entrega dessa recompensa não é por roleta', 'invalido');
					r.entrega.premios = premios;
					r.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_roleta', `${r.id} · ${r.nome}: ${premios.map((p) => `${p.peso}|${p.nome}`).join(', ')}`);
				});
				agendarAtualizacaoDaLoja(guild);
				return naRecompensa(a, ok(`${premios.length} ${premios.length === 1 ? 'prêmio salvo' : 'prêmios salvos'}.`));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'rec-regras': {
			const limiteTexto = i.fields.getTextInputValue('limite').trim();
			const intervaloTexto = i.fields.getTextInputValue('intervalo').trim();
			const limite = limiteTexto ? lerInteiro(limiteTexto, 1, LIMITES.limitePorPessoaMax) : null;
			const intervalo = intervaloTexto ? lerInteiro(intervaloTexto, 1, LIMITES.intervaloMax) : null;
			if ((limiteTexto && limite === null) || (intervaloTexto && intervalo === null)) return naRecompensa(a, `${icone('aviso')} Use números inteiros (ou deixe vazio).`);
			const cargo = i.fields.getSelectedRoles('cargo')?.first()?.id ?? null;
			try {
				transacao((t) => {
					const r = recompensaNaTransacao(t, guild.id, a);
					r.regras = { limitePorPessoa: limite, intervaloHoras: intervalo, cargoExigido: cargo };
					r.atualizadaEm = t.agora;
					t.auditar(guild.id, i.user.id, 'recompensa_regras', `${r.id} · ${r.nome}: limite ${limite ?? '∞'} · intervalo ${intervalo ?? '-'} h · cargo ${cargo ?? 'todos'}`);
				});
				return naRecompensa(a, ok('Regras salvas.'));
			} catch (e) {
				return naRecompensa(a, erroEmTexto(e));
			}
		}
		case 'res-recusar': {
			await i.deferUpdate();
			try {
				const x = await agirNoResgate(guild, a, 'recusar', i.user.id, i.fields.getTextInputValue('motivo').trim() || null, corDe(guild.id));
				agendarAtualizacaoDaLoja(guild);
				return mostrar(i, painelResgate(guild, a, ok(`Resgate ${x.id} recusado: os pontos voltaram ao cliente.`)));
			} catch (e) {
				return mostrar(i, painelResgate(guild, a, erroEmTexto(e)));
			}
		}
		case 'ajuste': {
			// ID que não é do Discord (formulário adulterado): volta à lista, como o botão faz
			if (!ehIdDoDiscord(a) || (b !== 'add' && b !== 'rem')) return mostrar(i, await painelClientes(guild));
			if (!(await podeMudarGeral(i))) return mostrar(i, painelCliente(guild, a, 0, SO_NO_PRINCIPAL()));
			const valor = lerInteiro(i.fields.getTextInputValue('valor'), 1, 1_000_000);
			const motivo = i.fields.getTextInputValue('motivo').replace(/\s+/g, ' ').trim().slice(0, 200);
			if (valor === null) return mostrar(i, painelCliente(guild, a, 0, `${icone('aviso')} Os pontos vão de 1 a 1.000.000.`));
			if (!motivo) return mostrar(i, painelCliente(guild, a, 0, `${icone('aviso')} Escreva o motivo.`));
			try {
				transacao((t) => {
					if (b === 'add') t.creditar(a, valor, 'ajuste', { por: i.user.id, nota: motivo });
					else {
						const saldo = t.carteira(a).saldo;
						if (valor > saldo) throw new ErroDosPontos(`o saldo é ${formatarPontos(saldo)}: não dá para tirar mais que isso`, 'saldo');
						t.debitar(a, valor, 'ajuste', { por: i.user.id, nota: motivo });
					}
					t.auditar(guild.id, i.user.id, 'ajuste', `<@${a}> ${b === 'add' ? '+' : '−'}${valor} · ${motivo}`);
				});
				return mostrar(i, painelCliente(guild, a, 0, ok(`${b === 'add' ? 'Adicionei' : 'Tirei'} ${formatarPontos(valor)}.`)));
			} catch (e) {
				return mostrar(i, painelCliente(guild, a, 0, erroEmTexto(e)));
			}
		}
		case 'consultar': {
			if (!(await podeMudarGeral(i))) return mostrar(i, painelPedidos(guild, 'todos', 0, SO_NO_PRINCIPAL()));
			const id = i.fields.getTextInputValue('id').trim();
			await i.deferUpdate();
			try {
				const p = await buscarPedidoParaPontos(id);
				if (!p) return mostrar(i, painelPedidos(guild, 'todos', 0, `${icone('aviso')} Não achei o pedido \`${trecho(id, 40)}\` na loja.`));
				const avisos = transacao((t) => aplicarPedido(t, p));
				transacao((t) => t.auditar(guild.id, i.user.id, 'consulta_pedido', `${p.id} · ${p.status}`));
				await mandarAvisos(i.client, avisos);
				const registro = pontos().pedidos[p.id];
				const situacao = registro ? `${registro.status}${registro.userId ? ` · <@${registro.userId}>` : ''}${registro.motivo ? ` · ${registro.motivo}` : ''}` : configDosPontos().inicio && p.pagoEm && p.pagoEm < configDosPontos().inicio! ? 'pago antes de ligar os pontos (não ganha)' : `situação na loja: ${p.status} (não ganha pontos)`;
				return mostrar(i, painelPedidos(guild, 'todos', 0, `${icone('pedido')} \`${p.id}\`: ${situacao}${avisos.length ? ` · ${avisos.length === 1 ? '1 mudança de pontos' : `${avisos.length} mudanças de pontos`}` : ''}.`));
			} catch (e) {
				const motivo = e instanceof ErroDaLoja ? e.message : e instanceof Error ? e.message : String(e);
				return mostrar(i, painelPedidos(guild, 'todos', 0, `${icone('aviso')} Não consegui consultar: ${motivo}.`));
			}
		}
		case 'site': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelPontos(guild, SO_O_DONO()));
			const url = i.fields.getTextInputValue('url').trim().replace(/\/+$/, '');
			const segredo = i.fields.getTextInputValue('segredo').trim();
			if (!urlValida(url)) return mostrar(i, painelSite(guild, `${icone('aviso')} O endereço precisa começar com https:// (sem nada depois do domínio além do caminho).`));
			if (segredo.length < 24 || /\s/.test(segredo)) return mostrar(i, painelSite(guild, `${icone('aviso')} O segredo precisa ter pelo menos 24 caracteres, sem espaços.`));
			await i.deferUpdate();
			const teste = await testarApiDoSite({ url, segredo, origem: 'painel' });
			if (!teste.ok) return mostrar(i, painelSite(guild, `${icone('aviso')} Não salvei: ${teste.motivo}.`));
			transacao((t) => {
				t.e.config.site.url = url;
				t.e.config.site.segredo = segredo;
				t.auditar(guild.id, i.user.id, 'site', `conectou ${(() => { try { return new URL(url).host; } catch { return 'a API'; } })()}`);
			});
			return mostrar(i, painelSite(guild, ok('API de vínculos conectada. O bot lê os vínculos novos a cada leitura.')));
		}
	}
}

export type { GuildMember };
