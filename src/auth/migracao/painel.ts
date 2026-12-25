import { ButtonStyle, MessageFlags, ModalBuilder, PermissionFlagsBits, UserSelectMenuBuilder, type Guild } from 'discord.js';
import type { RelatorioDaRestauracao } from '../../backup/diario';
import { icone, type NomeIcone } from '../../emojis';
import { escrito } from '../../logs/registrar';
import { podeUsar } from '../../permissoes';
import { servidorPronto } from '../../util/discord';
import { buscarMembro, mandarNaDm } from '../../util/membros';
import { bom, caber, plural, quantoTempo, ruim, segundos, voltarPara } from '../../util/texto';
import {
	COR_ATENCAO,
	COR_PERIGO,
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	botao,
	botaoLink,
	campo,
	container,
	encurtar,
	linha,
	lista,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	separador,
	texto,
	valorDoCampo,
	type Painel,
} from '../../util/ui';
import { explicarErro } from '../../util/validacao';
import { problemaDoBanco } from '../banco';
import { ID_AUTH } from '../ids';
import { atualizarPaineis } from '../paineis';
import { paginaDeContingencia, problemaFixoDoWorker } from '../site';
import { donoDe, nivelDe, responsaveisDe, type Nivel } from './acesso';
import { decidirBanidas } from './banidos';
import { avisarResponsaveis, canalDoConvite, ir, mostrar, nomeDoPrincipal, nomeDoReserva, principalNoAr, registrar, type Clique, type Quem } from './comum';
import {
	ESPERAS,
	MAX_RESPONSAVEIS,
	RITMOS,
	avisoPadrao,
	contarAutorizacoes,
	contarBanidas,
	esquecerBanidas,
	incidenteAberto,
	lerReserva,
	migracaoAberta,
	mudarReserva,
	principaisDe,
	ultimaMigracao,
	type Cenario,
	type ConfigDaReserva,
	type Migracao,
} from './dados';
import { conferirReserva, iniciarMigracao, prepararReserva, type Conferencia, type Item } from './estrutura';
import { ID_MIG, type AcaoDaMigracao } from './ids';
import { MAX_MOTIVO, VARIAVEIS, previaDoConvite, problemaDoAviso, temLink } from './mensagens';
import { cancelar, comecar, encerrar, pausar, repetirAsFalhas, retomar } from './motor';
import { controles, exportar, migracaoDaqui, telaHistorico, telaPessoas, telaRelatorio } from './painel-listas';
import { barra, numerosDe, situacaoDa, tituloDa } from './relatorio';
import { pararDeVigiar } from './vigia';

/**
 * O painel da migração de emergência. Abre pelo painel do Auth, no servidor principal ou no reserva, e pela DM de quem
 * comanda: assim ele funciona mesmo que o servidor principal não exista mais.
 */

const quando = (em: number, como = 'R') => `<t:${segundos(em)}:${como}>`;
const PALAVRA = 'MIGRAR';
const EMOJI_DO_NIVEL: Record<Conferencia['itens'][number]['nivel'], NomeIcone> = { ok: 'sucesso', aviso: 'aviso', grave: 'proibido' };

/** Guarda e deixa no histórico quem mudou o quê. */
function mudar(o: Quem, oQue: string, f: (c: ConfigDaReserva) => void) {
	mudarReserva(o.principal, f);
	registrar(o.client, o.principal, 'config', { por: o.pessoa, detalhe: `migração: ${oQue}` });
}
/** O botão "Servidor reserva" do painel de verificação aparece ou some (só com o principal no ar). */
const atualizarNosCanais = async (o: Quem): Promise<void> => {
	const guild = servidorPronto(o.client, o.principal);
	if (guild) await atualizarPaineis(guild).catch(() => []);
};

// ---------- O começo ----------

function situacaoDoReserva(o: Quem): { emoji: NomeIcone; texto: string; pronto: boolean } {
	const { servidorId, conferido } = lerReserva(o.principal);
	if (!servidorId) return { emoji: 'info', texto: 'ainda não escolhido', pronto: false };
	const nome = escrito(nomeDoReserva(o.client, servidorId), 80);
	if (!servidorPronto(o.client, servidorId)) return { emoji: 'aviso', texto: `${nome}: ${o.client.guilds.cache.has(servidorId) ? 'fora do ar no Discord agora' : 'eu não estou mais nele'}`, pronto: false };
	if (!conferido) return { emoji: 'aviso', texto: `${nome}: ainda não conferi se está pronto`, pronto: false };
	const em = `conferido ${quando(conferido.em)}`;
	if (conferido.graves) return { emoji: 'proibido', texto: `${nome}: ${plural(conferido.graves, 'problema impede', 'problemas impedem')} a migração (${em})`, pronto: false };
	return { emoji: conferido.avisos ? 'aviso' : 'sucesso', texto: `${nome}: pronto${conferido.avisos ? `, com ${plural(conferido.avisos, 'aviso', 'avisos')}` : ''} (${em})`, pronto: true };
}
function situacaoDoPrincipal(o: Quem): { emoji: NomeIcone; texto: string } {
	const nome = escrito(nomeDoPrincipal(o.client, o.principal), 80);
	const queda = incidenteAberto(o.principal);
	if (queda) return { emoji: 'aviso', texto: `${nome}: ${queda.tipo === 'removido' ? 'não estou mais nele' : 'indisponível no Discord'} desde ${quando(queda.inicio, 'f')}` };
	return principalNoAr(o.client, o.principal) ? { emoji: 'sucesso', texto: `${nome}: no ar` } : { emoji: 'aviso', texto: `${nome}: não consigo ver agora. Confirmo em alguns minutos` };
}
/** Uma linha para o painel do Auth, no servidor principal ou no reserva. */
export function naTelaDoAuth(guild: Guild): { linha: string; botao: ReturnType<typeof botao> } {
	// Quem é o reserva de outro servidor abre a migração dele
	const [deOutro] = principaisDe(guild.id);
	const principal = deOutro ?? guild.id;
	const o = { client: guild.client, principal, pessoa: '', nivel: 0, temAuth: true } satisfies Quem;
	const m = problemaDoBanco() ? null : migracaoAberta(principal);
	return {
		linha: `${icone('raid')} **Migração de emergência** · ${m ? `${situacaoDa(m)} agora` : deOutro ? `este é o servidor reserva de ${escrito(nomeDoPrincipal(guild.client, deOutro), 60)}` : `servidor reserva ${lerReserva(principal).servidorId ? situacaoDoReserva(o).texto : 'ainda não escolhido'}`}`,
		botao: botao(ir(ID_MIG.inicio, { principal }), 'Migração', { emoji: icone('raid'), desativado: !!problemaDoBanco() }),
	};
}

/** Quanto a fila demora: "cerca de 5 minutos", ou "menos de 1 minuto". */
const quantoDemora = (pessoas: number, ritmo: number): string => {
	const ms = pessoas * ritmo * 1000;
	return `${ms < 60_000 ? '' : 'cerca de '}${quantoTempo(ms)}`;
};
function andamento(m: Migracao, ritmo: number): string {
	const n = numerosDe(m);
	return [
		`### ${icone('raid')} ${tituloDa(m)} · ${situacaoDa(m)}`,
		n.taxa === null ? 'Ninguém para contar.' : barra(n.taxa),
		`${icone('entrada')} **${n.entradas}** no servidor reserva · ${icone('email')} **${n.comConvite}** com o convite na mão · ${icone('ampulheta')} **${n.naFila}** na fila · ${icone('aviso')} **${n.semEntrega}** sem entrega${n.revogadas ? ` · ${icone('sem_link')} **${n.revogadas}** revogaram` : ''}${n.banidas ? ` · ${icone('martelo')} **${n.banidas}** ${n.banidas === 1 ? 'banida' : 'banidas'} do principal` : ''}`,
		...(m.espera ? [`${icone(m.situacao === 'pausada' ? 'aviso' : 'ampulheta')} ${m.situacao === 'pausada' ? 'Parei sozinho' : `Esperando até ${quando(m.proxima, 't')}`}: ${escrito(m.espera, 300)}`] : []),
		...(m.situacao === 'andando' && !m.espera && n.naFila ? [`-# A fila termina em ${quantoDemora(n.naFila, ritmo)}. Depois disso, espero as pessoas entrarem até o último convite vencer.`] : []),
	].join('\n');
}

