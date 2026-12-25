import { PermissionFlagsBits, type Client, type Guild } from 'discord.js';
import { problemasAgora } from '../backup/painel';
import { automaticoLigado } from '../backup/config';
import { temBackup, versaoAtual } from '../backup/dados';
import { conferirVersoes } from '../backup/monitor';
import { estaRestaurando } from '../backup/restaurar';
import { icone } from '../emojis';
import { lerHistorico } from '../historico/arquivo';
import { semMarcacao } from '../historico/exportar';
import { declararFerramentas, falhasDasFerramentas, ferramentasDeclaradas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, type Resultado } from '../kiro/tipos';
import { COR_DO_LOG, escrito, falhaDosLogs, registrarEvento } from '../logs/registrar';
import { cargosDeAdmin, permissoesPerigosas } from '../permissoes';
import { diagnosticar } from '../registro/conferir';
import { falhasDoRegistro } from '../registro/registro';
import { tarefasLigadas } from '../util/acompanhar';
import { dataISO, escreverData, hojeNoFuso } from '../util/tempo';
import { listaCurta, plural, quantoTempo, segundos } from '../util/texto';
import { botao, encurtar, trecho } from '../util/ui';
import { explicarErro, formatarDuracao } from '../util/validacao';
import { mandarAosCanais, recursos } from './canal';
import { GRAVIDADES, abertas, lerConfig, ocorrenciaDe, resolvidas, silenciadas, verDados, type Achado, type Ocorrencia } from './dados';
import { ID_ODD } from './ids';
import { integracoesUsadas } from './integracoes';
import { inventario } from './inventario';
import { BOLA, NOME_DA_GRAVIDADE, situacaoDe, situacaoGeral } from './mensagens';
import { auditar, baterPonto, corrigir } from './motor';
import { O_QUE_FAZ } from './painel';
import { situacaoDoSite } from './site';
import { achadoDosComandos, achadoDosEventos, comandosQueFaltam, conferirAgora, conferirModulos, eventosSemOuvinte, testarODisco } from './verificacoes';

/** O que o Kiro conta do funcionamento do bot. As correções passam pelo mesmo caminho dos botões do Olho de Deus. */

const DESLIGADO = 'o Olho de Deus, que guarda os erros, está desligado. Ele liga em /painel → Configurações → Olho de Deus';
const parada = (guild: Guild) => (lerConfig(guild.id).ativo ? null : DESLIGADO);
const pelaGravidade = <T extends Pick<Achado, 'gravidade'>>(lista: readonly T[]) => [...lista].sort((a, b) => GRAVIDADES.indexOf(a.gravidade) - GRAVIDADES.indexOf(b.gravidade));
const verDetalhes = (lista: readonly Readonly<Ocorrencia>[]) => lista.slice(0, 5).map((o) => botao(`${ID_ODD.ver}:${o.id}`, o.id, { emoji: icone('olho') }));

/** "5", "0005" e "OLHO-0005" são a mesma. */
function aOcorrencia(guild: Guild, escrita: string): Readonly<Ocorrencia> {
	const lista = [...abertas(guild.id), ...resolvidas(guild.id)];
	const exata = lista.find((o) => o.id.toLowerCase() === escrita.toLowerCase());
	const n = Number(/(\d+)\s*$/.exec(escrita)?.[1] ?? NaN);
	const o = exata ?? lista.find((x) => Number(/(\d+)$/.exec(x.id)?.[1]) === n);
	if (!o) throw new FaltaSaber('ocorrencia', `Não achei a ocorrência "${trecho(escrita, 30)}". Qual é o número dela? Ele é como OLHO-0005.`);
	return o;
}

// ---------- A auditoria geral ----------

interface Parte {
	nome: string;
	/** O que precisa de atenção. */
	problemas: string[];
	/** O que foi conferido. */
	certos: string[];
}

