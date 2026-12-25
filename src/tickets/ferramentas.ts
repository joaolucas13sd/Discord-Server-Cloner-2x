import type { Guild, GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { traduzirErro } from '../ia/provedor';
import { dentroDoLimiteDiario } from '../ia/dados';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, SemPermissao, type Lugar, type Valores } from '../kiro/tipos';
import { ehAdminDoBot } from '../permissoes';
import { abrirComRespostas, assuntosDoAtendimento, escolherAssunto } from '../posvenda/ticket';
import { procurarNaLista } from '../util/busca';
import { listaCurta, plural, quantoTempo, segundos, tabela } from '../util/texto';
import { botaoLink, trecho } from '../util/ui';
import { ehDaEquipe, estaFechando, fecharTicket, iaDisponivel, problemaParaAbrir, ticketsDe } from './atendimento';
import { assumirEContar, resumoDoTicket } from './comando';
import { acharOpcao, acharPainel, dentroDoHorario, descreverHorario, notaMedia, numeroDoTicket, verTickets, type DadosTickets, type OpcaoDeTicket, type Ticket } from './dados';
import { MOTIVO_PADRAO, avisosAntesDeFechar, fecharTodos, jaEstaFechandoTodos } from './fechar-todos';

/** O que o Kiro faz com os tickets: as mesmas funções e as mesmas regras dos botões. */

const dados = (guild: Guild) => verTickets(guild.id) as DadosTickets | undefined;
const opcaoDe = (d: DadosTickets, t: Readonly<Ticket>): OpcaoDeTicket | undefined => acharOpcao(acharPainel(d, t.painelId), t.opcaoId);
const semTickets = (guild: Guild) => (dados(guild)?.paineis.length ? null : 'os tickets ainda não foram configurados neste servidor');
const ondeFica = (guild: Guild, canalId: string) => `https://discord.com/channels/${guild.id}/${canalId}`;
const chamar = (t: Pick<Ticket, 'numero'>) => `**#${numeroDoTicket(t.numero)}**`;
/** Da equipe de algum assunto, e não só do cargo de suporte. */
const atende = (member: GuildMember) => ehDaEquipe(member) || !!dados(member.guild)?.paineis.some((p) => p.opcoes.some((o) => ehDaEquipe(member, o)));
const SO_EQUIPE = 'só a equipe que atende os tickets pode fazer isso';

/** O ticket pelo número; sem número, o do canal da conversa. */
function qual(guild: Guild, lugar: Lugar, numero: string | undefined): Ticket {
	const abertos = dados(guild)?.abertos ?? {};
	const t = numero ? Object.values(abertos).find((x) => x.numero === Number(numero)) : abertos[lugar.canalId];
	if (t) return t;
	if (numero) throw new ErroDaFerramenta(`não há um ticket aberto com o número ${numeroDoTicket(Number(numero))}`);
	throw new FaltaSaber('ticket', 'Qual é o número do ticket?');
}
const O_TICKET = { nome: 'ticket', oQue: 'o número; sem ele, o ticket deste canal', tipo: 'numero' } as const;

/** O ticket e a conferência de quem atende aquele assunto. */
function paraAtender(guild: Guild, member: GuildMember, lugar: Lugar, v: Valores): Ticket {
	const t = qual(guild, lugar, v.ticket);
	if (!ehDaEquipe(member, opcaoDe(dados(guild)!, t))) throw new SemPermissao(SO_EQUIPE);
	return t;
}

/** Há quanto tempo o cliente espera uma resposta (0 = a vez é dele). */
const espera = (t: Readonly<Ticket>, agora: number) => (t.ultimaDoCliente > t.ultimaDaEquipe ? agora - t.ultimaDoCliente : 0);

