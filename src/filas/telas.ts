import { ButtonStyle, MediaGalleryBuilder, UserSelectMenuBuilder, type GuildMember } from 'discord.js';
import { dmLigada } from '../entregues/dados';
import { publicaSozinha } from '../entregues/registro';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { caber, quantoTempo, segundos, voltarPara } from '../util/texto';
import { botao, botaoLink, container, emCodigo, encurtar, linha, lista, opcao, painel, painelConfirmar, separador, texto, type Painel } from '../util/ui';
import { podeCuidar, podeEntregar } from './equipe';
import type { Fila } from './fila';
import { ID_FILAS } from './ids';
import { FILTROS, NA_PAGINA, NO_HISTORICO, SITUACOES, contar, destinosDe, esperaDe, historicoDe, iconeDoHistorico, idCurto, impedeTransferir, linhasDosItens, listar, naFila, valorDe, type Filtro, type Pedido } from './pedidos';
import { conviteDe, quantosImpulsos } from './quadro';
import { FILAS } from './todas';

/** As telas da equipe: a fila, um pedido e o histórico dele. Só aparecem para quem clicou. */

const quem = (p: Pedido) => (p.pessoa ? `<@${p.pessoa}>` : p.cliente ? escrito(p.cliente, 40) : 'sem Discord');
/** Um pedido numa linha sem formatação, para os menus. */
export const emUmaLinha = (p: Pedido) => encurtar(`${idCurto(p)} · ${linhasDosItens(p).join(', ')}${p.cliente ? ` · ${p.cliente}` : ''}`, 100);

/** Os números da fila e quanto o cliente espera. */
export function numerosDaFila(f: Fila, guildId: string): string {
	const c = contar(f, guildId);
	const tempos = [
		c.maisAntigo ? `O pedido mais antigo espera há ${quantoTempo(Date.now() - c.maisAntigo)}` : 'Ninguém esperando',
		...(c.media !== null ? [`nos últimos 30 dias, a entrega levou ${quantoTempo(c.media)} em média`] : []),
	];
	return [
		`🟡 Aguardando entrega: **${c.aguardando}** · 🔵 Em andamento: **${c.em_atendimento + c.em_entrega}**\n🔴 Com problema: **${c.problema}** · 🟢 Entregues: **${c.entregue}** · ⚫ Cancelados: **${c.cancelado}**`,
		`-# ${icone('ampulheta')} ${tempos.join(' · ')}.`,
	].join('\n');
}

/** `lugar` = a posição na fila (0 = não mostro). */
function daLista(p: Pedido, lugar: number): string {
	const s = SITUACOES[p.situacao];
	const pendente = naFila(p.situacao);
	const tempo = pendente ? `espera há ${esperaDe(p)}` : `<t:${segundos(p.encerrado ?? p.mudou)}:R>, depois de ${esperaDe(p)}`;
	const detalhes = [escrito(linhasDosItens(p).join(', '), 90), valorDe(p), p.canal && `<#${p.canal}>`, p.entregador && `com <@${p.entregador}>`, p.erro && `${icone('aviso')} ${escrito(p.erro, 80)}`];
	return `${pendente && lugar ? `**${lugar}º** ` : ''}${s.emoji} **${idCurto(p)}**${p.teste ? ' (teste)' : ''} · ${quem(p)} · ${tempo}\n-# ${detalhes.filter(Boolean).join(' · ')}`;
}

/** As filas em que a pessoa entrega. */
export const filasDe = (member: GuildMember): Fila[] => FILAS.filter((f) => podeEntregar(f, member));