async function monitoramento(client: Client<true>, guild: Guild): Promise<Parte> {
	const r = recursos(client);
	const certos = [`Memória: ${r.memoriaMB} MB${r.limiteMB ? ` de ${r.limiteMB} MB` : ''}`, `Ligado há ${quantoTempo(process.uptime() * 1000)}`, `Serviços: ${inventario.servicos().length}`, `Tarefas agendadas: ${tarefasLigadas().length}`, `Integrações usadas: ${integracoesUsadas().length}`];
	const contar = (o: Pick<Achado, 'area' | 'problema' | 'gravidade'>) => `[${NOME_DA_GRAVIDADE[o.gravidade]}] ${o.area}: ${o.problema}`;
	if (lerConfig(guild.id).ativo) {
		const a = await auditar(client, guild);
		void mandarAosCanais(guild);
		const quietas = silenciadas(guild.id);
		return {
			nome: 'Bot e site',
			problemas: [...pelaGravidade(abertas(guild.id)).map((o) => `${o.id} ${contar(o)}`), ...quietas.map((o) => `${o.id} marcada como resolvida, mas continua: ${o.problema}`), ...a.semConferir.map((x) => `Não consegui conferir: ${x}`)],
			certos: [...certos, `Comandos no Discord: ${a.comandos.total - (a.comandos.faltando?.length ?? 0)} de ${a.comandos.total}`, `Módulos: ${a.modulos}`],
		};
	}
	// Sem o Olho de Deus ligado, confiro do mesmo jeito e não guardo ocorrência nenhuma
	const achados = [...conferirAgora(client, guild), ...conferirModulos(guild), ...testarODisco(), ...achadoDosEventos(eventosSemOuvinte(client))];
	const problemas = ['O Olho de Deus está desligado: ninguém é avisado quando algo falha.'];
	try {
		achados.push(...achadoDosComandos(await comandosQueFaltam(client)));
	} catch (e) {
		problemas.push(`Não consegui conferir os comandos no Discord: ${explicarErro(e)}`);
	}
	return { nome: 'Bot e site', problemas: [...problemas, ...pelaGravidade(achados).map(contar)], certos };
}

function configuracoes(guild: Guild): Parte {
	const modulos = diagnosticar(guild);
	return {
		nome: 'Configurações dos módulos',
		problemas: [...modulos.flatMap((d) => d.problemas.map((p) => `${d.modulo.nome}${p.onde ? `, ${p.onde}` : ''}: ${p.motivo}`)), ...falhasDoRegistro().map((f) => `O módulo "${f.pasta}" não carregou: ${f.motivo}`)],
		certos: [plural(modulos.length, 'módulo conferido', 'módulos conferidos'), plural(modulos.reduce((n, d) => n + d.certos, 0), 'cargo ou canal certo', 'cargos e canais certos')],
	};
}

function backup(guild: Guild): Parte {
	const v = versaoAtual(guild.id);
	const { certas, erradas } = conferirVersoes(guild.id);
	return {
		nome: 'Backup',
		problemas: [...(v ? [] : [temBackup(guild.id) ? 'Nenhum dos backups deste servidor abre.' : 'Não há nenhum backup deste servidor.']), ...(automaticoLigado(guild.id) ? [] : ['O backup automático está desligado.']), ...erradas.map((e) => `Versão ${e.n}: ${e.motivo}`), ...problemasAgora(guild)],
		certos: v ? [`Último backup: versão ${v.n}, ${escreverData(v.em, 'dataEHora')}`, plural(certas, 'versão abre e confere', 'versões abrem e conferem')] : [],
	};
}