declararFerramentas(
	'Tickets',
	{
		id: 'abrir_ticket',
		nome: 'Abrir um ticket',
		paraQue: 'abre um atendimento privado com a equipe, já com o motivo escrito. Use quando a pessoa pede suporte ou só a equipe resolve',
		emoji: 'ticket',
		categoria: 'alteracao',
		nivel: 5,
		parametros: [
			{ nome: 'motivo', oQue: 'o que aconteceu ou o que a pessoa precisa', obrigatorio: true, pergunta: 'Conte em poucas palavras o que você precisa, para eu abrir o ticket.', max: 200 },
			{ nome: 'assunto', oQue: 'o assunto, se a pessoa disser', max: 80 },
		],
		parada: semTickets,
		mudanca({ guild, member }, { motivo, assunto }) {
			const problema = problemaParaAbrir(guild, member.id);
			if (problema) throw new ErroDaFerramenta(problema);
			const certo = oAssunto(guild, assunto);
			if (!certo) throw new ErroDaFerramenta('o atendimento não está disponível agora');
			return { titulo: 'Abrir um ticket', linhas: [`**Assunto:** ${trecho(certo.opcao.nome, 80)}`, `**Motivo:** ${trecho(motivo, 200)}`, 'Um canal privado abre só para você e a equipe.'], botao: 'Abrir o ticket' };
		},
		async executar({ guild, member }, { motivo, assunto }) {
			const r = await abrirComRespostas(member, oAssunto(guild, assunto), [{ pergunta: 'O que você precisa?', resposta: motivo }]);
			if ('erro' in r) throw new ErroDaFerramenta(r.erro);
			return { resposta: 'O seu ticket está aberto. A equipe responde por lá, e você já pode mandar os detalhes.', botoes: [botaoLink('Ir para o ticket', r.link)], registro: 'ticket aberto' };
		},
	},
	{
		id: 'meus_tickets',
		nome: 'Meus tickets',
		paraQue: 'os tickets da própria pessoa: os abertos, quem atende e os últimos fechados',
		emoji: 'ticket',
		categoria: 'consulta',
		nivel: 5,
		pessoal: true,
		pistas: /\bmeus? tickets?\b/,
		parada: semTickets,
		executar({ guild, member }) {
			const d = dados(guild)!;
			const abertos = ticketsDe(d, member.id);
			const fechados = d.fechados.filter((t) => t.donoId === member.id).slice(-3).reverse();
			const linhas = [
				...abertos.map((t) => `${icone('ticket')} ${chamar(t)} · <#${t.canalId}> · ${trecho(opcaoDe(d, t)?.nome ?? 'Atendimento', 40)} · ${t.assumidoPor ? `com <@${t.assumidoPor}>` : 'esperando alguém da equipe'}`),
				...fechados.map((t) => `${icone('cadeado')} ${chamar(t)} · ${trecho(t.opcao, 40)} · fechado <t:${segundos(t.fechadoEm)}:R>`),
			];
			return {
				resposta: abertos.length ? `Você tem ${plural(abertos.length, 'ticket aberto', 'tickets abertos')}.` : 'Você não tem nenhum ticket aberto.',
				blocos: linhas.length ? [linhas.join('\n')] : [],
				dados: [`Abertos: ${abertos.map((t) => `#${numeroDoTicket(t.numero)} (${t.assumidoPor ? 'em atendimento' : 'esperando a equipe'})`).join(', ') || 'nenhum'}`, `Últimos fechados: ${fechados.map((t) => `#${numeroDoTicket(t.numero)}`).join(', ') || 'nenhum'}`].join('\n'),
				botoes: abertos.slice(0, 2).map((t) => botaoLink(`Ir para #${numeroDoTicket(t.numero)}`, ondeFica(guild, t.canalId))),
				registro: `${abertos.length} abertos`,
			};
		},
	},
	{
		id: 'horario_do_atendimento',
		nome: 'Horário do atendimento',
		paraQue: 'quando a equipe atende e se está atendendo agora',
		emoji: 'relogio',
		categoria: 'consulta',
		nivel: 5,
		pistas: /\bhorario\b|\batendendo agora\b|\bque horas\b.*\batend/,
		parada: semTickets,
		executar({ guild }) {
			const { horario } = dados(guild)!.config;
			if (!horario.ligado) return { resposta: 'A equipe não tem um horário fixo: ela responde os tickets assim que alguém está disponível.' };
			return { resposta: `A equipe atende ${descreverHorario(horario)} (horário de Brasília). ${dentroDoHorario(horario) ? 'Agora está dentro do horário.' : 'Agora está fora do horário: dá para abrir o ticket, e ela responde quando voltar.'}` };
		},
	},
	{
		id: 'tickets_abertos',
		nome: 'Tickets abertos',
		paraQue: 'para a equipe: os tickets abertos, quem atende cada um e qual cliente espera resposta há mais tempo',
		emoji: 'ticket',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		parametros: [{ nome: 'filtro', oQue: 'sem isto, todos', opcoes: ['esperando resposta', 'sem atendente', 'meus'] }],
		pistas: /\btickets?\b.*\babertos?\b|\bquantos tickets\b/,
		parada: semTickets,
		recusa: ({ member }) => (atende(member) ? null : SO_EQUIPE),
		executar({ guild, member }, { filtro }) {
			const d = dados(guild)!;
			const agora = Date.now();
			const todos = Object.values(d.abertos).filter((t) => ehDaEquipe(member, opcaoDe(d, t)));
			const serve = (t: Ticket) => (filtro === 'esperando resposta' ? espera(t, agora) > 0 : filtro === 'sem atendente' ? !t.assumidoPor : filtro === 'meus' ? t.assumidoPor === member.id : true);
			const lista = todos.filter(serve).sort((a, b) => espera(b, agora) - espera(a, agora) || a.abertoEm - b.abertoEm);
			const esperando = todos.filter((t) => espera(t, agora) > 0).length;
			const livres = todos.filter((t) => !t.assumidoPor).length;
			const resposta = todos.length ? `${plural(todos.length, 'ticket aberto', 'tickets abertos')}: ${esperando} com o cliente esperando resposta e ${livres} sem atendente.${filtro ? ` ${plural(lista.length, 'combina', 'combinam')} com o que você pediu.` : ''}` : 'Nenhum ticket aberto agora.';
			const aqui = lista.slice(0, 15);
			const descrever = (t: Ticket) => (espera(t, agora) ? `cliente espera há ${quantoTempo(espera(t, agora))}` : 'vez do cliente');
			return {
				resposta,
				dados: [resposta, ...aqui.map((t) => `#${numeroDoTicket(t.numero)}, ${opcaoDe(d, t)?.nome ?? 'Atendimento'}, aberto há ${quantoTempo(agora - t.abertoEm)}, ${t.assumidoPor ? 'com atendente' : 'sem atendente'}, ${descrever(t)}`)].join('\n'),
				blocos: aqui.length ? [[...aqui.map((t) => `${icone(espera(t, agora) ? 'cor_vermelho' : 'cor_verde')} <#${t.canalId}> · ${trecho(opcaoDe(d, t)?.nome ?? 'Atendimento', 30)} · ${t.assumidoPor ? `<@${t.assumidoPor}>` : '**sem atendente**'} · ${descrever(t)}`), ...(lista.length > aqui.length ? [`-# e mais ${lista.length - aqui.length}`] : [])].join('\n')] : [],
				registro: resposta,
			};
		},
	},
	{
		id: 'resumir_ticket',
		nome: 'Resumir um ticket',
		paraQue: 'para a equipe: resume a conversa de um ticket',
		emoji: 'cerebro',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		parametros: [O_TICKET],
		parada: semTickets,
		recusa: ({ member }) => (atende(member) ? null : SO_EQUIPE),
		andamento: 'Lendo a conversa do ticket',
		prazo: 60,
		async executar({ guild, member, lugar }, v) {
			const t = paraAtender(guild, member, lugar, v);
			if (!iaDisponivel(guild.id)) throw new ErroDaFerramenta('a IA dos tickets está desligada neste servidor');
			if (!dentroDoLimiteDiario(guild.id)) throw new ErroDaFerramenta('os pedidos à IA de hoje acabaram');
			const resumo = await resumoDoTicket(guild, t).catch((e) => {
				throw new ErroDaFerramenta(traduzirErro(e).message);
			});
			if (!resumo) throw new ErroDaFerramenta('o ticket ainda não tem conversa para resumir');
			return { resposta: `Resumo do ticket ${chamar(t)}:`, blocos: [resumo], botoes: t.canalId === lugar.canalId ? [] : [botaoLink('Ir para o ticket', ondeFica(guild, t.canalId))], registro: `ticket #${numeroDoTicket(t.numero)} resumido`, pronta: true };
		},
	},
	{
		id: 'assumir_ticket',
		nome: 'Assumir um ticket',
		paraQue: 'para a equipe: a própria pessoa passa a atender um ticket',
		emoji: 'suporte',
		categoria: 'alteracao',
		nivel: 3,
		parametros: [O_TICKET],
		parada: semTickets,
		recusa: ({ member }) => (atende(member) ? null : SO_EQUIPE),
		mudanca({ guild, member, lugar }, v) {
			const t = paraAtender(guild, member, lugar, v);
			if (t.assumidoPor === member.id) throw new ErroDaFerramenta('você já está atendendo esse ticket');
			if (t.assumidoPor) throw new ErroDaFerramenta(`<@${t.assumidoPor}> já está atendendo. Para trocar, use **Painel Staff → Passar para outro**, no ticket`);
			return { titulo: 'Assumir um ticket', linhas: [`**Ticket:** ${chamar(t)}, <#${t.canalId}>`, 'A IA para de responder nele, e o cliente é avisado de que você está atendendo.'], botao: 'Assumir' };
		},
		async executar({ guild, member, lugar }, v) {
			const t = paraAtender(guild, member, lugar, v);
			if (!(await assumirEContar(guild, t, member.id))) throw new ErroDaFerramenta('outra pessoa assumiu esse ticket antes');
			return { resposta: `Você está atendendo o ticket ${chamar(t)}.`, botoes: t.canalId === lugar.canalId ? [] : [botaoLink('Ir para o ticket', ondeFica(guild, t.canalId))], registro: `ticket #${numeroDoTicket(t.numero)} assumido` };
		},
	},
	{
		id: 'fechar_ticket',
		nome: 'Fechar um ticket',
		paraQue: 'fecha um ticket: a equipe fecha os que atende, e o cliente fecha o dele',
		emoji: 'cadeado',
		categoria: 'alteracao',
		nivel: 5,
		noTicket: 'assunto',
		parametros: [O_TICKET, { nome: 'motivo', oQue: 'o motivo, se a pessoa disser', max: 200 }],
		parada: semTickets,
		mudanca({ guild, member, lugar }, v) {
			const t = paraFechar(guild, member, lugar, v);
			return { titulo: 'Fechar um ticket', linhas: [`**Ticket:** ${chamar(t)}, <#${t.canalId}>, de <@${t.donoId}>`, ...avisosAntesDeFechar(guild.id, [t]).slice(0, 1).map((x) => x.replace('Os canais são apagados', 'O canal é apagado').replace('Cada cliente recebe', 'O cliente recebe')), `**Motivo:** ${v.motivo ? trecho(v.motivo, 200) : 'sem motivo'}`], botao: 'Fechar o ticket' };
		},
		async executar({ guild, member, lugar }, v) {
			const t = paraFechar(guild, member, lugar, v);
			const problema = await fecharTicket(guild, t.canalId, { porId: member.id, porNome: member.displayName, motivo: v.motivo ?? (member.id === t.donoId ? 'Fechado por quem abriu' : '') });
			if (problema) throw new ErroDaFerramenta(problema);
			return { resposta: `Fechei o ticket ${chamar(t)}. O canal some em alguns segundos.`, registro: `ticket #${numeroDoTicket(t.numero)} fechado` };
		},
	},
	{
		id: 'resumo_do_atendimento',
		nome: 'Resumo do atendimento',
		paraQue: 'para administradores: números dos tickets (abertos, fechados, notas, tempo médio) e quem mais atendeu',
		emoji: 'grafico',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'tickets',
		pistas: /\b(?:resumo|relatorio|numeros)\b.*\b(?:tickets?|atendimentos?)\b/,
		parada: semTickets,
		executar({ guild }) {
			const { config, abertos, fechados } = dados(guild)!;
			const agora = Date.now();
			const daSemana = fechados.filter((t) => agora - t.fechadoEm < 7 * 86_400_000);
			const notas = daSemana.flatMap((t) => (t.nota ? [t.nota] : []));
			const media = daSemana.length ? daSemana.reduce((s, t) => s + t.fechadoEm - t.abertoEm, 0) / daSemana.length : 0;
			const e = config.estatisticas;
			const porPessoa = new Map<string, number>();
			for (const t of daSemana) if (t.assumidoPor) porPessoa.set(t.assumidoPor, (porPessoa.get(t.assumidoPor) ?? 0) + 1);
			const time = [...porPessoa].sort((a, b) => b[1] - a[1]).slice(0, 8);
			const nome = (id: string) => guild.members.cache.get(id)?.displayName ?? id;
			const resposta = `Nos últimos 7 dias, ${plural(daSemana.length, 'ticket fechado', 'tickets fechados')}${notas.length ? `, com nota média ${notaMedia(notas.reduce((a, b) => a + b, 0), notas.length)} em ${plural(notas.length, 'avaliação', 'avaliações')}` : ', sem avaliações'}. Agora há ${plural(Object.keys(abertos).length, 'aberto', 'abertos')}.`;
			const linhas = [...(media ? [`${icone('cronometro')} **Tempo médio até fechar:** ${quantoTempo(media)}`] : []), `${icone('historico')} **Desde o começo:** ${plural(e.abertos, 'aberto', 'abertos')} · ${plural(e.fechados, 'fechado', 'fechados')} · nota ${notaMedia(e.somaNotas, e.notas) ?? 'sem avaliações'}`];
			return {
				resposta,
				dados: [resposta, ...(media ? [`Tempo médio até fechar: ${quantoTempo(media)}`] : []), `Desde o começo: ${plural(e.abertos, 'aberto', 'abertos')}, ${plural(e.fechados, 'fechado', 'fechados')}`, `Quem mais atendeu na semana: ${time.map(([id, n]) => `${nome(id)} (${n})`).join(', ') || 'ninguém'}`].join('\n'),
				blocos: [linhas.join('\n'), ...(time.length ? [`### ${icone('trofeu')} Quem mais atendeu na semana\n${tabela(['Pessoa', 'Tickets'], time.map(([id, n]) => [nome(id), n]))}`] : [])],
				registro: resposta,
			};
		},
	},
	{
		id: 'fechar_todos_os_tickets',
		nome: 'Fechar todos os tickets',
		paraQue: 'para administradores: fecha todos os tickets abertos de uma vez',
		emoji: 'cadeado',
		categoria: 'critica',
		nivel: 2,
		prazo: 30 * 60,
		parametros: [{ nome: 'motivo', oQue: 'o motivo que os clientes recebem', max: 200 }],
		parada: semTickets,
		recusa: ({ member }) => (ehAdminDoBot(member) ? null : 'só administradores fecham todos os tickets de uma vez'),
		mudanca({ guild }, { motivo }) {
			const lista = Object.values(dados(guild)!.abertos);
			if (!lista.length) throw new ErroDaFerramenta('não há nenhum ticket aberto');
			if (jaEstaFechandoTodos(guild.id)) throw new ErroDaFerramenta('já estou fechando todos os tickets');
			return {
				titulo: `Fechar ${lista.length === 1 ? 'o ticket aberto' : `os ${lista.length} tickets abertos`}`,
				linhas: [`**Tickets:** ${listaCurta(lista.map((t) => `#${numeroDoTicket(t.numero)}`), 20)}`, ...avisosAntesDeFechar(guild.id, lista), `**Motivo:** ${motivo ? trecho(motivo, 200) : MOTIVO_PADRAO}`],
				botao: 'Fechar todos',
				palavra: 'FECHAR TODOS',
			};
		},
		async executar({ guild, member, lugar, andamento }, { motivo }) {
			// Só os que existem agora, e o canal da conversa por último: é nele que a pessoa acompanha
			const canais = Object.keys(dados(guild)!.abertos).filter((id) => !estaFechando(id)).sort((a, b) => Number(a === lugar.canalId) - Number(b === lugar.canalId));
			const r = await fecharTodos(guild, canais, { id: member.id, nome: member.displayName }, motivo || MOTIVO_PADRAO, (n) => andamento(`Fechando os tickets: ${n} de ${canais.length}`));
			if (!r) throw new ErroDaFerramenta('já estou fechando todos os tickets');
			const { fechados, falhas } = r;
			return {
				resposta: `${fechados ? `${plural(fechados, 'ticket fechado', 'tickets fechados')}.` : 'Nenhum ticket foi fechado.'}${falhas.length ? ` ${plural(falhas.length, 'continua aberto', 'continuam abertos')}.` : ''}`,
				blocos: falhas.length ? [falhas.slice(0, 10).map((f) => `${icone('aviso')} <#${f.canalId}>: ${trecho(f.motivo, 150)}`).join('\n')] : [],
				registro: `${fechados} fechados, ${falhas.length} continuam abertos`,
			};
		},
	},
);

/** O assunto que combina com o que a pessoa disse, ou o do atendimento geral. */
function oAssunto(guild: Guild, assunto: string | undefined) {
	const achados = assunto ? procurarNaLista(assuntosDoAtendimento(guild), assunto, (x) => [x.opcao.nome, x.opcao.descricao]) : [];
	return achados[0] ?? escolherAssunto(guild, null);
}

/** Quem abriu fecha o próprio; os outros, só quem atende. É a regra do botão Fechar. */
function paraFechar(guild: Guild, member: GuildMember, lugar: Lugar, v: Valores): Ticket {
	const t = qual(guild, lugar, v.ticket);
	if (t.donoId !== member.id && !ehDaEquipe(member, opcaoDe(dados(guild)!, t))) throw new SemPermissao('você só fecha o seu próprio ticket');
	return t;
}