/** A fila, do que espera há mais tempo para o mais novo; ou o resultado de uma busca. */
export function painelFila(f: Fila, member: GuildMember, filtro: Filtro = 'fila', pagina = 0, aviso?: string, achados?: Pedido[]): Painel {
	const { id } = member.guild;
	const total = achados?.length ?? listar(f, id, filtro, 0, 0).total;
	const paginas = Math.max(1, Math.ceil(total / NA_PAGINA));
	const p = achados ? 0 : Math.min(Math.max(0, pagina), paginas - 1);
	const nestas = achados?.slice(0, NA_PAGINA) ?? listar(f, id, filtro, p).itens;
	const linhas = nestas.map((x, k) => daLista(x, achados ? 0 : p * NA_PAGINA + k + 1));
	return painel(
		container([
			texto([`## ${icone(f.icone)} ${f.titulo}`, ...(aviso ? [aviso] : []), numerosDaFila(f, id)].join('\n')),
			separador(),
			texto([`### ${achados ? 'Resultado da busca' : FILTROS[filtro].nome}`, ...(linhas.length ? caber(linhas, 2600) : ['Nenhum pedido aqui.'])].join('\n')),
		]),
		...(nestas.length ? [linha(lista(f.equipe.abrir, ...nestas.map((x) => opcao(x.id, emUmaLinha(x), { descricao: `${SITUACOES[x.situacao].nome} · ${naFila(x.situacao) ? `espera há ${esperaDe(x)}` : `levou ${esperaDe(x)}`}` }))).setPlaceholder('Abrir um pedido'))] : []),
		linha(lista(f.equipe.filtro, ...Object.entries(FILTROS).map(([valor, { nome }]) => opcao(valor, nome, { padrao: !achados && valor === filtro }))).setPlaceholder('Mostrar outros')),
		linha(
			botao(`${f.equipe.fila}:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${f.equipe.fila}:${filtro}:${p + 1}`, `Próxima (${p + 1} de ${achados ? 1 : paginas})`, { emoji: icone('seta_direita'), desativado: !!achados || p >= paginas - 1 }),
			botao(`${f.equipe.fila}:${filtro}:${p}`, 'Atualizar', { emoji: icone('repetir') }),
			...(podeCuidar(f, member) ? [voltarPara(f.painel.inicio, 'Ajustes da fila')] : []),
			...(filasDe(member).length > 1 ? [botao(ID_FILAS.inicio, 'Todas as filas', { emoji: icone('painel') })] : []),
		),
	);
}

const ACESSO = { tem: 'vê o canal', falta: 'ainda não vê o canal', fora: 'não está no servidor' } as const;
const O_QUE_FAZ = { aguardando: 'Volta para a fila, sem entregador', em_atendimento: 'Você assume o pedido', em_entrega: 'A entrega começou', problema: 'Pede o motivo', entregue: 'Pede a confirmação', cancelado: 'Pede o motivo. Não devolve o dinheiro' } as const;