function telaInicial(o: Quem, aviso?: string): Painel {
	const c = lerReserva(o.principal);
	const a = contarAutorizacoes(o.principal);
	const m = migracaoAberta(o.principal);
	const simulacao = migracaoAberta(o.principal, true);
	const ultima = m ? null : ultimaMigracao(o.principal);
	const [principal, reserva] = [situacaoDoPrincipal(o), situacaoDoReserva(o)];
	const { novo } = donoDe(o.client, o.principal);
	const proximo = m
		? null
		: !c.servidorId
			? 'crie um servidor no Discord, me adicione nele e escolha em **Servidor reserva**'
			: !reserva.pronto
				? 'abra **Servidor reserva**: eu copio os canais e os cargos que faltam e confiro se está pronto'
				: !a.aceita
					? `peça a autorização dos clientes: eles respondem no botão **Servidor reserva** do painel de verificação ou em \`/verificar\`${c.pedir ? '' : ' (ligue em **Ajustes**)'}`
					: null;
	return painel(
		container([
			texto([`## ${icone('raid')} Migração de emergência`, '-# Se o servidor principal cair, for invadido ou precisar ser trocado, quem autorizou recebe o convite do servidor reserva. Ninguém é colocado em servidor nenhum: só entra quem quiser.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(principal.emoji)} **Servidor principal** · ${principal.texto}`,
					`${icone(reserva.emoji)} **Servidor reserva** · ${reserva.texto}`,
					`${icone('usuarios')} **Autorizaram** · ${a.aceita} de ${plural(a.elegiveis, 'conta verificada', 'contas verificadas')}${a.elegiveis ? ` (${Math.floor((a.aceita / a.elegiveis) * 100)}%)` : ''}${c.servidorId && !c.pedir ? ' · não estou pedindo' : ''}`,
					`${icone('automacao')} **Recuperação automática** · ${c.sozinho === null ? 'desligada: só começa com a equipe' : `${plural(c.sozinho, 'hora', 'horas')} depois de o servidor deixar de existir`}`,
					...(ultima ? [`${icone('historico')} **Última migração** · ${situacaoDa(ultima)}, de ${quando(ultima.inicio, 'D')}`] : []),
				].join('\n'),
			),
			...(m ? [separador(), texto(andamento(m, c.ritmo))] : []),
			...(proximo ? [texto(`${icone('seta_direita')} **Próximo passo:** ${proximo}.`)] : []),
			...(novo ? [texto(`${icone('aviso')} O servidor mudou de dono há pouco. Por segurança, até ${quando(novo.ate, 'f')} quem comanda é o dono anterior.`)] : []),
			separador(),
			m
				? controles(o, m, ir(ID_MIG.inicio, o))
				: linha(
						botao(ir(ID_MIG.comecar, o), 'Iniciar migração', { estilo: ButtonStyle.Danger, emoji: icone('raid'), desativado: o.nivel < 2 || !c.servidorId }),
						simulacao ? botao(ir(ID_MIG.relatorio, o, simulacao.id), 'Ver a simulação', { emoji: icone('teste') }) : botao(ir(ID_MIG.simular, o), 'Simular', { estilo: ButtonStyle.Primary, emoji: icone('teste') }),
						botao(ir(ID_MIG.inicio, o), 'Atualizar', { emoji: icone('repetir') }),
					),
			linha(
				botao(ir(ID_MIG.reserva, o), 'Servidor reserva', { emoji: icone('escudo') }),
				botao(ir(ID_MIG.pessoas, o, m ? 'chegou' : 'autorizou', 0, 0), 'Pessoas', { emoji: icone('usuarios') }),
				botao(ir(ID_MIG.relatorio, o), 'Relatório', { emoji: icone('grafico') }),
				botao(ir(ID_MIG.historico, o, 0), 'Histórico', { emoji: icone('historico') }),
			),
			linha(botao(ir(ID_MIG.mensagem, o), 'Mensagem', { emoji: icone('texto') }), botao(ir(ID_MIG.ajustes, o), 'Ajustes', { emoji: icone('configuracoes') })),
			...(o.nivel < 2 ? [texto(`-# ${icone('coroa')} Você acompanha e faz simulações. Quem começa e comanda uma migração é o dono do servidor principal e as pessoas que ele escolhe em **Ajustes**.`)] : []),
		]),
		...(o.temAuth ? [linha(voltarPara(ID_AUTH.inicio))] : []),
	);
}

// ---------- Começar ----------

/** O que impede vem primeiro: se não couber tudo, quem fica de fora é o que está certo. */
const NIVEIS: Item['nivel'][] = ['grave', 'aviso', 'ok'];
const linhasDaConferencia = (r: Conferencia): string[] => NIVEIS.flatMap((n) => r.itens.filter((x) => x.nivel === n)).map((x) => `${icone(EMOJI_DO_NIVEL[x.nivel])} **${x.titulo}** · ${x.detalhe}`);
const base = (r: Conferencia): string => (r.base === 'backup' ? '-# Comparei com o último backup do servidor principal.' : r.base === 'agora' ? '-# Comparei com o servidor principal como ele está agora.' : '');

async function telaComecar(o: Quem): Promise<Painel> {
	const r = await conferirReserva(o.client, o.principal);
	const { aceita } = contarAutorizacoes(o.principal);
	const { ritmo } = lerReserva(o.principal);
	const impede = r.graves || !aceita;
	return painel(
		container(
			[
				texto(`## ${icone('raid')} Iniciar a migração\n${impede ? ruim('ainda não dá para começar') : 'Confira antes de confirmar.'}`),
				separador(),
				texto(['### O servidor reserva', ...caber(linhasDaConferencia(r), 2200), base(r)].filter(Boolean).join('\n')),
				...(impede
					? aceita
						? []
						: [texto(ruim('ninguém autorizou receber o convite ainda, e sem autorização não mando nada a ninguém'))]
					: [
							separador(),
							texto(
								[
									'### O que acontece',
									`${icone('email')} **${plural(aceita, 'pessoa que autorizou', 'pessoas que autorizaram')}** ${aceita === 1 ? 'recebe' : 'recebem'} o convite na DM, uma por vez (a cada ${ritmo} segundos: ${quantoDemora(aceita, ritmo)}).`,
									`${icone('entrada')} Só entra quem tocar no convite e confirmar no Discord.`,
									`${icone('pausar')} Dá para pausar ou cancelar quando quiser.`,
									...(principalNoAr(o.client, o.principal) ? [`${icone('aviso')} **O servidor principal está no ar.** Comece só se ele foi invadido ou vai ser trocado.`] : []),
								].join('\n'),
							),
						]),
				separador(),
				linha(
					...(impede ? [] : [botao(ir(ID_MIG.confirmar, o), 'Iniciar', { estilo: ButtonStyle.Danger, emoji: icone('raid') })]),
					botao(ir(ID_MIG.comecar, o), 'Conferir de novo', { emoji: icone('repetir') }),
					botao(ir(ID_MIG.reserva, o), 'Servidor reserva', { emoji: icone('escudo') }),
				),
			],
			impede ? COR_ATENCAO : COR_PERIGO,
		),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);
}
const modalDeConfirmar = (o: Quem) =>
	new ModalBuilder()
		.setCustomId(ir(ID_MIG.confirmarSalvar, o))
		.setTitle('Iniciar a migração')
		.addLabelComponents(
			rotulo('Motivo', 'O cliente lê isto na mensagem. Sem links.').setTextInputComponent(campo('motivo', { max: MAX_MOTIVO, obrigatorio: true, dica: 'o servidor foi invadido e estamos recuperando tudo' })),
			rotulo(`Digite ${PALAVRA} para confirmar`, 'As mensagens começam a sair em seguida.').setTextInputComponent(campo('palavra', { max: 20, obrigatorio: true, dica: PALAVRA })),
		);