const DIA = 24 * 60 * 60_000;
function acesso(guild: Guild): Parte {
	const cargos = [...guild.roles.cache.values()];
	const administradores = cargos.filter((c) => !c.managed && c.id !== guild.id && c.permissions.has(PermissionFlagsBits.Administrator));
	const deTodos = permissoesPerigosas(guild.roles.everyone);
	const negadas = lerHistorico([guild.id], { evento: 'kiro.negado', limite: 500 }).filter((g) => Date.now() - g.em < DIA).length;
	const falha = falhaDosLogs(guild.id);
	return {
		nome: 'Acesso e registros',
		problemas: [
			...(deTodos.length ? [`@everyone tem permissões de equipe: ${deTodos.join(', ')}.`] : []),
			...(administradores.length > 3 ? [`${administradores.length} cargos têm a permissão Administrador: ${listaCurta(administradores.map((c) => `@${c.name}`), 10)}. Confira se todos precisam.`] : []),
			...(falha ? [`Um registro não saiu: ${falha.motivo}`] : []),
			...falhasDasFerramentas().map((f) => `As ferramentas do Kiro de "${f.pasta}" não carregaram: ${f.motivo}`),
		],
		certos: [
			`Cargos com Administrador: ${administradores.length ? listaCurta(administradores.map((c) => `@${c.name}`), 10) : 'nenhum'}`,
			`Cargos de Administrador do bot: ${listaCurta(cargosDeAdmin(guild.id).map((id) => `@${guild.roles.cache.get(id)?.name ?? 'apagado'}`), 10) || 'nenhum'}`,
			`Ferramentas do Kiro: ${ferramentasDeclaradas().length}`,
			`Pedidos ao Kiro negados nas últimas 24 horas: ${negadas}`,
		],
	};
}

async function auditoriaGeral(client: Client<true>, guild: Guild, andamento: (t: string) => void): Promise<Resultado> {
	const inicio = Date.now();
	const partes: Parte[] = [];
	const passos: [string, () => Promise<Parte> | Parte][] = [
		['Conferindo o bot, as integrações e o site', () => monitoramento(client, guild)],
		['Conferindo as configurações de cada módulo', () => configuracoes(guild)],
		['Abrindo as versões do backup', () => backup(guild)],
		['Conferindo os acessos e os registros', () => acesso(guild)],
	];
	for (const [k, [oQue, fazer]] of passos.entries()) {
		andamento(`${oQue} (${k + 1} de ${passos.length})…`);
		// Uma parte que falhou não derruba as outras, e aparece como o que não deu para conferir
		partes.push(await Promise.resolve().then(fazer).catch((e: unknown) => ({ nome: oQue, problemas: [`Não consegui conferir: ${explicarErro(e)}`], certos: [] })));
	}
	const total = partes.reduce((n, p) => n + p.problemas.length, 0);
	const levou = Date.now() - inicio;
	const relatorio = [
		`AUDITORIA GERAL · ${guild.name}`,
		`${escreverData(inicio, 'dataEHora')} · levou ${levou < 1000 ? 'menos de 1 segundo' : formatarDuracao(Math.round(levou / 1000))}`,
		`Pontos de atenção: ${total}`,
		...partes.flatMap((p) => ['', `== ${p.nome} ==`, ...(p.problemas.length ? p.problemas.map((x) => `  ! ${x}`) : ['  Nenhum problema.']), ...p.certos.map((x) => `  - ${x}`)]),
	];
	const resposta = total ? `Auditoria terminada: ${plural(total, 'ponto precisa', 'pontos precisam')} de atenção. O relatório completo está no arquivo.` : 'Auditoria terminada: não achei nenhum problema. O relatório completo está no arquivo.';
	return {
		resposta,
		dados: [resposta, ...partes.flatMap((p) => [`${p.nome}: ${p.problemas.length ? '' : 'sem problemas'}`, ...p.problemas.slice(0, 8).map((x) => `- ${encurtar(semMarcacao(x), 180)}`)])].join('\n'),
		blocos: partes.map((p) => [`${icone(p.problemas.length ? 'aviso' : 'sucesso')} **${p.nome}** · ${p.problemas.length ? plural(p.problemas.length, 'ponto de atenção', 'pontos de atenção') : 'sem problemas'}`, ...p.problemas.slice(0, 5).map((x) => `- ${trecho(x, 220)}`), ...(p.problemas.length > 5 ? [`-# e mais ${p.problemas.length - 5} no arquivo`] : [])].join('\n')),
		botoes: lerConfig(guild.id).ativo ? verDetalhes(pelaGravidade(abertas(guild.id))) : [],
		arquivo: { nome: `auditoria-${dataISO(hojeNoFuso())}.txt`, conteudo: Buffer.from(semMarcacao(relatorio.join('\n')), 'utf8') },
		registro: `${plural(total, 'ponto de atenção', 'pontos de atenção')}: ${partes.map((p) => `${p.nome} ${p.problemas.length}`).join(', ')}`,
	};
}