/** Tudo de um pedido, e o que dá para fazer com ele agora. */
export function painelPedido(member: GuildMember, p: Pedido, aviso?: string): Painel {
	const s = SITUACOES[p.situacao];
	const pendente = naFila(p.situacao);
	const { equipe } = p.fila;
	const cuida = podeCuidar(p.fila, member);
	const destinos = pendente || cuida ? destinosDe(p) : [];
	const valor = valorDe(p);
	return painel(
		container([
			texto([`## ${icone(p.fila.icone)} Pedido ${idCurto(p)}`, `-# ${emCodigo(p.id, 60)}${p.teste ? ` · ${icone('teste')} pedido de teste` : ''}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${s.emoji} **Situação** · ${s.nome}${p.motivo ? `: ${escrito(p.motivo, 300)}` : ''}`,
					`${icone('ampulheta')} **${pendente ? 'Espera há' : 'Levou'}** · ${esperaDe(p)}`,
					...(p.presente ? [`${icone('presente')} **Presente de** · ${p.presenteador ? `<@${p.presenteador}>` : escrito(p.presenteadorNome ?? 'não informado', 60)}`] : []),
					`${icone('usuario')} **${!p.presente ? 'Cliente' : p.transferido ? 'Presenteado' : 'Presenteado ainda não identificado, falo com'}** · ${quem(p)}${p.pessoa && p.cliente ? ` (${escrito(p.cliente, 60)})` : ''}${p.pessoa && pendente ? ` · ${ACESSO[p.acesso]}` : ''}`,
					`${icone('pacote')} **Produto** · ${escrito(linhasDosItens(p).join(', '), 400)}`,
					...(p.fila.servidor ? [`${icone('foguete')} **Impulsos** · ${quantosImpulsos(p)}`, `${icone('link')} **Servidor** · ${conviteDe(p)}${p.servidorNaCompra && p.servidorNaCompra !== p.servidor ? ` (na compra: ${p.servidorNaCompra})` : ''}`] : []),
					...(valor ? [`${icone('dinheiro')} **Total** · ${valor}`] : []),
					`${icone('canal')} **Canal** · ${p.canal ? `<#${p.canal}>` : pendente ? 'ainda não existe' : 'não existe mais'}`,
					`${icone('suporte')} **Entregador** · ${p.entregador ? `<@${p.entregador}>` : p.situacao === 'entregue' ? 'a equipe, no painel do site' : 'ninguém ainda'}${p.iniciador && p.iniciador !== p.entregador ? ` · começou com <@${p.iniciador}>` : ''}`,
					`${icone('sucesso')} **Pagamento aprovado** · <t:${segundos(p.aprovado)}:f>`,
					...(p.encerrado ? [`${icone('check')} **Encerrado** · <t:${segundos(p.encerrado)}:f>`] : []),
					...(p.pago ? [] : [`${icone('aviso')} O site avisou que esse pagamento foi devolvido ou cancelado.`]),
					...(p.erro ? [`${icone('aviso')} **Canal com problema** · ${escrito(p.erro, 300)}\n-# Tento de novo sozinho.`] : []),
				].join('\n'),
			),
		]),
		...(destinos.length ? [linha(lista(`${equipe.mudar}:${p.id}`, ...destinos.map((d) => opcao(d, SITUACOES[d].nome, { emoji: SITUACOES[d].emoji, descricao: O_QUE_FAZ[d] }))).setPlaceholder('Mudar para…'))] : []),
		linha(
			...(pendente ? [botao(`${equipe.entregue}:${p.id}`, 'Já foi Entregue', { estilo: ButtonStyle.Success, emoji: icone('reestoque') })] : []),
			botao(`${equipe.notificar}:${p.id}`, 'Notificar comprador', { estilo: ButtonStyle.Primary, desativado: p.acesso !== 'tem' || !p.canal }),
			botao(`${equipe.historico}:${p.id}:0`, 'Histórico', { emoji: icone('calendario') }),
			...(p.canal ? [botaoLink('Ir para o canal', `https://discord.com/channels/${p.guild}/${p.canal}`)] : pendente ? [botao(`${equipe.canal}:${p.id}`, 'Criar o canal de novo', { emoji: icone('canal') })] : []),
		),
		linha(botao(`${equipe.ver}:${p.id}`, 'Atualizar', { emoji: icone('repetir') }), ...(p.teste && cuida ? [botao(`${equipe.apagar}:${p.id}`, 'Apagar o teste', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') })] : []), ...(cuida && !impedeTransferir(p, true) ? [botao(`${equipe.presente}:${p.id}`, p.transferido ? 'Corrigir presenteado' : 'Identificar presenteado', { emoji: icone('presente') })] : []), voltarPara(`${equipe.fila}:fila:0`, 'Fila')),
	);
}

/** Tudo o que aconteceu com o pedido, do mais novo para o mais velho. */
export function painelHistorico(p: Pedido, pagina: number): Painel {
	const { total } = historicoDe(p, 0);
	const paginas = Math.max(1, Math.ceil(total / NO_HISTORICO));
	const n = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = historicoDe(p, n).itens.map((x) => `${icone(iconeDoHistorico(x.tipo))} <t:${segundos(x.em)}:f>${x.por ? ` · <@${x.por}>` : ''}\n-# ${x.tipo === 'notificacao' ? 'Notificou o cliente: ' : ''}${escrito(x.texto, 300)}`);
	return painel(
		container([texto(`## ${icone('calendario')} Histórico do ${idCurto(p)}`), separador(), texto(caber(linhas, 3600).join('\n') || 'Nada ainda.')]),
		linha(
			botao(`${p.fila.equipe.historico}:${p.id}:${n - 1}`, 'Mais novos', { emoji: icone('voltar'), desativado: n === 0 }),
			botao(`${p.fila.equipe.historico}:${p.id}:${n + 1}`, `Mais antigos (${n + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			voltarPara(`${p.fila.equipe.ver}:${p.id}`, 'Pedido'),
		),
	);
}

/** O menu de pessoas do Discord: só quem clicou vê. */
export const painelDoPresenteado = (p: Pedido, aviso?: string): Painel =>
	painel(
		container([
			texto(
				[
					...(aviso ? [aviso] : []),
					'👤 **Selecione o usuário que deseja adicionar ao ticket:**',
					`-# ${p.transferido ? `Hoje é <@${p.presenteado}>, que perde o acesso a este canal.` : 'É quem recebeu o presente. O atendimento passa para essa pessoa, e quem comprou deixa de ver o canal. Só dá para escolher uma vez.'}`,
				].join('\n'),
			),
			linha(new UserSelectMenuBuilder().setCustomId(`${p.fila.equipe.presenteado}:${p.id}`).setPlaceholder('👤 Selecione o usuário para adicionar').setMinValues(1).setMaxValues(1)),
		]),
	);

/** O que a Central de entregas faz quando o pedido é confirmado. */
const naCentral = (p: Pedido) => (p.teste || !publicaSozinha(p.guild, Date.now()) ? '' : ` A entrega é publicada no tópico do produto${p.pessoa && dmLigada(p.guild, p.fila.id) ? ', e o cliente recebe uma DM' : ''}.`);
const vaiParaOSite = (p: Pedido) => (p.teste ? 'É um teste: nada vai para o site nem é publicado.' : `${p.sequencia < 0 ? '' : 'O site também é avisado. '}Confirme só depois de entregar.${naCentral(p)}`);

/** A captura de tela que o entregador enviou, antes de valer. O anexo vai junto, com o nome `anexo`. */
export const painelDaProva = (p: Pedido, captura: { anexo: string; marca: string; em: number }): Painel =>
	painel(
		container([
			texto(
				[
					`## ${icone('camera')} Confira a comprovação`,
					`Pedido **${idCurto(p)}** de ${quem(p)} · ${escrito(linhasDosItens(p).join(', '), 300)}`,
					`-# Enviada <t:${segundos(captura.em)}:R>. A imagem fica guardada com a entrega.`,
				].join('\n'),
			),
			new MediaGalleryBuilder().addItems((x) => x.setURL(`attachment://${captura.anexo}`).setDescription('Captura de tela da decoração no perfil')),
			texto(`Dá para ver a decoração aplicada no perfil do cliente? Se sim, o pedido fica como **Entregue**, com o seu nome, a data e a hora.\n-# ${vaiParaOSite(p)}`),
			linha(
				botao(`${p.fila.equipe.provaSim}:${p.id}:${captura.marca}`, 'Confirmar entrega', { estilo: ButtonStyle.Success, emoji: icone('sucesso') }),
				botao(`${p.fila.equipe.prova}:${p.id}`, 'Trocar imagem', { emoji: icone('repetir') }),
				botao(`${p.fila.equipe.ver}:${p.id}`, 'Ainda não', { emoji: icone('voltar') }),
			),
		], COR_DO_LOG.bom),
	);

/** "Já foi entregue?", com o que vai ser registrado. */
export const painelDaEntrega = (p: Pedido): Painel =>
	painelConfirmar({
		titulo: 'Confirmar a entrega?',
		emoji: icone('reestoque'),
		emojiVoltar: icone('voltar'),
		cor: COR_DO_LOG.bom,
		linhas: [
			`O pedido **${idCurto(p)}** de ${quem(p)} fica como **Entregue**, com o seu nome, a data e a hora.`,
			escrito(linhasDosItens(p).join(', '), 400),
			...(p.presente && !p.transferido ? [`${icone('aviso')} Ninguém disse ainda quem recebeu este presente: a entrega fica no nome de quem comprou.`] : []),
			`-# ${vaiParaOSite(p)}`,
		],
		sim: { id: `${p.fila.equipe.entregueSim}:${p.id}`, rotulo: 'Sim, já entreguei', estilo: ButtonStyle.Success },
		nao: { id: `${p.fila.equipe.ver}:${p.id}`, rotulo: 'Ainda não' },
	});