const telaSimular = (o: Quem): Painel =>
	painel(
		container([
			texto(
				[
					`## ${icone('teste')} Simular uma migração`,
					'O mesmo motor da migração, com respostas de mentira no lugar do Discord: **nenhum convite é criado, e nenhuma mensagem sai**. Leva menos de um minuto.',
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('sucesso')} **Tudo certo** · a fila de quem já autorizou (ou pessoas de teste, se ainda não há ninguém), e todo mundo entra.`,
					`${icone('aviso')} **Com falhas** · pessoas de teste com DM fechada, convite vencido, autorização revogada, gente que já estava lá e o Discord falhando no meio.`,
				].join('\n'),
			),
			separador(),
			linha(botao(ir(ID_MIG.simularSim, o, 'certo'), 'Tudo certo', { estilo: ButtonStyle.Success, emoji: icone('sucesso') }), botao(ir(ID_MIG.simularSim, o, 'falhas'), 'Com falhas', { estilo: ButtonStyle.Primary, emoji: icone('aviso') })),
		]),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);

// ---------- O servidor reserva ----------

const { Administrator } = PermissionFlagsBits;
const linkParaMeAdicionar = (o: Quem) => `https://discord.com/oauth2/authorize?client_id=${o.client.user.id}&scope=bot+applications.commands&permissions=8`;
const ehDeQuemClicou = async (g: Guild, pessoa: string): Promise<boolean> => g.ownerId === pessoa || !!(await buscarMembro(g, pessoa).catch(() => null))?.permissions.has(Administrator);
/** Por que este servidor não pode ser o reserva (null = pode). */
async function recusaDoReserva(o: Quem, g: Guild | undefined): Promise<string | null> {
	if (!g || g.id === o.principal) return 'não estou nesse servidor, ou ele está fora do ar agora';
	if (lerReserva(g.id).servidorId) return 'esse servidor já tem o próprio reserva: um servidor não pode ser as duas coisas';
	if (principaisDe(o.principal).length) return 'este servidor é o reserva de outro: um servidor não pode ser as duas coisas';
	return (await ehDeQuemClicou(g, o.pessoa)) ? null : 'só dá para escolher um servidor em que você é o dono ou administrador';
}

async function telaEscolher(o: Quem, aviso?: string): Promise<Painel> {
	const servem: Guild[] = [];
	for (const g of o.client.guilds.cache.values()) {
		if (servem.length < 25 && servidorPronto(o.client, g.id) && !(await recusaDoReserva(o, g))) servem.push(g);
	}
	const pode = o.nivel >= 3;
	return painel(
		container([
			texto([`## ${icone('escudo')} Servidor reserva`, 'O servidor que recebe os clientes se o principal se perder. Deixe pronto agora: numa emergência não dá tempo.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(['1. Crie um servidor vazio no Discord, na sua conta.', '2. Me adicione nele com a permissão **Administrador**, no botão abaixo.', '3. Escolha o servidor aqui. Depois eu copio os canais, os cargos e os painéis.'].join('\n')),
			...(servem.length
				? [linha(lista(ir(ID_MIG.escolher, o), ...servem.map((g) => opcao(g.id, encurtar(g.name, 100), { emoji: icone('escudo'), descricao: `${plural(g.memberCount, 'membro', 'membros')} · ${g.id}` }))).setPlaceholder('Escolher o servidor reserva').setDisabled(!pode))]
				: [texto(`${icone('info')} Ainda não achei outro servidor em que você seja o dono ou administrador e eu esteja.`)]),
			separador(),
			linha(botaoLink('Me adicionar no servidor', linkParaMeAdicionar(o), icone('entrada')), botao(ir(ID_MIG.reserva, o), 'Procurar de novo', { emoji: icone('repetir') })),
			...(pode ? [] : [texto(`-# ${icone('coroa')} Quem escolhe é o dono do servidor principal.`)]),
		]),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);
}

/** `r`: a conferência que acabou de ser feita (sem ela, faço uma rápida, só com o que já sei). */
async function telaReserva(o: Quem, aviso?: string, r?: Conferencia): Promise<Painel> {
	const c = lerReserva(o.principal);
	if (!c.servidorId) return telaEscolher(o, aviso);
	const g = servidorPronto(o.client, c.servidorId);
	const conferencia = r ?? (await conferirReserva(o.client, o.principal, { aFundo: false }));
	const { conferido } = lerReserva(o.principal);
	const canais = g ? [...g.channels.cache.values()].filter((x) => canalDoConvite(g, x.id)?.id === x.id) : [];
	// O escolhido vem sempre, e o resto cabe em 25
	const nomes = canais.sort((x, y) => Number(y.id === c.canalId) - Number(x.id === c.canalId)).slice(0, 24);
	const escolhido = canais.some((x) => x.id === c.canalId) ? c.canalId : null;
	const automatico = g && canalDoConvite(g, null);
	return painel(
		container(
			[
				texto(
					[
						`## ${icone('escudo')} Servidor reserva`,
						`**${escrito(nomeDoReserva(o.client, c.servidorId), 80)}** · \`${c.servidorId}\``,
						`-# ${conferido ? `Última conferência completa ${quando(conferido.em)}. Repito todo dia e aviso vocês se algo mudar.` : 'Ainda não fiz a conferência completa: toque em **Conferir**.'}`,
						...(aviso ? [aviso] : []),
					].join('\n'),
				),
				separador(),
				texto([...caber(linhasDaConferencia(conferencia), Math.min(2600, 3300 - (aviso?.length ?? 0))), base(conferencia)].filter(Boolean).join('\n')),
				separador(),
				...(nomes.length
					? [
							linha(
								lista(
									ir(ID_MIG.canal, o),
									opcao('nenhum', 'Eu escolho', { emoji: icone('varinha'), descricao: automatico ? `Agora: #${encurtar(automatico.name, 60)}` : undefined, padrao: !escolhido }),
									...nomes.map((x) => opcao(x.id, `#${encurtar(x.name, 90)}`, { emoji: icone('canal'), padrao: x.id === escolhido })),
								)
									.setPlaceholder('O canal que abre com o convite')
									.setDisabled(o.nivel < 2),
							),
							texto('-# O canal que a pessoa vê primeiro ao entrar pelo convite.'),
						]
					: []),
				linha(
					botao(ir(ID_MIG.conferir, o), 'Conferir', { estilo: ButtonStyle.Primary, emoji: icone('teste') }),
					botao(ir(ID_MIG.preparar, o), 'Completar o servidor', { estilo: ButtonStyle.Success, emoji: icone('restaurar'), desativado: o.nivel < 2 || !g }),
					botao(ir(ID_MIG.deixar, o), principalNoAr(o.client, o.principal) ? 'Deixar de usar' : 'Virou o principal', { emoji: icone(principalNoAr(o.client, o.principal) ? 'sem_link' : 'coroa'), desativado: o.nivel < 3 }),
				),
			],
			conferencia.graves ? COR_ATENCAO : null,
		),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);
}

const telaDeEscolha = (o: Quem, g: Guild): Painel =>
	painelConfirmar({
		titulo: `Usar ${escrito(g.name, 60)} como reserva?`,
		linhas: [
			`${icone('escudo')} É para lá que os clientes vão se o principal se perder. Confira se é mesmo o seu servidor: \`${g.id}\`, com ${plural(g.memberCount, 'membro', 'membros')}.`,
			`${icone('usuarios')} O painel de verificação ganha o botão **Servidor reserva**, onde cada cliente decide se autoriza receber o convite. Dá para desligar em **Ajustes**.`,
			`${icone('sino')} Quem comanda recebe um aviso na DM, com um botão que abre este painel mesmo sem o servidor principal.`,
			'-# Nada é enviado aos clientes agora.',
		],
		sim: { id: ir(ID_MIG.escolherSim, o, g.id), rotulo: 'Sim, usar', emoji: icone('escudo'), estilo: ButtonStyle.Success },
		nao: { id: ir(ID_MIG.reserva, o) },
		emoji: icone('escudo'),
		emojiVoltar: icone('voltar'),
		cor: COR_ATENCAO,
	});

async function escolher(o: Quem, id: string): Promise<string> {
	const g = servidorPronto(o.client, id);
	const recusa = lerReserva(o.principal).servidorId ? 'já há um servidor reserva: deixe de usar o atual antes' : await recusaDoReserva(o, g);
	if (recusa || !g) return ruim(recusa ?? 'não estou nesse servidor');
	const principal = o.client.guilds.cache.get(o.principal);
	mudar(o, `servidor reserva: ${g.name}`, (c) => {
		c.servidorId = g.id;
		c.pedir = true;
		if (principal) c.visto ??= { nome: principal.name, donoId: principal.ownerId, desde: 0, antes: null };
	});
	const fechadas = await avisarResponsaveis(o.client, o.principal, 'Servidor reserva escolhido', [`<@${o.pessoa}> escolheu **${escrito(g.name, 80)}** para receber os clientes de **${escrito(nomeDoPrincipal(o.client, o.principal), 80)}** numa emergência.`, '**Guarde esta mensagem:** se o servidor principal sumir, é por este botão que você comanda a migração.'], 0x5865f2);
	await atualizarNosCanais(o);
	return `${bom('Servidor reserva escolhido. Agora toque em **Completar o servidor** para eu copiar o que falta.')}${avisoDeDm(fechadas)}`;
}
const avisoDeDm = (fechadas: string[]) => (fechadas.length ? `\n${ruim(`não consegui mandar DM para ${fechadas.map((id) => `<@${id}>`).join(' ')}: sem a DM aberta, os avisos de emergência não chegam`)}` : '');

const telaDeixar = (o: Quem): Painel => {
	const noAr = principalNoAr(o.client, o.principal);
	const nome = escrito(nomeDoReserva(o.client, lerReserva(o.principal).servidorId), 60);
	return painelConfirmar({
		titulo: noAr ? 'Deixar de usar este servidor?' : `${nome} virou o servidor principal?`,
		linhas: noAr
			? ['Paro de pedir a autorização dos clientes, e uma migração não pode começar até você escolher outro.', 'O servidor continua como está: não apago nada nele.']
			: [
					'O servidor antigo não volta mais, e este passa a ser o de vocês. Ele deixa de ser um reserva e pode ter o próprio reserva.',
					`Para trazer as configurações, os tickets e o histórico do servidor antigo, use **/painel → Proteção → Backup → Restaurar** em ${nome} **antes** de confirmar: assim eu aproveito os canais que já existem, sem duplicar.`,
					'Quem ainda não entrou não consegue mais pedir o convite pela página do site.',
				],
		sim: { id: ir(ID_MIG.deixarSim, o), rotulo: noAr ? 'Sim, deixar de usar' : 'Sim, virou o principal', emoji: icone(noAr ? 'sem_link' : 'coroa') },
		nao: { id: ir(ID_MIG.reserva, o) },
		emoji: icone(noAr ? 'sem_link' : 'coroa'),
		emojiVoltar: icone('voltar'),
		cor: COR_ATENCAO,
	});
};
async function deixar(o: Quem): Promise<string> {
	if (migracaoAberta(o.principal)) return ruim('há uma migração aberta: encerre ou cancele antes');
	const nome = nomeDoReserva(o.client, lerReserva(o.principal).servidorId);
	mudar(o, `deixou de usar o servidor reserva ${nome}`, (c) => ((c.servidorId = null), (c.canalId = null), (c.conferido = null), (c.banidosEm = null), (c.pedir = false)));
	pararDeVigiar(o.principal);
	esquecerBanidas(o.principal);
	await avisarResponsaveis(o.client, o.principal, 'Sem servidor reserva', [`<@${o.pessoa}> tirou **${escrito(nome, 80)}** da migração de emergência de **${escrito(nomeDoPrincipal(o.client, o.principal), 80)}**.`], COR_ATENCAO);
	await atualizarNosCanais(o);
	return bom('Pronto. Este servidor não é mais o reserva.');
}

// ---------- Completar o servidor reserva ----------

const telaPreparar = (o: Quem, g: Guild): Painel => {
	const semAdmin = !g.members.me?.permissions.has(Administrator);
	return painel(
		container([
			texto(
				[
					`## ${icone('restaurar')} Completar ${escrito(g.name, 60)}`,
					'Copio do servidor principal as categorias, os canais, os cargos e as permissões que faltam, os painéis de ticket e de verificação e as escolhas que eles usam. **Não apago nada, e o que já existe com o mesmo nome é aproveitado.**',
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('mais')} **Só o que falta** · o que já existe lá fica do jeito que está.`,
					`${icone('copiar')} **Igualar também** · as permissões, os nomes e as opções dos canais e cargos que já existem ficam como no principal.`,
					'-# As mensagens dos canais (regras, avisos) não são copiadas: publique as suas depois. Pode levar alguns minutos.',
				].join('\n'),
			),
			...(semAdmin ? [texto(ruim('me dê a permissão **Administrador** nesse servidor: sem ela, não consigo criar os cargos e os canais'))] : []),
			separador(),
			linha(
				botao(ir(ID_MIG.prepararSim, o, 'completar'), 'Só o que falta', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: semAdmin }),
				botao(ir(ID_MIG.prepararSim, o, 'igualar'), 'Igualar também', { estilo: ButtonStyle.Primary, emoji: icone('copiar'), desativado: semAdmin }),
				...(semAdmin ? [botaoLink('Me adicionar de novo', linkParaMeAdicionar(o), icone('entrada'))] : []),
			),
		]),
		linha(voltarPara(ir(ID_MIG.reserva, o))),
	);
};
const telaPreparando = (etapa: string): Painel => painel(container([texto(`## ${icone('ampulheta')} Completando o servidor reserva...\n-# ${etapa}\n-# Pode levar alguns minutos. Não precisa esperar aqui: eu aviso na DM quando terminar.`)]));

function oQueFiz(r: RelatorioDaRestauracao): string {
	const feito = [
		...(r.canais ? [plural(r.canais, 'canal criado', 'canais criados')] : []),
		...(r.cargos ? [plural(r.cargos, 'cargo criado', 'cargos criados')] : []),
		...(r.adotados ? [`${r.adotados} que já existiam`] : []),
		...(r.alterados ? [plural(r.alterados, 'coisa igualada', 'coisas igualadas')] : []),
		...(r.paineisDeTicket ? [plural(r.paineisDeTicket, 'painel de ticket publicado', 'painéis de ticket publicados')] : []),
		...(r.paineisDoAuth ? [plural(r.paineisDoAuth, 'painel de verificação publicado', 'painéis de verificação publicados')] : []),
	];
	return [bom(`Terminei: ${feito.join(' · ') || 'não faltava nada'}.`), ...(r.avisos.length ? [ruim(`não deu certo: ${r.avisos.slice(0, 4).map((a) => escrito(a, 160)).join(' · ')}${r.avisos.length > 4 ? ` (+${r.avisos.length - 4})` : ''}`)] : [])].join('\n');
}
const conclusao = (r: Conferencia) => (r.graves ? ruim(`${plural(r.graves, 'problema impede', 'problemas impedem')} uma migração. Toque em **Completar o servidor** ou resolva à mão`) : bom('Pronto para receber os clientes.'));
const INTERVALO_DO_PROGRESSO = 3000;
async function preparar(i: Clique, o: Quem, igualar: boolean) {
	await mostrar(i, telaPreparando('Começando...'));
	let ultima = 0;
	const progresso = (etapa: string) => {
		if (Date.now() - ultima < INTERVALO_DO_PROGRESSO) return;
		ultima = Date.now();
		void i.editReply({ ...telaPreparando(etapa), flags: FLAGS_PAINEL }).catch(() => {});
	};
	registrar(o.client, o.principal, 'admin', { por: o.pessoa, detalhe: `mandou completar o servidor reserva${igualar ? ' e igualar ao principal' : ''}` });
	let aviso: string;
	try {
		const r = await prepararReserva(o.client, o.principal, { igualar, por: o.pessoa }, progresso);
		aviso = 'erro' in r ? ruim(r.erro) : oQueFiz(r);
	} catch (e) {
		aviso = ruim(`parei no meio: ${explicarErro(e)}. Tente de novo: continuo sem duplicar nada`);
	}
	const conferencia = await conferirReserva(o.client, o.principal);
	aviso += `\n${conclusao(conferencia)}`;
	// Depois de 15 minutos o Discord não deixa mais mudar esta tela: o resultado também vai na DM
	await i.editReply({ ...(await telaReserva(o, aviso, conferencia)), flags: FLAGS_PAINEL }).catch(() => {});
	await mandarNaDm(o.client, o.pessoa, {
		...painel(container([texto(`## ${icone('escudo')} Servidor reserva\n${aviso}`), separador(), linha(botao(ir(ID_MIG.abrir, o), 'Abrir a migração', { emoji: icone('raid') }))])),
		flags: MessageFlags.IsComponentsV2,
	});
}

// ---------- A mensagem ----------

const telaMensagem = (o: Quem, aviso?: string): Painel => {
	const c = lerReserva(o.principal);
	const comum = JSON.stringify(c.aviso) === JSON.stringify(avisoPadrao());
	return painel(
		container([
			texto([`## ${icone('texto')} Mensagem do convite`, '-# O que o cliente que autorizou recebe na DM. O motivo, os nomes dos servidores e como entrar aparecem sempre; o título, o texto e o atendimento são seus.', ...(aviso ? [aviso] : [])].join('\n')),
		]),
		previaDoConvite({ servidor: nomeDoPrincipal(o.client, o.principal), reserva: nomeDoReserva(o.client, c.servidorId), pessoa: 'Maria', principalId: o.principal, aviso: c.aviso, fora: !principalNoAr(o.client, o.principal) }),
		linha(
			voltarPara(ir(ID_MIG.inicio, o)),
			botao(ir(ID_MIG.mensagemEditar, o), 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar'), desativado: o.nivel < 2 }),
			botao(ir(ID_MIG.mensagemPadrao, o), 'Voltar ao padrão', { emoji: icone('repetir'), desativado: o.nivel < 2 || comum }),
		),
	);
};
const modalDaMensagem = (o: Quem) => {
	const { aviso } = lerReserva(o.principal);
	return new ModalBuilder()
		.setCustomId(ir(ID_MIG.mensagemSalvar, o))
		.setTitle('Mensagem do convite')
		.addLabelComponents(
			rotulo('Título', 'Aceita {servidor} e {reserva}.').setTextInputComponent(campo('titulo', { max: 100, obrigatorio: true, valor: aviso.titulo })),
			rotulo('Texto', VARIAVEIS).setTextInputComponent(campo('texto', { longo: true, max: 1200, obrigatorio: true, valor: aviso.texto })),
			rotulo('Como continuar recebendo atendimento', 'Continua a frase "Atendimento · ...".').setTextInputComponent(campo('atendimento', { longo: true, max: 300, obrigatorio: true, valor: aviso.atendimento })),
		);
};

// ---------- Os ajustes ----------

const nomeDaEspera = (h: number | null) => (h === null ? 'Desligada: só a equipe começa' : `Começar ${plural(h, 'hora', 'horas')} depois`);
function telaAjustes(o: Quem, naDm: boolean, aviso?: string): Painel {
	const c = lerReserva(o.principal);
	const [comando, dono] = [o.nivel >= 2, o.nivel >= 3];
	const { id: donoId } = donoDe(o.client, o.principal);
	const link = paginaDeContingencia();
	const semPagina = problemaFixoDoWorker();
	return painel(
		container([
			texto([`## ${icone('configuracoes')} Ajustes da migração`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(c.pedir ? 'ligar' : 'pausar')} **Pedir a autorização** · ${c.pedir ? 'ligado: o botão aparece no painel de verificação e em `/verificar`' : 'desligado: ninguém novo autoriza'}`,
					`${icone('info')} **O que vocês dizem ao pedir** · ${c.nota ? escrito(c.nota, 200) : 'só a explicação padrão'}`,
					`${icone('globo')} **Página de contingência** · ${c.pagina ? `abre durante a migração${link ? `, em ${link}` : ''}` : 'desligada'}${c.pagina && semPagina ? `\n-# ${icone('aviso')} Ainda não funciona: ${escrito(semPagina, 200)}` : ''}`,
				].join('\n'),
			),
			linha(
				botao(ir(ID_MIG.pedir, o), c.pedir ? 'Parar de pedir' : 'Pedir autorização', { estilo: c.pedir ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone(c.pedir ? 'pausar' : 'ligar'), desativado: !comando || (!c.pedir && !c.servidorId) }),
				botao(ir(ID_MIG.nota, o), 'Texto do pedido', { emoji: icone('editar'), desativado: !comando }),
				botao(ir(ID_MIG.pagina, o), c.pagina ? 'Desligar a página' : 'Ligar a página', { emoji: icone('globo'), desativado: !comando }),
			),
			separador(),
			texto(`${icone('cronometro')} **Ritmo** · uma DM a cada ${c.ritmo} segundos\n-# O Discord bloqueia bots que abrem muitas conversas de uma vez: quanto mais devagar, mais seguro.`),
			linha(lista(ir(ID_MIG.ritmo, o), ...RITMOS.map((s) => opcao(String(s), `Uma a cada ${s} segundos`, { emoji: icone('cronometro'), descricao: `100 pessoas em ${quantoTempo(s * 100_000)}${s === 10 ? ' (recomendado)' : ''}`, padrao: s === c.ritmo }))).setDisabled(!comando)),
			separador(),
			texto(`${icone('automacao')} **Recuperação automática** · ${c.sozinho === null ? 'desligada' : `${plural(c.sozinho, 'hora', 'horas')} depois de o Discord confirmar que o servidor não existe mais para mim`}\n-# Nunca começo por uma instabilidade do Discord, nem se o servidor reserva não estiver pronto. Aviso quem comanda, e dá para pausar.`),
			linha(lista(ir(ID_MIG.sozinho, o), ...ESPERAS.map((h) => opcao(String(h ?? 'nunca'), nomeDaEspera(h), { emoji: icone(h === null ? 'pausar' : 'relogio'), padrao: h === c.sozinho }))).setDisabled(!dono)),
			separador(),
			texto(`${icone('coroa')} **Quem comanda** · ${[donoId && `<@${donoId}> (dono)`, ...c.responsaveis.filter((id) => id !== donoId).map((id) => `<@${id}>`)].filter(Boolean).join(' ')}\n-# Recebem os avisos na DM e podem começar, pausar e cancelar, mesmo sem o servidor principal. ${naDm ? 'Para mudar as pessoas, abra este painel em um servidor.' : dono ? 'Escolha abaixo.' : 'Só o dono escolhe.'}`),
			...(naDm ? [] : [linha(new UserSelectMenuBuilder().setCustomId(ir(ID_MIG.responsaveis, o)).setPlaceholder('Quem comanda além do dono').setMinValues(0).setMaxValues(MAX_RESPONSAVEIS).setDefaultUsers(c.responsaveis).setDisabled(!dono))]),
		]),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);
}

async function escolherResponsaveis(o: Quem, ids: string[], bots: number): Promise<string> {
	const antes = lerReserva(o.principal).responsaveis;
	const novos = ids.filter((id) => !antes.includes(id));
	mudar(o, 'quem comanda a migração', (c) => (c.responsaveis = ids.slice(0, MAX_RESPONSAVEIS)));
	const nome = `**${escrito(nomeDoPrincipal(o.client, o.principal), 80)}**`;
	const donos = responsaveisDe(o.client, o.principal).filter((id) => !ids.includes(id) && id !== o.pessoa);
	const [fechadas] = await Promise.all([
		novos.length ? avisarResponsaveis(o.client, o.principal, 'Você comanda a migração de emergência', [`<@${o.pessoa}> escolheu você para comandar a migração de ${nome}, se o servidor cair, for invadido ou precisar ser trocado.`, '**Guarde esta mensagem:** o botão abre o painel mesmo que o servidor não exista mais.'], 0x5865f2, novos) : [],
		donos.length ? avisarResponsaveis(o.client, o.principal, 'Mudou quem comanda a migração', [`<@${o.pessoa}> mudou quem comanda a migração de ${nome}: ${ids.map((id) => `<@${id}>`).join(' ') || 'só o dono'}.`], COR_ATENCAO, donos) : [],
	]);
	return `${bom(ids.length ? `Agora ${ids.map((id) => `<@${id}>`).join(' ')} também ${ids.length === 1 ? 'comanda' : 'comandam'}.${novos.length > fechadas.length ? ' Mandei um aviso na DM.' : ''}` : 'Agora só o dono comanda.')}${bots ? `\n${ruim('bots não comandam a migração: deixei de fora')}` : ''}${avisoDeDm(fechadas)}`;
}

// ---------- Os cliques ----------

/** Quem pode o quê: 1 = acompanha, 2 = comanda, 3 = o dono. */
const PRECISA: Record<AcaoDaMigracao, Exclude<Nivel, 0>> = {
	[ID_MIG.inicio]: 1,
	[ID_MIG.abrir]: 1,
	[ID_MIG.comecar]: 2,
	[ID_MIG.confirmar]: 2,
	[ID_MIG.confirmarSalvar]: 2,
	[ID_MIG.pausar]: 2,
	[ID_MIG.retomar]: 2,
	[ID_MIG.cancelar]: 2,
	[ID_MIG.cancelarSim]: 2,
	[ID_MIG.encerrar]: 2,
	[ID_MIG.encerrarSim]: 2,
	[ID_MIG.repetir]: 2,
	[ID_MIG.simular]: 1,
	[ID_MIG.simularSim]: 1,
	[ID_MIG.reserva]: 1,
	[ID_MIG.escolher]: 3,
	[ID_MIG.escolherSim]: 3,
	[ID_MIG.canal]: 2,
	[ID_MIG.conferir]: 1,
	[ID_MIG.preparar]: 2,
	[ID_MIG.prepararSim]: 2,
	[ID_MIG.deixar]: 3,
	[ID_MIG.deixarSim]: 3,
	[ID_MIG.pessoas]: 1,
	[ID_MIG.lista]: 1,
	[ID_MIG.banidas]: 2,
	[ID_MIG.exportar]: 1,
	[ID_MIG.relatorio]: 1,
	[ID_MIG.historico]: 1,
	[ID_MIG.ver]: 1,
	[ID_MIG.mensagem]: 1,
	[ID_MIG.mensagemEditar]: 2,
	[ID_MIG.mensagemSalvar]: 2,
	[ID_MIG.mensagemPadrao]: 2,
	[ID_MIG.ajustes]: 1,
	[ID_MIG.pedir]: 2,
	[ID_MIG.pagina]: 2,
	[ID_MIG.ritmo]: 2,
	[ID_MIG.sozinho]: 3,
	[ID_MIG.responsaveis]: 3,
	[ID_MIG.nota]: 2,
	[ID_MIG.notaSalvar]: 2,
};
const RECUSAS: Record<Exclude<Nivel, 0>, string> = {
	1: 'Quem acompanha a migração são as pessoas que usam o Auth no servidor principal, o dono dele e quem ele escolheu.',
	2: 'Quem comanda a migração é o dono do servidor principal e as pessoas que ele escolheu em **Ajustes**.',
	3: 'Só o dono do servidor principal muda isso.',
};

/** As que mexem em uma migração: numa simulação, quem acompanha também pode. */
const DE_UMA: ReadonlySet<string> = new Set([ID_MIG.pausar, ID_MIG.retomar, ID_MIG.cancelar, ID_MIG.cancelarSim, ID_MIG.encerrar, ID_MIG.encerrarSim, ID_MIG.repetir]);
const ID = /^\d{15,22}$/;
/** O painel da migração, de um servidor ou da DM. Cada clique confere de novo quem é a pessoa. true = ela não podia. */
export async function tratarMigracao(i: Clique): Promise<boolean> {
	const [prefixo, nome, principal = '', a = '', b = '', c = ''] = i.customId.split(':');
	const acao = `${prefixo}:${nome}`;
	const recado = (t: string, cor: number | null = null) => i.reply({ ...painel(container([texto(t)], cor)), flags: FLAGS_PAINEL_NOVO });
	if (!Object.hasOwn(PRECISA, acao) || !ID.test(principal)) {
		await recado(ruim('esse botão é de um painel antigo. Abra o painel de novo'));
		return false;
	}
	const fora = problemaDoBanco();
	if (fora) {
		await recado(`## ${icone('aviso')} O banco do Auth está fechado\n${ruim(fora)}\n-# As autorizações ficam nele. Toque em **Reiniciar processos** no painel do Auth para tentar abrir de novo.`, COR_PERIGO);
		return false;
	}
	const nivel = await nivelDe(i.client, principal, i.user.id, i.inCachedGuild() ? i.member : null, i.memberPermissions ?? undefined);
	const o: Quem = { client: i.client, principal, pessoa: i.user.id, nivel, temAuth: i.inCachedGuild() && podeUsar(i.member, 'auth', i.memberPermissions) };
	const m = DE_UMA.has(acao) ? migracaoDaqui(o, a) : null;
	const precisa = m?.cenario ? 1 : PRECISA[acao as AcaoDaMigracao];
	if (nivel < precisa) {
		await recado(`## ${icone('cadeado')} Sem permissão\n${RECUSAS[precisa]}`, COR_PERIGO);
		return true;
	}
	await agir(i, o, acao as AcaoDaMigracao, [a, b, c], m);
	return false;
}

async function agir(i: Clique, o: Quem, acao: AcaoDaMigracao, [a, b, c]: string[], m: Migracao | null): Promise<void> {
	const adiar = async () => void (i.deferred || i.replied || (await i.deferUpdate()));
	const naDm = !i.inGuild();
	/** O que foi escolhido no menu. Cada ação confere se ainda vale. */
	const escolha = i.isStringSelectMenu() ? i.values[0] : '';
	/** Depois de mexer numa migração: a simulação continua no relatório dela, e a de verdade volta para o começo. */
	const depois = (aviso: string) => mostrar(i, m?.cenario ? telaRelatorio(o, a, aviso) : telaInicial(o, aviso));
	const naoDeu = () => depois(ruim('não deu: ela já tinha mudado de situação'));

	switch (acao) {
		case ID_MIG.inicio:
			return mostrar(i, telaInicial(o));
		case ID_MIG.abrir:
			return void (await i.reply({ ...telaInicial(o), flags: naDm ? FLAGS_PAINEL : FLAGS_PAINEL_NOVO }));

		case ID_MIG.comecar:
			await adiar();
			return mostrar(i, await telaComecar(o));
		case ID_MIG.confirmar:
			return i.isButton() ? void (await i.showModal(modalDeConfirmar(o))) : undefined;
		case ID_MIG.confirmarSalvar: {
			if (!i.isModalSubmit()) return;
			const motivo = valorDoCampo(i, 'motivo').replace(/\s+/g, ' ').trim();
			await adiar();
			if (valorDoCampo(i, 'palavra').trim().toUpperCase() !== PALAVRA) return mostrar(i, telaInicial(o, ruim(`não comecei: era para digitar **${PALAVRA}**`)));
			if (!motivo || temLink(motivo)) return mostrar(i, telaInicial(o, ruim(`não comecei: ${motivo ? 'tire o link do motivo. O único link da mensagem é o convite oficial' : 'escreva o motivo'}`)));
			const r = await iniciarMigracao(o.client, o.principal, { motivo, por: o.pessoa });
			return mostrar(i, telaInicial(o, 'erro' in r ? ruim(`não comecei: ${r.erro}`) : bom('Comecei. Os convites saem um por um, e os números mudam quando você toca em **Atualizar**.')));
		}
		case ID_MIG.simular:
			return mostrar(i, telaSimular(o));
		case ID_MIG.simularSim: {
			const cenario: Cenario = a === 'falhas' ? 'falhas' : 'certo';
			const r = comecar(o.client, o.principal, { motivo: `Simulação: ${cenario === 'falhas' ? 'com falhas' : 'tudo certo'}`, por: o.pessoa, cenario });
			return mostrar(i, 'erro' in r ? telaInicial(o, ruim(r.erro)) : telaRelatorio(o, String(r.id), `${icone('play')} Começou. Toque em **Atualizar** para acompanhar.`));
		}

		case ID_MIG.pausar:
			return m && pausar(o.client, m.id, o.pessoa) ? depois(bom('Pausei. Os convites que já saíram continuam valendo.')) : naoDeu();
		case ID_MIG.retomar:
			return m && retomar(o.client, m.id, o.pessoa) ? depois(bom('Continuo de onde parei, sem repetir ninguém.')) : naoDeu();
		case ID_MIG.cancelar:
		case ID_MIG.encerrar: {
			if (!m || m.fim !== null) return naoDeu();
			const parar = acao === ID_MIG.cancelar;
			const n = numerosDe(m);
			return mostrar(
				i,
				painelConfirmar({
					titulo: `${parar ? 'Cancelar' : 'Encerrar'} a ${m.cenario ? 'simulação' : 'migração'}?`,
					linhas: parar
						? [`Quem está na fila (${n.naFila}) não recebe nada, e os ${n.comConvite} convites que ainda não foram usados deixam de valer.`, 'Quem já entrou no servidor reserva continua lá.', '**Não dá para desfazer:** para continuar depois, use **Pausar**.']
						: [`Quem está na fila (${n.naFila}) não recebe nada, mas os ${n.comConvite} convites que já saíram continuam valendo até a data deles.`, 'Use quando a mudança já terminou. Quem autorizou ainda pode pedir o convite enquanto o servidor principal estiver fora.'],
					sim: { id: ir(parar ? ID_MIG.cancelarSim : ID_MIG.encerrarSim, o, m.id), rotulo: parar ? 'Sim, cancelar' : 'Sim, encerrar', emoji: icone(parar ? 'fechar' : 'check'), estilo: parar ? ButtonStyle.Danger : ButtonStyle.Primary },
					nao: { id: m.cenario ? ir(ID_MIG.relatorio, o, m.id) : ir(ID_MIG.inicio, o) },
					emoji: icone(parar ? 'fechar' : 'check'),
					emojiVoltar: icone('voltar'),
					cor: parar ? COR_PERIGO : COR_ATENCAO,
				}),
			);
		}
		case ID_MIG.cancelarSim:
			return m && cancelar(o.client, m.id, o.pessoa) ? depois(bom('Cancelei. Os convites que ninguém usou deixam de valer.')) : naoDeu();
		case ID_MIG.encerrarSim:
			return m && encerrar(o.client, m.id, o.pessoa) ? depois(bom('Encerrada. O relatório completo está em **Relatório**.')) : naoDeu();
		case ID_MIG.repetir: {
			const n = m ? repetirAsFalhas(o.client, m.id, o.pessoa) : 0;
			return mostrar(i, telaRelatorio(o, a, n ? bom(`${plural(n, 'pessoa voltou', 'pessoas voltaram')} para a fila.`) : ruim('não havia ninguém para tentar de novo')));
		}

		case ID_MIG.reserva:
			await adiar();
			return mostrar(i, await telaReserva(o));
		case ID_MIG.escolher: {
			await adiar();
			const g = servidorPronto(o.client, escolha);
			const recusa = await recusaDoReserva(o, g);
			return mostrar(i, g && !recusa ? telaDeEscolha(o, g) : await telaReserva(o, ruim(recusa ?? 'não estou nesse servidor')));
		}
		case ID_MIG.escolherSim:
			await adiar();
			return mostrar(i, await telaReserva(o, await escolher(o, a)));
		case ID_MIG.canal: {
			await adiar();
			const g = servidorPronto(o.client, lerReserva(o.principal).servidorId);
			const [automatico, serve] = [escolha === 'nenhum', !!g && canalDoConvite(g, escolha)?.id === escolha];
			if (automatico || serve) mudar(o, 'canal do convite', (x) => (x.canalId = automatico ? null : escolha));
			return mostrar(i, await telaReserva(o, automatico ? bom('Escolho o canal na hora: o de regras, o do sistema ou o primeiro que todos veem.') : serve ? bom(`O convite abre em <#${escolha}>.`) : ruim('não consigo criar convites nesse canal agora')));
		}
		case ID_MIG.conferir: {
			await adiar();
			const r = await conferirReserva(o.client, o.principal);
			return mostrar(i, await telaReserva(o, conclusao(r), r));
		}
		case ID_MIG.preparar: {
			const g = servidorPronto(o.client, lerReserva(o.principal).servidorId);
			if (g) return mostrar(i, telaPreparar(o, g));
			await adiar();
			return mostrar(i, await telaReserva(o));
		}
		case ID_MIG.prepararSim:
			return preparar(i, o, a === 'igualar');
		case ID_MIG.deixar:
			return mostrar(i, telaDeixar(o));
		case ID_MIG.deixarSim: {
			await adiar();
			return mostrar(i, telaInicial(o, await deixar(o)));
		}

		case ID_MIG.pessoas:
			return mostrar(i, telaPessoas(o, a, Number(b) || 0, c));
		case ID_MIG.lista:
			return mostrar(i, telaPessoas(o, escolha, 0, a));
		case ID_MIG.banidas: {
			const { sem, com } = contarBanidas(o.principal);
			const daLista = (aviso?: string) => mostrar(i, telaPessoas(o, 'banida', 0, '', aviso));
			if (a === 'liberar' && sem)
				return mostrar(
					i,
					painelConfirmar({
						titulo: 'Liberar o convite de quem foi banido?',
						linhas: [
							`${plural(sem, 'pessoa banida do servidor principal passa', 'pessoas banidas do servidor principal passam')} a receber o convite do servidor reserva${migracaoAberta(o.principal) ? ', **e entram agora na fila da migração**' : ', se uma migração começar'}.`,
							'Use quando foi um invasor que baniu. O banimento continua valendo no servidor principal.',
						],
						sim: { id: ir(ID_MIG.banidas, o, 'liberarsim'), rotulo: 'Sim, liberar', emoji: icone('cadeado_aberto'), estilo: ButtonStyle.Success },
						nao: { id: ir(ID_MIG.pessoas, o, 'banida', 0, 0) },
						emoji: icone('cadeado_aberto'),
						emojiVoltar: icone('voltar'),
						cor: COR_ATENCAO,
					}),
				);
			const liberar = a === 'liberarsim';
			if (!(liberar ? sem : a === 'manter' && com)) return daLista();
			decidirBanidas(o.client, o.principal, liberar);
			registrar(o.client, o.principal, 'admin', { por: o.pessoa, detalhe: liberar ? `liberou o convite de ${plural(sem, 'pessoa banida', 'pessoas banidas')} do servidor principal` : `deixou sem convite ${plural(com, 'pessoa banida', 'pessoas banidas')} do servidor principal` });
			return daLista(bom(liberar ? `Liberei: ${plural(sem, 'pessoa volta', 'pessoas voltam')} a receber o convite.` : `Pronto: ${plural(com, 'pessoa fica', 'pessoas ficam')} sem o convite, e o que já tinha saído deixa de valer.`));
		}
		case ID_MIG.exportar:
			return exportar(i, o, a, b);
		case ID_MIG.relatorio:
			return mostrar(i, telaRelatorio(o, a));
		case ID_MIG.historico:
			return mostrar(i, telaHistorico(o, Number(a) || 0));
		case ID_MIG.ver:
			return mostrar(i, telaRelatorio(o, escolha));

		case ID_MIG.mensagem:
			return mostrar(i, telaMensagem(o));
		case ID_MIG.mensagemEditar:
			return i.isButton() ? void (await i.showModal(modalDaMensagem(o))) : undefined;
		case ID_MIG.mensagemSalvar: {
			if (!i.isModalSubmit()) return;
			const novo = { titulo: valorDoCampo(i, 'titulo').replace(/\s+/g, ' ').trim(), texto: valorDoCampo(i, 'texto').trim(), atendimento: valorDoCampo(i, 'atendimento').replace(/\s+/g, ' ').trim().replace(/\.+$/, '') };
			const problema = problemaDoAviso(novo);
			if (!problema) mudar(o, 'mensagem do convite', (x) => (x.aviso = novo));
			return mostrar(i, telaMensagem(o, problema ? ruim(`não salvei: ${problema}`) : bom('Salvo. É assim que o cliente recebe.')));
		}
		case ID_MIG.mensagemPadrao:
			mudar(o, 'mensagem do convite de volta ao padrão', (x) => (x.aviso = avisoPadrao()));
			return mostrar(i, telaMensagem(o, bom('Voltou ao texto padrão.')));

		case ID_MIG.ajustes:
			return mostrar(i, telaAjustes(o, naDm));
		case ID_MIG.pedir: {
			await adiar();
			const { pedir, servidorId } = lerReserva(o.principal);
			if (!pedir && !servidorId) return mostrar(i, telaAjustes(o, naDm, ruim('escolha primeiro o servidor reserva: a pessoa precisa saber o que está autorizando')));
			mudar(o, pedir ? 'parou de pedir a autorização' : 'começou a pedir a autorização', (x) => (x.pedir = !pedir));
			await atualizarNosCanais(o);
			return mostrar(i, telaAjustes(o, naDm, bom(pedir ? 'Parei de pedir. Quem já autorizou continua autorizado, e pode revogar quando quiser.' : 'O botão **Servidor reserva** já aparece no painel de verificação e em `/verificar`.')));
		}
		case ID_MIG.pagina: {
			const { pagina } = lerReserva(o.principal);
			mudar(o, pagina ? 'página de contingência desligada' : 'página de contingência ligada', (x) => (x.pagina = !pagina));
			return mostrar(i, telaAjustes(o, naDm, bom(pagina ? 'A página não abre mais durante uma migração.' : 'A página abre sozinha quando uma migração começar.')));
		}
		case ID_MIG.ritmo: {
			const s = RITMOS.find((x) => String(x) === escolha);
			if (s) mudar(o, 'ritmo das mensagens', (x) => (x.ritmo = s));
			return mostrar(i, telaAjustes(o, naDm, s ? bom(`Uma DM a cada ${s} segundos.`) : undefined));
		}
		case ID_MIG.sozinho: {
			const h = ESPERAS.find((x) => String(x ?? 'nunca') === escolha);
			if (h === undefined) return mostrar(i, telaAjustes(o, naDm));
			mudar(o, 'recuperação automática', (x) => (x.sozinho = h));
			return mostrar(i, telaAjustes(o, naDm, bom(h === null ? 'Desliguei: uma migração só começa com a equipe.' : `Se o servidor deixar de existir para mim por ${plural(h, 'hora', 'horas')}, e o reserva estiver pronto, começo sozinho e aviso vocês.`)));
		}
		case ID_MIG.responsaveis: {
			if (!i.isUserSelectMenu()) return;
			await adiar();
			const pessoas = [...i.users.values()];
			const ids = pessoas.filter((u) => !u.bot).map((u) => u.id);
			return mostrar(i, telaAjustes(o, naDm, await escolherResponsaveis(o, ids, pessoas.length - ids.length)));
		}
		case ID_MIG.nota:
			return i.isButton()
				? void (await i.showModal(
						new ModalBuilder()
							.setCustomId(ir(ID_MIG.notaSalvar, o))
							.setTitle('Texto do pedido de autorização')
							.addLabelComponents(rotulo('O que a loja diz', 'Aparece junto da explicação, que é sempre a mesma. Vazio = sem texto.').setTextInputComponent(campo('nota', { longo: true, max: 400, valor: lerReserva(o.principal).nota }))),
					))
				: undefined;
		case ID_MIG.notaSalvar: {
			if (!i.isModalSubmit()) return;
			const nota = valorDoCampo(i, 'nota').trim();
			if (!temLink(nota)) mudar(o, 'texto do pedido de autorização', (x) => (x.nota = nota));
			return mostrar(i, telaAjustes(o, naDm, temLink(nota) ? ruim('não salvei: tire o link do texto') : bom('Salvo.')));
		}
	}
}