// ---------- As ferramentas ----------

/** Depois de responder: o registro e a resposta saem antes de o bot parar. */
let ESPERA_DO_REINICIO = 4000;
export const _mudarEsperaDoReinicio = (ms: number) => void (ESPERA_DO_REINICIO = ms);

declararFerramentas(
	'Olho de Deus',
	{
		id: 'ultimos_erros',
		nome: 'Últimos erros',
		paraQue: 'os erros e problemas do bot e do site, com a causa e o que fazer',
		emoji: 'aviso',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'olho',
		parametros: [
			{ nome: 'quais', oQue: 'sem isto, os abertos', opcoes: ['abertos', 'resolvidos'] },
			{ nome: 'origem', oQue: 'só de um lado', opcoes: ['bot', 'site'] },
		],
		pistas: /\berros?\b|\bfalhas?\b|\bproblemas? (?:do|no|com o) (?:bot|site)\b|\bocorrencias?\b/,
		parada,
		executar({ guild }, { quais, origem }) {
			const deAntes = quais === 'resolvidos';
			const todas = (deAntes ? resolvidas(guild.id) : pelaGravidade(abertas(guild.id))).filter((o) => !origem || o.origem === origem);
			const quietas = deAntes ? [] : silenciadas(guild.id).filter((o) => !origem || o.origem === origem);
			const onde = origem ? ` do ${origem}` : '';
			const lista = todas.slice(0, 6);
			const resposta = todas.length ? `${plural(todas.length, deAntes ? 'problema resolvido' : 'problema aberto', deAntes ? 'problemas resolvidos' : 'problemas abertos')}${onde}.` : `Nenhum problema ${deAntes ? 'resolvido no histórico' : 'aberto'}${onde}.`;
			const contar = (o: Readonly<Ocorrencia>) => (o.resolvida ? `resolvido há ${quantoTempo(Date.now() - o.resolvida.em)}` : `há ${quantoTempo(Date.now() - o.abertaEm)}, ${plural(o.vezes, 'vez', 'vezes')}`);
			return {
				resposta,
				dados: [resposta, ...lista.map((o) => `${o.id} (${NOME_DA_GRAVIDADE[o.gravidade].toLowerCase()}, ${o.origem}, ${contar(o)}) ${o.area}: ${trecho(o.problema, 200)}${o.causas[0] ? ` Causa provável: ${trecho(o.causas[0], 150)}` : ''}${o.solucoes[0] ? ` O que fazer: ${trecho(o.solucoes[0], 150)}` : ''}`), ...(quietas.length ? [`Marcados como resolvidos, mas continuam: ${quietas.map((o) => `${o.id} (${o.area})`).join(', ')}`] : [])].join('\n'),
				blocos: [
					...lista.map((o) => [`${o.resolvida ? '🟢' : BOLA[o.gravidade]} **${o.id}** · ${escrito(o.area, 80)} · ${o.resolvida ? `resolvido <t:${segundos(o.resolvida.em)}:R>` : `desde <t:${segundos(o.abertaEm)}:R>`}`, escrito(o.problema, 250), ...(o.solucoes[0] ? [`-# ${icone('seta')} ${escrito(o.solucoes[0], 200)}`] : [])].join('\n')),
					...(todas.length > lista.length ? [`-# e mais ${todas.length - lista.length}. Todos ficam em /painel → Configurações → Olho de Deus.`] : []),
					...(quietas.length ? [`-# ${icone('pausar')} Marcados como resolvidos, mas continuam: ${quietas.map((o) => o.id).join(', ')}`] : []),
				],
				botoes: verDetalhes(lista),
				registro: resposta,
			};
		},
	},
	{
		id: 'saude_do_bot',
		nome: 'Saúde do bot',
		paraQue: 'se o bot e o site estão funcionando agora: conexão, memória, serviços, tarefas e integrações',
		emoji: 'grafico',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'olho',
		pistas: /\b(?:saude|status|situacao) (?:do|geral do) (?:bot|sistema)\b|\bbot (?:esta|ta) (?:bem|funcionando|ok|online)\b/,
		executar({ client, guild }) {
			const { ativo } = lerConfig(guild.id);
			const r = recursos(client);
			const agora = pelaGravidade(conferirAgora(client, guild));
			const s = situacaoDe(ativo ? abertas(guild.id) : agora);
			const { auditoria, site } = verDados(guild.id);
			const linhas = [
				`${icone('relogio')} **Ligado há** ${quantoTempo(process.uptime() * 1000)}`,
				`${icone('grafico')} **Memória** · ${r.memoriaMB} MB${r.limiteMB ? ` de ${r.limiteMB} MB` : ''}`,
				`${icone('link')} **Discord** · ${r.ping === null ? 'latência ainda não medida' : `latência de ${r.ping} ms`}${r.resposta === null ? '' : ` · API em ${r.resposta} ms`}`,
				`${icone('automacao')} **Funcionando** · ${plural(inventario.servicos().length, 'serviço', 'serviços')} e ${plural(tarefasLigadas().length, 'tarefa', 'tarefas')}`,
				`${icone('globo')} **Site** · ${situacaoDoSite(guild.id).texto}`,
				...(ativo && auditoria ? [`${icone('olho')} **Olho de Deus** · ${situacaoGeral(abertas(guild.id), site, silenciadas(guild.id).length)} · última auditoria <t:${segundos(auditoria.em)}:R>`] : [`${icone('pausar')} **Olho de Deus** · ${ativo ? 'esperando a primeira auditoria' : 'desligado'}`]),
			];
			const resposta = agora.length ? `${s.bola} ${s.texto}: ${plural(agora.length, 'problema aparece', 'problemas aparecem')} na conferência de agora.` : `${s.bola} ${s.texto}. A conferência de agora não achou nada parado.`;
			return {
				resposta,
				dados: [resposta, ...linhas.map((l) => semMarcacao(l.replace(/<a?:\w+:\d+>\s*/g, ''))), ...agora.map((a) => `Problema: ${a.area}: ${a.problema}`)].join('\n'),
				blocos: [linhas.join('\n'), ...(agora.length ? [agora.slice(0, 6).map((a) => `${BOLA[a.gravidade]} **${escrito(a.area, 60)}** · ${escrito(a.problema, 200)}`).join('\n')] : [])],
				registro: `${s.texto}; ${plural(agora.length, 'problema agora', 'problemas agora')}`,
			};
		},
	},
	{
		id: 'auditoria_geral',
		nome: 'Auditoria geral',
		paraQue: 'confere o sistema inteiro agora (bot, site, integrações, configurações, backup, acessos e registros) e faz um relatório em arquivo',
		emoji: 'escudo',
		categoria: 'consulta',
		nivel: 1,
		funcao: 'olho',
		reservada: true,
		pistas: /\bauditoria\b/,
		prazo: 180,
		executar: ({ client, guild, andamento }) => auditoriaGeral(client, guild, andamento),
	},
	{
		id: 'corrigir_ocorrencia',
		nome: 'Autorizar uma correção',
		paraQue: 'faz a correção de um problema do Olho de Deus: ligar de novo um serviço parado ou registrar os comandos',
		emoji: 'automacao',
		categoria: 'critica',
		nivel: 1,
		funcao: 'olho',
		parametros: [{ nome: 'ocorrencia', oQue: 'o número, como OLHO-0005', obrigatorio: true, pergunta: 'Qual é o número da ocorrência? Ele é como OLHO-0005.', max: 30 }],
		parada,
		mudanca({ guild }, { ocorrencia }) {
			const o = aOcorrencia(guild, ocorrencia);
			if (o.resolvida) throw new ErroDaFerramenta(`${o.id} já foi resolvida`);
			if (!o.correcao) throw new ErroDaFerramenta(`${o.id} não tem uma correção que eu possa fazer. ${o.solucoes[0] ? `O que resolve: ${o.solucoes[0].replace(/\.$/, '')}` : 'Ela precisa da equipe'}`);
			if (o.correcao.tipo === 'reiniciar') throw new ErroDaFerramenta(`o que resolve ${o.id} é reiniciar o bot. Peça "reinicie o bot"`);
			return { titulo: 'Autorizar a correção', linhas: [`**Ocorrência:** ${o.id} · ${escrito(o.area, 80)}`, `**Problema:** ${escrito(o.problema, 250)}`, `**O que eu faço:** ${O_QUE_FAZ[o.correcao.tipo]}`], botao: 'Corrigir', palavra: `CORRIGIR ${/(\d+)$/.exec(o.id)?.[1] ?? ''}`.trim() };
		},
		async executar({ guild, member }, { ocorrencia }) {
			const o = aOcorrencia(guild, ocorrencia);
			void registrarEvento(guild, 'olho.correcoes', { por: member.id, cor: COR_DO_LOG.atencao, linhas: [['Ocorrência', o.id], ['O que autorizou', o.correcao ? O_QUE_FAZ[o.correcao.tipo] : null]] });
			const erro = await corrigir(guild.id, o.id);
			void mandarAosCanais(guild);
			if (erro) throw new ErroDaFerramenta(`a correção de ${o.id} não deu certo: ${escrito(erro, 300)}`);
			const depois = ocorrenciaDe(guild.id, o.id);
			return { resposta: depois?.resolvida ? `Pronto: ${o.id} foi resolvida.` : `Fiz a correção de ${o.id}. Na próxima conferência eu digo se o problema passou.`, registro: `${o.id} corrigida` };
		},
	},
	{
		id: 'reiniciar_bot',
		nome: 'Reiniciar o bot',
		paraQue: 'salva tudo e reinicia o bot',
		emoji: 'repetir',
		categoria: 'critica',
		nivel: 1,
		funcao: 'olho',
		parada: (guild) => (estaRestaurando(guild.id) ? 'estou no meio de uma restauração de backup, e reiniciar agora a deixaria pela metade' : null),
		mudanca: () => ({ titulo: 'Reiniciar o bot', linhas: [O_QUE_FAZ.reiniciar, 'Os tickets, os sorteios e as entregas continuam de onde pararam.'], botao: 'Reiniciar', palavra: 'REINICIAR' }),
		executar({ guild, member }) {
			void registrarEvento(guild, 'olho.correcoes', { por: member.id, cor: COR_DO_LOG.atencao, linhas: [['O que autorizou', O_QUE_FAZ.reiniciar]] });
			setTimeout(() => {
				baterPonto({ desligando: true });
				inventario.reiniciar().catch((e: unknown) => console.error('Não consegui reiniciar o bot:', e));
			}, ESPERA_DO_REINICIO);
			return { resposta: 'Autorizado. Em alguns segundos eu salvo tudo e reinicio. Se eu não voltar em 2 minutos, veja o log da hospedagem.', registro: 'reinício autorizado' };
		},
	},
);
